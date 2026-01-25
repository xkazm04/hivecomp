use std::sync::Arc;
use tauri::State;
use tracing::instrument;

use crate::models::{ActivityEntry, DailyEarnings, EarningsSummary, JobStats};
use crate::services::{DatabaseService, StatsService};
use crate::state::AppState;

/// Get earnings summary from local SQLite cache
///
/// Note: This returns locally cached earnings data. The coordinator is authoritative
/// for earnings - this cache allows offline viewing and provides resilience against
/// network failures.
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_earnings(state: State<'_, AppState>) -> Result<EarningsSummary, String> {
    Ok(StatsService::get_earnings(&state.database).await)
}

/// Get job statistics from local SQLite database
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_job_stats(state: State<'_, AppState>) -> Result<JobStats, String> {
    Ok(StatsService::get_job_stats(&state.database).await)
}

/// Get activity log from local SQLite database
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_activity_log(
    limit: Option<u32>,
    state: State<'_, AppState>,
) -> Result<Vec<ActivityEntry>, String> {
    let limit = limit.unwrap_or(50);
    Ok(StatsService::get_activity_log(&state.database, limit).await)
}

/// Get daily earnings history from local SQLite database
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_daily_earnings(
    days: Option<u32>,
    state: State<'_, AppState>,
) -> Result<Vec<DailyEarnings>, String> {
    let days = days.unwrap_or(30);
    Ok(StatsService::get_daily_earnings(&state.database, days).await)
}

/// Clear activity log in local SQLite database
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn clear_activity_log(state: State<'_, AppState>) -> Result<(), String> {
    StatsService::clear_activity_log(&state.database).await
}

// ==================== INTERNAL HELPER FUNCTIONS ====================
// These delegate to the StatsService for use by other modules

/// Record a job completion to the database (for internal use)
pub async fn record_job_completion(
    database: &Arc<DatabaseService>,
    job_id: &str,
    resolution: &str,
    steps: u32,
    time_ms: u32,
    images: u32,
) {
    StatsService::record_job_completion(database, job_id, resolution, steps, time_ms, images).await;
}

/// Record a job failure to the database (for internal use)
pub async fn record_job_failure(database: &Arc<DatabaseService>, job_id: &str, error: &str) {
    StatsService::record_job_failure(database, job_id, error).await;
}

/// Record worker state change to the database (for internal use)
pub async fn record_worker_state_change(database: &Arc<DatabaseService>, from: &str, to: &str) {
    StatsService::record_worker_state_change(database, from, to).await;
}

/// Record gaming mode state change to the database (for internal use)
pub async fn record_gaming_mode_change(
    database: &Arc<DatabaseService>,
    enabled: bool,
    duration_minutes: Option<u32>,
) {
    StatsService::record_gaming_mode_change(database, enabled, duration_minutes).await;
}

/// Record model downloaded to the database (for internal use)
pub async fn record_model_downloaded(
    database: &Arc<DatabaseService>,
    model_id: &str,
    model_name: &str,
) {
    StatsService::record_model_downloaded(database, model_id, model_name).await;
}

/// Record error to the database (for internal use)
pub async fn record_error(database: &Arc<DatabaseService>, message: &str) {
    StatsService::record_error(database, message).await;
}
