use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

use futures::StreamExt;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;
use tokio::sync::Mutex;
use tokio_util::sync::CancellationToken;
use tracing::{error, info, warn};

use crate::errors::{AppError, ErrorCode};
use crate::models::{InstalledModel, ModelType};

/// Metadata file extension for tracking download state
const DOWNLOAD_META_EXTENSION: &str = ".download_meta";

/// Maximum number of retry attempts for failed downloads
const MAX_DOWNLOAD_RETRIES: u32 = 3;

/// Installed model info returned to frontend
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ModelFileInfo {
    pub id: String,
    pub filename: String,
    pub path: String,
    pub size_bytes: u64,
    pub exists: bool,
}

/// Download progress event payload
#[derive(Debug, Clone, serde::Serialize)]
pub struct DownloadProgressEvent {
    pub model_id: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub speed_bps: u64,
    pub progress_percent: f32,
    pub status: String,
}

/// Metadata for tracking download state (persisted to disk for crash recovery)
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct DownloadMetadata {
    pub model_id: String,
    pub filename: String,
    pub download_url: String,
    pub expected_size: u64,
    pub expected_sha256: Option<String>,
    pub started_at: u64,
    pub last_updated_at: u64,
    pub downloaded_bytes: u64,
    pub was_cancelled: bool,
}

/// Information about a partial/resumable download
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PartialDownloadInfo {
    pub model_id: String,
    pub filename: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub progress_percent: f32,
    pub is_resumable: bool,
    pub was_cancelled: bool,
    pub age_seconds: u64,
    pub partial_file_path: String,
}

/// Verification result for a model's checksum
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ChecksumVerificationResult {
    pub model_id: String,
    pub filename: String,
    pub is_valid: bool,
    pub expected_sha256: String,
    pub actual_sha256: Option<String>,
    pub error: Option<String>,
}

/// Per-download cancellation state
struct DownloadState {
    token: CancellationToken,
    temp_path: PathBuf,
    meta_path: PathBuf,
}

lazy_static::lazy_static! {
    static ref ACTIVE_DOWNLOADS: Arc<Mutex<HashMap<String, DownloadState>>> =
        Arc::new(Mutex::new(HashMap::new()));
}

/// RAII guard for temp file cleanup
struct DownloadCleanupGuard {
    model_id: String,
    temp_path: PathBuf,
    should_cleanup: bool,
}

impl DownloadCleanupGuard {
    fn new(model_id: String, temp_path: PathBuf) -> Self {
        Self {
            model_id,
            temp_path,
            should_cleanup: false,
        }
    }

    fn mark_for_cleanup(&mut self) {
        self.should_cleanup = true;
    }

    fn disable_cleanup(&mut self) {
        self.should_cleanup = false;
    }
}

impl Drop for DownloadCleanupGuard {
    fn drop(&mut self) {
        if self.should_cleanup && self.temp_path.exists() {
            let _ = std::fs::remove_file(&self.temp_path);
            warn!(
                "DownloadCleanupGuard: Removed orphaned temp file for model {} on drop",
                self.model_id
            );
        }
    }
}

/// Model service that encapsulates all model-related business logic
pub struct ModelService;

impl ModelService {
    /// Get the models directory path
    pub fn get_models_directory() -> Result<PathBuf, String> {
        if let Some(proj_dirs) = directories::ProjectDirs::from("io", "gpuhive", "GPU Hive") {
            let models_dir = proj_dirs.data_dir().join("models");
            if !models_dir.exists() {
                std::fs::create_dir_all(&models_dir).map_err(|e| {
                    AppError::directory_create_failed(
                        &models_dir.to_string_lossy(),
                        &e.to_string(),
                        "get_models_directory",
                    )
                    .to_error_string()
                })?;
            }
            Ok(models_dir)
        } else {
            Err(AppError::app_data_dir_not_found().to_error_string())
        }
    }

    /// Check if a model file exists
    pub fn check_model_exists(model_id: &str, filename: &str) -> Result<ModelFileInfo, String> {
        let models_dir = Self::get_models_directory()?;
        let model_path =
            crate::path_safety::safe_join_filename("check_model_exists", &models_dir, filename)
                .map_err(|e| e.to_error_string())?;

        let exists = model_path.exists();
        let size_bytes = if exists {
            std::fs::metadata(&model_path)
                .map(|m| m.len())
                .unwrap_or(0)
        } else {
            0
        };

        Ok(ModelFileInfo {
            id: model_id.to_string(),
            filename: filename.to_string(),
            path: model_path.to_string_lossy().to_string(),
            size_bytes,
            exists,
        })
    }

