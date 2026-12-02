use super::*;
use crate::sqlite::{app_migrator, migration_backup};
use sqlx::{migrate::Migrator, sqlite::SqliteConnectOptions};

fn pre_reading_migrator() -> Migrator {
    let mut migrator = app_migrator();
    migrator.migrations.to_mut().truncate(2);
    migrator
}

#[test]
fn upgrades_disposable_library_and_saves_sessions_atomically() {
    tauri::async_runtime::block_on(async {
        let directory = tempfile::tempdir().unwrap();
        let original = SqlitePool::connect_with(
            SqliteConnectOptions::new()
                .filename(directory.path().join("version-002.db"))
                .create_if_missing(true)
                .foreign_keys(true),
        )
        .await
        .unwrap();
        pre_reading_migrator().run(&original).await.unwrap();
        sqlx::raw_sql(
            "INSERT INTO books (id, title, page_count) VALUES (1, 'Original', 300);
             INSERT INTO notes (book_id, kind, content, page) VALUES (1, 'quote', 'Original note', 84);"
        ).execute(&original).await.unwrap();
        original.close().await;
        let copy = directory.path().join("bookorner.db");
        migration_backup::snapshot(&directory.path().join("version-002.db"), &copy)
            .await
            .unwrap();
        let pool = SqlitePool::connect_with(
            SqliteConnectOptions::new()
                .filename(&copy)
                .foreign_keys(true),
        )
        .await
        .unwrap();
        for _ in 0..2 {
            migration_backup::run(&pool, &app_migrator()).await.unwrap();
        }
        let backups: Vec<_> = std::fs::read_dir(directory.path().join("backups"))
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .collect();
        assert_eq!(backups.len(), 1);
        assert!(
            backups[0]
                .file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("bookorner-before-003-")
        );
        migration_backup::verify_integrity(&backups[0])
            .await
            .unwrap();
        let mut previous = migration_backup::open_read_only(&backups[0]).await.unwrap();
        assert_eq!(
            sqlx::query_scalar::<_, i64>("SELECT max(version) FROM _sqlx_migrations")
                .fetch_one(&mut previous)
                .await
                .unwrap(),
            2
        );
        assert_eq!(
            sqlx::query_scalar::<_, String>("SELECT title FROM books WHERE id = 1")
                .fetch_one(&pool)
                .await
                .unwrap(),
            "Original"
        );
        assert_eq!(
            sqlx::query_scalar::<_, String>("SELECT content FROM notes WHERE book_id = 1")
                .fetch_one(&pool)
                .await
                .unwrap(),
            "Original note"
        );

        let session = |page| ReadingSession {
            id: "disposable-session".to_owned(),
            book_id: 1,
            started_at: "2026-12-02T23:55:00Z".to_owned(),
            ended_at: "2026-12-03T00:05:00Z".to_owned(),
            start_page: None,
            end_page: Some(page),
            days: ["2026-12-02", "2026-12-03"]
                .into_iter()
                .map(|date| ReadingDay {
                    date: date.to_owned(),
                    focus_seconds: 300,
                })
                .collect(),
        };

        assert!(save_session(&pool, session(301)).await.is_err());
        assert_eq!(
            sqlx::query_scalar::<_, i64>("SELECT count(*) FROM reading_sessions")
                .fetch_one(&pool)
                .await
                .unwrap(),
            0
        );
        assert_eq!(
            sqlx::query_scalar::<_, i64>("SELECT count(*) FROM reading_session_days")
                .fetch_one(&pool)
                .await
                .unwrap(),
            0
        );
        assert_eq!(save_session(&pool, session(84)).await.unwrap(), Some(84));
        update_position(&mut pool.acquire().await.unwrap(), 1, 90)
            .await
            .unwrap();
        assert_eq!(save_session(&pool, session(84)).await.unwrap(), Some(90));
        assert_eq!(
            sqlx::query_scalar::<_, i64>("SELECT current_page FROM reading_positions")
                .fetch_one(&pool)
                .await
                .unwrap(),
            90
        );
        assert_eq!(
            sqlx::query_scalar::<_, i64>("SELECT focus_seconds FROM reading_sessions")
                .fetch_all(&pool)
                .await
                .unwrap(),
            vec![600]
        );
        assert_eq!(
            sqlx::query_scalar::<_, i64>("SELECT focus_seconds FROM reading_session_days")
                .fetch_all(&pool)
                .await
                .unwrap(),
            vec![300, 300]
        );
        pool.close().await;
    });
}
