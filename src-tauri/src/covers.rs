mod files;
mod image_processor;

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Runtime, async_runtime};
use tauri_plugin_dialog::DialogExt;

pub(crate) use files::{CleanupReport, CoverFiles, referenced_filename, resolved_filename};
pub(crate) use image_processor::{CoverError, JpegImageProcessor, ProcessedCover};

pub(crate) struct CoverStorage(pub(crate) CoverFiles<JpegImageProcessor>);

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum CoverChange {
    Replace { source: PathBuf },
    Remove,
}

#[derive(Serialize)]
pub(crate) struct CoverSelection {
    source: PathBuf,
    name: String,
}

#[tauri::command]
pub(crate) async fn pick_cover<R: Runtime>(
    app: AppHandle<R>,
) -> Result<Option<CoverSelection>, String> {
    let selected = app
        .dialog()
        .file()
        .set_title("Choose a book cover")
        .add_filter("Cover images", &["jpg", "jpeg", "png", "webp"])
        .blocking_pick_file();
    let Some(path) = selected else {
        return Ok(None);
    };
    let source = path.into_path().map_err(|error| error.to_string())?;
    let name = source
        .file_name()
        .ok_or("Choose a cover image file.")?
        .to_string_lossy()
        .into_owned();
    Ok(Some(CoverSelection { source, name }))
}

pub(crate) async fn prepare_cover(
    storage: CoverFiles<JpegImageProcessor>,
    root: PathBuf,
    change: CoverChange,
) -> Result<Option<ProcessedCover>, String> {
    let CoverChange::Replace { source } = change else {
        return Ok(None);
    };
    async_runtime::spawn_blocking(move || storage.prepare(&root, &source))
        .await
        .map_err(|error| error.to_string())?
        .map(Some)
        .map_err(|error| {
            format!("Could not read the cover image. Choose a JPEG, PNG, or WebP file. {error}")
        })
}
