use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};
use futures::StreamExt;
use sha2::{Digest, Sha256};
use specta::Type;
use tracing::instrument;

use crate::errors::AppError;

/// GPU backend type
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum GpuBackend {
    Cuda,    // NVIDIA GPUs
    Rocm,    // AMD GPUs
    Vulkan,  // Cross-platform (NVIDIA, AMD, Intel)
}

impl GpuBackend {
    fn display_name(&self) -> &'static str {
        match self {
            GpuBackend::Cuda => "CUDA (NVIDIA)",
            GpuBackend::Rocm => "ROCm (AMD)",
            GpuBackend::Vulkan => "Vulkan (Universal)",
        }
    }

    fn download_url(&self) -> &'static str {
        match self {
            GpuBackend::Cuda => SDCPP_CUDA_URL,
            GpuBackend::Rocm => SDCPP_ROCM_URL,
            GpuBackend::Vulkan => SDCPP_VULKAN_URL,
        }
    }

    /// Expected SHA-256 hash of the downloaded zip artifact (lowercase hex).
    /// Empty string means "no hash pinned for this version" — verification is
    /// skipped with a loud warning. Always populate these alongside any bump
    /// of `SDCPP_VERSION`/`SDCPP_*_URL` so a tampered or MITMed download cannot
    /// silently install a malicious native binary that runs every job.
    fn expected_sha256(&self) -> &'static str {
        match self {
            GpuBackend::Cuda => SDCPP_CUDA_SHA256,
            GpuBackend::Rocm => SDCPP_ROCM_SHA256,
            GpuBackend::Vulkan => SDCPP_VULKAN_SHA256,
        }
    }
}

/// Engine installation status
#[derive(Debug, Clone, serde::Serialize, Type)]
pub struct EngineStatus {
    pub installed: bool,
    pub version: Option<String>,
    pub backend: Option<String>,
    pub binary_path: Option<String>,
    pub bin_dir: String,
}

/// Download progress event
#[derive(Debug, Clone, serde::Serialize, Type)]
pub struct EngineDownloadProgress {
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub speed_bps: u64,
    pub progress_percent: f32,
    pub stage: String,  // "downloading", "extracting", "complete", "error"
    pub message: String,
}

/// Engine download info for frontend
#[derive(Debug, Clone, serde::Serialize, Type)]
pub struct EngineDownloadInfo {
    pub version: String,
    pub backends: Vec<BackendInfo>,
    pub recommended_backend: String,
    pub estimated_size: u64,
}

#[derive(Debug, Clone, serde::Serialize, Type)]
pub struct BackendInfo {
    pub id: String,
    pub name: String,
    pub description: String,
    pub supported_gpus: String,
}

// sd.cpp release info - update these when new versions are released.
// IMPORTANT: when bumping SDCPP_VERSION / SDCPP_*_URL, also recompute the
// SHA-256 of each downloaded zip and update SDCPP_*_SHA256 below. Leaving a
// hash empty disables integrity verification for that backend and is only
// acceptable as a transitional placeholder.
const SDCPP_VERSION: &str = "master-406-d939f6e";
const SDCPP_CUDA_URL: &str = "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-406-d939f6e/sd-master-d939f6e-bin-win-cuda12-x64.zip";
const SDCPP_ROCM_URL: &str = "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-406-d939f6e/sd-master-d939f6e-bin-win-rocm-x64.zip";
const SDCPP_VULKAN_URL: &str = "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-406-d939f6e/sd-master-d939f6e-bin-win-vulkan-x64.zip";
// SHA-256 of the release zip artifacts (lowercase hex, no prefix).
// Compute via: `sha256sum <file>` or `Get-FileHash -Algorithm SHA256 <file>`.
// Empty = unpinned (verification skipped with a warning) — populate before
// any tagged release.
const SDCPP_CUDA_SHA256: &str = "";
const SDCPP_ROCM_SHA256: &str = "";
const SDCPP_VULKAN_SHA256: &str = "";
const SDCPP_ESTIMATED_SIZE: u64 = 300_000_000; // ~300MB estimated

