use std::path::Path;

use serde::Serialize;
use serde_json::Value;
use sqlx::SqlitePool;
use tauri::{AppHandle, Manager, Runtime, State};
use tauri_plugin_sql::DbInstances;

use crate::covers::{
    CoverChange, CoverError, CoverFiles, CoverStorage, JpegImageProcessor, ProcessedCover,
    prepare_cover,
};

use super::book_authors::{self, AuthorSelection, LinkedAuthor};
use super::cover_write::remove_released_cover;
use super::database_pool;
use super::import_write::{
    ImportDuplicate, ImportedBookDetails, find_duplicates, save_import_details,
};

const INSERT: &str = include_str!("../../../src/infrastructure/sqlite/book-queries/insert.sql");
const UPDATE: &str = include_str!("../../../src/infrastructure/sqlite/book-queries/update.sql");
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BookIdentity {
    id: i64,
    created_at: String,
    updated_at: String,
    cover_path: Option<String>,
    authors: Vec<LinkedAuthor>,
}

#[derive(Serialize)]
#[serde(untagged)]
pub(crate) enum SaveBookResult {
    Saved(BookIdentity),
    Duplicates { duplicates: Vec<ImportDuplicate> },
}

#[tauri::command]
pub(crate) async fn save_book<R: Runtime>(
    app: AppHandle<R>,
    instances: State<'_, DbInstances>,
    storage: State<'_, CoverStorage>,
    id: Option<i64>,
    details: Value,
    cover_change: Option<CoverChange>,
    imported: Option<ImportedBookDetails>,
) -> Result<Option<SaveBookResult>, String> {
    if id.is_some() && imported.is_some() {
        return Err("Import can only create a new book.".into());
    }
    let pool = database_pool(&instances).await?;
    let root = app.path().app_data_dir();
    let change = match cover_change {
        Some(change) => {
            let root = root.as_ref().map_err(|error| error.to_string())?;
            let cover = prepare_cover(storage.0, root.clone(), change).await?;
            Some((storage.0, root.as_path(), cover))
        }
        None => None,
    };
    let incoming = change.as_ref().and_then(|(_, _, cover)| {
        cover
            .as_ref()
            .map(CoverFiles::<JpegImageProcessor>::relative_path)
    });
    let result = save(&pool, id, details, change, imported).await;
    if result.is_err() {
        if let (Ok(root), Some(incoming)) = (&root, incoming) {
            remove_released_cover(&pool, storage.0, root, &incoming).await;
        }
    }
    let Some((book, previous)) = result.map_err(|error| error.to_string())? else {
        return Ok(None);
    };
    if let (Ok(root), Some(previous)) = (root, previous) {
        remove_released_cover(&pool, storage.0, &root, &previous).await;
    }
    Ok(Some(book))
}

type CoverUpdate<'a> = (
    CoverFiles<JpegImageProcessor>,
    &'a Path,
    Option<ProcessedCover>,
);