    /// Check multiple models at once
    pub fn check_models_exist(
        models: Vec<(String, String)>,
    ) -> Result<Vec<ModelFileInfo>, String> {
        let models_dir = Self::get_models_directory()?;

        let results: Vec<ModelFileInfo> = models
            .into_iter()
            .map(|(model_id, filename)| {
                let model_path = crate::path_safety::safe_join_filename(
                    "check_models_exist",
                    &models_dir,
                    &filename,
                )
                .map_err(|e| e.to_error_string())?;
                let exists = model_path.exists();
                let size_bytes = if exists {
                    std::fs::metadata(&model_path)
                        .map(|m| m.len())
                        .unwrap_or(0)
                } else {
                    0
                };

                Ok(ModelFileInfo {
                    id: model_id,
                    filename,
                    path: model_path.to_string_lossy().to_string(),
                    size_bytes,
                    exists,
                })
            })
            .collect::<Result<Vec<ModelFileInfo>, String>>()?;

        Ok(results)
    }

    /// Download a model from URL with optional checksum verification and resume support.
    /// If `subdirectory` is provided, stores in models/<subdirectory>/ instead of models/.
    pub async fn download_model(
        app: &AppHandle,
        model_id: &str,
        filename: &str,
        download_url: &str,
        expected_size: u64,
        expected_sha256: Option<&str>,
        subdirectory: Option<&str>,
    ) -> Result<String, String> {
        info!(
            "Starting download for model: {} from {}",
            model_id, download_url
        );

        let models_dir = Self::get_models_directory()?;

        // SECURITY: `subdirectory` and `filename` are client-supplied (reachable
        // from any renderer, including via XSS). Validate them lexically before
        // they reach `create_dir_all` / file writes so they cannot escape the
        // models directory via `..`, absolute paths, or drive prefixes.
        let target_dir = if let Some(subdir) = subdirectory {
            let dir =
                crate::path_safety::safe_join_subdir("download_model", &models_dir, subdir)
                    .map_err(|e| e.to_error_string())?;
            if !dir.exists() {
                std::fs::create_dir_all(&dir).map_err(|e| {
                    AppError::directory_create_failed(
                        &dir.to_string_lossy(),
                        &e.to_string(),
                        "download_model",
                    )
                    .to_error_string()
                })?;
            }
            dir
        } else {
            models_dir.clone()
        };
        // `filename` must be a single safe segment relative to `target_dir`.
        let model_path =
            crate::path_safety::safe_join_filename("download_model", &target_dir, filename)
                .map_err(|e| e.to_error_string())?;
        let temp_path = target_dir.join(format!("{}.downloading", filename));

        // Check if model already exists and verify checksum if provided
        if model_path.exists() {
            if let Some(expected_hash) = expected_sha256 {
                info!("Model file exists, verifying checksum...");
                let _ = app.emit(
                    "model-download-progress",
                    DownloadProgressEvent {
                        model_id: model_id.to_string(),
                        downloaded_bytes: 0,
                        total_bytes: expected_size,
                        speed_bps: 0,
                        progress_percent: 0.0,
                        status: "verifying".to_string(),
                    },
                );

                match Self::verify_checksum(&model_path, expected_hash).await {
                    Ok(true) => {
                        info!("Existing model checksum verified for: {}", model_id);
                        let _ = Self::delete_download_metadata(&models_dir, filename).await;
                        let _ = app.emit(
                            "model-download-progress",
                            DownloadProgressEvent {
                                model_id: model_id.to_string(),
                                downloaded_bytes: expected_size,
                                total_bytes: expected_size,
                                speed_bps: 0,
                                progress_percent: 100.0,
                                status: "complete".to_string(),
                            },
                        );
                        return Ok(model_path.to_string_lossy().to_string());
                    }
                    Ok(false) => {
                        warn!(
                            "Existing model checksum mismatch for: {}, re-downloading",
                            model_id
                        );
                        let _ = tokio::fs::remove_file(&model_path).await;
                    }
                    Err(e) => {
                        warn!("Failed to verify existing model checksum: {}", e);
                        let _ = tokio::fs::remove_file(&model_path).await;
                    }
                }
            } else {
                info!(
                    "Model file already exists (no checksum to verify): {}",
                    model_id
                );
                let _ = Self::delete_download_metadata(&models_dir, filename).await;
                let _ = app.emit(
                    "model-download-progress",
                    DownloadProgressEvent {
                        model_id: model_id.to_string(),
                        downloaded_bytes: expected_size,
                        total_bytes: expected_size,
                        speed_bps: 0,
                        progress_percent: 100.0,
                        status: "complete".to_string(),
                    },
                );
                return Ok(model_path.to_string_lossy().to_string());
            }
        }

        // Create download metadata
        let metadata = DownloadMetadata {
            model_id: model_id.to_string(),
            filename: filename.to_string(),
            download_url: download_url.to_string(),
            expected_size,
            expected_sha256: expected_sha256.map(|s| s.to_string()),
            started_at: Self::current_timestamp_ms(),
            last_updated_at: Self::current_timestamp_ms(),
            downloaded_bytes: 0,
            was_cancelled: false,
        };
        Self::save_download_metadata(&models_dir, &metadata).await?;

        // Create cancellation token
        let cancellation_token = CancellationToken::new();
        let meta_path = Self::get_metadata_path(&models_dir, filename);

        // Register download
        {
            let mut downloads = ACTIVE_DOWNLOADS.lock().await;
            if let Some(existing) = downloads.remove(model_id) {
                existing.token.cancel();
            }
            downloads.insert(
                model_id.to_string(),
                DownloadState {
                    token: cancellation_token.clone(),
                    temp_path: temp_path.clone(),
                    meta_path: meta_path.clone(),
                },
            );
        }

        // Download with retry logic
        let result = async {
            let mut retry_count = 0;
            loop {
                if cancellation_token.is_cancelled() {
                    return Err(AppError::model_download_cancelled(model_id).to_error_string());
                }

                match Self::download_model_internal(
                    app,
                    model_id,
                    filename,
                    download_url,
                    expected_size,
                    expected_sha256,
                    &models_dir,
                    &model_path,
                    &temp_path,
                    &cancellation_token,
                )
                .await
                {
                    Ok(path) => return Ok(path),
                    Err(e) => {
                        retry_count += 1;

                        if e.contains("MODEL_DOWNLOAD_CANCELLED") {
                            return Err(e);
                        }

                        let is_checksum_error = e.contains("MODEL_CORRUPTED");

                        if retry_count >= MAX_DOWNLOAD_RETRIES {
                            error!(
                                "Download failed after {} retries for model: {}",
                                MAX_DOWNLOAD_RETRIES, model_id
                            );
                            return Err(e);
                        }

                        warn!(
                            "Download attempt {} failed for model {}: {}, retrying...",
                            retry_count,
                            model_id,
                            if is_checksum_error {
                                "checksum mismatch"
                            } else {
                                "download error"
                            }
                        );

                        let _ = tokio::fs::remove_file(&temp_path).await;
                        let _ = tokio::fs::remove_file(&model_path).await;

                        let _ = app.emit(
                            "model-download-progress",
                            DownloadProgressEvent {
                                model_id: model_id.to_string(),
                                downloaded_bytes: 0,
                                total_bytes: expected_size,
                                speed_bps: 0,
                                progress_percent: 0.0,
                                status: format!(
                                    "retrying (attempt {}/{})",
                                    retry_count + 1,
                                    MAX_DOWNLOAD_RETRIES
                                ),
                            },
                        );

                        tokio::select! {
                            _ = tokio::time::sleep(std::time::Duration::from_secs(2)) => {}
                            _ = cancellation_token.cancelled() => {
                                return Err(AppError::model_download_cancelled(model_id).to_error_string());
                            }
                        }
                    }
                }
            }
        }
        .await;

        // Unregister download
        {
            let mut downloads = ACTIVE_DOWNLOADS.lock().await;
            downloads.remove(model_id);
        }

        result
    }

