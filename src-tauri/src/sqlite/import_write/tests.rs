use serde_json::{Value, json};
use tauri::{
    Manager, WebviewWindowBuilder, async_runtime,
    ipc::{CallbackFn, InvokeBody},
    test::{INVOKE_KEY, get_ipc_response, mock_builder, mock_context, noop_assets},
    utils::config::AppDirectoriesOverride,
    webview::InvokeRequest,
};
use tauri_plugin_sql::DbInstances;

use crate::sqlite::{DATABASE_URL, database_pool};

#[test]
fn imports_into_a_new_book_atomically_without_touching_existing_personal_data() {
    let directory = tempfile::tempdir().unwrap();
    let mut context = mock_context(noop_assets());
    let config = context.config_mut();
    config.app.app_directories_override =
        Some(AppDirectoriesOverride::Root(directory.path().into()));
    config
        .plugins
        .0
        .insert("sql".into(), json!({ "preload": [DATABASE_URL] }));
    let app = crate::register_app(mock_builder()).build(context).unwrap();
    let pool = async_runtime::block_on(database_pool(&app.state::<DbInstances>())).unwrap();
    async_runtime::block_on(async {
        sqlx::raw_sql(
            "INSERT INTO books (id, title, isbn, rating, review) VALUES (1, 'Existing', '9780306406157', 5, 'My review');
             INSERT INTO authors (id, name, bio) VALUES (1, 'Édith', 'Original biography');
             INSERT INTO book_authors VALUES (1, 1);
             INSERT INTO tags (id, name, kind) VALUES (1, 'History', 'genre'), (2, 'Society', 'tag');
             INSERT INTO notes (book_id, kind, content) VALUES (1, 'note', 'My personal note');",
        )
        .execute(&pool)
        .await
        .unwrap();
    });

    let webview = WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .unwrap();
    let submit = |id: Value, title: &str, authors: Value, notes: Value, acknowledged: &[i64]| {
        get_ipc_response(
            &webview,
            InvokeRequest {
                cmd: "save_book".into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: if cfg!(windows) {
                    "http://tauri.localhost"
                } else {
                    "tauri://localhost"
                }
                .parse()
                .unwrap(),
                body: InvokeBody::Json(json!({
                    "id": id,
                    "details": {
                        "title": title, "isbn": "0306406152", "status": "want_to_read",
                        "summary": "Factual summary",
                        "authorSelections": authors,
                    },
                    "imported": {
                        "genres": ["history"], "tags": ["society", "SOCIETY", "New theme"],
                        "notes": notes, "acknowledgedIds": acknowledged,
                    }
                })),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.into(),
            },
        )
        .map(|response| response.deserialize::<Value>().unwrap())
    };

    assert!(
        submit(
            json!(1),
            "Overwrite",
            json!([{"kind": "existing", "id": 1}]),
            json!([]),
            &[]
        )
        .is_err()
    );

    let initial_matches = submit(
        Value::Null,
        "Imported edition",
        json!([{"kind": "existing", "id": 1}]),
        json!([]),
        &[],
    )
    .unwrap();
    assert_eq!(
        initial_matches["duplicates"],
        json!([
            { "id": 1, "title": "Existing", "authors": ["Édith"], "reason": "ISBN" },
        ])
    );

    // Another writer inserts a title-and-author match after the user sees the first warning.
    async_runtime::block_on(async {
        sqlx::raw_sql(
            "INSERT INTO books (id, title) VALUES (2, 'IMPORTED   edition'), (3, 'Imported edition');
             INSERT INTO authors (id, name) VALUES (2, 'Other Author');
             INSERT INTO book_authors VALUES (2, 1), (3, 2);",
        )
        .execute(&pool)
        .await
        .unwrap();
    });

    let new_matches = submit(
        Value::Null,
        "Imported edition",
        json!([{"kind": "existing", "id": 1}]),
        json!([]),
        &[1],
    )
    .unwrap();
    assert_eq!(
        new_matches["duplicates"],
        json!([
            { "id": 1, "title": "Existing", "authors": ["Édith"], "reason": "ISBN" },
            { "id": 2, "title": "IMPORTED   edition", "authors": ["Édith"], "reason": "title and author" },
        ])
    );

    let imported = submit(
        Value::Null,
        "Imported edition",
        json!([{"kind": "existing", "id": 1}, {"kind": "new", "profile": {
            "name": "New Author", "bio": "New biography", "nationality": "British", "bornYear": 1910, "diedYear": 1990
        }}]),
        json!([
            { "kind": "idea", "content": "Starter idea note", "page": null },
            { "kind": "quote", "content": "Confirmed quotation", "page": null }
        ]),
        &[1, 2],
    )
    .unwrap();
    let book_id = imported["id"].as_i64().unwrap();
    assert_eq!(book_id, 4);

    assert!(
        submit(
            Value::Null,
            "Rollback",
            json!([{"kind": "new", "profile": {"name": "Rollback Author"}}]),
            json!([{ "kind": "invalid", "content": "Invalid note kind" }]),
            &[1, book_id],
        )
        .is_err()
    );

    async_runtime::block_on(async {
        let original: (String, i64, String, String) = sqlx::query_as(
            "SELECT title, rating, review, content FROM books JOIN notes ON book_id = books.id WHERE books.id = 1",
        ).fetch_one(&pool).await.unwrap();
        assert_eq!(
            original,
            (
                "Existing".into(),
                5,
                "My review".into(),
                "My personal note".into()
            )
        );
        let author_profiles: Vec<(String, String, Option<i64>)> = sqlx::query_as(
            "SELECT name, bio, born_year FROM authors JOIN book_authors ON authors.id = author_id WHERE book_id = ? ORDER BY authors.id",
        ).bind(book_id).fetch_all(&pool).await.unwrap();
        assert_eq!(
            author_profiles,
            vec![
                ("Édith".into(), "Original biography".into(), None),
                ("New Author".into(), "New biography".into(), Some(1910))
            ],
        );
        let tag_ids: Vec<i64> =
            sqlx::query_scalar("SELECT tag_id FROM book_tags WHERE book_id = ? ORDER BY tag_id")
                .bind(book_id)
                .fetch_all(&pool)
                .await
                .unwrap();
        assert_eq!(tag_ids, vec![1, 2, 3]);
        let notes: Vec<(String, String)> =
            sqlx::query_as("SELECT kind, content FROM notes WHERE book_id = ? ORDER BY id")
                .bind(book_id)
                .fetch_all(&pool)
                .await
                .unwrap();
        assert_eq!(
            notes,
            vec![
                ("idea".into(), "Starter idea note".into()),
                ("quote".into(), "Confirmed quotation".into())
            ]
        );
        let counts: (i64, i64, i64, i64) = sqlx::query_as(
            "SELECT (SELECT count(*) FROM books), (SELECT count(*) FROM authors), (SELECT count(*) FROM tags), (SELECT count(*) FROM book_links)",
        ).fetch_one(&pool).await.unwrap();
        assert_eq!(counts, (4, 3, 3, 0));
        let indexed: i64 =
            sqlx::query_scalar("SELECT rowid FROM book_search WHERE book_search MATCH 'quotation'")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(indexed, book_id);
        pool.close().await;
    });
}
