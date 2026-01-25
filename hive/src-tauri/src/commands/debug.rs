//! Debug and tracing commands for developer tools
//!
//! Provides Tauri commands to:
//! - Fetch command history with timing data
//! - Get command statistics
//! - Clear command logs
//! - Get current log level

use crate::tracing_setup::{CommandLog, CommandLogFilter, CommandLogStats, COMMAND_LOG_STORE};

/// Get command history with optional filtering
#[tauri::command]
pub async fn get_command_history(filter: Option<CommandLogFilter>) -> Result<Vec<CommandLog>, String> {
    let filter = filter.unwrap_or_default();
    tracing::debug!("Fetching command history with filter: {:?}", filter);
    Ok(COMMAND_LOG_STORE.get_logs(&filter))
}

/// Get command log statistics
#[tauri::command]
pub async fn get_command_stats() -> Result<CommandLogStats, String> {
    tracing::debug!("Fetching command statistics");
    Ok(COMMAND_LOG_STORE.get_stats())
}

/// Clear all command logs
#[tauri::command]
pub async fn clear_command_history() -> Result<(), String> {
    tracing::info!("Clearing command history");
    COMMAND_LOG_STORE.clear();
    Ok(())
}

/// Get current log level setting
#[tauri::command]
pub fn get_log_level() -> Result<String, String> {
    let level = std::env::var("HIVE_LOG").unwrap_or_else(|_| "info".to_string());
    Ok(level)
}

/// Check if JSON logging is enabled
#[tauri::command]
pub fn is_json_logging_enabled() -> Result<bool, String> {
    let enabled = std::env::var("HIVE_LOG_JSON")
        .map(|v| v == "1" || v.to_lowercase() == "true")
        .unwrap_or(false);
    Ok(enabled)
}