/// Get the bin directory path for storing binaries
fn get_bin_directory() -> Result<PathBuf, String> {
    if let Some(proj_dirs) = directories::ProjectDirs::from("io", "gpuhive", "GPU Hive") {
        let bin_dir = proj_dirs.data_dir().join("bin");
        if !bin_dir.exists() {
            std::fs::create_dir_all(&bin_dir)
                .map_err(|e| AppError::directory_create_failed(
                    &bin_dir.to_string_lossy(),
                    &e.to_string(),
                    "get_bin_directory"
                ).to_error_string())?;
        }
        Ok(bin_dir)
    } else {
        Err(AppError::app_data_dir_not_found().to_error_string())
    }
}

/// Get the backend marker file path
fn get_backend_marker_path() -> Result<PathBuf, String> {
    let bin_dir = get_bin_directory()?;
    Ok(bin_dir.join(".backend"))
}

/// Read the installed backend from marker file
fn read_installed_backend() -> Option<String> {
    if let Ok(marker_path) = get_backend_marker_path() {
        if marker_path.exists() {
            return std::fs::read_to_string(&marker_path).ok();
        }
    }
    None
}

/// Write the backend marker file
fn write_backend_marker(backend: &str) -> Result<(), String> {
    let marker_path = get_backend_marker_path()?;
    std::fs::write(&marker_path, backend)
        .map_err(|e| AppError::file_write_failed(
            &marker_path.to_string_lossy(),
            &e.to_string(),
            "write_backend_marker"
        ).to_error_string())
}

/// Sweep all *.dll files from the bin directory.
///
/// Reused by `remove_engine` and by `download_engine` before extracting a
/// fresh backend. Without this purge, switching backends (e.g. CUDA→Vulkan)
/// would drop the new `sd.exe` next to the previous backend's runtime DLLs
/// (cudart, hipblas, vulkan loader) — at launch the binary then either fails
/// with "DLL not found" or silently links the wrong runtime and crashes
/// mid-inference.
async fn purge_bin_dlls(bin_dir: &Path) {
    let mut entries = match tokio::fs::read_dir(bin_dir).await {
        Ok(e) => e,
        Err(_) => return,
    };
    while let Ok(Some(entry)) = entries.next_entry().await {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("dll") {
            if let Err(e) = tokio::fs::remove_file(&path).await {
                tracing::warn!(path = %path.display(), error = %e, "Failed to remove stale DLL");
            }
        }
    }
}

/// Remove leftover `*.downloading` temp files from a previously aborted run.
/// A network error or crash mid-download leaves a partial file that would
/// otherwise persist until the next successful download renames over it.
async fn purge_stale_downloads(bin_dir: &Path) {
    let mut entries = match tokio::fs::read_dir(bin_dir).await {
        Ok(e) => e,
        Err(_) => return,
    };
    while let Ok(Some(entry)) = entries.next_entry().await {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("downloading") {
            if let Err(e) = tokio::fs::remove_file(&path).await {
                tracing::warn!(path = %path.display(), error = %e, "Failed to remove stale .downloading temp file");
            }
        }
    }
}

/// Check if sd.cpp engine is installed
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn check_engine_installed() -> Result<EngineStatus, String> {
    let bin_dir = get_bin_directory()?;
    let sd_binary = bin_dir.join("sd.exe");

    let installed = sd_binary.exists();
    let version = if installed { Some(SDCPP_VERSION.to_string()) } else { None };
    let backend = if installed { read_installed_backend() } else { None };

    Ok(EngineStatus {
        installed,
        version,
        backend,
        binary_path: if installed { Some(sd_binary.to_string_lossy().to_string()) } else { None },
        bin_dir: bin_dir.to_string_lossy().to_string(),
    })
}