    /// Internal download implementation
    async fn download_model_internal(
        app: &AppHandle,
        model_id: &str,
        filename: &str,
        download_url: &str,
        expected_size: u64,
        expected_sha256: Option<&str>,
        models_dir: &PathBuf,
        model_path: &PathBuf,
        temp_path: &PathBuf,
        cancellation_token: &CancellationToken,
    ) -> Result<String, String> {
        let mut cleanup_guard = DownloadCleanupGuard::new(model_id.to_string(), temp_path.clone());

        if cancellation_token.is_cancelled() {
            cleanup_guard.mark_for_cleanup();
            return Err(AppError::model_download_cancelled(model_id).to_error_string());
        }

        // Check for existing partial download
        let resume_from: u64 = if temp_path.exists() {
            match tokio::fs::metadata(&temp_path).await {
                Ok(metadata) => {
                    let existing_size = metadata.len();
                    info!(
                        "Found partial download, resuming from byte {}",
                        existing_size
                    );
                    existing_size
                }
                Err(_) => 0,
            }
        } else {
            0
        };

        // Create HTTP client
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(3600))
            .build()
            .map_err(|e| {
                AppError::new(
                    ErrorCode::NetworkTimeout,
                    format!("Failed to create HTTP client: {}", e),
                    "download_model",
                )
                .to_error_string()
            })?;

