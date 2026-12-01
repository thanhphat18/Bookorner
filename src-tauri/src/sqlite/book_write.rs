use serde::Serialize;
use serde_json::Value;
use sqlx::SqlitePool;
use tauri::State;
use tauri_plugin_sql::{DbInstances, DbPool};

use super::DATABASE_URL;

const INSERT: &str = include_str!("../../../src/infrastructure/sqlite/book-queries/insert.sql");
const UPDATE: &str = include_str!("../../../src/infrastructure/sqlite/book-queries/update.sql");
const INSERT_AUTHORS: &str =
    include_str!("../../../src/infrastructure/sqlite/book-queries/insert-authors.sql");
const DELETE_LINKS: &str =
    include_str!("../../../src/infrastructure/sqlite/book-queries/delete-author-links.sql");
const INSERT_LINKS: &str =
    include_str!("../../../src/infrastructure/sqlite/book-queries/insert-author-links.sql");

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BookIdentity {
    id: i64,
    created_at: String,
    updated_at: String,
}

#[tauri::command]
pub(crate) async fn save_book(
    instances: State<'_, DbInstances>,
    id: Option<i64>,
    details: Value,
) -> Result<Option<BookIdentity>, String> {
    let pools = instances.0.read().await;
    let Some(DbPool::Sqlite(pool)) = pools.get(DATABASE_URL) else {
        return Err("Bookorner's database is unavailable.".into());
    };
    save(pool, id, details)
        .await
        .map_err(|error| error.to_string())
}

async fn save(
    pool: &SqlitePool,
    id: Option<i64>,
    details: Value,
) -> Result<Option<BookIdentity>, sqlx::Error> {
    let json = details.to_string();
    let mut transaction = pool.begin().await?;
    let row: Option<(i64, String, String)> = match id {
        Some(id) => {
            sqlx::query_as(UPDATE)
                .bind(&json)
                .bind(id)
                .fetch_optional(&mut *transaction)
                .await?
        }
        None => Some(
            sqlx::query_as(INSERT)
                .bind(&json)
                .fetch_one(&mut *transaction)
                .await?,
        ),
    };

    let Some((id, created_at, updated_at)) = row else {
        transaction.rollback().await?;
        return Ok(None);
    };

    sqlx::query(INSERT_AUTHORS)
        .bind(&json)
        .execute(&mut *transaction)
        .await?;
    sqlx::query(DELETE_LINKS)
        .bind(id)
        .execute(&mut *transaction)
        .await?;
    sqlx::query(INSERT_LINKS)
        .bind(&json)
        .bind(id)
        .execute(&mut *transaction)
        .await?;
    transaction.commit().await?;

    Ok(Some(BookIdentity {
        id,
        created_at,
        updated_at,
    }))
}

