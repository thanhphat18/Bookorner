use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

use serde_json::Value;
use sqlx::{
    SqliteConnection, SqlitePool,
    sqlite::{SqliteConnectOptions, SqlitePoolOptions},
};
use tauri::{
    Manager, async_runtime,
    test::{MockRuntime, mock_builder, mock_context, noop_assets},
    utils::config::AppDirectoriesOverride,
};
use tauri_plugin_sql::DbInstances;
use zip::{ZipWriter, write::SimpleFileOptions};

use super::{
    DATABASE, ExportFormat, SAFETY_PREFIX, archive, create_backup, export, is_routine_zip, restore,
    usage, vacuum,
};
use crate::sqlite::{DATABASE_URL, database_pool};

fn start(root: &Path) -> tauri::App<MockRuntime> {
    let mut context = mock_context(noop_assets());
    let config = context.config_mut();
    config.app.app_directories_override = Some(AppDirectoriesOverride::Root(root.to_path_buf()));
    config.plugins.0.insert(
        "sql".into(),
        serde_json::json!({ "preload": [DATABASE_URL] }),
    );
    crate::register_app(mock_builder()).build(context).unwrap()
}

async fn title(pool: &SqlitePool) -> String {
    sqlx::query_scalar("SELECT title FROM books WHERE id = 1")
        .fetch_one(pool)
        .await
        .unwrap()
}

fn backups(root: &Path) -> Vec<PathBuf> {
    fs::read_dir(root.join("backups"))
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect()
}

