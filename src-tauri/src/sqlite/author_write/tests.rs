use super::{AuthorChange, AuthorChangeResult, Revision, apply, profile};
use crate::sqlite::app_migrator;
use serde_json::{Value, json};
use sqlx::{SqlitePool, sqlite::SqlitePoolOptions};
use tauri::async_runtime;

async fn author(pool: &SqlitePool, id: i64) -> Value {
    let p = profile(&mut pool.acquire().await.unwrap(), id)
        .await
        .unwrap()
        .unwrap();
    let books: Value = serde_json::from_str(&p.books_json).unwrap();
    json!({
        "id": id,
        "revision": json!([p.name, p.bio, p.nationality, p.born_year, p.died_year, books]).to_string(),
    })
}

fn command(payload: Value) -> AuthorChange {
    serde_json::from_value(payload).unwrap()
}

async fn links(pool: &SqlitePool) -> Vec<(i64, i64)> {
    sqlx::query_as("SELECT book_id, author_id FROM book_authors ORDER BY book_id, author_id")
        .fetch_all(pool)
        .await
        .unwrap()
}

async fn fixture() -> SqlitePool {
    let fixtures = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    app_migrator().run(&fixtures).await.unwrap();
    sqlx::raw_sql(
        "INSERT INTO books(id, title, cover_path) VALUES (1, 'One', 'managed/cover.jpg'), (2, 'Two', NULL), (3, 'Three', NULL), (4, 'Four', NULL);
         INSERT INTO authors(id, name, bio, nationality, born_year, died_year) VALUES
           (1, 'Old Alias', 'Source biography', 'Irish', 1900, NULL),
           (2, 'Canonical', 'Target biography', 'British', NULL, 1980),
           (3, 'Same Name', NULL, NULL, 1940, NULL),
           (4, 'Same Name', NULL, NULL, 1960, NULL),
           (5, 'Unused', NULL, NULL, NULL, NULL);
         INSERT INTO book_authors VALUES (1, 1), (2, 1), (3, 1), (3, 2), (4, 2), (3, 3), (4, 4);
         INSERT INTO notes VALUES (1, 1, 'quote', 'Test quote', 15, '2026-12-03');
         INSERT INTO book_links VALUES (1, 4, 'same subject');
         INSERT INTO reading_positions VALUES (1, 84, NULL);
         INSERT INTO reading_sessions VALUES ('session', 1, '2026-12-02', '2026-12-03', 900, 75, 84);
         INSERT INTO reading_session_days VALUES ('session', '2026-12-03', 900);
         INSERT INTO reading_timer VALUES (1, 1, 'pending draft');",
    ).execute(&fixtures).await.unwrap();
    fixtures
}

async fn owned_data(pool: &SqlitePool) -> (i64, String, i64, i64, i64, i64, String, String) {
    sqlx::query_as(
        "SELECT (SELECT count(*) FROM books), (SELECT cover_path FROM books WHERE id=1),
         (SELECT count(*) FROM notes), (SELECT current_page FROM reading_positions),
         (SELECT end_page FROM reading_sessions), (SELECT focus_seconds FROM reading_session_days),
         (SELECT draft FROM reading_timer), (SELECT relation FROM book_links)",
    )
    .fetch_one(pool)
    .await
    .unwrap()
}

async fn search(pool: &SqlitePool, word: &str) -> Vec<i64> {
    sqlx::query_scalar("SELECT rowid FROM book_search WHERE book_search MATCH ? ORDER BY rowid")
        .bind(word)
        .fetch_all(pool)
        .await
        .unwrap()
}

