mod archive;
mod export;
mod restore;

use std::{
    error::Error,
    fs::{self, File},
    io,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use sqlx::{SqliteConnection, SqlitePool};
use tauri::{
    AppHandle, Manager, Runtime, State,
    async_runtime::{self, Mutex},
};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_sql::{DbInstances, DbPool};

use super::{DATABASE_URL, database_pool, migration_backup};

type Result<T> = std::result::Result<T, Box<dyn Error + Send + Sync>>;
const DATABASE: &str = "bookorner.db";
const COVERS: &str = "covers";
const ROUTINE_PREFIX: &str = "bookorner-routine-";
const SAFETY_PREFIX: &str = "bookorner-before-restore-";
const RETAIN: usize = 5;

#[derive(Default)]
pub(crate) struct Maintenance(Mutex<()>);

struct LibraryLock(std::sync::Mutex<Option<File>>);

pub(super) fn release_library_lock<R: Runtime>(app: &AppHandle<R>) {
    app.state::<LibraryLock>()
        .0
        .lock()
        .expect("library lock")
        .take();
}

pub(super) fn recover_on_startup<R: Runtime>(app: &AppHandle<R>) -> Result<()> {
    let config = app.path().app_config_dir()?;
    fs::create_dir_all(&config)?;
    let lock = File::options()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(config.join(".bookorner.lock"))?;
    lock.try_lock().map_err(|error| {
        invalid(format!(
            "Could not reserve Bookorner's library. Close any other Bookorner instance. {error}"
        ))
    })?;
    restore::recover(&config.join(DATABASE), &app.path().app_data_dir()?)?;
    app.manage(LibraryLock(std::sync::Mutex::new(Some(lock))));
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackupReport {
    path: String,
    prune_warning: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StorageUsage {
    database_bytes: u64,
    covers_bytes: u64,
    backup_bytes: u64,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum ExportFormat {
    Json,
    Csv,
}

#[tauri::command]
pub(crate) async fn create_backup_zip<R: Runtime>(
    app: AppHandle<R>,
    instances: State<'_, DbInstances>,
    maintenance: State<'_, Maintenance>,
) -> std::result::Result<BackupReport, String> {
    let _task = maintenance.0.lock().await;
    let root = data_dir(&app)?;
    let pool = database_pool(&instances).await?;
    create_backup(&pool, &root, true)
        .await
        .map_err(|error| format!("Could not create a backup. {error}"))
}

#[tauri::command]
pub(crate) async fn restore_backup_zip<R: Runtime>(
    app: AppHandle<R>,
    instances: State<'_, DbInstances>,
    maintenance: State<'_, Maintenance>,
) -> std::result::Result<(), String> {
    let _task = maintenance.0.lock().await;
    let Some(selected) = app
        .dialog()
        .file()
        .set_title("Choose a Bookorner backup")
        .add_filter("ZIP backup", &["zip"])
        .blocking_pick_file()
    else {
        return Ok(());
    };
    let source = selected.into_path().map_err(|error| error.to_string())?;
    let name = source
        .file_name()
        .ok_or("Choose a ZIP backup file.")?
        .to_string_lossy();
    if !app.dialog().message(format!("Restore {name}? Bookorner will save a safety backup, replace the current library and covers, and restart."))
        .title("Restore Bookorner backup").kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancel)
        .blocking_show()
    {
        return Ok(());
    }
    let root = data_dir(&app)?;
    let mut pools = instances.0.write().await;
    let Some(DbPool::Sqlite(pool)) = pools.get_mut(DATABASE_URL) else {
        return Err("Bookorner's database is unavailable.".into());
    };
    restore::restore(pool, &root, &source)
        .await
        .map_err(|error| format!("Could not restore the backup. {error}"))?;
    drop(pools);
    // Tauri starts the replacement process before this process exits.
    release_library_lock(&app);
    app.request_restart();
    Ok(())
}

#[tauri::command]
pub(crate) async fn export_library<R: Runtime>(
    app: AppHandle<R>,
    instances: State<'_, DbInstances>,
    maintenance: State<'_, Maintenance>,
    format: ExportFormat,
) -> std::result::Result<bool, String> {
    let _task = maintenance.0.lock().await;
    let extension = match format {
        ExportFormat::Json => "json",
        ExportFormat::Csv => "csv",
    };
    let Some(selected) = app
        .dialog()
        .file()
        .set_title("Export Bookorner library")
        .set_file_name(format!("bookorner.{extension}"))
        .add_filter(extension.to_uppercase(), &[extension])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let destination = selected.into_path().map_err(|error| error.to_string())?;
    let config = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    let root = data_dir(&app)?;
    let pool = database_pool(&instances).await?;
    export::write(&pool, &destination, &config, &root, format)
        .await
        .map_err(|error| format!("Could not export the library. {error}"))?;
    Ok(true)
}

#[tauri::command]
pub(crate) async fn storage_usage<R: Runtime>(
    app: AppHandle<R>,
    instances: State<'_, DbInstances>,
    maintenance: State<'_, Maintenance>,
) -> std::result::Result<StorageUsage, String> {
    let _task = maintenance.0.lock().await;
    let root = data_dir(&app)?;
    let database = database_pool(&instances)
        .await?
        .connect_options()
        .get_filename()
        .to_path_buf();
    async_runtime::spawn_blocking(move || usage(&database, &root))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| format!("Could not measure storage usage. {error}"))
}

#[tauri::command]
pub(crate) async fn vacuum_database(
    instances: State<'_, DbInstances>,
    maintenance: State<'_, Maintenance>,
) -> std::result::Result<(), String> {
    let _task = maintenance.0.lock().await;
    let pool = database_pool(&instances).await?;
    vacuum(&pool)
        .await
        .map_err(|error| format!("Could not compact the database. {error}"))
}

async fn vacuum(pool: &SqlitePool) -> Result<()> {
    let mut connection = pool.acquire().await?;
    checkpoint(&mut connection).await?;
    // SQLite runs VACUUM inside its own transaction. A busy or failed VACUUM
    // leaves the library readable, and the final checkpoint reclaims WAL space.
    sqlx::query("VACUUM").execute(&mut *connection).await?;
    checkpoint(&mut connection).await
}

async fn checkpoint(connection: &mut SqliteConnection) -> Result<()> {
    let (busy, _, _): (i64, i64, i64) = sqlx::query_as("PRAGMA wal_checkpoint(TRUNCATE)")
        .fetch_one(connection)
        .await?;
    if busy != 0 {
        return Err(
            invalid("The database is busy. Close other database readers and try again.").into(),
        );
    }
    Ok(())
}

fn data_dir<R: Runtime>(app: &AppHandle<R>) -> std::result::Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|error| error.to_string())
}