#[test]
fn restores_wal_database_and_covers_on_fresh_start_and_keeps_only_five_routine_zips() {
    let directory = tempfile::tempdir().unwrap();
    let root = directory.path();
    let cover = root.join("covers/managed/cover.jpg");
    let thumbnail = root.join("covers/thumbs/managed/cover.jpg");
    for file in [&cover, &thumbnail] {
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, b"original cover").unwrap();
    }

    {
        let app = start(root);
        async_runtime::block_on(async {
            let mut pool = database_pool(&app.state::<DbInstances>()).await.unwrap();
            sqlx::raw_sql(
                "INSERT INTO books(id, title, cover_path) VALUES (1, 'Original', 'managed/cover.jpg');
                 INSERT INTO notes(book_id, content) VALUES (1, 'original note');
                 INSERT INTO authors(id, name) VALUES (1, 'Ada');
                 INSERT INTO book_authors VALUES (1, 1);
                 INSERT INTO reading_positions VALUES (1, 84, '2026-12-02T17:00:00Z');
                 INSERT INTO reading_sessions VALUES ('session', 1, '2026-12-02T17:00:00Z', '2026-12-02T17:25:00Z', 1500, 70, 84);
                 INSERT INTO reading_session_days VALUES ('session', '2026-12-03', 1500);
                 UPDATE books SET composed_year = -420, published_year = 2020, edition_year_confirmed = 1 WHERE id = 1;
                 INSERT INTO import_receipts VALUES ('fixture-request', 'fixture-hash', 2, 1);"
            ).execute(&pool).await.unwrap();
            assert!(root.join("bookorner.db-wal").metadata().unwrap().len() > 0);
            let migration = root.join("backups/bookorner-before-003-123456-A12345.db");
            fs::create_dir_all(migration.parent().unwrap()).unwrap();
            fs::write(&migration, b"migration safety").unwrap();

            let mut routine_paths = Vec::new();
            for _ in 0..7 {
                let report = create_backup(&pool, root, true).await.unwrap();
                assert!(report.prune_warning.is_none());
                assert!(is_routine_zip(
                    Path::new(&report.path)
                        .file_name()
                        .unwrap()
                        .to_str()
                        .unwrap()
                ));
                routine_paths.push(PathBuf::from(report.path));
            }
            assert!(routine_paths[..2].iter().all(|file| !file.exists()));
            assert!(routine_paths[2..].iter().all(|file| file.exists()));
            assert_eq!(fs::read(&migration).unwrap(), b"migration safety");

            sqlx::query("UPDATE books SET title = 'Changed' WHERE id = 1")
                .execute(&pool)
                .await
                .unwrap();
            sqlx::raw_sql("DELETE FROM reading_sessions; DELETE FROM reading_positions; DELETE FROM import_receipts;")
                .execute(&pool)
                .await
                .unwrap();
            fs::write(&cover, b"replacement").unwrap();
            fs::remove_file(&thumbnail).unwrap();
            fs::write(root.join("covers/new.jpg"), b"new cover").unwrap();
            restore::restore(&mut pool, root, routine_paths.last().unwrap())
                .await
                .unwrap();
            assert!(pool.is_closed());

            let safety = backups(root)
                .into_iter()
                .find(|path| {
                    path.file_name()
                        .unwrap()
                        .to_string_lossy()
                        .starts_with(SAFETY_PREFIX)
                })
                .unwrap();
            let extracted = tempfile::tempdir().unwrap();
            archive::extract(&safety, extracted.path()).unwrap();
            let mut previous =
                super::migration_backup::open_read_only(&extracted.path().join(DATABASE))
                    .await
                    .unwrap();
            let previous_title: String = sqlx::query_scalar("SELECT title FROM books WHERE id = 1")
                .fetch_one(&mut previous)
                .await
                .unwrap();
            assert_eq!(previous_title, "Changed");
            assert_eq!(
                fs::read(extracted.path().join("covers/managed/cover.jpg")).unwrap(),
                b"replacement"
            );
        });
        super::release_library_lock(app.handle());
    }

    let app = start(root);
    async_runtime::block_on(async {
        let pool = database_pool(&app.state::<DbInstances>()).await.unwrap();
        assert_eq!(title(&pool).await, "Original");
        let years: (i64, i64, bool) = sqlx::query_as(
            "SELECT composed_year, published_year, edition_year_confirmed FROM books WHERE id = 1",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(years, (-420, 2020, true));
        let receipt: (i64, i64) = sqlx::query_as(
            "SELECT created, skipped FROM import_receipts WHERE id='fixture-request'",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(receipt, (2, 1));
        let restored_activity: (i64, i64, String, i64) = sqlx::query_as(
            "SELECT current_page, end_page, activity_date, reading_session_days.focus_seconds
             FROM reading_positions
             JOIN reading_sessions USING (book_id)
             JOIN reading_session_days ON session_id = reading_sessions.id",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(restored_activity, (84, 84, "2026-12-03".into(), 1500));
        assert_eq!(fs::read(&cover).unwrap(), b"original cover");
        assert_eq!(fs::read(&thumbnail).unwrap(), b"original cover");
        assert!(!root.join("covers/new.jpg").exists());
        let matches: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM book_search WHERE book_search MATCH 'original'",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(matches, 1);
        create_backup(&pool, root, true).await.unwrap();
        let files = backups(root);
        assert_eq!(
            files
                .iter()
                .filter(|path| is_routine_zip(path.file_name().unwrap().to_str().unwrap()))
                .count(),
            5
        );
        assert_eq!(
            files
                .iter()
                .filter(|path| path
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .starts_with(SAFETY_PREFIX))
                .count(),
            1
        );
        let report = usage(&root.join(DATABASE), root).unwrap();
        let bytes_on_disk: u64 = [DATABASE, "bookorner.db-wal", "bookorner.db-shm"]
            .iter()
            .map(|name| fs::metadata(root.join(name)).map_or(0, |stat| stat.len()))
            .sum();
        assert_eq!(report.database_bytes, bytes_on_disk);
        assert_eq!(report.covers_bytes, 28);
        assert_eq!(
            report.backup_bytes,
            backups(root)
                .iter()
                .map(|path| fs::metadata(path).unwrap().len())
                .sum::<u64>()
        );
        vacuum(&pool).await.unwrap();
        assert_eq!(title(&pool).await, "Original");
        assert_eq!(
            fs::metadata(root.join("bookorner.db-wal")).unwrap().len(),
            0
        );
    });
}

fn zip_with(path: &Path, entries: &[(&str, &[u8])]) {
    let mut zip = ZipWriter::new(fs::File::create(path).unwrap());
    for (name, contents) in entries {
        zip.start_file(*name, SimpleFileOptions::default()).unwrap();
        zip.write_all(contents).unwrap();
    }
    zip.finish().unwrap();
}

#[test]
fn rejects_unsafe_corrupt_and_incompatible_backups_and_keeps_current_library_available() {
    let directory = tempfile::tempdir().unwrap();
    let root = directory.path();
    let app = start(root);
    async_runtime::block_on(async {
        let mut pool = database_pool(&app.state::<DbInstances>()).await.unwrap();
        sqlx::query("INSERT INTO books(id, title) VALUES (1, 'Live')")
            .execute(&pool)
            .await
            .unwrap();
        let archive = root.join("candidate.zip");
        let initial_backups = backups(root);
        for unsafe_path in [
            "covers/../outside",
            "covers/../../outside",
            "covers/..\\outside",
            "/covers/outside",
            "C:/covers/outside",
            "bookorner.db-wal",
        ] {
            zip_with(
                &archive,
                &[(unsafe_path, b"bad"), (DATABASE, b"invalid DB")],
            );
            assert!(
                restore::restore(&mut pool, root, &archive).await.is_err(),
                "{unsafe_path}"
            );
        }
        let source = root.join("candidate.db");
        super::migration_backup::snapshot(&root.join(DATABASE), &source)
            .await
            .unwrap();
        let changed = SqlitePoolOptions::new()
            .connect_with(
                SqliteConnectOptions::new()
                    .filename(&source)
                    .foreign_keys(false),
            )
            .await
            .unwrap();
        sqlx::query("CREATE TABLE extra(id INTEGER)")
            .execute(&changed)
            .await
            .unwrap();
        zip_with(&archive, &[(DATABASE, &fs::read(&source).unwrap())]);
        let error = restore::restore(&mut pool, root, &archive)
            .await
            .unwrap_err();
        assert!(error.to_string().contains("incompatible"), "{error}");
        sqlx::raw_sql(
            "DROP TABLE extra; INSERT INTO notes(book_id, content) VALUES (999, 'orphan');",
        )
        .execute(&changed)
        .await
        .unwrap();
        changed.close().await;
        zip_with(&archive, &[(DATABASE, &fs::read(&source).unwrap())]);
        let error = restore::restore(&mut pool, root, &archive)
            .await
            .unwrap_err();
        assert!(error.to_string().contains("foreign-key"), "{error}");
        zip_with(&archive, &[(DATABASE, b"bad sqlite")]);
        assert!(restore::restore(&mut pool, root, &archive).await.is_err());
        assert_eq!(title(&pool).await, "Live");
        assert_eq!(backups(root), initial_backups);
        super::migration_backup::snapshot(&root.join(DATABASE), &root.join("valid.db"))
            .await
            .unwrap();
        zip_with(
            &archive,
            &[(DATABASE, &fs::read(root.join("valid.db")).unwrap())],
        );
        fs::rename(root.join("backups"), root.join("saved-backups")).unwrap();
        fs::write(root.join("backups"), b"blocked").unwrap();
        let error = restore::restore(&mut pool, root, &archive)
            .await
            .unwrap_err();
        assert!(
            error.to_string().contains("previous library was recovered"),
            "{error}"
        );
        assert_eq!(title(&pool).await, "Live");
        assert_eq!(fs::read(root.join("backups")).unwrap(), b"blocked");

        assert!(!root.join("outside").exists());
    });
}

#[test]
fn startup_recovers_interrupted_database_and_cover_replacement_before_opening_sqlite() {
    let directory = tempfile::tempdir().unwrap();
    let root = directory.path();
    let database = root.join(DATABASE);
    let pending = root.join(".bookorner-restore");
    let covers = root.join("covers");
    {
        let app = start(root);
        async_runtime::block_on(async {
            let pool = database_pool(&app.state::<DbInstances>()).await.unwrap();
            sqlx::query("INSERT INTO books(id, title) VALUES (1, 'Recovered')")
                .execute(&pool)
                .await
                .unwrap();
            pool.close().await;
        });
        super::release_library_lock(app.handle());
    }
    fs::create_dir(&pending).unwrap();
    fs::create_dir(pending.join("previous-covers")).unwrap();
    fs::write(pending.join("previous-covers/earlier.jpg"), b"kept").unwrap();
    fs::create_dir(&covers).unwrap();
    fs::write(covers.join("new.jpg"), b"rolled back").unwrap();
    fs::rename(&database, pending.join("previous.db")).unwrap();
    fs::write(&database, b"interrupted write").unwrap();
    let app = start(root);
    async_runtime::block_on(async {
        let pool = database_pool(&app.state::<DbInstances>()).await.unwrap();
        assert_eq!(title(&pool).await, "Recovered");
        assert_eq!(fs::read(covers.join("earlier.jpg")).unwrap(), b"kept");
        assert!(!covers.join("new.jpg").exists());
        assert!(!pending.exists());
    });
}

#[test]
fn exports_full_relational_json_and_escaped_csv_from_disposable_data() {
    let directory = tempfile::tempdir().unwrap();
    let root = directory.path().join("library");
    let app = start(&root);
    async_runtime::block_on(async {
        let pool = database_pool(&app.state::<DbInstances>()).await.unwrap();
        sqlx::raw_sql(
            "INSERT INTO books(id, title, series_number, review) VALUES (1, 'Book, \"one\"', 1.5, 'markdown'), (2, '=SUM(1)', NULL, NULL);
             UPDATE books SET subtitle = 'Legacy subtitle', isbn = '9780306406157', series_name = 'Archive',
                 composed_year = -420, published_year = 2020, edition_year_confirmed = 1 WHERE id = 1;
             INSERT INTO authors(id, name, bio) VALUES (1, 'Vũ, Ada', 'profile');
             INSERT INTO book_authors VALUES (1, 1);
             INSERT INTO tags VALUES (1, 'Fiction', 'genre'), (2, 'Ideas', 'tag');
             INSERT INTO book_tags VALUES (1, 1), (1, 2);
             INSERT INTO notes(book_id, kind, content, page) VALUES (1, 'quote', 'Words', 8);
             INSERT INTO book_links VALUES (1, 2, 'sequel');"
        ).execute(&pool).await.unwrap();
        let json_file = directory.path().join("library.json");
        let csv_file = directory.path().join("library.csv");
        export::write(&pool, &json_file, &root, &root, ExportFormat::Json)
            .await
            .unwrap();
        export::write(&pool, &csv_file, &root, &root, ExportFormat::Csv)
            .await
            .unwrap();
        assert!(
            export::write(
                &pool,
                &root.join(DATABASE),
                &root,
                &root,
                ExportFormat::Json
            )
            .await
            .is_err()
        );
        let json: Value = serde_json::from_slice(&fs::read(json_file).unwrap()).unwrap();
        assert_eq!(json["formatVersion"], 1);
        let tables = &json["tables"];
        assert_eq!(tables.as_object().unwrap().len(), 7);
        assert_eq!(tables["books"][0]["series_number"], 1.5);
        assert_eq!(tables["books"][0]["subtitle"], "Legacy subtitle");
        assert_eq!(tables["books"][0]["isbn"], "9780306406157");
        assert_eq!(tables["books"][0]["series_name"], "Archive");
        assert_eq!(tables["books"][0]["composed_year"], -420);
        assert_eq!(tables["books"][0]["published_year"], 2020);
        assert_eq!(tables["books"][0]["edition_year_confirmed"], 1);
        assert_eq!(tables["books"][1]["composed_year"], Value::Null);
        assert_eq!(tables["books"][0]["review"], "markdown");
        assert_eq!(tables["books"][1]["subtitle"], Value::Null);
        assert_eq!(tables["authors"][0]["bio"], "profile");
        assert_eq!(tables["notes"][0]["page"], 8);
        assert_eq!(tables["book_links"][0]["relation"], "sequel");
        let csv = fs::read_to_string(csv_file).unwrap();
        assert!(csv.starts_with("id,title,subtitle,isbn,authors,genres,tags,"));
        assert!(
            csv.lines()
                .next()
                .unwrap()
                .ends_with("updated_at,composed_year,edition_year_confirmed")
        );
        assert!(
            csv.contains("\"Legacy subtitle\",\"9780306406157\",\"Vũ, Ada\",\"Fiction\",\"Ideas\"")
        );
        assert!(csv.lines().nth(1).unwrap().ends_with(",-420,1"));
        assert!(csv.contains("2,\"'=SUM(1)\""));
        assert_eq!(csv.matches("\r\n").count(), 3);
        let mode: String = sqlx::query_scalar("PRAGMA journal_mode")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(mode, "wal");
    });
}

#[test]
fn restores_verified_version_two_backup_and_upgrades_it_on_restart() {
    let previous = tempfile::tempdir().unwrap();
    let current = tempfile::tempdir().unwrap();
    let root = current.path();
    let app = start(root);

    async_runtime::block_on(async {
        let pool = SqlitePool::connect_with(
            SqliteConnectOptions::new()
                .filename(previous.path().join(DATABASE))
                .create_if_missing(true),
        )
        .await
        .unwrap();
        let mut migrator = crate::sqlite::app_migrator();
        migrator.migrations.to_mut().truncate(2);
        migrator.run(&pool).await.unwrap();
        sqlx::raw_sql(
            "INSERT INTO books(id, title) VALUES (1, 'From version two'), (2, 'Another book');
             INSERT INTO notes(book_id, kind, content, page) VALUES (1, 'quote', 'Old quote', 84);
             INSERT INTO book_links VALUES (1, 2, 'sequel');",
        )
        .execute(&pool)
        .await
        .unwrap();
        let backup = create_backup(&pool, previous.path(), true).await.unwrap();
        sqlx::query("CREATE TABLE altered(id INTEGER)")
            .execute(&pool)
            .await
            .unwrap();
        let changed = create_backup(&pool, previous.path(), true).await.unwrap();
        pool.close().await;

        let mut pool = database_pool(&app.state::<DbInstances>()).await.unwrap();
        sqlx::query("INSERT INTO books(id, title) VALUES (1, 'Current book')")
            .execute(&pool)
            .await
            .unwrap();
        assert!(
            restore::restore(&mut pool, root, Path::new(&changed.path))
                .await
                .unwrap_err()
                .to_string()
                .contains("incompatible")
        );
        assert_eq!(title(&pool).await, "Current book");
        restore::restore(&mut pool, root, Path::new(&backup.path))
            .await
            .unwrap();
    });

    super::release_library_lock(app.handle());
    drop(app);
    let app = start(root);
    async_runtime::block_on(async {
        let pool = database_pool(&app.state::<DbInstances>()).await.unwrap();
        assert_eq!(title(&pool).await, "From version two");
        let survived: (String, String, i64, i64) = sqlx::query_as(
            "SELECT content, relation, (SELECT MAX(version) FROM _sqlx_migrations),
                (SELECT count(*) FROM reading_positions) FROM notes JOIN book_links USING (book_id)"
        ).fetch_one(&pool).await.unwrap();
        assert_eq!(survived, ("Old quote".into(), "sequel".into(), 6, 0));
        assert_eq!(
            backups(root)
                .iter()
                .filter(|path| path
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .starts_with("bookorner-before-003-"))
                .count(),
            1
        );
        pool.close().await;
    });
}

async fn version_three_rows(connection: &mut SqliteConnection) -> Vec<Vec<String>> {
    let mut rows = Vec::new();
    for query in [
        "SELECT json_array(id, title, subtitle, isbn, language, publisher, published_year,
            page_count, series_name, series_number, status, rating, started_on, finished_on,
            format, source_type, source_detail, location, summary, context, key_takeaway,
            review, cover_path, created_at, updated_at) FROM books ORDER BY id",
        "SELECT json_array(id, name, bio, born_year, died_year, nationality) FROM authors ORDER BY id",
        "SELECT json_array(book_id, author_id) FROM book_authors ORDER BY book_id, author_id",
        "SELECT json_array(id, name, kind) FROM tags ORDER BY id",
        "SELECT json_array(book_id, tag_id) FROM book_tags ORDER BY book_id, tag_id",
        "SELECT json_array(id, book_id, kind, content, page, created_at) FROM notes ORDER BY id",
        "SELECT json_array(book_id, related_book_id, relation) FROM book_links ORDER BY book_id, related_book_id",
        "SELECT json_array(rowid, title, authors, summary, context, review, notes) FROM book_search ORDER BY rowid",
        "SELECT json_array(book_id, current_page, last_opened_at) FROM reading_positions ORDER BY book_id",
        "SELECT json_array(id, book_id, started_at, ended_at, focus_seconds, start_page, end_page) FROM reading_sessions ORDER BY id",
        "SELECT json_array(session_id, activity_date, focus_seconds) FROM reading_session_days ORDER BY session_id, activity_date",
        "SELECT json_array(slot, book_id, draft) FROM reading_timer ORDER BY slot",
    ] {
        rows.push(
            sqlx::query_scalar(query)
                .fetch_all(&mut *connection)
                .await
                .unwrap(),
        );
    }
    rows
}

#[test]
fn upgrades_existing_version_three_data_and_restores_its_zip_without_data_loss() {
    upgrade_and_restore(3);
}

#[test]
fn upgrades_existing_version_four_data_and_restores_its_zip_without_data_loss() {
    upgrade_and_restore(4);
}

#[test]
fn upgrades_existing_version_five_data_and_restores_its_zip_without_data_loss() {
    upgrade_and_restore(5);
}

fn upgrade_and_restore(version: usize) {
    let directory = tempfile::tempdir().unwrap();
    let root = directory.path().join(format!("v{version:03}"));
    let restore_root = directory.path().join("restore");
    let cover = "covers/managed/cover.jpg";
    let thumb = "covers/thumbs/managed/cover.jpg";
    for file in [cover, thumb] {
        let file = root.join(file);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, b"synthetic cover image").unwrap();
    }

    let (before, old_zip) = async_runtime::block_on(async {
        let pool = SqlitePool::connect_with(
            SqliteConnectOptions::new()
                .filename(root.join(DATABASE))
                .create_if_missing(true)
                .foreign_keys(true)
                .journal_mode(sqlx::sqlite::SqliteJournalMode::Wal),
        )
        .await
        .unwrap();
        let mut previous = crate::sqlite::app_migrator();
        previous.migrations.to_mut().truncate(version);
        previous.run(&pool).await.unwrap();
        sqlx::raw_sql(
            "INSERT INTO books(id, title, subtitle, isbn, series_name, series_number, published_year, page_count, review, cover_path)
                VALUES (1, 'Old work', 'Legacy subtitle', '9780306406157', 'Archive', 2.5, 1920, 210, 'A review', 'managed/cover.jpg');
             INSERT INTO books(id, title) VALUES (2, 'Companion');
             INSERT INTO authors(id, name) VALUES (7, 'Ada'), (22, 'Grace');
             INSERT INTO book_authors VALUES (1, 7), (1, 22), (2, 7);
             INSERT INTO tags(id, name, kind) VALUES (12, 'History', 'genre');
             INSERT INTO book_tags VALUES (1, 12);
             INSERT INTO notes(id, book_id, kind, content, page) VALUES
                (31, 1, 'note', 'A note', 80), (32, 1, 'quote', 'A quote', 84);
             INSERT INTO book_links VALUES (1, 2, 'companion');
             INSERT INTO reading_positions VALUES (1, 84, '2026-12-02T17:00:00Z');
             INSERT INTO reading_sessions VALUES ('saved-session', 1, '2026-12-02T17:00:00Z', '2026-12-02T17:25:00Z', 1500, 70, 84);
             INSERT INTO reading_session_days VALUES ('saved-session', '2026-12-03', 1500);"
        ).execute(&pool).await.unwrap();
        let pending = serde_json::json!({
            "id": "pending-session",
            "bookId": 1,
            "startedAt": 1796232600000_i64,
            "startPage": 84,
            "segments": [{
                "start": 1796232600000_i64,
                "end": 1796232900000_i64,
                "timeZone": "Asia/Ho_Chi_Minh"
            }],
            "phase": { "kind": "review", "at": 1796232900000_i64, "endingPage": "96" }
        });
        sqlx::query("INSERT INTO reading_timer VALUES (1, 1, ?)")
            .bind(pending.to_string())
            .execute(&pool)
            .await
            .unwrap();
        if version >= 4 {
            sqlx::query(
                "UPDATE books SET composed_year = -511, edition_year_confirmed = 1 WHERE id = 1",
            )
            .execute(&pool)
            .await
            .unwrap();
        }
        let rows = version_three_rows(&mut *pool.acquire().await.unwrap()).await;
        let zip = create_backup(&pool, &root, true).await.unwrap();
        pool.close().await;
        (rows, PathBuf::from(zip.path))
    });

    {
        let app = start(&restore_root);
        async_runtime::block_on(async {
            let mut pool = database_pool(&app.state::<DbInstances>()).await.unwrap();
            restore::restore(&mut pool, &restore_root, &old_zip)
                .await
                .unwrap();
        });
        super::release_library_lock(app.handle());
    }

    for root in [&root, &restore_root] {
        for _ in 0..2 {
            let app = start(root);
            async_runtime::block_on(async {
                let pool = database_pool(&app.state::<DbInstances>()).await.unwrap();
                assert_eq!(
                    version_three_rows(&mut *pool.acquire().await.unwrap()).await,
                    before
                );
                let years: (i64, Option<i64>, bool) = sqlx::query_as(
                    "SELECT published_year, composed_year, edition_year_confirmed FROM books WHERE id = 1",
                )
                .fetch_one(&pool)
                .await
                .unwrap();
                assert_eq!(
                    years,
                    if version >= 4 {
                        (1920, Some(-511), true)
                    } else {
                        (1920, None, false)
                    }
                );
                let indexes: (bool, bool) = sqlx::query_as(
                    "SELECT EXISTS (SELECT 1 FROM pragma_index_list('authors') WHERE name = 'idx_authors_name' AND [unique]=0),
                            EXISTS (SELECT 1 FROM pragma_index_list('book_authors') WHERE name = 'idx_book_authors_author')",
                ).fetch_one(&pool).await.unwrap();
                assert_eq!(indexes, (true, true));
                let versions: Vec<i64> = sqlx::query_scalar(
                    "SELECT version FROM _sqlx_migrations WHERE success ORDER BY version",
                )
                .fetch_all(&pool)
                .await
                .unwrap();
                assert_eq!(versions, [1, 2, 3, 4, 5, 6]);
                let integrity: String = sqlx::query_scalar("PRAGMA integrity_check")
                    .fetch_one(&pool)
                    .await
                    .unwrap();
                assert_eq!(integrity, "ok");
                assert!(
                    sqlx::query("PRAGMA foreign_key_check")
                        .fetch_optional(&pool)
                        .await
                        .unwrap()
                        .is_none()
                );

                let pre_upgrade: Vec<_> = backups(root)
                    .into_iter()
                    .filter(|path| {
                        path.file_name()
                            .unwrap()
                            .to_string_lossy()
                            .starts_with(&format!("bookorner-before-{:03}-", version + 1))
                    })
                    .collect();
                assert_eq!(pre_upgrade.len(), 1);
                super::migration_backup::verify_integrity(&pre_upgrade[0])
                    .await
                    .unwrap();
                let mut backup = super::migration_backup::open_read_only(&pre_upgrade[0])
                    .await
                    .unwrap();
                let max_version: i64 =
                    sqlx::query_scalar("SELECT MAX(version) FROM _sqlx_migrations")
                        .fetch_one(&mut backup)
                        .await
                        .unwrap();
                assert_eq!(max_version, version as i64);
                assert_eq!(version_three_rows(&mut backup).await, before);
                assert_eq!(
                    fs::read(root.join(cover)).unwrap(),
                    b"synthetic cover image"
                );
                assert_eq!(
                    fs::read(root.join(thumb)).unwrap(),
                    b"synthetic cover image"
                );
                pool.close().await;
            });
            super::release_library_lock(app.handle());
        }
    }
}