#[test]
fn merges_only_confirmed_current_profiles_and_preserves_other_data() {
    async_runtime::block_on(async {
        let pool = fixture().await;
        let before = links(&pool).await;
        let owned = owned_data(&pool).await;
        let source = author(&pool, 1).await;
        let target = author(&pool, 2).await;
        let merge = |source, target| {
            command(json!({
                "kind": "merge", "source": source, "target": target,
                "choices": { "name": "target", "bio": "source", "nationality": "target",
                             "bornYear": "source", "diedYear": "target" }
            }))
        };
        // Previewing both records is side-effect free, including on cancellation.
        assert_eq!(links(&pool).await, before);
        assert_eq!(
            apply(&pool, merge(source.clone(), source.clone()))
                .await
                .unwrap(),
            AuthorChangeResult::Stale
        );
        let missing = json!({"id": 99, "revision": target["revision"]});
        assert_eq!(
            apply(&pool, merge(source.clone(), missing)).await.unwrap(),
            AuthorChangeResult::Stale
        );

        sqlx::query("UPDATE authors SET nationality = 'French' WHERE id = 2")
            .execute(&pool)
            .await
            .unwrap();
        assert_eq!(
            apply(&pool, merge(source.clone(), target)).await.unwrap(),
            AuthorChangeResult::Stale
        );
        let current = author(&pool, 2).await;
        sqlx::raw_sql("CREATE TRIGGER fail_merge BEFORE DELETE ON authors WHEN old.id=1 BEGIN SELECT RAISE(ABORT,'fixture failure'); END;")
            .execute(&pool).await.unwrap();
        assert!(
            apply(&pool, merge(source.clone(), current.clone()))
                .await
                .is_err()
        );
        assert_eq!(links(&pool).await, before);
        assert_eq!(author(&pool, 2).await, current);
        assert_eq!(search(&pool, "alias").await, vec![1, 2, 3]);
        sqlx::query("DROP TRIGGER fail_merge")
            .execute(&pool)
            .await
            .unwrap();

        assert_eq!(
            apply(&pool, merge(source, current)).await.unwrap(),
            AuthorChangeResult::Saved
        );
        assert_eq!(
            links(&pool).await,
            vec![(1, 2), (2, 2), (3, 2), (3, 3), (4, 2), (4, 4)]
        );
        let chosen: (String, String, i64, i64) =
            sqlx::query_as("SELECT bio, nationality, born_year, died_year FROM authors WHERE id=2")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(
            chosen,
            ("Source biography".into(), "French".into(), 1900, 1980)
        );
        assert_eq!(search(&pool, "canonical").await, vec![1, 2, 3, 4]);
        assert!(search(&pool, "alias").await.is_empty());
        assert_eq!(owned_data(&pool).await, owned);
        assert!(
            sqlx::query("PRAGMA foreign_key_check")
                .fetch_optional(&pool)
                .await
                .unwrap()
                .is_none()
        );
    });
}

#[test]
fn deletes_unlinked_authors_reassigns_or_detaches_links_and_never_deletes_books() {
    async_runtime::block_on(async {
        let pool = fixture().await;
        let owned = owned_data(&pool).await;
        let before = links(&pool).await;
        let unlinked = author(&pool, 5).await;
        let delete = |source, target| {
            command(json!({ "kind": "delete", "source": source, "target": target }))
        };
        assert_eq!(
            apply(&pool, delete(unlinked.clone(), Value::Null))
                .await
                .unwrap(),
            AuthorChangeResult::Saved
        );
        assert_eq!(
            apply(&pool, delete(unlinked, Value::Null)).await.unwrap(),
            AuthorChangeResult::Stale
        );
        let next: i64 =
            sqlx::query_scalar("INSERT INTO authors(name) VALUES ('New identity') RETURNING id")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert!(next > 5);
        assert_eq!(links(&pool).await, before);
        let source = author(&pool, 1).await;
        let stale: Revision = serde_json::from_value(source.clone()).unwrap();
        sqlx::query("INSERT INTO book_authors VALUES (2,3)")
            .execute(&pool)
            .await
            .unwrap();
        assert_eq!(
            apply(
                &pool,
                AuthorChange::Delete {
                    source: stale,
                    target: None
                }
            )
            .await
            .unwrap(),
            AuthorChangeResult::Stale
        );
        sqlx::query("DELETE FROM book_authors WHERE book_id=2 AND author_id=3")
            .execute(&pool)
            .await
            .unwrap();
        let reassign = author(&pool, 2).await;
        sqlx::raw_sql("CREATE TRIGGER fail_delete BEFORE DELETE ON authors WHEN old.id=1 BEGIN SELECT RAISE(ABORT,'fixture failure'); END;")
            .execute(&pool).await.unwrap();
        assert!(
            apply(&pool, delete(source.clone(), reassign.clone()))
                .await
                .is_err()
        );
        assert_eq!(links(&pool).await, before);
        sqlx::query("DROP TRIGGER fail_delete")
            .execute(&pool)
            .await
            .unwrap();
        assert_eq!(
            apply(&pool, delete(source, reassign)).await.unwrap(),
            AuthorChangeResult::Saved
        );
        let survivor = author(&pool, 2).await;
        assert_eq!(
            apply(&pool, delete(survivor, Value::Null)).await.unwrap(),
            AuthorChangeResult::Saved
        );
        assert_eq!(links(&pool).await, vec![(3, 3), (4, 4)]);
        assert!(search(&pool, "canonical").await.is_empty());
        assert_eq!(search(&pool, "same").await, vec![3, 4]);
        assert_eq!(owned_data(&pool).await, owned);
        assert!(
            sqlx::query("PRAGMA foreign_key_check")
                .fetch_optional(&pool)
                .await
                .unwrap()
                .is_none()
        );
    });
}
