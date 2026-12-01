use super::{MergeAuthorResult, merge};
use crate::sqlite::{DATABASE_URL, database_pool, register};
use tauri::{
    Manager, async_runtime,
    test::{mock_builder, mock_context, noop_assets},
    utils::config::AppDirectoriesOverride,
};
use tauri_plugin_sql::DbInstances;

#[test]
fn merges_shared_books_without_losing_metadata_and_keeps_search_consistent() {
    let directory = tempfile::tempdir().unwrap();
    let mut context = mock_context(noop_assets());
    let config = context.config_mut();
    config.app.app_directories_override =
        Some(AppDirectoriesOverride::Root(directory.path().into()));
    config.plugins.0.insert(
        "sql".into(),
        serde_json::json!({ "preload": [DATABASE_URL] }),
    );
    let app = register(mock_builder()).build(context).unwrap();

    async_runtime::block_on(async {
        let pool = database_pool(&app.state::<DbInstances>()).await.unwrap();
        sqlx::raw_sql(
            "INSERT INTO books(id, title) VALUES (1, 'One'), (2, 'Two'), (3, 'Unrelated');
             INSERT INTO authors(id, name, bio, nationality, born_year, died_year) VALUES
               (1, 'Old Alias', 'Biography', NULL, 1900, NULL),
               (2, 'Canonical', NULL, 'British', NULL, 1980),
               (3, 'Different Author', 'Conflicting biography', NULL, NULL, NULL);
             INSERT INTO book_authors VALUES (1, 1), (1, 2), (2, 1), (2, 3), (3, 3);",
        )
        .execute(&pool)
        .await
        .unwrap();

        assert_eq!(
            merge(&pool, 99, 2).await.unwrap(),
            MergeAuthorResult::Missing
        );
        assert_eq!(
            merge(&pool, 1, 99).await.unwrap(),
            MergeAuthorResult::Missing
        );
        assert_eq!(
            merge(&pool, 1, 3).await.unwrap(),
            MergeAuthorResult::Conflict
        );
        let original: i64 =
            sqlx::query_scalar("SELECT count(*) FROM book_authors WHERE author_id = 1")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(original, 2);

        assert_eq!(merge(&pool, 1, 2).await.unwrap(), MergeAuthorResult::Merged);
        let authors: Vec<(i64, i64)> = sqlx::query_as(
            "SELECT book_id, author_id FROM book_authors ORDER BY book_id, author_id",
        )
        .fetch_all(&pool)
        .await
        .unwrap();
        assert_eq!(authors, vec![(1, 2), (2, 2), (2, 3), (3, 3)]);
        let profile: (String, String, String, i64, i64) = sqlx::query_as(
            "SELECT name, bio, nationality, born_year, died_year FROM authors WHERE id = 2",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(
            profile,
            (
                "Canonical".into(),
                "Biography".into(),
                "British".into(),
                1900,
                1980
            )
        );
        let search_hits: Vec<i64> = sqlx::query_scalar(
            "SELECT rowid FROM book_search WHERE book_search MATCH 'canonical' ORDER BY rowid",
        )
        .fetch_all(&pool)
        .await
        .unwrap();
        assert_eq!(search_hits, vec![1, 2]);
        let alias_hits: i64 =
            sqlx::query_scalar("SELECT count(*) FROM book_search WHERE book_search MATCH 'alias'")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(alias_hits, 0);
        let remaining: i64 = sqlx::query_scalar("SELECT count(*) FROM authors")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(remaining, 2);
        pool.close().await;
    });
}
