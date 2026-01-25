use tauri::State;
use tracing::instrument;

use crate::models::UserConfig;
use crate::services::SettingsService;
use crate::state::AppState;

/// Get current configuration
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_config(state: State<'_, AppState>) -> Result<UserConfig, String> {
    Ok(state.get_config().await)
}

/// Save configuration (persists to disk)
#[tauri::command]
#[instrument(skip(state, config), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn save_config(config: UserConfig, state: State<'_, AppState>) -> Result<(), String> {
    // Validate config before saving
    SettingsService::validate_config(&config)?;
    state.set_and_persist_config(config).await
}

/// Check if this is the first run
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn is_first_run(state: State<'_, AppState>) -> Result<bool, String> {
    let config = state.get_config().await;
    Ok(SettingsService::is_first_run(&config))
}

/// Select a GPU for use (persists to disk)
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn select_gpu(gpu_id: String, state: State<'_, AppState>) -> Result<(), String> {
    let mut config = state.get_config().await;
    SettingsService::update_selected_gpu(&mut config, gpu_id);
    state.set_and_persist_config(config).await
}

/// Reset configuration to defaults (persists to disk)
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn reset_config(state: State<'_, AppState>) -> Result<(), String> {
    state
        .set_and_persist_config(SettingsService::get_default_config())
        .await
}

/// Get app data directory path
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub fn get_app_data_dir() -> Result<String, String> {
    SettingsService::get_app_data_dir()
}

/// Get models directory path
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub fn get_models_dir() -> Result<String, String> {
    SettingsService::get_models_dir()
}