async fn save(
    pool: &SqlitePool,
    id: Option<i64>,
    details: Value,
    change: Option<CoverUpdate<'_>>,
    imported: Option<ImportedBookDetails>,
) -> Result<Option<(SaveBookResult, Option<String>)>, CoverError> {
    let selections: Option<Vec<AuthorSelection>> = details
        .get("authorSelections")
        .map(|value| serde_json::from_value(value.clone()))
        .transpose()?;
    if selections.is_none()
        && details["authorNames"]
            .as_array()
            .is_some_and(|names| !names.is_empty())
    {
        return Err("Resolve each author before saving.".into());
    }
    let json = details.to_string();
    let mut transaction = pool.begin_with("BEGIN IMMEDIATE").await?;
    book_authors::check_existing(&mut transaction, selections.as_deref().unwrap_or_default())
        .await?;
    if let Some(imported) = &imported {
        // Check and insert under the same writer lock so the duplicate decision stays current.
        let duplicates = find_duplicates(
            &mut transaction,
            details["title"].as_str().unwrap_or_default(),
            details["isbn"].as_str(),
            selections.as_deref().unwrap_or_default(),
        )
        .await?;
        if duplicates
            .iter()
            .any(|candidate| !imported.acknowledged_ids.contains(&candidate.id))
        {
            transaction.rollback().await?;
            return Ok(Some((SaveBookResult::Duplicates { duplicates }, None)));
        }
    }

    let row: Option<(i64, String, String, Option<String>)> = match id {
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

    let Some((id, created_at, updated_at, mut cover_path)) = row else {
        transaction.rollback().await?;
        return Ok(None);
    };

    let authors = if let Some(selections) = selections {
        book_authors::replace_links(&mut transaction, id, selections).await?
    } else {
        book_authors::read_links(&mut transaction, id).await?
    };
    if let Some(imported) = imported {
        save_import_details(&mut transaction, id, imported).await?;
    }
    let mut released = None;
    if let Some((storage, root, cover)) = change {
        let next = cover
            .as_ref()
            .map(CoverFiles::<JpegImageProcessor>::relative_path);
        sqlx::query("UPDATE books SET cover_path = ? WHERE id = ?")
            .bind(&next)
            .bind(id)
            .execute(&mut *transaction)
            .await?;
        if let Some(cover) = cover {
            // The writer lock also protects published files from concurrent cleanup.
            storage.publish(root, &cover)?;
        }
        if cover_path != next {
            released = cover_path;
            cover_path = next;
        }
    }
    transaction.commit().await?;

    Ok(Some((
        SaveBookResult::Saved(BookIdentity {
            id,
            created_at,
            updated_at,
            cover_path,
            authors,
        }),
        released,
    )))
}

#[cfg(test)]
mod tests {
    use super::super::DATABASE_URL;
    use super::{BookIdentity, CoverError, SaveBookResult, save as save_with_cover};
    use serde_json::json;
    use sqlx::SqlitePool;
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};

    async fn save(
        pool: &SqlitePool,
        id: Option<i64>,
        details: serde_json::Value,
    ) -> Result<Option<BookIdentity>, CoverError> {
        Ok(save_with_cover(pool, id, details, None, None)
            .await?
            .and_then(|(result, _)| match result {
                SaveBookResult::Saved(book) => Some(book),
                SaveBookResult::Duplicates { .. } => None,
            }))
    }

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
                .insert("sql".into(), json!({ "preload": [DATABASE_URL] }));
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
        let submit = |id: Value, title: &str, create_author: bool| {
            get_ipc_response(&webview, InvokeRequest {
                cmd: "save_book".into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: url.parse().unwrap(),
                body: InvokeBody::Json(json!({
                    "id": id,
                    "details": { "title": title, "status": "reading", "authorSelections": [if create_author {
                        json!({"kind": "new", "profile": {"name": "Ada"}})
                    } else { json!({"kind": "existing", "id": 1}) }] }
                })),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.into(),
            }).unwrap().deserialize::<Value>().unwrap()
        };

        let ids: Vec<i64> = (1..=10)
            .map(|number| {
                let saved = submit(
                    Value::Null,
                    &format!("[TEST Phase 4] Book {number:02}"),
                    number == 1,
                );
                saved["id"].as_i64().unwrap()
            })
            .collect();
        let id = ids[0];
        assert_eq!(
            submit(json!(id), "[TEST Phase 4] Edited book", false)["id"],
            id
        );

        tauri::async_runtime::block_on(async {
            let state = app.state::<DbInstances>();
            let pools = state.0.read().await;
            let DbPool::Sqlite(pool) = &pools[DATABASE_URL];
            pool.close().await;
        });
        // A mock restart keeps the process alive, so release the file lock
        // after draining the pool just as a real process restart does.
        crate::sqlite::maintenance::release_library_lock(app.handle());
        drop(webview);
        drop(app);

        let app = boot_app();

        tauri::async_runtime::block_on(async {
            let state = app.state::<DbInstances>();
            let pools = state.0.read().await;
            let DbPool::Sqlite(pool) = &pools[DATABASE_URL];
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
            let linked_books: i64 =
                sqlx::query_scalar("SELECT count(*) FROM book_authors WHERE author_id = 1")
                    .fetch_one(pool)
                    .await
                    .unwrap();
            assert_eq!(linked_books, 10);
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
            crate::sqlite::app_migrator().run(&pool).await.unwrap();

            let first = save(
                &pool,
                None,
                json!({ "title": "Original", "status": "reading", "authorSelections": [{"kind": "new", "profile": {"name": "Ada"}}] }),
            )
            .await
            .unwrap()
            .unwrap();
            save(
                &pool,
                None,
                json!({ "title": "Second", "status": "finished", "authorSelections": [{"kind": "existing", "id": 1}, {"kind": "new", "profile": {"name": "Grace"}}] }),
            )
            .await
            .unwrap();
            assert!(
                save(
                    &pool,
                    Some(first.id),
                    json!({ "title": "Invalid edit", "status": "reading", "authorSelections": [{"kind": "existing", "id": 99}] }),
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
                json!({ "title": "Updated", "status": "finished", "authorSelections": [{"kind": "existing", "id": 2}] }),
            )
            .await
            .unwrap()
            .unwrap();
            let author: String = sqlx::query_scalar(
                "SELECT authors.name FROM book_authors JOIN authors ON authors.id = book_authors.author_id WHERE book_id = ?",
            ).bind(first.id).fetch_one(&pool).await.unwrap();
            assert_eq!(author, "Grace");
            let other = save(&pool, None, json!({
                "title": "A different Grace", "status": "reading",
                "authorSelections": [{"kind": "new", "profile": {"name": "Grace", "bornYear": 1970}}]
            })).await.unwrap().unwrap();
            let graces: Vec<(i64, Option<i64>)> = sqlx::query_as(
                "SELECT authors.id, authors.born_year FROM authors JOIN book_authors ON authors.id = author_id
                 WHERE book_id IN (?, ?) ORDER BY authors.id",
            ).bind(first.id).bind(other.id).fetch_all(&pool).await.unwrap();
            assert_eq!(graces, [(2, None), (3, Some(1970))]);
            pool.close().await;
        });
    }

    #[test]
    fn saves_both_years_and_keeps_hidden_metadata_when_editing() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePoolOptions::new()
                .max_connections(1)
                .connect_with(SqliteConnectOptions::new().in_memory(true))
                .await
                .unwrap();
            let mut v003 = crate::sqlite::app_migrator();
            v003.migrations.to_mut().truncate(3);
            v003.run(&pool).await.unwrap();
            sqlx::query(
                "INSERT INTO books(id, title, subtitle, isbn, series_name, series_number, published_year)
                 VALUES (1, 'Legacy book', 'Old subtitle', '9780306406157', 'Archive', 2.5, 0)",
            ).execute(&pool).await.unwrap();
            crate::sqlite::app_migrator().run(&pool).await.unwrap();

            let inserted = save(
                &pool,
                None,
                json!({ "title": "New work", "status": "reading", "publishedYear": 2020,
                    "composedYear": -420, "editionYearConfirmed": true }),
            )
            .await
            .unwrap()
            .unwrap();
            let update = json!({ "title": "Updated", "status": "reading", "publishedYear": 0,
                "composedYear": 1810, "subtitle": null, "isbn": null, "seriesName": null, "seriesNumber": null });
            save(&pool, Some(1), update).await.unwrap().unwrap();
            let legacy: (String, String, String, f64, i64, i64, bool) = sqlx::query_as(
                "SELECT subtitle, isbn, series_name, series_number, published_year, composed_year,
                    edition_year_confirmed FROM books WHERE id = 1",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            assert_eq!(
                legacy,
                (
                    "Old subtitle".into(),
                    "9780306406157".into(),
                    "Archive".into(),
                    2.5,
                    0,
                    1810,
                    false
                )
            );
            let saved: (i64, i64, bool) = sqlx::query_as(
                "SELECT published_year, composed_year, edition_year_confirmed FROM books WHERE id = ?",
            ).bind(inserted.id).fetch_one(&pool).await.unwrap();
            assert_eq!(saved, (2020, -420, true));

            for name in ["publishedYear", "composedYear"] {
                for bad in [json!(0), json!(0.5), json!(-10000), json!("unknown")] {
                    let mut update = json!({ "title": "Invalid", "status": "reading",
                        "publishedYear": 2020, "composedYear": -420, "editionYearConfirmed": true });
                    update[name] = bad;
                    assert!(
                        save(&pool, None, update.clone()).await.is_err(),
                        "{name}: {update}"
                    );
                    assert!(
                        save(&pool, Some(inserted.id), update.clone())
                            .await
                            .is_err(),
                        "{name}: {update}"
                    );
                }
            }
            let saved: (String, i64, i64) = sqlx::query_as(
                "SELECT title, published_year, composed_year FROM books WHERE id = ?",
            )
            .bind(inserted.id)
            .fetch_one(&pool)
            .await
            .unwrap();
            assert_eq!(saved, ("New work".into(), 2020, -420));
        });
    }
}
