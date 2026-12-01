use serde::Serialize;
use sqlx::SqlitePool;
use tauri::State;
use tauri_plugin_sql::DbInstances;

use super::database_pool;

const MERGE_PROFILE: &str =
    include_str!("../../../src/infrastructure/sqlite/author-queries/merge-profile.sql");
const MERGE_ASSOCIATIONS: &str =
    include_str!("../../../src/infrastructure/sqlite/author-queries/merge-associations.sql");

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum MergeAuthorResult {
    Merged,
    Missing,
    Conflict,
}

#[tauri::command]
pub(crate) async fn merge_authors(
    instances: State<'_, DbInstances>,
    source_id: i64,
    target_id: i64,
) -> Result<MergeAuthorResult, String> {
    if source_id == target_id {
        return Err("Choose a different author to keep.".into());
    }
    let pool = database_pool(&instances).await?;
    merge(&pool, source_id, target_id)
        .await
        .map_err(|error| error.to_string())
}

async fn merge(
    pool: &SqlitePool,
    source_id: i64,
    target_id: i64,
) -> Result<MergeAuthorResult, sqlx::Error> {
    let mut transaction = pool.begin_with("BEGIN IMMEDIATE").await?;
    let source: Option<(Option<String>, Option<String>, Option<i64>, Option<i64>)> =
        sqlx::query_as("SELECT CASE WHEN TRIM(bio) <> '' THEN bio END, CASE WHEN TRIM(nationality) <> '' THEN nationality END, born_year, died_year FROM authors WHERE id = ?")
            .bind(source_id)
            .fetch_optional(&mut *transaction)
            .await?;
    let Some((bio, nationality, born, died)) = source else {
        return Ok(MergeAuthorResult::Missing);
    };
    let target_exists: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM authors WHERE id = ?)")
            .bind(target_id)
            .fetch_one(&mut *transaction)
            .await?;
    if !target_exists {
        return Ok(MergeAuthorResult::Missing);
    }
    let updated = sqlx::query(MERGE_PROFILE)
        .bind(target_id)
        .bind(bio)
        .bind(nationality)
        .bind(born)
        .bind(died)
        .execute(&mut *transaction)
        .await?;
    if updated.rows_affected() == 0 {
        return Ok(MergeAuthorResult::Conflict);
    }
    // Books can belong to several authors. Copy only this author's associations before deleting it.
    sqlx::query(MERGE_ASSOCIATIONS)
        .bind(target_id)
        .bind(source_id)
        .execute(&mut *transaction)
        .await?;
    sqlx::query("DELETE FROM authors WHERE id = ?")
        .bind(source_id)
        .execute(&mut *transaction)
        .await?;
    transaction.commit().await?;
    Ok(MergeAuthorResult::Merged)
}

#[cfg(test)]
mod tests;
