use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use sqlx::SqliteConnection;
use unicode_normalization::UnicodeNormalization;

use super::tag_write::attach_in_transaction;

const DUPLICATE_CANDIDATES: &str =
    include_str!("../../../src/infrastructure/sqlite/import-queries/duplicate-candidates.sql");
const LIST_AUTHORS: &str =
    include_str!("../../../src/infrastructure/sqlite/import-queries/list-authors.sql");
const INSERT_AUTHOR: &str =
    include_str!("../../../src/infrastructure/sqlite/import-queries/insert-author.sql");
const ATTACH_AUTHOR: &str =
    include_str!("../../../src/infrastructure/sqlite/import-queries/attach-author.sql");
const INSERT_NOTE: &str =
    include_str!("../../../src/infrastructure/sqlite/import-queries/insert-note.sql");

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ImportedBookDetails {
    authors: Vec<ImportedAuthor>,
    genres: Vec<String>,
    tags: Vec<String>,
    notes: Vec<ImportedNote>,
    #[serde(default)]
    pub(super) acknowledged_ids: Vec<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportedAuthor {
    name: String,
    bio: Option<String>,
    nationality: Option<String>,
    born_year: Option<i64>,
    died_year: Option<i64>,
}

#[derive(Deserialize)]
struct ImportedNote {
    kind: String,
    content: String,
    page: Option<i64>,
}

#[derive(Serialize)]
pub(crate) struct ImportDuplicate {
    pub(super) id: i64,
    title: String,
    authors: Vec<String>,
    reason: &'static str,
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
            .map(|(index, b)| u32::from(b - b'0') * if index % 2 == 0 { 1 } else { 3 })
            .sum();
        return format!("{prefix}{}", (10 - sum % 10) % 10);
    }
    clean
}

pub(super) async fn find_duplicates(
    connection: &mut SqliteConnection,
    title: &str,
    isbn: Option<&str>,
    names: &[&str],
) -> Result<Vec<ImportDuplicate>, sqlx::Error> {
    let input_title = normalized(title);
    let input_isbn = isbn.map(canonical_isbn).filter(|isbn| !isbn.is_empty());
    let input_authors: HashSet<_> = names.iter().map(|name| normalized(name)).collect();
    let rows: Vec<(i64, String, Option<String>, Option<String>)> =
        sqlx::query_as(DUPLICATE_CANDIDATES)
            .fetch_all(connection)
            .await?;
    let mut matches = Vec::new();
    for rows in rows.chunk_by(|left, right| left.0 == right.0) {
        let (id, title, isbn, _) = &rows[0];
        let authors: Vec<_> = rows
            .iter()
            .filter_map(|(_, _, _, name)| name.as_ref())
            .collect();
        let reason = if input_isbn.is_some() && input_isbn == isbn.as_deref().map(canonical_isbn) {
            "ISBN"
        } else if input_title == normalized(title)
            && authors
                .iter()
                .any(|name| input_authors.contains(&normalized(name)))
        {
            "title and author"
        } else {
            continue;
        };
        matches.push(ImportDuplicate {
            id: *id,
            title: title.clone(),
            authors: authors.into_iter().cloned().collect(),
            reason,
        });
    }
    Ok(matches)
}

pub(super) async fn save_import_details(
    connection: &mut SqliteConnection,
    book_id: i64,
    names: &[&str],
    imported: ImportedBookDetails,
) -> Result<(), sqlx::Error> {
    if !names.is_empty() {
        let mut existing: Vec<(i64, String)> = sqlx::query_as(LIST_AUTHORS)
            .fetch_all(&mut *connection)
            .await?;
        for name in names {
            let folded = normalized(name);
            let author = existing
                .iter()
                .find(|(_, candidate)| candidate.as_str() == *name)
                .or_else(|| {
                    existing
                        .iter()
                        .find(|(_, candidate)| normalized(candidate) == folded)
                });
            let author_id = if let Some((id, _)) = author {
                *id
            } else {
                let profile = imported
                    .authors
                    .iter()
                    .find(|profile| profile.name == *name);
                let id = sqlx::query_scalar(INSERT_AUTHOR)
                    .bind(*name)
                    .bind(profile.and_then(|author| author.bio.as_deref()))
                    .bind(profile.and_then(|author| author.nationality.as_deref()))
                    .bind(profile.and_then(|author| author.born_year))
                    .bind(profile.and_then(|author| author.died_year))
                    .fetch_one(&mut *connection)
                    .await?;
                existing.push((id, (*name).to_owned()));
                id
            };
            sqlx::query(ATTACH_AUTHOR)
                .bind(book_id)
                .bind(author_id)
                .execute(&mut *connection)
                .await?;
        }
    }

    for (names, kind) in [(&imported.genres, "genre"), (&imported.tags, "tag")] {
        for name in names {
            attach_in_transaction(connection, book_id, name, kind).await?;
        }
    }

    for note in imported.notes {
        sqlx::query(INSERT_NOTE)
            .bind(book_id)
            .bind(note.kind)
            .bind(note.content)
            .bind(note.page)
            .execute(&mut *connection)
            .await?;
    }
    Ok(())
}

#[cfg(test)]
mod tests;
