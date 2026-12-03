use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{SqliteConnection, SqlitePool};
use tauri::State;
use tauri_plugin_sql::DbInstances;

use super::database_pool;

const PROFILE: &str = include_str!("../../../src/infrastructure/sqlite/author-queries/profile.sql");
const MERGE_PROFILE: &str =
    include_str!("../../../src/infrastructure/sqlite/author-queries/merge-profile.sql");
const MERGE_ASSOCIATIONS: &str =
    include_str!("../../../src/infrastructure/sqlite/author-queries/merge-associations.sql");

#[derive(Deserialize)]
pub(crate) struct Revision {
    id: i64,
    revision: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Choices {
    name: Choice,
    bio: Choice,
    nationality: Choice,
    born_year: Choice,
    died_year: Choice,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum Choice {
    Source,
    Target,
}

impl Choice {
    fn select<T>(&self, source: T, target: T) -> T {
        match self {
            Self::Source => source,
            Self::Target => target,
        }
    }
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum AuthorChange {
    Merge {
        source: Revision,
        target: Revision,
        choices: Choices,
    },
    Delete {
        source: Revision,
        target: Option<Revision>,
    },
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum AuthorChangeResult {
    Saved,
    Stale,
    InvalidDates,
}

#[derive(sqlx::FromRow)]
struct Profile {
    name: String,
    bio: Option<String>,
    nationality: Option<String>,
    born_year: Option<i64>,
    died_year: Option<i64>,
    books_json: String,
}

async fn profile(
    connection: &mut SqliteConnection,
    id: i64,
) -> Result<Option<Profile>, sqlx::Error> {
    sqlx::query_as(PROFILE)
        .bind(id)
        .fetch_optional(connection)
        .await
}

impl Profile {
    fn matches(&self, expected: &Revision) -> bool {
        let books: Value =
            serde_json::from_str(&self.books_json).expect("SQLite generated valid JSON");
        let snapshot = json!([
            self.name,
            self.bio,
            self.nationality,
            self.born_year,
            self.died_year,
            books
        ]);
        serde_json::from_str::<Value>(&expected.revision).is_ok_and(|value| value == snapshot)
    }
}

#[tauri::command]
pub(crate) async fn change_author(
    instances: State<'_, DbInstances>,
    change: AuthorChange,
) -> Result<AuthorChangeResult, String> {
    let pool = database_pool(&instances).await?;
    apply(&pool, change)
        .await
        .map_err(|error| error.to_string())
}

async fn apply(pool: &SqlitePool, change: AuthorChange) -> Result<AuthorChangeResult, sqlx::Error> {
    let (source, target, choices) = match change {
        AuthorChange::Merge {
            source,
            target,
            choices,
        } => (source, Some(target), Some(choices)),
        AuthorChange::Delete { source, target } => (source, target, None),
    };
    if target.as_ref().is_some_and(|target| target.id == source.id) {
        return Ok(AuthorChangeResult::Stale);
    }

    let mut transaction = pool.begin_with("BEGIN IMMEDIATE").await?;
    let Some(before) = profile(&mut transaction, source.id)
        .await?
        .filter(|p| p.matches(&source))
    else {
        return Ok(AuthorChangeResult::Stale);
    };

    if let Some(target) = target {
        let Some(kept) = profile(&mut transaction, target.id)
            .await?
            .filter(|p| p.matches(&target))
        else {
            return Ok(AuthorChangeResult::Stale);
        };
        if let Some(choices) = choices {
            let born = choices.born_year.select(before.born_year, kept.born_year);
            let died = choices.died_year.select(before.died_year, kept.died_year);
            if matches!((born, died), (Some(born), Some(died)) if born > died) {
                return Ok(AuthorChangeResult::InvalidDates);
            }
            sqlx::query(MERGE_PROFILE)
                .bind(target.id)
                .bind(choices.name.select(before.name, kept.name))
                .bind(choices.bio.select(before.bio, kept.bio))
                .bind(
                    choices
                        .nationality
                        .select(before.nationality, kept.nationality),
                )
                .bind(born)
                .bind(died)
                .execute(&mut *transaction)
                .await?;
        }
        sqlx::query(MERGE_ASSOCIATIONS)
            .bind(target.id)
            .bind(source.id)
            .execute(&mut *transaction)
            .await?;
    }

    sqlx::query("DELETE FROM book_authors WHERE author_id = ?")
        .bind(source.id)
        .execute(&mut *transaction)
        .await?;
    sqlx::query("DELETE FROM authors WHERE id = ?")
        .bind(source.id)
        .execute(&mut *transaction)
        .await?;
    transaction.commit().await?;
    Ok(AuthorChangeResult::Saved)
}

#[cfg(test)]
mod tests;