async fn create_backup(pool: &SqlitePool, root: &Path, routine: bool) -> Result<BackupReport> {
    let directory = root.join("backups");
    fs::create_dir_all(&directory)?;
    archive::exists_as(&directory, true)?;
    let snapshot = tempfile::NamedTempFile::new_in(&directory)?;
    // Cover publication and cleanup already reserve the same SQLite writer.
    // Hold that reservation until both the database and cover files are captured.
    let mut transaction = pool.begin_with("BEGIN IMMEDIATE").await?;
    let options = pool.connect_options();
    migration_backup::snapshot(options.get_filename(), snapshot.path()).await?;
    migration_backup::verify_integrity(snapshot.path()).await?;
    let date: String = sqlx::query_scalar("SELECT strftime('%Y%m%dT%H%M%fZ','now')")
        .fetch_one(&mut *transaction)
        .await?;
    let prefix = if routine {
        ROUTINE_PREFIX
    } else {
        SAFETY_PREFIX
    };
    let covers = root.join(COVERS);
    let archive_dir = directory.clone();
    let (zip, destination) = async_runtime::spawn_blocking(move || -> Result<_> {
        let mut zip = tempfile::Builder::new()
            .prefix(&format!(".{prefix}{date}-"))
            .suffix(".zip")
            .rand_bytes(6)
            .tempfile_in(archive_dir)?;
        archive::write(zip.as_file_mut(), snapshot.path(), &covers)?;
        let destination = zip.path().with_file_name(
            zip.path()
                .file_name()
                .expect("backup filename")
                .to_string_lossy()
                .trim_start_matches('.'),
        );
        Ok((zip, destination))
    })
    .await??;
    transaction.commit().await?;
    zip.persist_noclobber(&destination)?;
    sync_directory(&directory)?;
    sync_directory(root)?;
    let prune_warning = if routine {
        prune_routine(&directory, &destination)
            .err()
            .map(|error| format!("Backup saved. Could not finish routine backup rotation. {error}"))
    } else {
        None
    };
    Ok(BackupReport {
        path: destination.display().to_string(),
        prune_warning,
    })
}

