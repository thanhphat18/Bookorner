mod sqlite;

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

fn register_app<R: tauri::Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    sqlite::register(builder).invoke_handler(tauri::generate_handler![
        greet,
        sqlite::book_write::save_book,
        sqlite::tag_write::attach_book_tag
    ])
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    register_app(tauri::Builder::default().plugin(tauri_plugin_opener::init()))
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