/// Get engine download info with all available backends
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_engine_download_info(gpu_vendor: Option<String>) -> Result<EngineDownloadInfo, String> {
    // Match on the normalized vendor enum produced by StepGpuDetection
    // (lowercase nvidia/amd/intel/unknown). Substring matching against the freeform
    // GPU name silently misroutes hardware (e.g. RTX cards reporting only "GeForce
    // RTX 4090" without "nvidia" fell through to Vulkan, losing 3-10x throughput).
    let normalized = gpu_vendor.as_deref().map(|v| v.trim().to_lowercase());
    let recommended = match normalized.as_deref() {
        Some("nvidia") => "cuda",
        Some("amd") => "rocm",
        Some("intel") => "vulkan",
        Some("unknown") => "vulkan",
        _ => "vulkan", // Default to Vulkan as it's most universal
    };

    Ok(EngineDownloadInfo {
        version: SDCPP_VERSION.to_string(),
        backends: vec![
            BackendInfo {
                id: "cuda".to_string(),
                name: "CUDA".to_string(),
                description: "Best performance for NVIDIA GPUs".to_string(),
                supported_gpus: "NVIDIA GTX 10xx, RTX 20xx/30xx/40xx".to_string(),
            },
            BackendInfo {
                id: "rocm".to_string(),
                name: "ROCm".to_string(),
                description: "Native AMD GPU acceleration".to_string(),
                supported_gpus: "AMD RX 5000/6000/7000 series".to_string(),
            },
            BackendInfo {
                id: "vulkan".to_string(),
                name: "Vulkan".to_string(),
                description: "Universal GPU support".to_string(),
                supported_gpus: "Any modern GPU (NVIDIA, AMD, Intel)".to_string(),
            },
        ],
        recommended_backend: recommended.to_string(),
        estimated_size: SDCPP_ESTIMATED_SIZE,
    })
}

