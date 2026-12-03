use super::{BatchResult, ReviewContext, parse_request, review, save};
use crate::sqlite::app_migrator;
use serde_json::{Value, json};
use sqlx::{SqlitePool, sqlite::SqlitePoolOptions};
use std::time::Instant;
use tauri::async_runtime;

const REQUEST: &str = "90000000000040008000000000000001";
const NEXT: &str = "90000000000040008000000000000002";

async fn fixture() -> SqlitePool {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    seed(&pool).await;
    pool
}

async fn seed(pool: &SqlitePool) {
    app_migrator().run(pool).await.unwrap();
    sqlx::raw_sql(
        "INSERT INTO books(id,title,isbn,published_year,language,publisher,rating,review)
           VALUES (1,'Original edition','9780306406157',1991,'English','Fixture Press',5,'Personal review');
         INSERT INTO books(id,title) VALUES (2,'Related work');
         INSERT INTO authors(id,name,bio) VALUES (5,'Alex Reed','Saved profile'),(6,'Alex Reed','Different person'),(7,'Coauthor',NULL);
         INSERT INTO book_authors VALUES (1,5),(1,7);
         INSERT INTO notes(book_id,content) VALUES (1,'Personal note');",
    ).execute(pool).await.unwrap();
}

fn entry(key: usize, title: &str, authors: Value) -> Value {
    json!({
        "key": key,
        "book": {"title": title, "status": "want_to_read", "authorSelections": authors},
        "genres": [], "tags": [], "notes": [], "links": [], "acknowledgements": []
    })
}

fn existing(id: i64) -> Value {
    json!({"kind": "existing", "id": id})
}

async fn counts(pool: &SqlitePool) -> (i64, i64, i64, i64, i64, i64, i64) {
    sqlx::query_as(
        "SELECT (SELECT count(*) FROM books), (SELECT count(*) FROM authors),
         (SELECT count(*) FROM book_authors), (SELECT count(*) FROM notes), (SELECT count(*) FROM tags),
         (SELECT count(*) FROM book_links), (SELECT count(*) FROM import_receipts)",
    ).fetch_one(pool).await.unwrap()
}

#[test]
fn detects_duplicates_by_id_of_all_coauthors_and_rechecks_exact_warning_set() {
    async_runtime::block_on(async {
        let pool = fixture().await;
        let same = entry(
            0,
            "ＯＲＩＧＩＮＡＬ   edition",
            json!([existing(7), existing(5)]),
        );
        let other = entry(1, "Original edition", json!([existing(6), existing(7)]));
        let reordered = entry(2, "Original edition", json!([existing(5), existing(7)]));
        let mut isbn = entry(3, "Different title", json!([]));
        isbn["book"]["isbn"] = json!("0306406152");
        let mut payload = json!({ "entries": [same, other, reordered, isbn], "skipped": 1 });

        let mut connection = pool.acquire().await.unwrap();
        let context = ReviewContext::load(&mut connection).await.unwrap();
        let report = review(&parse_request(payload.clone()).unwrap(), &context);
        assert_eq!(report[0].warnings.len(), 3);
        assert_eq!(report[0].warnings[0].reason, "title and authors");
        assert_eq!(report[0].warnings[0].candidate.edition_year, Some(1991));
        assert!(
            report[0]
                .warnings
                .iter()
                .any(|w| w.candidate.entry_key == Some(2) && w.reason == "title and authors")
        );
        assert!(report[1].warnings.iter().all(|w| w.reason == "title only"));
        assert_eq!(report[3].warnings[0].reason, "ISBN");
        assert!(report.iter().all(|x| x.errors.is_empty()));
        drop(connection);

        assert!(matches!(
            save(&pool, REQUEST, payload.clone()).await.unwrap(),
            BatchResult::Review { .. }
        ));
        assert_eq!(counts(&pool).await, (2, 3, 2, 1, 0, 0, 0));

        for row in report {
            payload["entries"][row.key]["acknowledgements"] = json!(
                row.warnings
                    .iter()
                    .map(|warning| &warning.token)
                    .collect::<Vec<_>>()
            );
        }
        sqlx::query("UPDATE books SET published_year=1992 WHERE id=1")
            .execute(&pool)
            .await
            .unwrap();
        let BatchResult::Review { entries } = save(&pool, REQUEST, payload.clone()).await.unwrap()
        else {
            panic!("a changed edition must be reviewed again");
        };
        for review in entries {
            payload["entries"][review.key]["acknowledgements"] = json!(
                review
                    .warnings
                    .iter()
                    .map(|warning| &warning.token)
                    .collect::<Vec<_>>()
            );
        }
        assert!(matches!(
            save(&pool, REQUEST, payload).await.unwrap(),
            BatchResult::Saved {
                created: 4,
                skipped: 1
            }
        ));
        let original: (String, i64, String) =
            sqlx::query_as("SELECT title, rating, review FROM books WHERE id=1")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(
            original,
            ("Original edition".into(), 5, "Personal review".into())
        );
        assert_eq!(counts(&pool).await.0, 6);
    });
}

