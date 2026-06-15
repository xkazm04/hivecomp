use tauri::AppHandle;
use tracing::instrument;

use crate::models::{InstalledModel, ModelDownloadProgress};
use crate::services::{
    ChecksumVerificationResult, ModelFileInfo, ModelService, PartialDownloadInfo,
};

// Re-export types from the service layer for compatibility
pub use crate::services::model::DownloadProgressEvent;

/// Check if a model file exists
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn check_model_exists(model_id: String, filename: String) -> Result<ModelFileInfo, String> {
    ModelService::check_model_exists(&model_id, &filename)
}

/// Check multiple models at once
#[tauri::command]
#[instrument(skip(models), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn check_models_exist(models: Vec<(String, String)>) -> Result<Vec<ModelFileInfo>, String> {
    ModelService::check_models_exist(models)
}

/// Download a model from URL with optional checksum verification and resume support
/// If `subdirectory` is provided, the file is stored in models/<subdirectory>/ instead of models/
#[tauri::command]
#[instrument(skip(app, download_url), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn download_model(
    app: AppHandle,
    model_id: String,
    filename: String,
    download_url: String,
    expected_size: u64,
    expected_sha256: Option<String>,
    subdirectory: Option<String>,
) -> Result<String, String> {
    ModelService::download_model(
        &app,
        &model_id,
        &filename,
        &download_url,
        expected_size,
        expected_sha256.as_deref(),
        subdirectory.as_deref(),
    )
    .await
}

/// Check if a dependency file exists in models/<subdirectory>/
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn check_dependency_exists(
    filename: String,
    subdirectory: String,
) -> Result<ModelFileInfo, String> {
    let models_dir = ModelService::get_models_directory()?;
    let dep_path = crate::path_safety::safe_join_subdir_filename(
        "check_dependency_exists",
        &models_dir,
        &subdirectory,
        &filename,
    )
    .map_err(|e| e.to_error_string())?;

    let exists = dep_path.exists();
    let size_bytes = if exists {
        std::fs::metadata(&dep_path)
            .map(|m| m.len())
            .unwrap_or(0)
    } else {
        0
    };

    Ok(ModelFileInfo {
        id: filename.clone(),
        filename,
        path: dep_path.to_string_lossy().to_string(),
        size_bytes,
        exists,
    })
}

/// Cancel an in-progress model download
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn cancel_model_download(
    model_id: String,
    delete_partial: Option<bool>,
) -> Result<(), String> {
    ModelService::cancel_download(&model_id, delete_partial.unwrap_or(false)).await
}

/// Remove an installed model and all associated files
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn remove_model(model_id: String, filename: String) -> Result<(), String> {
    ModelService::remove_model(&model_id, &filename).await
}

/// Get list of installed models (scan directory)
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_installed_models() -> Result<Vec<InstalledModel>, String> {
    ModelService::get_installed_models().await
}

/// Get download progress for a model (not actively used, events are preferred)
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_model_download_progress(
    _model_id: String,
) -> Result<Option<ModelDownloadProgress>, String> {
    Ok(None)
}

// Legacy commands for compatibility
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_available_models() -> Result<Vec<crate::models::AvailableModel>, String> {
    Ok(vec![])
}

#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn set_model_enabled(_model_id: String, _enabled: bool) -> Result<(), String> {
    Ok(())
}

/// Verify the checksum of an installed model
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn verify_model_checksum(
    model_id: String,
    filename: String,
    expected_sha256: String,
) -> Result<ChecksumVerificationResult, String> {
    tracing::info!("Verifying checksum for model: {} ({})", model_id, filename);

    let models_dir = ModelService::get_models_directory()?;
    let model_path = crate::path_safety::safe_join_filename(
        "verify_model_checksum",
        &models_dir,
        &filename,
    )
    .map_err(|e| e.to_error_string())?;

    if !model_path.exists() {
        return Ok(ChecksumVerificationResult {
            model_id,
            filename,
            is_valid: false,
            expected_sha256,
            actual_sha256: None,
            error: Some("Model file not found".to_string()),
        });
    }

    match ModelService::compute_file_sha256(&model_path).await {
        Ok(actual_hash) => {
            let is_valid = actual_hash.to_lowercase() == expected_sha256.to_lowercase();
            tracing::info!(
                "Checksum verification for {}: {} (expected: {}, actual: {})",
                model_id,
                if is_valid { "PASSED" } else { "FAILED" },
                expected_sha256,
                actual_hash
            );
            Ok(ChecksumVerificationResult {
                model_id,
                filename,
                is_valid,
                expected_sha256,
                actual_sha256: Some(actual_hash),
                error: None,
            })
        }
        Err(e) => {
            tracing::error!("Failed to compute checksum for {}: {}", model_id, e);
            Ok(ChecksumVerificationResult {
                model_id,
                filename,
                is_valid: false,
                expected_sha256,
                actual_sha256: None,
                error: Some(format!("Failed to compute checksum: {}", e)),
            })
        }
    }
}

/// Get the SHA256 hash of an installed model
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_model_hash(
    model_id: String,
    filename: String,
) -> Result<String, String> {
    tracing::info!("Computing hash for model: {} ({})", model_id, filename);

    let models_dir = ModelService::get_models_directory()?;
    let model_path = crate::path_safety::safe_join_filename(
        "get_model_hash",
        &models_dir,
        &filename,
    )
    .map_err(|e| e.to_error_string())?;

    if !model_path.exists() {
        return Err(crate::errors::AppError::model_not_found(&model_id, "get_model_hash").to_error_string());
    }

    ModelService::compute_file_sha256(&model_path).await
}

/// Get information about partial/resumable downloads
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_partial_downloads() -> Result<Vec<PartialDownloadInfo>, String> {
    ModelService::get_partial_downloads().await
}

/// Get partial download info for a specific model
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_partial_download_info(
    model_id: String,
    filename: String,
) -> Result<Option<PartialDownloadInfo>, String> {
    tracing::info!("Getting partial download info for model: {} ({})", model_id, filename);

    let partial_downloads = ModelService::get_partial_downloads().await?;

    Ok(partial_downloads
        .into_iter()
        .find(|p| p.model_id == model_id && p.filename == filename))
}

/// Clean up partial downloads
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn cleanup_partial_downloads(
    model_id: Option<String>,
    max_age_seconds: Option<u64>,
) -> Result<u32, String> {
    ModelService::cleanup_partial_downloads(model_id.as_deref(), max_age_seconds).await
}
