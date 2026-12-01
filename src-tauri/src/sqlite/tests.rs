use sqlx::{
    ConnectOptions, Connection, SqliteConnection,
    sqlite::{SqliteConnectOptions, SqliteJournalMode},
};
use tauri::{
    Manager, async_runtime,
    test::{mock_builder, mock_context, noop_assets},
};
use tauri_plugin_sql::{DbInstances, DbPool};

use super::{DATABASE_URL, register};

#[test]
fn sqlite_settings_apply_to_each_connection_and_survive_reopening() {
    let directory = tempfile::tempdir().unwrap();
    let file = directory.path().join("bookorner.db");

    // Start with a rollback-journal database to exercise the switch to WAL.
    async_runtime::block_on(async {
        let connection = SqliteConnectOptions::new()
            .filename(&file)
            .create_if_missing(true)
            .journal_mode(SqliteJournalMode::Delete)
            .connect()
            .await
            .unwrap();
        connection.close().await.unwrap();
    });

    let mut context = mock_context(noop_assets());
    let config = context.config_mut();
    config.app.app_directories_override = Some(tauri::utils::config::AppDirectoriesOverride::Root(
        directory.path().to_path_buf(),
    ));
    config.plugins.0.insert(
        "sql".to_owned(),
        serde_json::json!({ "preload": [DATABASE_URL] }),
    );
    let app = register(mock_builder()).build(context).unwrap();

    async_runtime::block_on(async {
        let instances = app.state::<DbInstances>();
        let pools = instances.0.read().await;
        let DbPool::Sqlite(pool) = &pools[DATABASE_URL];

        // Holding both leases forces a second physical connection.
        let mut first = pool.acquire().await.unwrap();
        let mut second = pool.acquire().await.unwrap();
        for connection in [&mut first, &mut second] {
            assert_settings(connection).await;
            assert_invalid_reference_rejected(connection).await;
        }

        assert_cascades(&mut first, &mut second).await;

        // With the second lease still held, closing the first forces a replacement.
        first.close().await.unwrap();
        let mut replacement = pool.acquire().await.unwrap();
        assert_settings(&mut replacement).await;
        assert_invalid_reference_rejected(&mut replacement).await;
        drop(replacement);
        drop(second);
        pool.close().await;

        // Open the same file without a journal override to verify WAL persisted.
        let mut reopened = SqliteConnectOptions::new()
            .filename(&file)
            .foreign_keys(true)
            .connect()
            .await
            .unwrap();
        assert_settings(&mut reopened).await;
        assert_invalid_reference_rejected(&mut reopened).await;
        reopened.close().await.unwrap();
    });
}

async fn assert_settings(connection: &mut SqliteConnection) {
    let mode: String = sqlx::query_scalar("PRAGMA journal_mode")
        .fetch_one(&mut *connection)
        .await
        .unwrap();
    let foreign_keys: i64 = sqlx::query_scalar("PRAGMA foreign_keys")
        .fetch_one(connection)
        .await
        .unwrap();
    assert_eq!(mode, "wal");
    assert_eq!(foreign_keys, 1);
}

async fn assert_invalid_reference_rejected(connection: &mut SqliteConnection) {
    let error = sqlx::query("INSERT INTO notes (book_id, content) VALUES (999, 'Invalid')")
        .execute(connection)
        .await
        .unwrap_err();
    assert!(
        error
            .as_database_error()
            .unwrap()
            .is_foreign_key_violation()
    );
}

async fn assert_cascades(writer: &mut SqliteConnection, deleter: &mut SqliteConnection) {
    sqlx::raw_sql(
        "INSERT INTO books (id, title) VALUES (1, 'Parent'), (2, 'Related');
         INSERT INTO authors (id, name) VALUES (1, 'Author');
         INSERT INTO tags (id, name) VALUES (1, 'Tag');
         INSERT INTO book_authors (book_id, author_id) VALUES (1, 1);
         INSERT INTO book_tags (book_id, tag_id) VALUES (1, 1);
         INSERT INTO notes (book_id, content) VALUES (1, 'Note');
         INSERT INTO book_links (book_id, related_book_id) VALUES (1, 2), (2, 1);",
    )
    .execute(&mut *writer)
    .await
    .unwrap();

    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT rowid FROM book_search WHERE book_search MATCH ?")
            .bind("note")
            .fetch_one(&mut *deleter)
            .await
            .unwrap(),
        1
    );

    let deleted = sqlx::query("DELETE FROM books WHERE id = 1")
        .execute(deleter)
        .await
        .unwrap();
    assert_eq!(deleted.rows_affected(), 1);

    let counts: (i64, i64, i64, i64, i64, i64, i64) = sqlx::query_as(
        "SELECT
            (SELECT count(*) FROM book_authors),
            (SELECT count(*) FROM book_tags),
            (SELECT count(*) FROM notes),
            (SELECT count(*) FROM book_links),
            (SELECT count(*) FROM books WHERE id = 2),
            (SELECT count(*) FROM authors WHERE id = 1),
            (SELECT count(*) FROM tags WHERE id = 1)",
    )
    .fetch_one(&mut *writer)
    .await
    .unwrap();
    assert_eq!(counts, (0, 0, 0, 0, 1, 1, 1));
    assert!(
        sqlx::query_scalar::<_, i64>("SELECT rowid FROM book_search WHERE book_search MATCH ?")
            .bind("note")
            .fetch_optional(&mut *writer)
            .await
            .unwrap()
            .is_none()
    );
}