#[test]
fn rolls_back_every_side_effect_and_reconciles_a_repeated_request() {
    async_runtime::block_on(async {
        let pool = fixture().await;
        let shared = json!({"kind": "new", "batchKey": "0-0", "profile": {"name":"Alex Reed","bio":"New identity"}});
        let mut first = entry(0, "Imported one", json!([existing(5), shared]));
        first["genres"] = json!(["History"]);
        first["tags"] = json!(["Society", "society"]);
        first["notes"] = json!([{"kind":"quote","content":"Chosen quote","page":null}]);
        first["links"] = json!([{"targetId":2,"relation":"companion"}]);
        let mut second = entry(1, "Imported two", json!([shared, existing(5)]));
        second["notes"] = json!([{"kind":"idea","content":"Injected","page":null}]);
        let payload = json!({"entries":[first, second], "skipped":0});

        sqlx::raw_sql(
            "CREATE TRIGGER fail_second_note BEFORE INSERT ON notes WHEN new.content='Injected'
             BEGIN SELECT RAISE(ABORT,'fixture failure'); END;",
        )
        .execute(&pool)
        .await
        .unwrap();
        let BatchResult::Rejected { message } =
            save(&pool, REQUEST, payload.clone()).await.unwrap()
        else {
            panic!("batch should roll back");
        };
        assert!(message.contains("Entry 2"));
        assert_eq!(counts(&pool).await, (2, 3, 2, 1, 0, 0, 0));
        assert!(
            sqlx::query("SELECT rowid FROM book_search WHERE book_search MATCH 'Chosen'")
                .fetch_optional(&pool)
                .await
                .unwrap()
                .is_none()
        );
        sqlx::query("DROP TRIGGER fail_second_note")
            .execute(&pool)
            .await
            .unwrap();
        for _ in 0..2 {
            assert!(matches!(
                save(&pool, REQUEST, payload.clone()).await.unwrap(),
                BatchResult::Saved {
                    created: 2,
                    skipped: 0
                }
            ));
        }
        let mut different = payload.clone();
        different["skipped"] = json!(1);
        assert!(matches!(
            save(&pool, REQUEST, different).await.unwrap(),
            BatchResult::Rejected { .. }
        ));
        assert_eq!(counts(&pool).await, (4, 4, 6, 3, 2, 1, 1));
        let reused: Vec<(i64, i64)> = sqlx::query_as(
            "SELECT author_id, count(*) FROM book_authors WHERE book_id>2 GROUP BY author_id ORDER BY author_id",
        ).fetch_all(&pool).await.unwrap();
        assert_eq!(reused, [(5, 2), (8, 2)]);
        let link: (i64, i64, String) =
            sqlx::query_as("SELECT book_id, related_book_id, relation FROM book_links")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(link, (3, 2, "companion".into()));
        let personal: String = sqlx::query_scalar("SELECT content FROM notes WHERE book_id=1")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(personal, "Personal note");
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
fn refuses_stale_identities_and_missing_links_without_writing() {
    async_runtime::block_on(async {
        let pool = fixture().await;
        let mut bad = entry(12, "Test", json!([existing(99)]));
        bad["links"] = json!([{"targetId":99}]);
        let BatchResult::Review { entries } =
            save(&pool, NEXT, json!({"entries":[bad]})).await.unwrap()
        else {
            panic!("stale references must return to review");
        };
        assert_eq!(entries[0].key, 12);
        assert_eq!(entries[0].errors.len(), 2);
        assert_eq!(counts(&pool).await, (2, 3, 2, 1, 0, 0, 0));
    });
}

#[test]
fn measures_a_fifty_book_import_and_rejects_a_larger_request() {
    async_runtime::block_on(async {
        let fixture = tempfile::tempdir().unwrap();
        let pool = SqlitePoolOptions::new()
            .connect_with(
                sqlx::sqlite::SqliteConnectOptions::new()
                    .filename(fixture.path().join("batch.db"))
                    .create_if_missing(true)
                    .foreign_keys(true)
                    .journal_mode(sqlx::sqlite::SqliteJournalMode::Wal),
            )
            .await
            .unwrap();
        seed(&pool).await;
        let entries: Vec<_> = (0..50)
            .map(|key| {
                let mut book = entry(
                    key,
                    &format!("Fictional QA book {key}"),
                    json!([existing(5)]),
                );
                book["tags"] = json!(["Synthetic"]);
                book["notes"] =
                    json!([{"kind":"idea","content":"Synthetic reading idea","page":null}]);
                book
            })
            .collect();
        let mut too_many = entries.clone();
        too_many.push(entry(50, "Too many", json!([])));
        assert!(matches!(
            save(&pool, NEXT, json!({"entries":too_many}))
                .await
                .unwrap(),
            BatchResult::Rejected { .. }
        ));
        assert!(matches!(
            save(&pool, NEXT, json!({"entries":[]})).await.unwrap(),
            BatchResult::Rejected { .. }
        ));
        let started = Instant::now();
        assert!(matches!(
            save(&pool, REQUEST, json!({"entries":entries}))
                .await
                .unwrap(),
            BatchResult::Saved {
                created: 50,
                skipped: 0
            }
        ));
        println!(
            "50-book synthetic SQLite import with one saved author, one tag and one note per book: {:.2?}",
            started.elapsed()
        );
        assert_eq!(counts(&pool).await, (52, 3, 52, 51, 1, 0, 1));
    });
}
