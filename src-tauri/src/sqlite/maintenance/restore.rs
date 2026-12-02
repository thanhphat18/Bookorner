use std::{
    fs,
    path::{Path, PathBuf},
};

use sqlx::{Connection, SqliteConnection, SqlitePool};

use crate::sqlite::app_migrator;

use super::{COVERS, DATABASE, Result, archive, create_backup, invalid, sync_directory};
use crate::sqlite::migration_backup::{open_read_only, verify_integrity};

const JOURNAL: &str = ".bookorner-restore";
const PREVIOUS_DB: &str = "previous.db";
const PREVIOUS_COVERS: &str = "previous-covers";

pub(super) async fn restore(pool: &mut SqlitePool, root: &Path, source: &Path) -> Result<()> {
    let connection_options = pool.connect_options();
    let database = connection_options.get_filename();
    let pool_options = pool.options().clone();
    let covers = root.join(COVERS);
    let journal = journal_path(database);
    if archive::exists_as(&journal, true)? {
        return Err(invalid("An earlier restore needs recovery. Restart Bookorner first.").into());
    }
    if !archive::exists_as(database, false)? {
        return Err(invalid("The current database is missing.").into());
    }

    let staging = tempfile::Builder::new()
        .prefix(".bookorner-restore-stage-")
        .tempdir_in(journal.parent().expect("database directory"))?;
    let staging = tauri::async_runtime::spawn_blocking({
        let source = source.to_path_buf();
        move || -> Result<_> {
            archive::extract(&source, staging.path())?;
            Ok(staging)
        }
    })
    .await??;
    let candidate = staging.path().join(DATABASE);
    verify_compatible(database, &candidate).await?;
    verify_integrity(&candidate).await?;

    // The caller holds the plugin's pool registry write lock. Drain any
    // native commands that already cloned the pool before taking the safety copy.
    pool.close().await;
    let mut safety_backup = String::from("none created");
    let outcome = async {
        let private_pool = pool_options
            .clone()
            .connect_with(connection_options.as_ref().clone())
            .await?;
        let preparation = async {
            safety_backup = create_backup(&private_pool, root, false).await?.path;
            super::checkpoint(&mut *private_pool.acquire().await?).await
        }
        .await;
        private_pool.close().await;
        preparation?;
        ensure_no_sidecars(database)?;
        fs::rename(staging.path(), &journal)?;
        sync_directory(journal.parent().expect("database directory"))?;
        if archive::exists_as(&covers, true)? {
            fs::rename(&covers, journal.join(PREVIOUS_COVERS))?;
            sync_directory(&journal)?;
            sync_directory(root)?;
        }
        fs::rename(journal.join(COVERS), &covers)?;
        sync_directory(root)?;
        sync_directory(&journal)?;
        // Preserve the checkpointed original before atomically replacing its name.
        fs::hard_link(database, journal.join(PREVIOUS_DB))?;
        sync_directory(&journal)?;
        fs::rename(journal.join(DATABASE), database)?;
        sync_directory(journal.parent().expect("database directory"))?;
        sync_directory(&journal)?;
        verify_integrity(database).await?;
        retire(&journal)
    }
    .await;

    if let Err(error) = outcome {
        if let Err(recovery) = recover(database, root) {
            return Err(invalid(format!(
                "Restore failed ({error}). Automatic recovery needs attention ({recovery}). Safety backup: {safety_backup}"
            )).into());
        }
        *pool = pool_options.connect_with(connection_options.as_ref().clone()).await
            .map_err(|reopen| invalid(format!("Restore failed ({error}). Restart to reopen your recovered library ({reopen}). Safety backup: {safety_backup}")))?;
        return Err(invalid(format!("Restore failed ({error}). Your previous library was recovered. Safety backup: {safety_backup}")).into());
    }
    Ok(())
}

async fn verify_compatible(live: &Path, candidate: &Path) -> Result<()> {
    let mut expected = open_read_only(live).await?;
    let mut restored = open_read_only(candidate).await?;
    verify_schema(&mut expected, &mut restored).await?;
    let mode: String = sqlx::query_scalar("PRAGMA journal_mode")
        .fetch_one(&mut restored)
        .await?;
    if mode != "delete" {
        return Err(invalid("The backup database must be a standalone SQLite snapshot.").into());
    }
    let paths: Vec<String> =
        sqlx::query_scalar("SELECT DISTINCT cover_path FROM books WHERE cover_path IS NOT NULL")
            .fetch_all(&mut restored)
            .await?;
    if paths.iter().any(|path| !archive::safe_relative(path)) {
        return Err(invalid("The backup database contains an unsafe cover path.").into());
    }
    restored.close().await?;
    expected.close().await?;
    ensure_no_sidecars(candidate)?;
    Ok(())
}

