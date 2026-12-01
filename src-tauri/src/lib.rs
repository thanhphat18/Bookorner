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
        .manage(covers::CoverStorage(covers::CoverFiles(
            covers::JpegImageProcessor,
        )))
        .invoke_handler(tauri::generate_handler![
            greet,
            sqlite::author_write::merge_authors,
            sqlite::book_write::save_book,
            sqlite::tag_write::attach_book_tag,
            covers::pick_cover,
            sqlite::cover_write::cleanup_covers,
            sqlite::cover_write::delete_book
        ])
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    register_app(tauri::Builder::default().plugin(tauri_plugin_opener::init()))
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
