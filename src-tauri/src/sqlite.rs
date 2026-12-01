pub(crate) mod book_write;
pub(crate) mod tag_write;

use std::{error::Error, io};

use sqlx::SqlitePool;
use sqlx::sqlite::SqliteJournalMode;
use tauri::{Builder, Manager, Runtime, async_runtime, plugin};
use tauri_plugin_sql::{DbInstances, DbPool, Migration, MigrationKind};

const DATABASE_URL: &str = "sqlite:bookorner.db";

pub(crate) fn register<R: Runtime>(builder: Builder<R>) -> Builder<R> {
    let migrations = vec![
        Migration {
            version: 1,
            description: "initial_schema",
            sql: include_str!("../../src/infrastructure/sqlite/migrations/001_initial_schema.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "book_search",
            sql: include_str!("../../src/infrastructure/sqlite/migrations/002_book_search.sql"),
            kind: MigrationKind::Up,
        },
    ];

    builder
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(DATABASE_URL, migrations)
                .build(),
        )
        // Run after SQL preload and before the app creates its windows.
        .plugin(
            plugin::Builder::<R, ()>::new("bookorner-sqlite")
                .setup(|app, _| {
                    async_runtime::block_on(configure_pool(&app.state::<DbInstances>()))
                })
                .build(),
        )
}

async fn configure_pool(instances: &DbInstances) -> Result<(), Box<dyn Error>> {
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
    *pool = configured_pool;

    Ok(())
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
