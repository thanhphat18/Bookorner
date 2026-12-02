use serde::Deserialize;
use sqlx::{SqliteConnection, SqlitePool};
use tauri::State;
use tauri_plugin_sql::DbInstances;

use super::database_pool;

const PAGE_LIMIT: &str =
    include_str!("../../../src/infrastructure/sqlite/reading-queries/page-limit.sql");
const SAVE_POSITION: &str =
    include_str!("../../../src/infrastructure/sqlite/reading-queries/save-position.sql");
const INSERT_SESSION: &str =
    include_str!("../../../src/infrastructure/sqlite/reading-queries/insert-session.sql");
const CURRENT_PAGE: &str =
    include_str!("../../../src/infrastructure/sqlite/reading-queries/current-page.sql");
const CLEAR_SAVED_TIMER: &str =
    include_str!("../../../src/infrastructure/sqlite/reading-queries/clear-saved-timer.sql");
const INSERT_DAY: &str =
    include_str!("../../../src/infrastructure/sqlite/reading-queries/insert-day.sql");

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReadingDay {
    date: String,
    focus_seconds: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReadingSession {
    id: String,
    book_id: i64,
    started_at: String,
    ended_at: String,
    start_page: Option<i64>,
    end_page: Option<i64>,
    days: Vec<ReadingDay>,
}

async fn update_position(
    connection: &mut SqliteConnection,
    book_id: i64,
    page: i64,
) -> Result<(), String> {
    let total: Option<i64> = sqlx::query_scalar(PAGE_LIMIT)
        .bind(book_id)
        .fetch_optional(&mut *connection)
        .await
        .map_err(storage_error)?
        .ok_or("This book could not be found.")?;

    if page < 1 || page > 9_007_199_254_740_991 {
        return Err("Enter a positive whole page number.".into());
    }
    if let Some(total) = total.filter(|total| *total > 0) {
        if page > total {
            return Err(format!("Enter a page from 1 to {total}."));
        }
    }

    sqlx::query(SAVE_POSITION)
        .bind(book_id)
        .bind(page)
        .execute(connection)
        .await
        .map_err(storage_error)?;
    Ok(())
}

#[tauri::command]
pub(crate) async fn save_reading_position(
    instances: State<'_, DbInstances>,
    book_id: i64,
    page: i64,
) -> Result<(), String> {
    let pool = database_pool(&instances).await?;
    let mut transaction = pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(storage_error)?;
    update_position(&mut transaction, book_id, page).await?;
    transaction.commit().await.map_err(storage_error)
}

#[tauri::command]
pub(crate) async fn save_reading_session(
    instances: State<'_, DbInstances>,
    session: ReadingSession,
) -> Result<Option<i64>, String> {
    let pool = database_pool(&instances).await?;
    save_session(&pool, session).await
}

async fn save_session(pool: &SqlitePool, session: ReadingSession) -> Result<Option<i64>, String> {
    let mut transaction = pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(storage_error)?;
    let focus_seconds = session.days.iter().try_fold(0i64, |total, day| {
        total
            .checked_add(day.focus_seconds)
            .ok_or("Invalid focus time.")
    })?;

    let inserted = sqlx::query(INSERT_SESSION)
        .bind(&session.id)
        .bind(session.book_id)
        .bind(&session.started_at)
        .bind(&session.ended_at)
        .bind(focus_seconds)
        .bind(session.start_page)
        .bind(session.end_page)
        .execute(&mut *transaction)
        .await
        .map_err(storage_error)?;
    if inserted.rows_affected() > 0 {
        for day in &session.days {
            sqlx::query(INSERT_DAY)
                .bind(&session.id)
                .bind(&day.date)
                .bind(day.focus_seconds)
                .execute(&mut *transaction)
                .await
                .map_err(storage_error)?;
        }

        if let Some(page) = session.end_page {
            update_position(&mut transaction, session.book_id, page).await?;
        }
    }
    sqlx::query(CLEAR_SAVED_TIMER)
        .bind(session.book_id)
        .bind(&session.id)
        .execute(&mut *transaction)
        .await
        .map_err(storage_error)?;
    let page = if session.end_page.is_some() {
        sqlx::query_scalar::<_, Option<i64>>(CURRENT_PAGE)
            .bind(session.book_id)
            .fetch_optional(&mut *transaction)
            .await
            .map_err(storage_error)?
            .flatten()
    } else {
        None
    };
    transaction.commit().await.map_err(storage_error)?;
    Ok(page)
}

fn storage_error(error: sqlx::Error) -> String {
    format!("Could not save reading progress. {error}")
}

#[cfg(test)]
mod tests;
