use std::{collections::HashSet, path::Path};

use sqlx::SqlitePool;
use tauri::{AppHandle, Manager, Runtime, State};
use tauri_plugin_sql::DbInstances;

use crate::covers::{
    CleanupReport, CoverFiles, CoverStorage, JpegImageProcessor, referenced_filename,
    resolved_filename,
};

use super::database_pool;

#[tauri::command]
pub(crate) async fn delete_book<R: Runtime>(
    app: AppHandle<R>,
    instances: State<'_, DbInstances>,
    storage: State<'_, CoverStorage>,
    id: i64,
) -> Result<bool, String> {
    let pool = database_pool(&instances).await?;
    let deleted = delete(&pool, id).await.map_err(|error| error.to_string())?;
    if let (Some(Some(path)), Ok(root)) = (&deleted, app.path().app_data_dir()) {
        remove_released_cover(&pool, storage.0, &root, path).await;
    }
    Ok(deleted.is_some())
}

async fn delete(pool: &SqlitePool, id: i64) -> Result<Option<Option<String>>, sqlx::Error> {
    sqlx::query_scalar("DELETE FROM books WHERE id = ? RETURNING cover_path")
        .bind(id)
        .fetch_optional(pool)
        .await
}

#[tauri::command]
pub(crate) async fn cleanup_covers<R: Runtime>(
    app: AppHandle<R>,
    instances: State<'_, DbInstances>,
    storage: State<'_, CoverStorage>,
) -> Result<CleanupReport, String> {
    let pool = database_pool(&instances).await?;
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    cleanup(&pool, storage.0, &root, None).await
}

async fn cleanup(
    pool: &SqlitePool,
    storage: CoverFiles<JpegImageProcessor>,
    root: &Path,
    filename: Option<&str>,
) -> Result<CleanupReport, String> {
    // Prevent saves and deletes from changing references while files are removed.
    let mut transaction = pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(|error| error.to_string())?;
    let paths: Vec<String> =
        sqlx::query_scalar("SELECT cover_path FROM books WHERE cover_path IS NOT NULL")
            .fetch_all(&mut *transaction)
            .await
            .map_err(|error| error.to_string())?;
    let references: HashSet<_> = paths
        .iter()
        .filter_map(|path| referenced_filename(path).or_else(|| resolved_filename(root, path)))
        .collect();
    let report = storage
        .remove_unreferenced(root, &references, filename)
        .map_err(|error| error.to_string())?;
    transaction
        .commit()
        .await
        .map_err(|error| error.to_string())?;
    Ok(report)
}

pub(crate) async fn remove_released_cover(
    pool: &SqlitePool,
    storage: CoverFiles<JpegImageProcessor>,
    root: &Path,
    previous: &str,
) {
    if let Some(filename) = referenced_filename(previous) {
        // The book change has already committed. Settings can retry any failed file removals.
        let _ = cleanup(pool, storage, root, Some(&filename)).await;
    }
}

#[cfg(test)]
mod tests {
    use std::{fs, path::Path};

    use image::{Rgb, RgbImage};
    use serde_json::{Value, json};
    use tauri::{
        Manager, WebviewWindowBuilder,
        ipc::{CallbackFn, InvokeBody},
        test::{INVOKE_KEY, get_ipc_response, mock_builder, mock_context, noop_assets},
        utils::config::AppDirectoriesOverride,
        webview::InvokeRequest,
    };

    use super::{CoverFiles, JpegImageProcessor};

    fn image_file(path: &Path, width: u32, height: u32, tint: u8) {
        RgbImage::from_fn(width, height, |x, y| Rgb([x as u8, y as u8, tint]))
            .save(path)
            .unwrap();
    }

