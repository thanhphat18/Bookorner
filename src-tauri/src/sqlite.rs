pub(crate) mod author_write;
mod book_authors;
pub(crate) mod book_write;
pub(crate) mod cover_write;
pub(crate) mod import_write;
pub(crate) mod maintenance;
pub(crate) mod reading_write;
pub(crate) mod tag_write;

use std::{error::Error, io};

use sqlx::sqlite::SqliteJournalMode;
use sqlx::{
    SqlStr, SqlitePool,
    migrate::{Migration, MigrationType, Migrator},
};
use tauri::{Builder, Manager, Runtime, async_runtime, plugin};
use tauri_plugin_sql::{DbInstances, DbPool};

mod migration_backup;

const DATABASE_URL: &str = "sqlite:bookorner.db";

async fn database_pool(instances: &DbInstances) -> Result<SqlitePool, String> {
    let pools = instances.0.read().await;
    let Some(DbPool::Sqlite(pool)) = pools.get(DATABASE_URL) else {
        return Err("Bookorner's database is unavailable.".into());
    };
    Ok(pool.clone())
}

fn app_migrator() -> Migrator {
    Migrator::with_migrations(vec![
        Migration::new(
            1,
            "initial_schema".into(),
            MigrationType::ReversibleUp,
            SqlStr::from_static(include_str!(
                "../../src/infrastructure/sqlite/migrations/001_initial_schema.sql"
            )),
            false,
        ),
        Migration::new(
            2,
            "book_search".into(),
            MigrationType::ReversibleUp,
            SqlStr::from_static(include_str!(
                "../../src/infrastructure/sqlite/migrations/002_book_search.sql"
            )),
            false,
        ),
        Migration::new(
            3,
            "reading_mode".into(),
            MigrationType::ReversibleUp,
            SqlStr::from_static(include_str!(
                "../../src/infrastructure/sqlite/migrations/003_reading_mode.sql"
            )),
            false,
        ),
        Migration::new(
            4,
            "book_years".into(),
            MigrationType::ReversibleUp,
            SqlStr::from_static(include_str!(
                "../../src/infrastructure/sqlite/migrations/004_book_years.sql"
            )),
            false,
        ),
        Migration::new(
            5,
            "author_identity".into(),
            MigrationType::ReversibleUp,
            SqlStr::from_static(include_str!(
                "../../src/infrastructure/sqlite/migrations/005_author_identity.sql"
            )),
            false,
        ),
        Migration::new(
            6,
            "import_receipts".into(),
            MigrationType::ReversibleUp,
            SqlStr::from_static(include_str!(
                "../../src/infrastructure/sqlite/migrations/006_import_receipts.sql"
            )),
            false,
        ),
    ])
}

pub(crate) fn register<R: Runtime>(builder: Builder<R>) -> Builder<R> {
    register_with_migrator(builder, app_migrator())
}

fn register_with_migrator<R: Runtime>(builder: Builder<R>, migrations: Migrator) -> Builder<R> {
    builder
        .plugin(
            plugin::Builder::<R, ()>::new("bookorner-library-lock")
                .setup(|app, _| {
                    maintenance::recover_on_startup(app)
                        .map_err(|error| io::Error::other(error.to_string()).into())
                })
                .build(),
        )
        // Preload connections only. All schema changes go through the backup safeguard.
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(
            plugin::Builder::<R, ()>::new("bookorner-sqlite")
                .setup(move |app, _| {
                    async_runtime::block_on(async {
                        let instances = app.state::<DbInstances>();
                        let pool = configure_pool(&instances).await?;
                        migration_backup::run(&pool, &migrations).await
                    })
                })
                .build(),
        )
}

async fn configure_pool(instances: &DbInstances) -> Result<SqlitePool, Box<dyn Error>> {
    let mut pools = instances.0.write().await;
    let Some(DbPool::Sqlite(pool)) = pools.get_mut(DATABASE_URL) else {
        return Err(io::Error::other("Bookorner's SQLite database was not preloaded").into());
    };

    let connect_options = pool
        .connect_options()
        .as_ref()
        .clone()
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal);
    let pool_options = pool.options().clone();

    // SQLx applies these options to each new connection. Close the old pool
    // first so its connections cannot lock the file during the WAL switch.
    pool.close().await;
    let configured_pool = pool_options.connect_with(connect_options).await?;
    verify_wal(&configured_pool).await?;
    *pool = configured_pool.clone();

    Ok(configured_pool)
}

async fn verify_wal(pool: &SqlitePool) -> Result<(), Box<dyn Error>> {
    let mode: String = sqlx::query_scalar("PRAGMA journal_mode")
        .fetch_one(pool)
        .await?;
    if mode != "wal" {
        return Err(io::Error::other(format!("Expected SQLite WAL mode, got {mode}")).into());
    }
    Ok(())
}

#[cfg(test)]
mod tests;