#[cfg(test)]
mod tests {
    use super::save;
    use serde_json::json;
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};

    #[test]
    fn native_save_command_persists_ten_books_across_app_restarts() {
        use serde_json::Value;
        use tauri::{
            Manager, WebviewWindowBuilder,
            ipc::{CallbackFn, InvokeBody},
            test::{INVOKE_KEY, get_ipc_response, mock_builder, mock_context, noop_assets},
            utils::config::AppDirectoriesOverride,
            webview::InvokeRequest,
        };
        use tauri_plugin_sql::{DbInstances, DbPool};

        let directory = tempfile::tempdir().unwrap();
        let boot_app = || {
            let mut context = mock_context(noop_assets());
            let config = context.config_mut();
            config.app.app_directories_override =
                Some(AppDirectoriesOverride::Root(directory.path().to_path_buf()));
            config
                .plugins
                .0
                .insert("sql".into(), json!({ "preload": [super::DATABASE_URL] }));
            crate::register_app(mock_builder()).build(context).unwrap()
        };
        let app = boot_app();
        let webview = WebviewWindowBuilder::new(&app, "main", Default::default())
            .build()
            .unwrap();
        let url = if cfg!(any(windows, target_os = "android")) {
            "http://tauri.localhost"
        } else {
            "tauri://localhost"
        };
        let submit =
            |id: Value, title: &str| {
                get_ipc_response(&webview, InvokeRequest {
                cmd: "save_book".into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: url.parse().unwrap(),
                body: InvokeBody::Json(json!({
                    "id": id,
                    "details": { "title": title, "status": "reading", "authorNames": ["Ada"] }
                })),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.into(),
            }).unwrap().deserialize::<Value>().unwrap()
            };

        let ids: Vec<i64> = (1..=10)
            .map(|number| {
                let saved = submit(Value::Null, &format!("[TEST Phase 4] Book {number:02}"));
                saved["id"].as_i64().unwrap()
            })
            .collect();
        let id = ids[0];
        assert_eq!(submit(json!(id), "[TEST Phase 4] Edited book")["id"], id);

        tauri::async_runtime::block_on(async {
            let state = app.state::<DbInstances>();
            let pools = state.0.read().await;
            let DbPool::Sqlite(pool) = &pools[super::DATABASE_URL];
            pool.close().await;
        });
        drop(webview);
        drop(app);

        let app = boot_app();

        tauri::async_runtime::block_on(async {
            let state = app.state::<DbInstances>();
            let pools = state.0.read().await;
            let DbPool::Sqlite(pool) = &pools[super::DATABASE_URL];
            let saved: (String, String) = sqlx::query_as(
                "SELECT books.title, authors.name FROM books JOIN book_authors ON book_authors.book_id = books.id JOIN authors ON authors.id = book_authors.author_id WHERE books.id = ?",
            ).bind(id).fetch_one(pool).await.unwrap();
            assert_eq!(saved, ("[TEST Phase 4] Edited book".into(), "Ada".into()));
            let stored_ids: Vec<i64> = sqlx::query_scalar("SELECT id FROM books ORDER BY id")
                .fetch_all(pool)
                .await
                .unwrap();
            assert_eq!(stored_ids, ids);
            let total_authors: i64 = sqlx::query_scalar("SELECT count(*) FROM authors")
                .fetch_one(pool)
                .await
                .unwrap();
            assert_eq!(total_authors, 1);
            pool.close().await;
        });
    }

    #[test]
    fn writes_book_and_author_links_together_and_rolls_back_failed_edits() {
        tauri::async_runtime::block_on(async {
            let directory = tempfile::tempdir().unwrap();
            let pool = SqlitePoolOptions::new()
                .connect_with(
                    SqliteConnectOptions::new()
                        .filename(directory.path().join("books.db"))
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

            let first = save(
                &pool,
                None,
                json!({ "title": "Original", "status": "reading", "authorNames": ["Ada"] }),
            )
            .await
            .unwrap()
            .unwrap();
            save(
                &pool,
                None,
                json!({ "title": "Second", "status": "finished", "authorNames": ["Ada", "Grace"] }),
            )
            .await
            .unwrap();
            assert!(
                save(
                    &pool,
                    Some(first.id),
                    json!({ "title": "Invalid edit", "status": "reading", "authorNames": [null] }),
                )
                .await
                .is_err()
            );

            let title: String = sqlx::query_scalar("SELECT title FROM books WHERE id = ?")
                .bind(first.id)
                .fetch_one(&pool)
                .await
                .unwrap();
            assert_eq!(title, "Original");
            let counts: (i64, i64) = sqlx::query_as(
                "SELECT (SELECT count(*) FROM authors), (SELECT count(*) FROM book_authors)",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            assert_eq!(counts, (2, 3));

            save(
                &pool,
                Some(first.id),
                json!({ "title": "Updated", "status": "finished", "authorNames": ["Grace"] }),
            )
            .await
            .unwrap()
            .unwrap();
            let author: String = sqlx::query_scalar(
                "SELECT authors.name FROM book_authors JOIN authors ON authors.id = book_authors.author_id WHERE book_id = ?",
            ).bind(first.id).fetch_one(&pool).await.unwrap();
            assert_eq!(author, "Grace");
            pool.close().await;
        });
    }
}