        // Build request with optional Range header
        let mut request = client.get(download_url);
        if resume_from > 0 {
            request = request.header("Range", format!("bytes={}-", resume_from));
        }

        let response = request.send().await.map_err(|e| {
            AppError::model_download_failed(model_id, &e.to_string(), "download_model")
                .to_error_string()
        })?;

        let status = response.status();
        if !status.is_success() && status != reqwest::StatusCode::PARTIAL_CONTENT {
            return Err(AppError::model_download_failed(
                model_id,
                &format!("HTTP status: {}", status),
                "download_model",
            )
            .to_error_string());
        }

        let is_resuming = status == reqwest::StatusCode::PARTIAL_CONTENT;
        let total_size = if is_resuming {
            response
                .headers()
                .get("content-range")
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.split('/').last())
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or(expected_size)
        } else {
            response.content_length().unwrap_or(expected_size)
        };

        let starting_bytes = if is_resuming { resume_from } else { 0 };

        // Open file
        let mut file = if is_resuming && resume_from > 0 {
            tokio::fs::OpenOptions::new()
                .append(true)
                .open(&temp_path)
                .await
                .map_err(|e| {
                    AppError::file_write_failed(
                        &temp_path.to_string_lossy(),
                        &e.to_string(),
                        "download_model",
                    )
                    .to_error_string()
                })?
        } else {
            let _ = tokio::fs::remove_file(&temp_path).await;
            tokio::fs::File::create(&temp_path).await.map_err(|e| {
                AppError::file_write_failed(
                    &temp_path.to_string_lossy(),
                    &e.to_string(),
                    "download_model",
                )
                .to_error_string()
            })?
        };

        let mut downloaded: u64 = starting_bytes;
        let mut last_emit_time = std::time::Instant::now();
        let mut last_downloaded: u64 = starting_bytes;
        let mut last_metadata_update = std::time::Instant::now();
        let mut stream = response.bytes_stream();

        // Emit initial progress
        let _ = app.emit(
            "model-download-progress",
            DownloadProgressEvent {
                model_id: model_id.to_string(),
                downloaded_bytes: downloaded,
                total_bytes: total_size,
                speed_bps: 0,
                progress_percent: if total_size > 0 {
                    (downloaded as f32 / total_size as f32) * 100.0
                } else {
                    0.0
                },
                status: if is_resuming {
                    "resuming".to_string()
                } else {
                    "downloading".to_string()
                },
            },
        );

        while let Some(chunk_result) = stream.next().await {
            if cancellation_token.is_cancelled() {
                let _ = file.flush().await;

                if let Ok(Some(mut metadata)) =
                    Self::load_download_metadata(models_dir, filename).await
                {
                    metadata.downloaded_bytes = downloaded;
                    metadata.last_updated_at = Self::current_timestamp_ms();
                    metadata.was_cancelled = true;
                    let _ = Self::save_download_metadata(models_dir, &metadata).await;
                }

                let _ = app.emit(
                    "model-download-progress",
                    DownloadProgressEvent {
                        model_id: model_id.to_string(),
                        downloaded_bytes: downloaded,
                        total_bytes: total_size,
                        speed_bps: 0,
                        progress_percent: if total_size > 0 {
                            (downloaded as f32 / total_size as f32) * 100.0
                        } else {
                            0.0
                        },
                        status: "cancelled".to_string(),
                    },
                );

                return Err(AppError::model_download_cancelled(model_id).to_error_string());
            }

            let chunk = chunk_result.map_err(|e| {
                AppError::model_download_failed(model_id, &e.to_string(), "download_model")
                    .to_error_string()
            })?;

            file.write_all(&chunk).await.map_err(|e| {
                AppError::file_write_failed(
                    &temp_path.to_string_lossy(),
                    &e.to_string(),
                    "download_model",
                )
                .to_error_string()
            })?;

            downloaded += chunk.len() as u64;

            // Emit progress every 100ms
            let now = std::time::Instant::now();
            let elapsed = now.duration_since(last_emit_time);

            if elapsed.as_millis() >= 100 || downloaded >= total_size {
                let speed = if elapsed.as_secs_f64() > 0.0 {
                    ((downloaded - last_downloaded) as f64 / elapsed.as_secs_f64()) as u64
                } else {
                    0
                };

                let _ = app.emit(
                    "model-download-progress",
                    DownloadProgressEvent {
                        model_id: model_id.to_string(),
                        downloaded_bytes: downloaded,
                        total_bytes: total_size,
                        speed_bps: speed,
                        progress_percent: if total_size > 0 {
                            (downloaded as f32 / total_size as f32) * 100.0
                        } else {
                            0.0
                        },
                        status: "downloading".to_string(),
                    },
                );

                last_emit_time = now;
                last_downloaded = downloaded;

                // Update metadata every 5 seconds
                if now.duration_since(last_metadata_update).as_secs() >= 5 {
                    Self::update_metadata_progress(models_dir, filename, downloaded).await;
                    last_metadata_update = now;
                }
            }
        }

        file.flush().await.map_err(|e| {
            AppError::file_write_failed(
                &temp_path.to_string_lossy(),
                &e.to_string(),
                "download_model",
            )
            .to_error_string()
        })?;
        drop(file);

        // Validate downloaded size BEFORE rename.
        //
        // The chunk loop exits as soon as the response stream ends — there is
        // no implicit check that the body was complete. Background tab
        // throttling, transient TCP RSTs, captive-portal interceptions, and
        // CDN early-stream-close all produce silent truncations. With
        // expected_sha256 = None (every entry in MODEL_CATALOG today), a
        // truncated temp file would otherwise be renamed straight to the final
        // filename and the user would only discover the corruption later when
        // sd.cpp fails to load broken tensors with a cryptic error.
        //
        // Prefer the server-reported total_size (from content-length or
        // content-range) but fall back to the caller-provided expected_size
        // when the server doesn't announce a length. We emit MODEL_CORRUPTED
        // so the outer retry loop in download_model picks this up the same
        // way it does a bad checksum.
        let target_size = if total_size > 0 {
            total_size
        } else {
            expected_size
        };
        if target_size > 0 && downloaded != target_size {
            error!(
                "Download size mismatch for {}: got {} bytes, expected {}",
                model_id, downloaded, target_size
            );
            let _ = tokio::fs::remove_file(&temp_path).await;
            return Err(AppError::new(
                ErrorCode::ModelCorrupted,
                format!(
                    "Downloaded model '{}' is truncated: got {} bytes, expected {}. \
                     Connection may have been closed early; will retry.",
                    model_id, downloaded, target_size
                ),
                "download_model",
            )
            .with_detail("model_id", model_id)
            .with_detail("downloaded_bytes", downloaded.to_string())
            .with_detail("expected_bytes", target_size.to_string())
            .to_error_string());
        }

        // Verify checksum
        if let Some(expected_hash) = expected_sha256 {
            info!("Verifying checksum for model: {}", model_id);

            let _ = app.emit(
                "model-download-progress",
                DownloadProgressEvent {
                    model_id: model_id.to_string(),
                    downloaded_bytes: downloaded,
                    total_bytes: total_size,
                    speed_bps: 0,
                    progress_percent: 100.0,
                    status: "verifying".to_string(),
                },
            );

            match Self::verify_checksum(temp_path, expected_hash).await {
                Ok(true) => {
                    info!("Checksum verified for model: {}", model_id);
                }
                Ok(false) => {
                    error!("Checksum mismatch for model: {}", model_id);
                    let _ = tokio::fs::remove_file(&temp_path).await;
                    return Err(AppError::new(
                        ErrorCode::ModelCorrupted,
                        format!(
                            "Downloaded model '{}' failed checksum verification.",
                            model_id
                        ),
                        "download_model",
                    )
                    .with_detail("model_id", model_id)
                    .with_detail("expected_sha256", expected_hash)
                    .to_error_string());
                }
                Err(e) => {
                    error!("Failed to compute checksum for model {}: {}", model_id, e);
                    let _ = tokio::fs::remove_file(&temp_path).await;
                    return Err(e);
                }
            }
        }

        // Rename temp file to final name
        tokio::fs::rename(&temp_path, &model_path)
            .await
            .map_err(|e| {
                AppError::file_write_failed(
                    &model_path.to_string_lossy(),
                    &e.to_string(),
                    "download_model",
                )
                .to_error_string()
            })?;

        let _ = Self::delete_download_metadata(models_dir, filename).await;
        cleanup_guard.disable_cleanup();

        let _ = app.emit(
            "model-download-progress",
            DownloadProgressEvent {
                model_id: model_id.to_string(),
                downloaded_bytes: total_size,
                total_bytes: total_size,
                speed_bps: 0,
                progress_percent: 100.0,
                status: "complete".to_string(),
            },
        );

        info!("Download complete for model: {}", model_id);

        Ok(model_path.to_string_lossy().to_string())
    }

    /// Cancel an in-progress model download
    pub async fn cancel_download(model_id: &str, delete_partial: bool) -> Result<(), String> {
        info!(
            "Cancelling download for model: {} (delete_partial: {})",
            model_id, delete_partial
        );

        let files_to_delete: Option<(PathBuf, PathBuf)> = {
            let downloads = ACTIVE_DOWNLOADS.lock().await;

            if let Some(download_state) = downloads.get(model_id) {
                download_state.token.cancel();
                info!("Cancelled download token for model: {}", model_id);

                if delete_partial {
                    Some((
                        download_state.temp_path.clone(),
                        download_state.meta_path.clone(),
                    ))
                } else {
                    None
                }
            } else {
                warn!(
                    "No active download found for model: {} - may already be completed or cancelled",
                    model_id
                );
                None
            }
        };

        if delete_partial {
            if let Some((temp_path, meta_path)) = files_to_delete {
                if temp_path.exists() {
                    let _ = tokio::fs::remove_file(&temp_path).await;
                    info!("Deleted partial download file: {:?}", temp_path);
                }
                if meta_path.exists() {
                    let _ = tokio::fs::remove_file(&meta_path).await;
                    info!("Deleted metadata file: {:?}", meta_path);
                }
            } else {
                // Scan for orphaned files
                let models_dir = Self::get_models_directory()?;
                if let Ok(mut entries) = tokio::fs::read_dir(&models_dir).await {
                    while let Ok(Some(entry)) = entries.next_entry().await {
                        let path = entry.path();
                        if let Some(filename) = path.file_name().and_then(|n| n.to_str()) {
                            if filename.ends_with(DOWNLOAD_META_EXTENSION) {
                                if let Ok(content) = tokio::fs::read_to_string(&path).await {
                                    if let Ok(metadata) =
                                        serde_json::from_str::<DownloadMetadata>(&content)
                                    {
                                        if metadata.model_id == model_id {
                                            let temp_path = models_dir
                                                .join(format!("{}.downloading", metadata.filename));
                                            let _ = tokio::fs::remove_file(&temp_path).await;
                                            let _ = tokio::fs::remove_file(&path).await;
                                            info!(
                                                "Deleted orphaned partial download files for model: {}",
                                                model_id
                                            );
                                            break;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        Ok(())
    }

    /// Remove an installed model
    pub async fn remove_model(model_id: &str, filename: &str) -> Result<(), String> {
        info!("Removing model: {} ({})", model_id, filename);

        let models_dir = Self::get_models_directory()?;
        let model_path =
            crate::path_safety::safe_join_filename("remove_model", &models_dir, filename)
                .map_err(|e| e.to_error_string())?;

        if model_path.exists() {
            tokio::fs::remove_file(&model_path).await.map_err(|e| {
                AppError::new(
                    ErrorCode::ModelDeleteFailed,
                    format!("Failed to delete model '{}': {}", model_id, e),
                    "remove_model",
                )
                .with_detail("model_id", model_id)
                .with_detail("filename", filename)
                .to_error_string()
            })?;
        }

        let temp_path = models_dir.join(format!("{}.downloading", filename));
        if temp_path.exists() {
            let _ = tokio::fs::remove_file(&temp_path).await;
        }

        let _ = Self::delete_download_metadata(&models_dir, filename).await;

        Ok(())
    }

    /// Get list of installed models
    pub async fn get_installed_models() -> Result<Vec<InstalledModel>, String> {
        let models_dir = Self::get_models_directory()?;
        let mut installed = Vec::new();

        if let Ok(mut entries) = tokio::fs::read_dir(&models_dir).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let path = entry.path();
                if path.is_file() {
                    let filename = path
                        .file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("")
                        .to_string();

                    if filename.ends_with(".downloading") {
                        continue;
                    }

                    if let Ok(metadata) = entry.metadata().await {
                        installed.push(InstalledModel {
                            id: filename.clone(),
                            name: filename.clone(),
                            model_type: ModelType::Sd15,
                            version: "1.0".to_string(),
                            size_bytes: metadata.len(),
                            path: path.to_string_lossy().to_string(),
                            is_enabled: true,
                            installed_at: metadata
                                .created()
                                .ok()
                                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                                .map(|d| d.as_millis() as i64)
                                .unwrap_or(0),
                            last_used_at: None,
                        });
                    }
                }
            }
        }

        Ok(installed)
    }

    /// Verify the checksum of a file
    pub async fn verify_checksum(path: &PathBuf, expected_sha256: &str) -> Result<bool, String> {
        let actual_hash = Self::compute_file_sha256(path).await?;
        Ok(actual_hash.to_lowercase() == expected_sha256.to_lowercase())
    }

    /// Compute SHA256 hash of a file
    pub async fn compute_file_sha256(path: &PathBuf) -> Result<String, String> {
        let mut file = tokio::fs::File::open(path).await.map_err(|e| {
            AppError::file_read_failed(&path.to_string_lossy(), &e.to_string(), "compute_file_sha256")
                .to_error_string()
        })?;

        let mut hasher = Sha256::new();
        let mut buffer = vec![0u8; 8192];

        use tokio::io::AsyncReadExt;
        loop {
            let bytes_read = file.read(&mut buffer).await.map_err(|e| {
                AppError::file_read_failed(
                    &path.to_string_lossy(),
                    &e.to_string(),
                    "compute_file_sha256",
                )
                .to_error_string()
            })?;

            if bytes_read == 0 {
                break;
            }
            hasher.update(&buffer[..bytes_read]);
        }

        let result = hasher.finalize();
        Ok(format!("{:x}", result))
    }

    /// Get partial downloads
    pub async fn get_partial_downloads() -> Result<Vec<PartialDownloadInfo>, String> {
        info!("Scanning for partial downloads");

        let models_dir = Self::get_models_directory()?;
        let mut partial_downloads = Vec::new();

        if let Ok(mut entries) = tokio::fs::read_dir(&models_dir).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let path = entry.path();
                if let Some(filename) = path.file_name().and_then(|n| n.to_str()) {
                    if filename.ends_with(DOWNLOAD_META_EXTENSION) {
                        if let Ok(content) = tokio::fs::read_to_string(&path).await {
                            if let Ok(metadata) =
                                serde_json::from_str::<DownloadMetadata>(&content)
                            {
                                let temp_path =
                                    models_dir.join(format!("{}.downloading", metadata.filename));
                                let actual_bytes = if temp_path.exists() {
                                    tokio::fs::metadata(&temp_path)
                                        .await
                                        .map(|m| m.len())
                                        .unwrap_or(0)
                                } else {
                                    0
                                };

                                let age_seconds =
                                    (Self::current_timestamp_ms() - metadata.last_updated_at) / 1000;
                                let is_resumable = actual_bytes > 0;

                                partial_downloads.push(PartialDownloadInfo {
                                    model_id: metadata.model_id,
                                    filename: metadata.filename,
                                    downloaded_bytes: actual_bytes,
                                    total_bytes: metadata.expected_size,
                                    progress_percent: if metadata.expected_size > 0 {
                                        (actual_bytes as f32 / metadata.expected_size as f32)
                                            * 100.0
                                    } else {
                                        0.0
                                    },
                                    is_resumable,
                                    was_cancelled: metadata.was_cancelled,
                                    age_seconds,
                                    partial_file_path: temp_path.to_string_lossy().to_string(),
                                });
                            }
                        }
                    }
                }
            }
        }

        info!("Found {} partial downloads", partial_downloads.len());
        Ok(partial_downloads)
    }

    /// Clean up partial downloads
    pub async fn cleanup_partial_downloads(
        model_id: Option<&str>,
        max_age_seconds: Option<u64>,
    ) -> Result<u32, String> {
        info!(
            "Cleaning up partial downloads (model_id: {:?}, max_age_seconds: {:?})",
            model_id, max_age_seconds
        );

        let models_dir = Self::get_models_directory()?;
        let mut cleaned_count = 0;

        if let Ok(mut entries) = tokio::fs::read_dir(&models_dir).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let path = entry.path();
                if let Some(filename) = path.file_name().and_then(|n| n.to_str()) {
                    if filename.ends_with(DOWNLOAD_META_EXTENSION) {
                        if let Ok(content) = tokio::fs::read_to_string(&path).await {
                            if let Ok(metadata) =
                                serde_json::from_str::<DownloadMetadata>(&content)
                            {
                                let should_clean = match model_id {
                                    Some(id) => metadata.model_id == id,
                                    None => true,
                                };

                                if !should_clean {
                                    continue;
                                }

                                if let Some(max_age) = max_age_seconds {
                                    let age = (Self::current_timestamp_ms()
                                        - metadata.last_updated_at)
                                        / 1000;
                                    if age < max_age {
                                        continue;
                                    }
                                }

                                let temp_path =
                                    models_dir.join(format!("{}.downloading", metadata.filename));
                                if temp_path.exists() {
                                    let _ = tokio::fs::remove_file(&temp_path).await;
                                }

                                let _ = tokio::fs::remove_file(&path).await;

                                info!(
                                    "Cleaned up partial download for model: {}",
                                    metadata.model_id
                                );
                                cleaned_count += 1;
                            }
                        }
                    }
                }
            }
        }

        // Clean up orphaned .downloading files
        if let Ok(mut entries) = tokio::fs::read_dir(&models_dir).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let path = entry.path();
                if let Some(filename) = path.file_name().and_then(|n| n.to_str()) {
                    if filename.ends_with(".downloading") {
                        let base_filename = filename.trim_end_matches(".downloading");
                        let meta_path = Self::get_metadata_path(&models_dir, base_filename);

                        if !meta_path.exists() {
                            let _ = tokio::fs::remove_file(&path).await;
                            info!("Cleaned up orphaned partial file: {}", filename);
                            cleaned_count += 1;
                        }
                    }
                }
            }
        }

        info!("Cleaned up {} partial downloads", cleaned_count);
        Ok(cleaned_count)
    }

    // Helper functions
    fn current_timestamp_ms() -> u64 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64
    }

    fn get_metadata_path(models_dir: &PathBuf, filename: &str) -> PathBuf {
        models_dir.join(format!("{}{}", filename, DOWNLOAD_META_EXTENSION))
    }

    async fn save_download_metadata(
        models_dir: &PathBuf,
        metadata: &DownloadMetadata,
    ) -> Result<(), String> {
        let meta_path = Self::get_metadata_path(models_dir, &metadata.filename);
        let json = serde_json::to_string_pretty(metadata)
            .map_err(|e| format!("Failed to serialize download metadata: {}", e))?;

        tokio::fs::write(&meta_path, json).await.map_err(|e| {
            AppError::file_write_failed(
                &meta_path.to_string_lossy(),
                &e.to_string(),
                "save_download_metadata",
            )
            .to_error_string()
        })?;

        Ok(())
    }

    async fn load_download_metadata(
        models_dir: &PathBuf,
        filename: &str,
    ) -> Result<Option<DownloadMetadata>, String> {
        let meta_path = Self::get_metadata_path(models_dir, filename);

        if !meta_path.exists() {
            return Ok(None);
        }

        let json = tokio::fs::read_to_string(&meta_path).await.map_err(|e| {
            AppError::file_read_failed(
                &meta_path.to_string_lossy(),
                &e.to_string(),
                "load_download_metadata",
            )
            .to_error_string()
        })?;

        let metadata: DownloadMetadata = serde_json::from_str(&json)
            .map_err(|e| format!("Failed to parse download metadata: {}", e))?;

        Ok(Some(metadata))
    }

    async fn delete_download_metadata(models_dir: &PathBuf, filename: &str) -> Result<(), String> {
        let meta_path = Self::get_metadata_path(models_dir, filename);

        if meta_path.exists() {
            tokio::fs::remove_file(&meta_path).await.map_err(|e| {
                AppError::new(
                    ErrorCode::FileSystemDeleteFailed,
                    format!("Failed to delete metadata file: {}", e),
                    "delete_download_metadata",
                )
                .to_error_string()
            })?;
        }

        Ok(())
    }

    async fn update_metadata_progress(models_dir: &PathBuf, filename: &str, downloaded_bytes: u64) {
        if let Ok(Some(mut metadata)) = Self::load_download_metadata(models_dir, filename).await {
            metadata.downloaded_bytes = downloaded_bytes;
            metadata.last_updated_at = Self::current_timestamp_ms();
            let _ = Self::save_download_metadata(models_dir, &metadata).await;
        }
    }
}