/// Download and install the sd.cpp engine with specified backend
#[tauri::command]
#[instrument(skip(app), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn download_engine(app: AppHandle, backend: Option<String>) -> Result<String, String> {
    // Parse backend, default to CUDA for backward compatibility
    let gpu_backend = match backend.as_deref() {
        Some("cuda") | None => GpuBackend::Cuda,
        Some("rocm") => GpuBackend::Rocm,
        Some("vulkan") => GpuBackend::Vulkan,
        Some(other) => return Err(AppError::engine_unsupported_backend(other).to_error_string()),
    };

    tracing::info!("Starting sd.cpp engine download with backend: {:?}", gpu_backend);

    let bin_dir = get_bin_directory()?;
    let zip_filename = format!("sd-{:?}.zip", gpu_backend).to_lowercase();
    let zip_path = bin_dir.join(&zip_filename);
    let sd_binary = bin_dir.join("sd.exe");

    // If already installed with same backend, return success
    if sd_binary.exists() {
        if let Some(installed_backend) = read_installed_backend() {
            if installed_backend == format!("{:?}", gpu_backend).to_lowercase() {
                return Ok(sd_binary.to_string_lossy().to_string());
            }
        }
        // Different backend requested — full cleanup happens just before
        // extraction so a failed download doesn't leave the worker with no
        // engine at all.
    }

    // Clear any half-finished downloads from a prior aborted run so they
    // can't be mistaken for valid artifacts later.
    purge_stale_downloads(&bin_dir).await;

    let download_url = gpu_backend.download_url();

    // Emit initial progress
    let _ = app.emit("engine-download-progress", EngineDownloadProgress {
        downloaded_bytes: 0,
        total_bytes: SDCPP_ESTIMATED_SIZE,
        speed_bps: 0,
        progress_percent: 0.0,
        stage: "downloading".to_string(),
        message: format!("Downloading {} backend...", gpu_backend.display_name()),
    });

    // Create HTTP client
    let backend_name = gpu_backend.display_name();
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(3600))
        .build()
        .map_err(|e| AppError::engine_download_failed(backend_name, &e.to_string(), "download_engine").to_error_string())?;

    // Start the download
    let response = client
        .get(download_url)
        .send()
        .await
        .map_err(|e| AppError::engine_download_failed(backend_name, &e.to_string(), "download_engine").to_error_string())?;

    if !response.status().is_success() {
        return Err(AppError::engine_download_failed(
            backend_name,
            &format!("HTTP status: {}", response.status()),
            "download_engine"
        ).to_error_string());
    }

    let total_size = response.content_length().unwrap_or(SDCPP_ESTIMATED_SIZE);

    // Download to temp file
    let temp_zip_path = bin_dir.join(format!("{}.downloading", zip_filename));
    let mut file = tokio::fs::File::create(&temp_zip_path)
        .await
        .map_err(|e| AppError::file_write_failed(&temp_zip_path.to_string_lossy(), &e.to_string(), "download_engine").to_error_string())?;

    let mut downloaded: u64 = 0;
    let mut last_emit_time = std::time::Instant::now();
    let mut last_downloaded: u64 = 0;
    let mut stream = response.bytes_stream();
    let mut hasher = Sha256::new();

    while let Some(chunk_result) = stream.next().await {
        let chunk = chunk_result.map_err(|e| AppError::engine_download_failed(backend_name, &e.to_string(), "download_engine").to_error_string())?;

        use tokio::io::AsyncWriteExt;
        file.write_all(&chunk)
            .await
            .map_err(|e| AppError::file_write_failed(&temp_zip_path.to_string_lossy(), &e.to_string(), "download_engine").to_error_string())?;

        hasher.update(&chunk);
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

            let _ = app.emit("engine-download-progress", EngineDownloadProgress {
                downloaded_bytes: downloaded,
                total_bytes: total_size,
                speed_bps: speed,
                progress_percent: (downloaded as f32 / total_size as f32) * 100.0,
                stage: "downloading".to_string(),
                message: format!("Downloading... {:.1}%", (downloaded as f32 / total_size as f32) * 100.0),
            });

            last_emit_time = now;
            last_downloaded = downloaded;
        }
    }

    // Flush and close file
    use tokio::io::AsyncWriteExt;
    file.flush().await.map_err(|e| AppError::file_write_failed(&temp_zip_path.to_string_lossy(), &e.to_string(), "download_engine").to_error_string())?;
    drop(file);

    // Integrity check: verify the SHA-256 of the downloaded zip against the
    // hash pinned alongside SDCPP_VERSION. This protects against a compromised
    // mirror, MITM on a corporate proxy, or hijack of the upstream release
    // artifact — any of which would otherwise silently install a malicious
    // native binary that this worker executes on every job.
    let actual_sha256 = hex::encode(hasher.finalize());
    let expected_sha256 = gpu_backend.expected_sha256();
    if expected_sha256.is_empty() {
        tracing::warn!(
            backend = %backend_name,
            sha256 = %actual_sha256,
            "Engine binary integrity check skipped: no SHA-256 pinned for this backend. \
             Populate SDCPP_*_SHA256 in commands/engine.rs to enable verification."
        );
    } else if !expected_sha256.eq_ignore_ascii_case(&actual_sha256) {
        tracing::error!(
            backend = %backend_name,
            expected = %expected_sha256,
            actual = %actual_sha256,
            "Engine binary integrity check FAILED — aborting install and deleting temp file"
        );
        let _ = tokio::fs::remove_file(&temp_zip_path).await;
        let _ = app.emit("engine-download-progress", EngineDownloadProgress {
            downloaded_bytes: downloaded,
            total_bytes: total_size,
            speed_bps: 0,
            progress_percent: 0.0,
            stage: "error".to_string(),
            message: "Integrity check failed — download rejected".to_string(),
        });
        return Err(AppError::engine_checksum_mismatch(
            backend_name,
            expected_sha256,
            &actual_sha256,
        )
        .to_error_string());
    } else {
        tracing::info!(
            backend = %backend_name,
            sha256 = %actual_sha256,
            "Engine binary integrity check passed"
        );
    }

    // Rename temp file to final name
    tokio::fs::rename(&temp_zip_path, &zip_path)
        .await
        .map_err(|e| AppError::file_write_failed(&zip_path.to_string_lossy(), &e.to_string(), "download_engine").to_error_string())?;

    // Emit extracting progress
    let _ = app.emit("engine-download-progress", EngineDownloadProgress {
        downloaded_bytes: total_size,
        total_bytes: total_size,
        speed_bps: 0,
        progress_percent: 100.0,
        stage: "extracting".to_string(),
        message: "Extracting binary...".to_string(),
    });

    // Wipe any prior backend's binary + DLLs immediately before extracting the
    // new ones. Deferred until after the download + integrity check succeed so
    // a network failure can't strand the worker with no engine at all.
    let _ = tokio::fs::remove_file(&sd_binary).await;
    purge_bin_dlls(&bin_dir).await;

    // Extract the zip file
    let bin_dir_clone = bin_dir.clone();
    let zip_path_clone = zip_path.clone();

    let extract_result = tokio::task::spawn_blocking(move || {
        extract_sd_binary(&zip_path_clone, &bin_dir_clone)
    }).await.map_err(|e| AppError::new(
        crate::errors::ErrorCode::EngineExtractionFailed,
        format!("Task join error: {}", e),
        "download_engine"
    ).to_error_string())?;

    extract_result?;

    // Write backend marker
    write_backend_marker(&format!("{:?}", gpu_backend).to_lowercase())?;

    // Clean up zip file
    let _ = tokio::fs::remove_file(&zip_path).await;

    // Emit complete
    let _ = app.emit("engine-download-progress", EngineDownloadProgress {
        downloaded_bytes: total_size,
        total_bytes: total_size,
        speed_bps: 0,
        progress_percent: 100.0,
        stage: "complete".to_string(),
        message: "Installation complete!".to_string(),
    });

    tracing::info!("sd.cpp engine installation complete with {:?} backend", gpu_backend);

    Ok(sd_binary.to_string_lossy().to_string())
}

