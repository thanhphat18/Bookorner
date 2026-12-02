use serde::Serialize;
use sqlx::{SqliteConnection, SqlitePool};
use tauri::State;
use tauri_plugin_sql::{DbInstances, DbPool};

use super::DATABASE_URL;

const LIST: &str = include_str!("../../../src/infrastructure/sqlite/tag-queries/list-by-kind.sql");
const INSERT: &str = include_str!("../../../src/infrastructure/sqlite/tag-queries/insert.sql");
const ATTACH: &str = include_str!("../../../src/infrastructure/sqlite/tag-queries/attach.sql");

#[derive(Serialize)]
pub(crate) struct AttachedTag {
    id: i64,
    name: String,
}

#[tauri::command]
pub(crate) async fn attach_book_tag(
    instances: State<'_, DbInstances>,
    book_id: i64,
    name: String,
    kind: String,
) -> Result<AttachedTag, String> {
    let name = name.trim();
    if name.is_empty() || !matches!(kind.as_str(), "genre" | "tag") {
        return Err("Enter a name and choose a valid tag kind.".into());
    }
    let pools = instances.0.read().await;
    let Some(DbPool::Sqlite(pool)) = pools.get(DATABASE_URL) else {
        return Err("Bookorner's database is unavailable.".into());
    };
    attach(pool, book_id, name, &kind)
        .await
        .map_err(|error| error.to_string())
}

async fn attach(
    pool: &SqlitePool,
    book_id: i64,
    name: &str,
    kind: &str,
) -> Result<AttachedTag, sqlx::Error> {
    // Take the write lock before searching so concurrent saves reuse the same tag.
    let mut transaction = pool.begin_with("BEGIN IMMEDIATE").await?;
    let tag = attach_in_transaction(&mut transaction, book_id, name, kind).await?;
    transaction.commit().await?;
    Ok(tag)
}

pub(super) async fn attach_in_transaction(
    connection: &mut SqliteConnection,
    book_id: i64,
    name: &str,
    kind: &str,
) -> Result<AttachedTag, sqlx::Error> {
    let folded = name.to_lowercase();
    let existing = sqlx::query_as::<_, (i64, String)>(LIST)
        .bind(kind)
        .fetch_all(&mut *connection)
        .await?
        .into_iter()
        .find(|(_, candidate)| candidate.to_lowercase() == folded);
    let (id, name) = match existing {
        Some(tag) => tag,
        None => {
            let inserted = sqlx::query(INSERT)
                .bind(name)
                .bind(kind)
                .execute(&mut *connection)
                .await?;
            (inserted.last_insert_rowid(), name.into())
        }
    };
    sqlx::query(ATTACH)
        .bind(book_id)
        .bind(id)
        .execute(&mut *connection)
        .await?;
    Ok(AttachedTag { id, name })
}

#[cfg(test)]
mod tests {
    use super::attach;
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};

    #[test]
    fn reuses_tags_and_rolls_back_failed_attachments() {
        tauri::async_runtime::block_on(async {
            let directory = tempfile::tempdir().unwrap();
            let pool = SqlitePoolOptions::new()
                .connect_with(
                    SqliteConnectOptions::new()
                        .filename(directory.path().join("tags.db"))
                        .create_if_missing(true)
                        .foreign_keys(true),
                )
                .await
                .unwrap();
            sqlx::raw_sql(include_str!(
                "../../../src/infrastructure/sqlite/migrations/001_initial_schema.sql"
            ))
            .execute(&pool)
            .await
            .unwrap();
            sqlx::query("INSERT INTO books (id, title) VALUES (1, 'One'), (2, 'Two')")
                .execute(&pool)
                .await
                .unwrap();

            let original = attach(&pool, 1, "Éthique", "tag").await.unwrap();
            let reused = attach(&pool, 2, "éthique", "tag").await.unwrap();
            assert_eq!(original.id, reused.id);
            assert_eq!(reused.name, "Éthique");
            assert_eq!(
                attach(&pool, 1, "ÉTHIQUE", "tag").await.unwrap().id,
                original.id
            );
            assert_ne!(
                attach(&pool, 1, "éthique", "genre").await.unwrap().id,
                original.id
            );
            assert!(attach(&pool, 999, "Orphan", "tag").await.is_err());

            let counts: (i64, i64) = sqlx::query_as(
                "SELECT (SELECT count(*) FROM tags), (SELECT count(*) FROM book_tags)",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            assert_eq!(counts, (2, 3));
            pool.close().await;
        });
    }
}