async fn verify_schema(
    live: &mut SqliteConnection,
    candidate: &mut SqliteConnection,
) -> Result<()> {
    // Compare both the migration ledger and the actual schema definitions.
    // Older versions must match a known prefix before the normal startup runner upgrades them.
    const SCHEMA: &str = "SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY type, name";
    const MIGRATIONS: &str =
        "SELECT version, success, checksum FROM _sqlx_migrations ORDER BY version";
    type SchemaRow = (String, String, String, Option<String>);
    type MigrationRow = (i64, bool, Vec<u8>);

    let incompatible =
        || invalid("This backup uses a database schema incompatible with this Bookorner version.");
    let live_migrations: Vec<MigrationRow> =
        sqlx::query_as(MIGRATIONS).fetch_all(&mut *live).await?;
    let restored_migrations: Vec<MigrationRow> = sqlx::query_as(MIGRATIONS)
        .fetch_all(&mut *candidate)
        .await
        .map_err(|_| incompatible())?;
    if restored_migrations.is_empty() || !live_migrations.starts_with(&restored_migrations) {
        return Err(incompatible().into());
    }

    let expected_schema: Vec<SchemaRow> = if live_migrations == restored_migrations {
        sqlx::query_as(SCHEMA).fetch_all(live).await?
    } else {
        let mut known = SqliteConnection::connect("sqlite::memory:").await?;
        let mut migrator = app_migrator();
        migrator
            .migrations
            .to_mut()
            .truncate(restored_migrations.len());
        migrator.run_direct(None, &mut known, false).await?;
        let known_migrations: Vec<MigrationRow> =
            sqlx::query_as(MIGRATIONS).fetch_all(&mut known).await?;
        if known_migrations != restored_migrations {
            return Err(incompatible().into());
        }
        sqlx::query_as(SCHEMA).fetch_all(&mut known).await?
    };
    let restored_schema: Vec<SchemaRow> = sqlx::query_as(SCHEMA).fetch_all(candidate).await?;
    if expected_schema != restored_schema {
        return Err(incompatible().into());
    }
    Ok(())
}

fn journal_path(database: &Path) -> PathBuf {
    database.with_file_name(JOURNAL)
}

fn ensure_no_sidecars(database: &Path) -> Result<()> {
    let parent = database.parent().expect("database directory");
    for file in [
        "bookorner.db-wal",
        "bookorner.db-shm",
        "bookorner.db-journal",
    ] {
        if archive::exists_as(&parent.join(file), false)? {
            return Err(invalid("Close other database readers before restoring a backup.").into());
        }
    }
    Ok(())
}

pub(super) fn recover(database: &Path, root: &Path) -> Result<()> {
    let journal = journal_path(database);
    if !archive::exists_as(&journal, true)? {
        return Ok(());
    }
    let previous_database = journal.join(PREVIOUS_DB);
    if archive::exists_as(&previous_database, false)? {
        ensure_no_sidecars(database)?;
        fs::rename(previous_database, database)?;
        sync_directory(database.parent().expect("database directory"))?;
        sync_directory(&journal)?;
    }
    let restored_covers = journal.join(COVERS);
    let covers = root.join(COVERS);
    if !archive::exists_as(&restored_covers, true)? && archive::exists_as(&covers, true)? {
        fs::rename(&covers, &restored_covers)?;
        sync_directory(root)?;
        sync_directory(&journal)?;
    }
    let previous_covers = journal.join(PREVIOUS_COVERS);
    if archive::exists_as(&previous_covers, true)? {
        fs::rename(previous_covers, &covers)?;
        sync_directory(root)?;
        sync_directory(&journal)?;
    }
    retire(&journal)
}

fn retire(journal: &Path) -> Result<()> {
    let parent = journal.parent().expect("database directory");
    // Rename ends the transaction. Removing its contents in-place would make
    // a later startup mistake a partially deleted journal for a pending swap.
    let retired = tempfile::tempdir_in(parent)?;
    fs::rename(journal, retired.path().join("finished"))?;
    // Keep the old files if flushing the commit point fails.
    if let Err(error) = sync_directory(retired.path()).and_then(|()| sync_directory(parent)) {
        let kept = retired.keep();
        fs::rename(kept.join("finished"), journal)?;
        return Err(error.into());
    }
    Ok(())
}