/// Extract sd.exe from the downloaded zip
fn extract_sd_binary(zip_path: &PathBuf, bin_dir: &PathBuf) -> Result<(), String> {
    use crate::errors::ErrorCode;

    let file = std::fs::File::open(zip_path)
        .map_err(|e| AppError::file_read_failed(&zip_path.to_string_lossy(), &e.to_string(), "extract_sd_binary").to_error_string())?;

    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| AppError::new(ErrorCode::EngineExtractionFailed, format!("Failed to read zip archive: {}", e), "extract_sd_binary").to_error_string())?;

    let mut found_sd = false;

    for i in 0..archive.len() {
        let mut file = archive.by_index(i)
            .map_err(|e| AppError::new(ErrorCode::EngineExtractionFailed, format!("Failed to read zip entry: {}", e), "extract_sd_binary").to_error_string())?;

        let filename = file.name().to_string();

        // Extract sd.exe
        if filename.ends_with("sd.exe") || filename.ends_with("/sd.exe") {
            let dest_path = bin_dir.join("sd.exe");
            let mut outfile = std::fs::File::create(&dest_path)
                .map_err(|e| AppError::file_write_failed(&dest_path.to_string_lossy(), &e.to_string(), "extract_sd_binary").to_error_string())?;
            std::io::copy(&mut file, &mut outfile)
                .map_err(|e| AppError::new(ErrorCode::EngineExtractionFailed, format!("Failed to extract sd.exe: {}", e), "extract_sd_binary").to_error_string())?;
            found_sd = true;
            tracing::info!("Extracted sd.exe to {:?}", dest_path);
        }

        // Extract DLL files
        if filename.ends_with(".dll") {
            let dll_name = std::path::Path::new(&filename)
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("");

            if !dll_name.is_empty() {
                let dest_path = bin_dir.join(dll_name);
                let mut outfile = std::fs::File::create(&dest_path)
                    .map_err(|e| AppError::file_write_failed(&dest_path.to_string_lossy(), &e.to_string(), "extract_sd_binary").to_error_string())?;
                std::io::copy(&mut file, &mut outfile)
                    .map_err(|e| AppError::new(ErrorCode::EngineExtractionFailed, format!("Failed to extract {}: {}", dll_name, e), "extract_sd_binary").to_error_string())?;
                tracing::info!("Extracted {} to {:?}", dll_name, dest_path);
            }
        }
    }

    if !found_sd {
        return Err(AppError::new(
            ErrorCode::EngineExtractionFailed,
            "Could not find sd.exe in the archive",
            "extract_sd_binary"
        ).to_error_string());
    }

    Ok(())
}

/// Remove the installed engine
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn remove_engine() -> Result<(), String> {
    let bin_dir = get_bin_directory()?;

    // Remove sd.exe
    let sd_binary = bin_dir.join("sd.exe");
    if sd_binary.exists() {
        tokio::fs::remove_file(&sd_binary)
            .await
            .map_err(|e| AppError::new(
                crate::errors::ErrorCode::EngineRemovalFailed,
                format!("Failed to remove sd.exe: {}", e),
                "remove_engine"
            ).to_error_string())?;
    }

    // Remove backend marker
    if let Ok(marker_path) = get_backend_marker_path() {
        let _ = tokio::fs::remove_file(&marker_path).await;
    }

    // Remove any DLLs and leftover download temp files
    purge_bin_dlls(&bin_dir).await;
    purge_stale_downloads(&bin_dir).await;

    Ok(())
}
