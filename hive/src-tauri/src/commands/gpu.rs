use tauri::{AppHandle, State};
use tracing::instrument;

use crate::errors::AppError;
use crate::models::{GpuCapabilities, GpuInfo, GpuStats};
use crate::services::GpuService;
use crate::state::AppState;

/// Detect all available GPUs
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn detect_gpus(state: State<'_, AppState>) -> Result<Vec<GpuInfo>, String> {
    let gpus = GpuService::detect_gpus().await;
    state.set_gpus(gpus.clone()).await;
    Ok(gpus)
}

/// Get info for a specific GPU
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_gpu_info(
    gpu_id: String,
    state: State<'_, AppState>,
) -> Result<Option<GpuInfo>, String> {
    let gpus = state.get_gpus().await;
    Ok(GpuService::get_gpu_info(&gpus, &gpu_id))
}

/// Get current GPU stats
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_gpu_stats(state: State<'_, AppState>) -> Result<Option<GpuStats>, String> {
    Ok(state.get_gpu_stats().await)
}

/// Assess GPU capabilities for inference
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn assess_gpu_capabilities(
    gpu_id: String,
    state: State<'_, AppState>,
) -> Result<GpuCapabilities, String> {
    let gpus = state.get_gpus().await;
    let gpu = gpus
        .iter()
        .find(|g| g.id == gpu_id)
        .ok_or_else(|| AppError::gpu_not_found(&gpu_id, "assess_gpu_capabilities").to_error_string())?;

    Ok(GpuService::calculate_capabilities(gpu))
}

/// Start GPU monitoring (emits periodic stats via events)
#[tauri::command]
#[instrument(skip(state, app), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn start_gpu_monitoring(
    gpu_id: Option<String>,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<(), String> {
    state.set_monitoring(true).await;

    GpuService::start_monitoring(
        gpu_id,
        app,
        state.gpus.clone(),
        state.gpu_stats.clone(),
        state.gpu_stats_cache.clone(),
    )
    .await
}

/// Stop GPU monitoring
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn stop_gpu_monitoring(state: State<'_, AppState>) -> Result<(), String> {
    state.set_monitoring(false).await;
    GpuService::stop_monitoring();
    Ok(())
}

/// Check if GPU monitoring is currently active
#[tauri::command]
pub async fn is_gpu_monitoring_active() -> Result<bool, String> {
    Ok(GpuService::is_monitoring_active())
}

/// Fetch real-time GPU stats from NVML with rate limiting
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn fetch_gpu_stats(
    gpu_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<Option<GpuStats>, String> {
    GpuService::fetch_gpu_stats(
        &gpu_id,
        &state.gpus,
        &state.gpu_stats,
        &state.gpu_stats_cache,
    )
    .await
}

/// Calculate GPU capabilities based on VRAM
/// This is the core logic for assessing what a GPU can do
pub fn calculate_gpu_capabilities(gpu: &GpuInfo) -> GpuCapabilities {
    GpuService::calculate_capabilities(gpu)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{GpuVendor, Resolution};

    fn create_test_gpu(id: &str, vram_mb: u32, vendor: GpuVendor) -> GpuInfo {
        GpuInfo {
            id: id.to_string(),
            name: format!("Test GPU {}", id),
            vendor,
            vram_mb,
            driver_version: "Test Driver".to_string(),
            cuda_cores: if vendor == GpuVendor::Nvidia {
                Some(5888)
            } else {
                None
            },
            compute_units: if vendor == GpuVendor::Amd {
                Some(60)
            } else {
                None
            },
            is_compatible: vram_mb >= 4096,
            compatibility_issues: if vram_mb < 4096 {
                vec!["Minimum 4GB VRAM required".to_string()]
            } else {
                vec![]
            },
        }
    }

    #[test]
    fn test_gpu_capabilities_12gb_nvidia() {
        let gpu = create_test_gpu("gpu-12gb", 12288, GpuVendor::Nvidia);
        let caps = calculate_gpu_capabilities(&gpu);

        assert!(caps.supports_sdxl, "12GB should support SDXL");
        assert_eq!(caps.max_resolution, Resolution::new(1024, 1024));
        assert_eq!(caps.min_resolution, Resolution::new(512, 512));
        assert_eq!(caps.recommended_batch_size, 4);
    }

    #[test]
    fn test_gpu_capabilities_8gb_nvidia() {
        let gpu = create_test_gpu("gpu-8gb", 8192, GpuVendor::Nvidia);
        let caps = calculate_gpu_capabilities(&gpu);

        assert!(caps.supports_sdxl, "8GB should support SDXL with optimizations");
        assert_eq!(caps.max_resolution, Resolution::new(1024, 1024));
        assert_eq!(caps.recommended_batch_size, 1);
    }

    #[test]
    fn test_gpu_capabilities_6gb_nvidia() {
        let gpu = create_test_gpu("gpu-6gb", 6144, GpuVendor::Nvidia);
        let caps = calculate_gpu_capabilities(&gpu);

        assert!(!caps.supports_sdxl, "6GB should NOT support SDXL");
        assert_eq!(caps.max_resolution, Resolution::new(768, 768));
        assert_eq!(caps.recommended_batch_size, 1);
    }

    #[test]
    fn test_gpu_capabilities_4gb_nvidia() {
        let gpu = create_test_gpu("gpu-4gb", 4096, GpuVendor::Nvidia);
        let caps = calculate_gpu_capabilities(&gpu);

        assert!(!caps.supports_sdxl, "4GB should NOT support SDXL");
        assert_eq!(caps.max_resolution, Resolution::new(512, 512));
        assert_eq!(caps.recommended_batch_size, 1);
    }

    #[test]
    fn test_gpu_compatibility_4gb_threshold() {
        let compatible = create_test_gpu("compat", 4096, GpuVendor::Nvidia);
        assert!(compatible.is_compatible);
        assert!(compatible.compatibility_issues.is_empty());

        let incompatible = create_test_gpu("incompat", 3072, GpuVendor::Nvidia);
        assert!(!incompatible.is_compatible);
        assert!(!incompatible.compatibility_issues.is_empty());
    }
}
