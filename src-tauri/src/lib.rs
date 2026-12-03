mod covers;
mod sqlite;

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

fn register_app<R: tauri::Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    sqlite::register(builder)
        .plugin(tauri_plugin_dialog::init())
        .manage(sqlite::maintenance::Maintenance::default())
        .manage(covers::CoverStorage(covers::CoverFiles(
            covers::JpegImageProcessor,
        )))
        .invoke_handler(tauri::generate_handler![
            greet,
            sqlite::author_write::change_author,
            sqlite::book_write::save_book,
            sqlite::import_write::review_import,
            sqlite::import_write::save_import_batch,
            sqlite::import_write::import_receipt,
            sqlite::reading_write::save_reading_position,
            sqlite::reading_write::save_reading_session,
            sqlite::tag_write::attach_book_tag,
            covers::pick_cover,
            sqlite::cover_write::cleanup_covers,
            sqlite::cover_write::delete_book,
            sqlite::maintenance::create_backup_zip,
            sqlite::maintenance::restore_backup_zip,
            sqlite::maintenance::export_library,
            sqlite::maintenance::storage_usage,
            sqlite::maintenance::vacuum_database
        ])
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    register_app(tauri::Builder::default().plugin(tauri_plugin_opener::init()))
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
