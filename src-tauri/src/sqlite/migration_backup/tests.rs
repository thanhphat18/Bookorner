use std::{fs, path::Path};

use sqlx::{
    SqlStr, SqlitePool,
    migrate::{Migration, MigrationType},
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions},
};
use tauri::{
    Manager, async_runtime,
    test::{mock_builder, mock_context, noop_assets},
};
use tauri_plugin_sql::{DbInstances, DbPool};

use crate::sqlite::{DATABASE_URL, register_with_migrator};

use super::{Migrator, open_read_only, run};

fn migration(version: i64, sql: &'static str) -> Migration {
    Migration::new(
        version,
        "fixture".into(),
        MigrationType::ReversibleUp,
        SqlStr::from_static(sql),
        false,
    )
}

async fn fixture(path: &Path, schema: &'static str) -> (SqlitePool, Migrator) {
    let pool = SqlitePoolOptions::new()
        .connect_with(
            SqliteConnectOptions::new()
                .filename(path)
                .create_if_missing(true)
                .journal_mode(SqliteJournalMode::Wal),
        )
        .await
        .unwrap();
    let v1 = migration(1, schema);
    Migrator::with_migrations(vec![v1.clone()])
        .run(&pool)
        .await
        .unwrap();
    let pending = Migrator::with_migrations(vec![
        v1,
        migration(3, "CREATE TABLE upgraded(id INTEGER PRIMARY KEY);"),
    ]);
    (pool, pending)
}

async fn upgraded(pool: &SqlitePool) -> bool {
    sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name = 'upgraded')")
        .fetch_one(pool)
        .await
        .unwrap()
}

#[test]
fn verified_snapshot_precedes_schema_change_and_reopening_creates_no_duplicate() {
    let directory = tempfile::tempdir().unwrap();
    let migrator = async_runtime::block_on(async {
        let (pool, migrator) = fixture(
            &directory.path().join("bookorner.db"),
            "CREATE TABLE existing(id INTEGER PRIMARY KEY);
             INSERT INTO existing VALUES (42);",
        )
        .await;
        pool.close().await;
        migrator
    });
    let mut context = mock_context(noop_assets());
    let config = context.config_mut();
    config.app.app_directories_override = Some(tauri::utils::config::AppDirectoriesOverride::Root(
        directory.path().to_path_buf(),
    ));
    config.plugins.0.insert(
        "sql".into(),
        serde_json::json!({ "preload": [DATABASE_URL] }),
    );
    let startup = Migrator::with_migrations(migrator.iter().cloned().collect());
    let app = register_with_migrator(mock_builder(), startup)
        .build(context)
        .unwrap();

    async_runtime::block_on(async {
        let instances = app.state::<DbInstances>();
        let pools = instances.0.read().await;
        let DbPool::Sqlite(pool) = &pools[DATABASE_URL];
        assert!(upgraded(pool).await);
        let backups = directory.path().join("backups");
        let saved = fs::read_dir(&backups)
            .unwrap()
            .next()
            .unwrap()
            .unwrap()
            .path();
        assert!(
            saved
                .file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("bookorner-before-003-")
        );
        let mut backup = open_read_only(&saved).await.unwrap();
        let version: i64 = sqlx::query_scalar("SELECT max(version) FROM _sqlx_migrations")
            .fetch_one(&mut backup)
            .await
            .unwrap();
        let value: i64 = sqlx::query_scalar("SELECT id FROM existing")
            .fetch_one(&mut backup)
            .await
            .unwrap();
        assert_eq!((version, value), (1, 42));

        run(pool, &migrator).await.unwrap();
        assert_eq!(fs::read_dir(backups).unwrap().count(), 1);
    });
}

#[test]
fn backup_creation_or_verification_failure_prevents_schema_change() {
    async_runtime::block_on(async {
        let directory = tempfile::tempdir().unwrap();
        let (pool, migrator) = fixture(
            &directory.path().join("bookorner.db"),
            "CREATE TABLE parent(id INTEGER PRIMARY KEY);
             CREATE TABLE child(parent_id INTEGER REFERENCES parent(id));",
        )
        .await;
        let backup_path = directory.path().join("backups");
        fs::write(&backup_path, "").unwrap();
        assert!(
            run(&pool, &migrator)
                .await
                .unwrap_err()
                .to_string()
                .contains("blocked")
        );
        assert!(!upgraded(&pool).await);

        fs::remove_file(&backup_path).unwrap();
        let mut connection = pool.acquire().await.unwrap();
        sqlx::query("PRAGMA foreign_keys=OFF")
            .execute(&mut *connection)
            .await
            .unwrap();
        sqlx::query("INSERT INTO child VALUES (42)")
            .execute(&mut *connection)
            .await
            .unwrap();
        drop(connection);
        let error = run(&pool, &migrator).await.unwrap_err().to_string();
        assert!(
            error.contains("failed SQLite integrity or foreign-key checks"),
            "{error}"
        );
        assert!(!upgraded(&pool).await);
        assert_eq!(fs::read_dir(backup_path).unwrap().count(), 0);
    });
}

#[test]
fn failed_pending_migration_rolls_back_changes_and_keeps_verified_snapshot() {
    async_runtime::block_on(async {
        let directory = tempfile::tempdir().unwrap();
        let database = directory.path().join("bookorner.db");
        let (pool, valid) = fixture(
            &database,
            "CREATE TABLE existing(id INTEGER PRIMARY KEY);
             INSERT INTO existing VALUES (42);",
        )
        .await;
        let failing = Migrator::with_migrations(vec![
            valid.iter().next().unwrap().clone(),
            migration(
                3,
                "CREATE TABLE upgraded(id INTEGER PRIMARY KEY);
                          UPDATE existing SET id = 84;
                          INSERT INTO missing_table VALUES (1);",
            ),
        ]);

        let error = run(&pool, &failing).await.unwrap_err().to_string();
        assert!(error.contains("missing_table"), "{error}");
        assert!(!upgraded(&pool).await);
        let original = "SELECT (SELECT MAX(version) FROM _sqlx_migrations), id FROM existing";
        assert_eq!(
            sqlx::query_as::<_, (i64, i64)>(original)
                .fetch_one(&pool)
                .await
                .unwrap(),
            (1, 42)
        );

        let mut backups = fs::read_dir(directory.path().join("backups")).unwrap();
        let backup = backups.next().unwrap().unwrap().path();
        assert!(backups.next().is_none());
        super::verify_integrity(&backup).await.unwrap();
        let mut snapshot = open_read_only(&backup).await.unwrap();
        assert_eq!(
            sqlx::query_as::<_, (i64, i64)>(original)
                .fetch_one(&mut snapshot)
                .await
                .unwrap(),
            (1, 42)
        );

        run(&pool, &valid).await.unwrap();
        assert!(upgraded(&pool).await);
    });
}
