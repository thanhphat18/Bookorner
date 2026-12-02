use std::{
    error::Error,
    fs, io,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

use sqlx::{
    ConnectOptions, Connection, SqlitePool,
    migrate::Migrator,
    sqlite::{SqliteConnectOptions, SqliteConnection},
};

pub(super) async fn run(pool: &SqlitePool, migrator: &Migrator) -> Result<(), Box<dyn Error>> {
    // Prevent other connections from changing the database between backup and migration.
    let mut transaction = pool.begin_with("BEGIN IMMEDIATE").await?;
    let applied_versions = applied_versions(&mut transaction).await?;
    if let Some(pending) = migrator.iter().find(|migration| {
        !migration.migration_type.is_down_migration()
            && !applied_versions.contains(&migration.version)
    }) {
        let options = pool.connect_options();
        create_verified_backup(options.get_filename(), pending.version)
            .await
            .map_err(|error| io::Error::other(format!(
                "Database migration {} blocked because its backup could not be verified: {error}",
                pending.version,
            )))?;
    }

    // SQLx validates migration history and records changes inside this transaction.
    migrator.run(&mut *transaction).await?;
    transaction.commit().await?;
    Ok(())
}

async fn applied_versions(connection: &mut SqliteConnection) -> Result<Vec<i64>, sqlx::Error> {
    let ledger_exists: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = '_sqlx_migrations')",
    )
    .fetch_one(&mut *connection)
    .await?;
    if ledger_exists {
        sqlx::query_scalar("SELECT version FROM _sqlx_migrations")
            .fetch_all(connection)
            .await
    } else {
        Ok(Vec::new())
    }
}

async fn create_verified_backup(
    database: &Path,
    version: i64,
) -> Result<(), Box<dyn Error + Send + Sync>> {
    let directory = database.with_file_name("backups");
    fs::create_dir_all(&directory)?;

    let timestamp = SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs();
    let staging = tempfile::Builder::new()
        .prefix(&format!(".bookorner-before-{version:03}-{timestamp}-"))
        .suffix(".db")
        .tempfile_in(&directory)?;
    snapshot(database, staging.path()).await?;
    verify_integrity(staging.path()).await?;

    // Publish only the verified copy, and flush it before permitting a migration.
    staging.as_file().sync_all()?;
    let destination = directory.join(
        staging
            .path()
            .file_name()
            .unwrap()
            .to_string_lossy()
            .trim_start_matches('.'),
    );
    staging.persist_noclobber(&destination)?;
    #[cfg(unix)]
    {
        fs::File::open(&directory)?.sync_all()?;
        // The first backup also creates this directory entry in the app data directory.
        if let Some(parent) = directory.parent() {
            fs::File::open(parent)?.sync_all()?;
        }
    }
    Ok(())
}

pub(super) async fn snapshot(
    database: &Path,
    destination: &Path,
) -> Result<(), Box<dyn Error + Send + Sync>> {
    let filename = destination
        .to_str()
        .ok_or_else(|| io::Error::other("The backup path is not valid UTF-8."))?;
    // A separate read-only connection can snapshot committed data while the writer is reserved.
    let mut source = open_read_only(database).await?;
    sqlx::query("VACUUM INTO ?")
        .bind(filename)
        .execute(&mut source)
        .await?;
    source.close().await?;
    Ok(())
}

pub(super) async fn verify_integrity(path: &Path) -> Result<(), Box<dyn Error + Send + Sync>> {
    let mut backup = open_read_only(path).await?;
    let integrity: Vec<String> = sqlx::query_scalar("PRAGMA integrity_check")
        .fetch_all(&mut backup)
        .await?;
    if integrity != ["ok"]
        || sqlx::query("PRAGMA foreign_key_check")
            .fetch_optional(&mut backup)
            .await?
            .is_some()
    {
        return Err(io::Error::other(
            "The database failed SQLite integrity or foreign-key checks.",
        )
        .into());
    }
    backup.close().await?;
    Ok(())
}

pub(super) async fn open_read_only(path: &Path) -> Result<SqliteConnection, sqlx::Error> {
    SqliteConnectOptions::new()
        .filename(path)
        .read_only(true)
        .pragma("trusted_schema", "OFF")
        .connect()
        .await
}

#[cfg(test)]
mod tests;