fn prune_routine(directory: &Path, newest: &Path) -> io::Result<()> {
    let mut routines = Vec::new();
    for entry in fs::read_dir(directory)? {
        let entry = entry?;
        let filename = entry.file_name();
        if entry.path() != newest
            && entry.file_type()?.is_file()
            && filename.to_str().is_some_and(is_routine_zip)
        {
            routines.push((entry.metadata()?.modified()?, entry.path()));
        }
    }
    routines.sort_unstable_by(|a, b| b.cmp(a));
    for (_, path) in routines.into_iter().skip(RETAIN - 1) {
        fs::remove_file(path)?;
    }
    sync_directory(directory)
}

fn is_routine_zip(name: &str) -> bool {
    let Some((date, suffix)) = name
        .strip_prefix(ROUTINE_PREFIX)
        .and_then(|name| name.strip_suffix(".zip"))
        .and_then(|name| name.split_once('-'))
    else {
        return false;
    };
    date.len() == 20
        && date.bytes().enumerate().all(|(index, byte)| match index {
            8 => byte == b'T',
            15 => byte == b'.',
            19 => byte == b'Z',
            _ => byte.is_ascii_digit(),
        })
        && suffix.len() == 6
        && suffix.bytes().all(|byte| byte.is_ascii_alphanumeric())
}

fn usage(database: &Path, root: &Path) -> io::Result<StorageUsage> {
    let mut database_bytes = 0;
    for file in [
        DATABASE,
        "bookorner.db-wal",
        "bookorner.db-shm",
        "bookorner.db-journal",
    ] {
        database_bytes += file_size(&database.with_file_name(file))?;
    }
    Ok(StorageUsage {
        database_bytes,
        covers_bytes: directory_size(&root.join(COVERS))?,
        backup_bytes: directory_size(&root.join("backups"))?,
    })
}

fn file_size(path: &Path) -> io::Result<u64> {
    match path.symlink_metadata() {
        Ok(metadata) if metadata.is_file() => Ok(metadata.len()),
        Ok(_) => Ok(0),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(0),
        Err(error) => Err(error),
    }
}

fn directory_size(directory: &Path) -> io::Result<u64> {
    if !archive::exists_as(directory, true)? {
        return Ok(0);
    }
    let mut total = 0;
    let mut directories = vec![directory.to_path_buf()];
    while let Some(directory) = directories.pop() {
        for entry in fs::read_dir(directory)? {
            let entry = entry?;
            if entry.file_type()?.is_dir() {
                directories.push(entry.path());
            } else {
                total += file_size(&entry.path())?;
            }
        }
    }
    Ok(total)
}

fn sync_directory(path: &Path) -> io::Result<()> {
    #[cfg(unix)]
    File::open(path)?.sync_all()?;
    Ok(())
}

fn invalid(message: impl Into<String>) -> io::Error {
    io::Error::other(message.into())
}

#[cfg(test)]
mod tests;