    #[test]
    fn covers_share_files_and_cleanup_preserves_referenced_and_original_images() {
        let directory = tempfile::tempdir().unwrap();
        let original = directory.path().join("cover.png");
        let duplicate = directory.path().join("copy.png");
        let replacement = directory.path().join("replacement.png");
        let invalid = directory.path().join("invalid.jpg");
        image_file(&original, 900, 1200, 30);
        fs::copy(&original, &duplicate).unwrap();
        image_file(&replacement, 160, 240, 80);
        fs::write(&invalid, "This is not a JPEG.").unwrap();
        let original_bytes = fs::read(&original).unwrap();
        let replacement_bytes = fs::read(&replacement).unwrap();

        let mut context = mock_context(noop_assets());
        let config = context.config_mut();
        config.app.app_directories_override =
            Some(AppDirectoriesOverride::Root(directory.path().join("app")));
        config.plugins.0.insert(
            "sql".into(),
            json!({ "preload": [crate::sqlite::DATABASE_URL] }),
        );
        let app = crate::register_app(mock_builder()).build(context).unwrap();
        let root = app.path().app_data_dir().unwrap();
        let webview = WebviewWindowBuilder::new(&app, "main", Default::default())
            .build()
            .unwrap();
        let invoke = |command: &str, body: Value| {
            get_ipc_response(
                &webview,
                InvokeRequest {
                    cmd: command.into(),
                    callback: CallbackFn(0),
                    error: CallbackFn(1),
                    url: if cfg!(windows) {
                        "http://tauri.localhost"
                    } else {
                        "tauri://localhost"
                    }
                    .parse()
                    .unwrap(),
                    body: InvokeBody::Json(body),
                    headers: Default::default(),
                    invoke_key: INVOKE_KEY.into(),
                },
            )
            .map(|response| response.deserialize::<Value>().unwrap())
        };
        let submit = |id: Value, title: &str, change: Value| {
            invoke(
                "save_book",
                json!({
                    "id": id,
                    "details": { "title": title, "status": "reading", "authorSelections": [if title == "First" {
                        json!({"kind": "new", "profile": {"name": "Ada"}})
                    } else { json!({"kind": "existing", "id": 1}) }] },
                    "coverChange": change
                }),
            )
        };
        let replace = |path: &Path| json!({ "kind": "replace", "source": path });

        let first = submit(Value::Null, "First", replace(&original)).unwrap();
        let second = submit(Value::Null, "Second", replace(&duplicate)).unwrap();
        let path = first["coverPath"].as_str().unwrap();
        assert_eq!(second["coverPath"], path);
        let full = root.join("covers").join(path);
        let thumbnail = root.join("covers/thumbs").join(path);
        assert_eq!(image::image_dimensions(&full).unwrap(), (600, 800));
        assert_eq!(image::image_dimensions(&thumbnail).unwrap(), (200, 267));
        assert_eq!(fs::read_dir(full.parent().unwrap()).unwrap().count(), 1);
        assert_eq!(
            fs::read_dir(thumbnail.parent().unwrap()).unwrap().count(),
            1
        );

        assert!(submit(first["id"].clone(), "Invalid", replace(&invalid)).is_err());
        assert!(
            invoke(
                "save_book",
                json!({
                    "id": first["id"],
                    "details": { "title": "Rollback", "status": "invalid", "authorSelections": [{"kind": "existing", "id": 1}] },
                    "coverChange": replace(&replacement)
                })
            )
            .is_err()
        );
        assert_eq!(
            submit(first["id"].clone(), "Metadata edit", Value::Null).unwrap()["coverPath"],
            path
        );
        assert!(full.is_file() && thumbnail.is_file());

        let first = submit(first["id"].clone(), "New cover", replace(&replacement)).unwrap();
        let new_full = root
            .join("covers")
            .join(first["coverPath"].as_str().unwrap());
        assert_ne!(new_full, full);
        assert_eq!(image::image_dimensions(&new_full).unwrap(), (160, 240));
        assert!(full.is_file() && thumbnail.is_file());

        let orphan_path = directory.path().join("orphan.png");
        image_file(&orphan_path, 80, 100, 120);
        let storage = CoverFiles(JpegImageProcessor);
        let orphan = storage.prepare(&root, &orphan_path).unwrap();
        storage.publish(&root, &orphan).unwrap();
        let staged = full.parent().unwrap().join(".bookorner-cover-aBc123.tmp");
        fs::write(&staged, b"partial").unwrap();
        let expected_bytes = (orphan.full.len() + orphan.thumbnail.len() + b"partial".len()) as u64;
        let foreign =
            full.parent()
                .unwrap()
                .join(format!("{}-{}.jpg", "0".repeat(32), "1".repeat(32)));
        fs::write(&foreign, b"An unrelated file.").unwrap();
        let legacy = root.join("covers/legacy.webp");
        fs::write(&legacy, b"An earlier cover.").unwrap();

        assert_eq!(
            invoke("cleanup_covers", json!({})).unwrap(),
            json!({ "filesRemoved": 3, "bytesFreed": expected_bytes, "filesFailed": 0 })
        );
        assert!(full.is_file() && thumbnail.is_file() && new_full.is_file());
        assert!(foreign.is_file() && legacy.is_file());
        assert!(orphan_path.is_file());

        assert_eq!(
            invoke("delete_book", json!({ "id": second["id"] })).unwrap(),
            true
        );
        assert!(!full.exists() && !thumbnail.exists());
        assert!(new_full.is_file());

        let first = submit(
            first["id"].clone(),
            "Another replacement",
            replace(&original),
        )
        .unwrap();
        assert_eq!(first["coverPath"], path);
        assert!(!new_full.exists());
        assert!(full.is_file() && thumbnail.is_file());

        let cleared = submit(first["id"].clone(), "No cover", json!({ "kind": "remove" })).unwrap();
        assert!(cleared["coverPath"].is_null());
        assert!(!full.exists() && !thumbnail.exists());
        assert_eq!(fs::read(original).unwrap(), original_bytes);
        assert_eq!(fs::read(duplicate).unwrap(), original_bytes);
        assert_eq!(fs::read(replacement).unwrap(), replacement_bytes);
        assert_eq!(
            invoke("cleanup_covers", json!({})).unwrap()["filesRemoved"],
            0
        );
    }
}
