use std::{
    collections::HashMap,
    io::{BufWriter, Write},
    path::Path,
};

use serde_json::{Map, Value, json};
use sqlx::{Column, Row, SqlitePool, TypeInfo, ValueRef, sqlite::SqliteRow};

use super::{ExportFormat, Result, invalid, sync_directory};

const TABLES: [(&str, &str); 7] = [
    ("books", "SELECT * FROM books ORDER BY id"),
    ("authors", "SELECT * FROM authors ORDER BY id"),
    (
        "book_authors",
        "SELECT * FROM book_authors ORDER BY book_id, author_id",
    ),
    ("tags", "SELECT * FROM tags ORDER BY id"),
    (
        "book_tags",
        "SELECT * FROM book_tags ORDER BY book_id, tag_id",
    ),
    ("notes", "SELECT * FROM notes ORDER BY id"),
    (
        "book_links",
        "SELECT * FROM book_links ORDER BY book_id, related_book_id",
    ),
];

const BOOK_COLUMNS: &[&str] = &[
    "id",
    "title",
    "subtitle",
    "isbn",
    "authors",
    "genres",
    "tags",
    "language",
    "publisher",
    "published_year",
    "page_count",
    "series_name",
    "series_number",
    "status",
    "rating",
    "started_on",
    "finished_on",
    "format",
    "source_type",
    "source_detail",
    "location",
    "summary",
    "context",
    "key_takeaway",
    "review",
    "cover_path",
    "created_at",
    "updated_at",
    "composed_year",
    "edition_year_confirmed",
];

pub(super) async fn write(
    pool: &SqlitePool,
    destination: &Path,
    config: &Path,
    root: &Path,
    format: ExportFormat,
) -> Result<()> {
    let parent = destination
        .parent()
        .ok_or_else(|| invalid("Choose an export folder."))?
        .canonicalize()?;
    for protected in [config, root] {
        if protected.exists() && parent.starts_with(protected.canonicalize()?) {
            return Err(invalid("Choose an export folder outside Bookorner's app data.").into());
        }
    }
    let name = destination
        .file_name()
        .ok_or_else(|| invalid("Choose a filename for the export."))?;
    let destination = parent.join(name);
    super::archive::exists_as(&destination, false)?;

    let mut transaction = pool.begin().await?;
    let exported_at: String = sqlx::query_scalar("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now')")
        .fetch_one(&mut *transaction)
        .await?;
    let mut tables = Map::new();
    for (name, statement) in TABLES {
        if matches!(format, ExportFormat::Csv) && matches!(name, "notes" | "book_links") {
            continue;
        }
        let rows = sqlx::query(statement).fetch_all(&mut *transaction).await?;
        tables.insert(
            name.to_owned(),
            Value::Array(rows.iter().map(row_to_json).collect::<Result<_>>()?),
        );
    }
    transaction.commit().await?;

    tauri::async_runtime::spawn_blocking(move || -> Result<()> {
        let mut staging = tempfile::NamedTempFile::new_in(&parent)?;
        let mut writer = BufWriter::new(staging.as_file_mut());
        match format {
            ExportFormat::Json => {
                serde_json::to_writer_pretty(
                    &mut writer,
                    &json!({
                        "formatVersion": 1,
                        "exportedAt": exported_at,
                        "tables": tables,
                    }),
                )?;
                writeln!(writer)?;
            }
            ExportFormat::Csv => write_csv(&mut writer, &tables)?,
        }
        writer.flush()?;
        drop(writer);
        staging.as_file().sync_all()?;
        staging.persist(destination)?;
        sync_directory(&parent)?;
        Ok(())
    })
    .await?
}

fn row_to_json(row: &SqliteRow) -> Result<Value> {
    let mut result = Map::new();
    for (index, column) in row.columns().iter().enumerate() {
        let value = row.try_get_raw(index)?;
        let value = if value.is_null() {
            Value::Null
        } else {
            match value.type_info().name() {
                "INTEGER" | "INT4" => json!(row.try_get::<i64, _>(index)?),
                "REAL" => json!(row.try_get::<f64, _>(index)?),
                "TEXT" => json!(row.try_get::<String, _>(index)?),
                "BLOB" => {
                    json!({ "encoding": "hex", "value": hex::encode(row.try_get::<Vec<u8>, _>(index)?) })
                }
                kind => {
                    return Err(invalid(format!("Unsupported export value type {kind}.")).into());
                }
            }
        };
        result.insert(column.name().to_owned(), value);
    }
    Ok(Value::Object(result))
}

fn write_csv(writer: &mut impl Write, tables: &Map<String, Value>) -> Result<()> {
    let rows = |table: &str| tables[table].as_array().expect("exported table");
    let authors: HashMap<_, _> = rows("authors")
        .iter()
        .map(|row| (row["id"].as_i64(), &row["name"]))
        .collect();
    let tags: HashMap<_, _> = rows("tags")
        .iter()
        .map(|row| (row["id"].as_i64(), row))
        .collect();
    let mut author_names = HashMap::<_, Vec<&str>>::new();
    let mut genre_names = HashMap::<_, Vec<&str>>::new();
    let mut tag_names = HashMap::<_, Vec<&str>>::new();
    for row in rows("book_authors") {
        if let Some(name) = authors
            .get(&row["author_id"].as_i64())
            .and_then(|name| name.as_str())
        {
            author_names
                .entry(row["book_id"].as_i64())
                .or_default()
                .push(name);
        }
    }
    for row in rows("book_tags") {
        if let Some(tag) = tags.get(&row["tag_id"].as_i64()) {
            let names = if tag["kind"] == "genre" {
                &mut genre_names
            } else {
                &mut tag_names
            };
            if let Some(name) = tag["name"].as_str() {
                names.entry(row["book_id"].as_i64()).or_default().push(name);
            }
        }
    }
    write!(writer, "{}\r\n", BOOK_COLUMNS.join(","))?;
    for book in rows("books") {
        let id = book["id"].as_i64();
        for (index, column) in BOOK_COLUMNS.iter().enumerate() {
            if index > 0 {
                write!(writer, ",")?;
            }
            match *column {
                "authors" => write_csv_text(
                    writer,
                    &author_names
                        .get(&id)
                        .map_or(String::new(), |names| names.join("; ")),
                )?,
                "genres" => write_csv_text(
                    writer,
                    &genre_names
                        .get(&id)
                        .map_or(String::new(), |names| names.join("; ")),
                )?,
                "tags" => write_csv_text(
                    writer,
                    &tag_names
                        .get(&id)
                        .map_or(String::new(), |names| names.join("; ")),
                )?,
                column => match &book[column] {
                    Value::String(text) => write_csv_text(writer, text)?,
                    Value::Null => {}
                    Value::Number(number) => write!(writer, "{number}")?,
                    value => write_csv_text(writer, &value.to_string())?,
                },
            }
        }
        write!(writer, "\r\n")?;
    }
    Ok(())
}

fn write_csv_text(writer: &mut impl Write, text: &str) -> std::io::Result<()> {
    // Quoting preserves commas, quotes and multiline Markdown. A leading
    // apostrophe keeps user-authored text from becoming a spreadsheet formula.
    let leading = text.trim_start_matches(|c: char| c.is_whitespace() || c == '\u{feff}');
    let literal = if leading.starts_with(['=', '+', '-', '@', '＝', '＋', '－', '＠'])
        || text.starts_with(['\t', '\r', '\n'])
    {
        "'"
    } else {
        ""
    };
    write!(writer, "\"{literal}{}\"", text.replace('"', "\"\""))
}
