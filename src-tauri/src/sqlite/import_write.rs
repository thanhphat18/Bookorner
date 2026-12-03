use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{SqliteConnection, SqlitePool};
use tauri::State;
use tauri_plugin_sql::DbInstances;
use unicode_normalization::UnicodeNormalization;

use super::book_authors::{self, AuthorDetails, AuthorSelection};
use super::book_write::insert_book;
use super::database_pool;
use super::tag_write::attach_in_transaction;

const CATALOG: &str =
    include_str!("../../../src/infrastructure/sqlite/import-queries/duplicate-candidates.sql");
const INSERT_NOTE: &str =
    include_str!("../../../src/infrastructure/sqlite/import-queries/insert-note.sql");
const MAX_BOOKS: usize = 50;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Request {
    entries: Vec<Entry>,
    #[serde(default)]
    skipped: usize,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    key: usize,
    book: Value,
    #[serde(default)]
    genres: Vec<String>,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    notes: Vec<ImportedNote>,
    #[serde(default)]
    links: Vec<RelatedBook>,
    #[serde(default)]
    acknowledgements: Vec<String>,
}

#[derive(Deserialize)]
struct ImportedNote {
    kind: String,
    content: String,
    page: Option<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RelatedBook {
    target_id: i64,
    relation: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Candidate {
    book_id: Option<i64>,
    entry_key: Option<usize>,
    title: String,
    authors: Vec<String>,
    edition_year: Option<i64>,
    language: Option<String>,
    publisher: Option<String>,
}

struct Identity {
    candidate: Candidate,
    title: String,
    isbn: Option<String>,
    authors: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Duplicate {
    token: String,
    reason: &'static str,
    #[serde(flatten)]
    candidate: Candidate,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct EntryReview {
    key: usize,
    warnings: Vec<Duplicate>,
    errors: Vec<String>,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum BatchResult {
    Saved { created: usize, skipped: usize },
    Review { entries: Vec<EntryReview> },
    Rejected { message: String },
}

#[derive(sqlx::FromRow)]
struct CatalogRow {
    id: i64,
    title: String,
    isbn: Option<String>,
    published_year: Option<i64>,
    language: Option<String>,
    publisher: Option<String>,
    author_id: Option<i64>,
    author_name: Option<String>,
}

fn normalized(text: &str) -> String {
    text.nfkc()
        .collect::<String>()
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn canonical_isbn(isbn: &str) -> String {
    let clean: String = isbn
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .collect();
    let bytes = clean.as_bytes();
    if bytes.len() == 10
        && bytes[..9].iter().all(u8::is_ascii_digit)
        && matches!(bytes[9], b'0'..=b'9' | b'X' | b'x')
    {
        let prefix = format!("978{}", &clean[..9]);
        let sum: u32 = prefix
            .bytes()
            .enumerate()
            .map(|(i, byte)| u32::from(byte - b'0') * if i % 2 == 0 { 1 } else { 3 })
            .sum();
        return format!("{prefix}{}", (10 - sum % 10) % 10);
    }
    clean
}

fn digest(value: &Value) -> String {
    hex::encode(Sha256::digest(value.to_string().as_bytes()))
}

fn optional_text(value: &Value) -> Option<String> {
    value.as_str().map(str::to_owned)
}

impl Identity {
    fn new(candidate: Candidate, isbn: Option<&str>, mut authors: Vec<String>) -> Self {
        authors.sort_unstable();
        authors.dedup();
        Self {
            title: normalized(&candidate.title),
            isbn: isbn.map(canonical_isbn).filter(|isbn| !isbn.is_empty()),
            candidate,
            authors,
        }
    }

    fn warning(&self, other: &Self) -> Option<Duplicate> {
        let reason = if self.isbn.is_some() && self.isbn == other.isbn {
            "ISBN"
        } else if self.title != other.title || self.title.is_empty() {
            return None;
        } else if !self.authors.is_empty() && self.authors == other.authors {
            "title and authors"
        } else {
            "title only"
        };
        let token = digest(&json!([
            self.candidate,
            self.authors,
            self.isbn,
            other.candidate,
            other.authors,
            other.isbn,
            reason
        ]));
        Some(Duplicate {
            token,
            reason,
            candidate: other.candidate.clone(),
        })
    }
}

struct ReviewContext {
    stored: Vec<Identity>,
    authors: HashMap<i64, String>,
    books: HashSet<i64>,
}

impl ReviewContext {
    async fn load(connection: &mut SqliteConnection) -> Result<Self, sqlx::Error> {
        let authors = sqlx::query_as::<_, (i64, String)>("SELECT id, name FROM authors")
            .fetch_all(&mut *connection)
            .await?
            .into_iter()
            .collect();
        let rows: Vec<CatalogRow> = sqlx::query_as(CATALOG).fetch_all(connection).await?;
        let mut stored = Vec::new();
        let mut books = HashSet::new();
        for group in rows.chunk_by(|left, right| left.id == right.id) {
            let first = &group[0];
            books.insert(first.id);
            stored.push(Identity::new(
                Candidate {
                    book_id: Some(first.id),
                    entry_key: None,
                    title: first.title.clone(),
                    edition_year: first.published_year,
                    language: first.language.clone(),
                    publisher: first.publisher.clone(),
                    authors: group
                        .iter()
                        .filter_map(|row| row.author_name.clone())
                        .collect(),
                },
                first.isbn.as_deref(),
                group
                    .iter()
                    .filter_map(|row| row.author_id)
                    .map(|id| format!("id:{id}"))
                    .collect(),
            ));
        }
        Ok(Self {
            stored,
            authors,
            books,
        })
    }
}

fn parse_request(payload: Value) -> Result<Request, String> {
    let request: Request = serde_json::from_value(payload).map_err(|error| error.to_string())?;
    if request.entries.is_empty()
        || request.entries.len() > MAX_BOOKS
        || request.skipped > MAX_BOOKS - request.entries.len()
    {
        return Err("Select between 1 and 50 books.".into());
    }
    let unique: HashSet<_> = request.entries.iter().map(|entry| entry.key).collect();
    if unique.len() != request.entries.len() || unique.iter().any(|key| *key >= MAX_BOOKS) {
        return Err("Each selected book must have a unique review entry.".into());
    }
    Ok(request)
}

fn selections(entry: &Entry) -> Result<Vec<AuthorSelection>, String> {
    serde_json::from_value(entry.book["authorSelections"].clone())
        .map_err(|_| "Resolve the authors for this book.".into())
}

fn review(request: &Request, context: &ReviewContext) -> Vec<EntryReview> {
    let mut new_profiles = HashMap::<String, AuthorDetails>::new();
    let mut conflicting = HashSet::<String>::new();
    let mut entries = Vec::with_capacity(request.entries.len());
    let mut incoming = Vec::with_capacity(request.entries.len());
    for entry in &request.entries {
        let title = optional_text(&entry.book["title"]).unwrap_or_default();
        let mut errors = Vec::new();
        if title.trim().is_empty() {
            errors.push("Enter a book title.".into());
        }
        let mut author_keys = Vec::new();
        let mut author_names = Vec::new();
        match selections(entry) {
            Err(error) => errors.push(error),
            Ok(choices) => {
                for (position, choice) in choices.into_iter().enumerate() {
                    match choice {
                        AuthorSelection::Existing { id } => {
                            if let Some(name) = context.authors.get(&id) {
                                author_keys.push(format!("id:{id}"));
                                author_names.push(name.clone());
                            } else {
                                errors.push(format!(
                                    "Author #{id} is missing. Select an author again."
                                ));
                            }
                        }
                        AuthorSelection::New { profile, batch_key } => {
                            let key = batch_key.map_or_else(
                                || format!("local:{}:{position}", entry.key),
                                |id| format!("batch:{id}"),
                            );
                            if let Some(previous) = new_profiles.get(&key) {
                                if previous != &profile {
                                    conflicting.insert(key.clone());
                                }
                            } else {
                                new_profiles.insert(key.clone(), profile.clone());
                            }
                            author_keys.push(key);
                            author_names.push(profile.name);
                        }
                    }
                }
            }
        }
        if entry
            .links
            .iter()
            .any(|link| !context.books.contains(&link.target_id))
        {
            errors.push("A confirmed related book is missing. Select it again or leave the suggestion unlinked.".into());
        }
        incoming.push(Identity::new(
            Candidate {
                book_id: None,
                entry_key: Some(entry.key),
                title,
                authors: author_names,
                edition_year: entry.book["publishedYear"].as_i64(),
                language: optional_text(&entry.book["language"]),
                publisher: optional_text(&entry.book["publisher"]),
            },
            entry.book["isbn"].as_str(),
            author_keys,
        ));
        entries.push(EntryReview {
            key: entry.key,
            warnings: Vec::new(),
            errors,
        });
    }

    // Index the catalog once by normalized title and ISBN. Only compare candidates in matching groups.
    let mut by_title = HashMap::<&str, Vec<&Identity>>::new();
    let mut by_isbn = HashMap::<&str, Vec<&Identity>>::new();
    for identity in context.stored.iter().chain(&incoming) {
        by_title.entry(&identity.title).or_default().push(identity);
        if let Some(isbn) = identity.isbn.as_deref() {
            by_isbn.entry(isbn).or_default().push(identity);
        }
    }
    for (identity, entry) in incoming.iter().zip(&mut entries) {
        if identity.authors.iter().any(|key| conflicting.contains(key)) {
            entry.errors.push(
                "A shared new author has conflicting profiles. Choose the identity again.".into(),
            );
        }
        let mut seen = HashSet::new();
        for other in by_title
            .get(identity.title.as_str())
            .into_iter()
            .flatten()
            .chain(
                identity
                    .isbn
                    .as_deref()
                    .and_then(|isbn| by_isbn.get(isbn))
                    .into_iter()
                    .flatten(),
            )
        {
            if other.candidate.entry_key == Some(entry.key)
                || !seen.insert((other.candidate.book_id, other.candidate.entry_key))
            {
                continue;
            }
            if let Some(warning) = identity.warning(other) {
                entry.warnings.push(warning);
            }
        }
    }
    entries
}

#[tauri::command]
pub(crate) async fn review_import(
    instances: State<'_, DbInstances>,
    payload: Value,
) -> Result<Vec<EntryReview>, String> {
    let request = parse_request(payload)?;
    let pool = database_pool(&instances).await?;
    let mut transaction = pool.begin().await.map_err(|error| error.to_string())?;
    let context = ReviewContext::load(&mut transaction)
        .await
        .map_err(|error| error.to_string())?;
    Ok(review(&request, &context))
}

#[tauri::command]
pub(crate) async fn import_receipt(
    instances: State<'_, DbInstances>,
    request_id: String,
) -> Result<Option<BatchResult>, String> {
    let pool = database_pool(&instances).await?;
    let mut transaction = pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(|error| error.to_string())?;
    let receipt: Option<(i64, i64)> =
        sqlx::query_as("SELECT created, skipped FROM import_receipts WHERE id = ?")
            .bind(request_id)
            .fetch_optional(&mut *transaction)
            .await
            .map_err(|error| error.to_string())?;
    transaction
        .commit()
        .await
        .map_err(|error| error.to_string())?;
    Ok(receipt.map(|(created, skipped)| BatchResult::Saved {
        created: created as usize,
        skipped: skipped as usize,
    }))
}

#[tauri::command]
pub(crate) async fn save_import_batch(
    instances: State<'_, DbInstances>,
    request_id: String,
    payload: Value,
) -> Result<BatchResult, String> {
    let pool = database_pool(&instances).await?;
    save(&pool, &request_id, payload).await
}

async fn save(pool: &SqlitePool, request_id: &str, payload: Value) -> Result<BatchResult, String> {
    if request_id.len() != 32 || !request_id.chars().all(|c| c.is_ascii_hexdigit()) {
        return Ok(BatchResult::Rejected {
            message: "Start a new import review.".into(),
        });
    }
    let hash = digest(&payload);
    let request = match parse_request(payload) {
        Ok(request) => request,
        Err(message) => return Ok(BatchResult::Rejected { message }),
    };
    let mut transaction = pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(|error| error.to_string())?;
    let receipt: Option<(String, i64, i64)> =
        sqlx::query_as("SELECT request_hash, created, skipped FROM import_receipts WHERE id = ?")
            .bind(request_id)
            .fetch_optional(&mut *transaction)
            .await
            .map_err(|error| error.to_string())?;
    if let Some((previous, created, skipped)) = receipt {
        if previous != hash {
            return Ok(BatchResult::Rejected {
                message: "This import identifier already belongs to a different request.".into(),
            });
        }
        return Ok(BatchResult::Saved {
            created: created as usize,
            skipped: skipped as usize,
        });
    }

    let context = ReviewContext::load(&mut transaction)
        .await
        .map_err(|error| error.to_string())?;
    let review = review(&request, &context);
    let needs_review = request
        .entries
        .iter()
        .zip(&review)
        .any(|(entry, reviewed)| {
            !reviewed.errors.is_empty()
                || entry.acknowledgements.iter().collect::<HashSet<_>>()
                    != reviewed
                        .warnings
                        .iter()
                        .map(|warning| &warning.token)
                        .collect()
        });
    if needs_review {
        transaction
            .rollback()
            .await
            .map_err(|error| error.to_string())?;
        return Ok(BatchResult::Review { entries: review });
    }

    let created = request.entries.len();
    let skipped = request.skipped;
    let writes = async {
        let mut new_authors = HashMap::<String, i64>::new();
        for entry in request.entries {
            let key = entry.key;
            write_entry(&mut transaction, entry, &mut new_authors)
                .await
                .map_err(|error| format!("Entry {} could not be saved: {error}", key + 1))?;
        }
        sqlx::query(
            "INSERT INTO import_receipts(id, request_hash, created, skipped) VALUES (?, ?, ?, ?)",
        )
        .bind(request_id)
        .bind(hash)
        .bind(created as i64)
        .bind(skipped as i64)
        .execute(&mut *transaction)
        .await
        .map_err(|error| error.to_string())?;
        Ok::<_, String>(())
    }
    .await;
    if let Err(message) = writes {
        transaction
            .rollback()
            .await
            .map_err(|error| error.to_string())?;
        return Ok(BatchResult::Rejected { message });
    }

    transaction
        .commit()
        .await
        .map_err(|error| error.to_string())?;
    Ok(BatchResult::Saved { created, skipped })
}

async fn write_entry(
    connection: &mut SqliteConnection,
    entry: Entry,
    new_authors: &mut HashMap<String, i64>,
) -> Result<(), sqlx::Error> {
    let mut resolved = Vec::new();
    for selection in selections(&entry).map_err(sqlx::Error::Protocol)? {
        let id = match selection {
            AuthorSelection::Existing { id } => id,
            AuthorSelection::New {
                profile,
                batch_key: Some(key),
            } => {
                if let Some(id) = new_authors.get(&key) {
                    *id
                } else {
                    let id = book_authors::create_author(connection, profile).await?;
                    new_authors.insert(key, id);
                    id
                }
            }
            AuthorSelection::New {
                profile,
                batch_key: None,
            } => book_authors::create_author(connection, profile).await?,
        };
        resolved.push(AuthorSelection::Existing { id });
    }
    let (book_id, _, _, _) = insert_book(connection, &entry.book.to_string()).await?;
    book_authors::replace_links(connection, book_id, resolved).await?;
    for (names, kind) in [(entry.genres, "genre"), (entry.tags, "tag")] {
        for name in names {
            attach_in_transaction(connection, book_id, &name, kind).await?;
        }
    }
    for note in entry.notes {
        sqlx::query(INSERT_NOTE)
            .bind(book_id)
            .bind(note.kind)
            .bind(note.content)
            .bind(note.page)
            .execute(&mut *connection)
            .await?;
    }
    for link in entry.links {
        sqlx::query(
            "INSERT INTO book_links (book_id, related_book_id, relation) VALUES (?, ?, ?)
             ON CONFLICT (book_id, related_book_id) DO NOTHING",
        )
        .bind(book_id)
        .bind(link.target_id)
        .bind(link.relation)
        .execute(&mut *connection)
        .await?;
    }
    Ok(())
}

#[cfg(test)]
mod tests;
