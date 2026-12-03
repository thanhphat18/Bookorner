use serde::{Deserialize, Serialize};
use sqlx::SqliteConnection;

const INSERT_AUTHOR: &str =
    include_str!("../../../src/infrastructure/sqlite/book-queries/insert-author.sql");
const ATTACH_AUTHOR: &str =
    include_str!("../../../src/infrastructure/sqlite/book-queries/attach-author.sql");
const DELETE_LINKS: &str =
    include_str!("../../../src/infrastructure/sqlite/book-queries/delete-author-links.sql");

#[derive(Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(super) enum AuthorSelection {
    Existing {
        id: i64,
    },
    New {
        profile: AuthorDetails,
        #[serde(rename = "batchKey")]
        batch_key: Option<String>,
    },
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AuthorDetails {
    pub(super) name: String,
    bio: Option<String>,
    nationality: Option<String>,
    born_year: Option<i64>,
    died_year: Option<i64>,
}

#[derive(Serialize)]
pub(super) struct LinkedAuthor {
    id: i64,
    name: String,
}

pub(super) async fn check_existing(
    connection: &mut SqliteConnection,
    selections: &[AuthorSelection],
) -> Result<(), sqlx::Error> {
    for selection in selections {
        if let AuthorSelection::Existing { id } = selection {
            let exists: bool =
                sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM authors WHERE id = ?)")
                    .bind(id)
                    .fetch_one(&mut *connection)
                    .await?;
            if !exists {
                return Err(sqlx::Error::Protocol(
                    "A selected author no longer exists. Reopen this book and select the author again.".into(),
                ));
            }
        }
    }
    Ok(())
}

pub(super) async fn replace_links(
    connection: &mut SqliteConnection,
    book_id: i64,
    selections: Vec<AuthorSelection>,
) -> Result<Vec<LinkedAuthor>, sqlx::Error> {
    sqlx::query(DELETE_LINKS)
        .bind(book_id)
        .execute(&mut *connection)
        .await?;
    for selection in selections {
        let id = match selection {
            AuthorSelection::Existing { id } => id,
            AuthorSelection::New {
                profile,
                batch_key: None,
            } => create_author(connection, profile).await?,
            AuthorSelection::New {
                batch_key: Some(_), ..
            } => {
                return Err(sqlx::Error::Protocol(
                    "Resolve batch authors before attaching them.".into(),
                ));
            }
        };
        sqlx::query(ATTACH_AUTHOR)
            .bind(book_id)
            .bind(id)
            .execute(&mut *connection)
            .await?;
    }
    read_links(connection, book_id).await
}

pub(super) async fn read_links(
    connection: &mut SqliteConnection,
    book_id: i64,
) -> Result<Vec<LinkedAuthor>, sqlx::Error> {
    let rows: Vec<(i64, String)> = sqlx::query_as(
        "SELECT authors.id, authors.name FROM book_authors JOIN authors ON authors.id = author_id
         WHERE book_id = ? ORDER BY authors.name COLLATE NOCASE, authors.id",
    )
    .bind(book_id)
    .fetch_all(connection)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(id, name)| LinkedAuthor { id, name })
        .collect())
}

pub(super) async fn create_author(
    connection: &mut SqliteConnection,
    profile: AuthorDetails,
) -> Result<i64, sqlx::Error> {
    if profile.name.trim().is_empty()
        || [profile.born_year, profile.died_year]
            .into_iter()
            .flatten()
            .any(|year| year == 0 || !(-9999..=9999).contains(&year))
        || matches!((profile.born_year, profile.died_year), (Some(born), Some(died)) if born > died)
    {
        return Err(sqlx::Error::Protocol(
            "Check the new author's name and life dates.".into(),
        ));
    }
    sqlx::query_scalar(INSERT_AUTHOR)
        .bind(profile.name.trim())
        .bind(profile.bio)
        .bind(profile.nationality)
        .bind(profile.born_year)
        .bind(profile.died_year)
        .fetch_one(&mut *connection)
        .await
}
