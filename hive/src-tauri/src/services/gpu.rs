use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::AppHandle;
use tokio::sync::RwLock;
use tracing::{info, warn};

use crate::errors::AppError;
use crate::events::emit_gpu_stats;
use crate::models::{GpuCapabilities, GpuInfo, GpuStats, GpuVendor, Resolution};
use crate::state::app_state::CachedGpuStats;

/// Cache TTL for GPU stats (500ms)
const GPU_STATS_CACHE_TTL: Duration = Duration::from_millis(500);

/// Interval for event-driven GPU stats monitoring (1 second)
const GPU_STATS_MONITOR_INTERVAL: Duration = Duration::from_millis(1000);

/// Temperature change threshold in Celsius to trigger event
const TEMP_DELTA_THRESHOLD: u32 = 1;

/// Utilization change threshold in percentage to trigger event
const UTIL_DELTA_THRESHOLD: u32 = 5;

/// Memory utilization change threshold in percentage to trigger event
const MEM_UTIL_DELTA_THRESHOLD: u32 = 3;

/// Global flag to track if GPU monitoring task is running
static GPU_MONITOR_RUNNING: AtomicBool = AtomicBool::new(false);

/// Previous GPU stats for change detection
struct PreviousGpuStats {
    stats: Option<GpuStats>,
}

impl PreviousGpuStats {
    fn new() -> Self {
        Self { stats: None }
    }

    /// Check if the new stats differ significantly from previous stats
    fn has_significant_change(&self, new_stats: &GpuStats) -> bool {
        match &self.stats {
            None => true, // Always emit on first stats
            Some(prev) => {
                // Check temperature delta
                let temp_delta =
                    (new_stats.temperature as i32 - prev.temperature as i32).unsigned_abs();
                if temp_delta >= TEMP_DELTA_THRESHOLD {
                    return true;
                }

                // Check GPU utilization delta
                let util_delta = (new_stats.utilization_gpu as i32 - prev.utilization_gpu as i32)
                    .unsigned_abs();
                if util_delta >= UTIL_DELTA_THRESHOLD {
                    return true;
                }

                // Check memory utilization delta
                let mem_util_delta = (new_stats.utilization_memory as i32
                    - prev.utilization_memory as i32)
                    .unsigned_abs();
                if mem_util_delta >= MEM_UTIL_DELTA_THRESHOLD {
                    return true;
                }

                false
            }
        }
    }

    fn update(&mut self, stats: GpuStats) {
        self.stats = Some(stats);
    }
}

/// GPU service that encapsulates all GPU-related business logic
pub struct GpuService;

impl GpuService {
    /// Detect all available GPUs
    pub async fn detect_gpus() -> Vec<GpuInfo> {
        let mut gpus = Vec::new();

        // Try NVML for NVIDIA GPUs
        #[cfg(target_os = "windows")]
        {
            if let Ok(nvml_gpus) = Self::detect_nvidia_gpus().await {
                gpus.extend(nvml_gpus);
            }
        }

        // If no GPUs detected, return a mock for development
        if gpus.is_empty() {
            gpus.push(Self::create_mock_gpu());
        }

        gpus
    }

    /// Get info for a specific GPU from a list of GPUs
    pub fn get_gpu_info(gpus: &[GpuInfo], gpu_id: &str) -> Option<GpuInfo> {
        gpus.iter().find(|g| g.id == gpu_id).cloned()
    }

    /// Calculate GPU capabilities based on VRAM
    pub fn calculate_capabilities(gpu: &GpuInfo) -> GpuCapabilities {
        let vram = gpu.vram_mb;

        let (min_res, max_res, supports_sdxl) = if vram >= 12000 {
            // 12GB+ - Full SDXL support
            (Resolution::new(512, 512), Resolution::new(1024, 1024), true)
        } else if vram >= 8000 {
            // 8GB - SDXL with optimizations
            (Resolution::new(512, 512), Resolution::new(1024, 1024), true)
        } else if vram >= 6000 {
            // 6GB - SD 1.5 only
            (
                Resolution::new(512, 512),
                Resolution::new(768, 768),
                false,
            )
        } else {
            // 4GB - Limited SD 1.5
            (
                Resolution::new(512, 512),
                Resolution::new(512, 512),
                false,
            )
        };

        // Estimate performance
        let images_per_hour = Self::estimate_images_per_hour(gpu);
        let monthly_earnings = (images_per_hour * 24 * 30) / 100; // ~$0.01 per image

        GpuCapabilities {
            gpu_id: gpu.id.clone(),
            min_resolution: min_res,
            max_resolution: max_res,
            supports_sdxl,
            recommended_batch_size: if vram >= 12000 { 4 } else { 1 },
            estimated_images_per_hour: images_per_hour,
            estimated_monthly_earnings_cents: monthly_earnings,
        }
    }

    /// Estimate images per hour based on GPU specs
    pub fn estimate_images_per_hour(gpu: &GpuInfo) -> u32 {
        // Simple estimation based on VRAM and vendor
        let base_rate = match gpu.vendor {
            GpuVendor::Nvidia => 120, // NVIDIA is typically faster
            GpuVendor::Amd => 80,
            _ => 60,
        };

        // Scale by VRAM
        let vram_factor = (gpu.vram_mb as f32 / 8192.0).min(2.0);

        (base_rate as f32 * vram_factor) as u32
    }

    /// Start GPU monitoring (emits periodic stats via events)
    pub async fn start_monitoring(
        gpu_id: Option<String>,
        app: AppHandle,
        gpus: Arc<RwLock<Vec<GpuInfo>>>,
        gpu_stats: Arc<RwLock<Option<GpuStats>>>,
        gpu_stats_cache: Arc<RwLock<Option<CachedGpuStats>>>,
    ) -> Result<(), String> {
        // Check if monitoring is already running
        if GPU_MONITOR_RUNNING.load(Ordering::SeqCst) {
            info!("GPU monitoring already running");
            return Ok(());
        }

        GPU_MONITOR_RUNNING.store(true, Ordering::SeqCst);

        // Spawn background monitoring task
        tokio::spawn(async move {
            info!("GPU stats event monitoring started");
            let mut previous_stats = PreviousGpuStats::new();

            loop {
                // Check if we should stop
                if !GPU_MONITOR_RUNNING.load(Ordering::SeqCst) {
                    info!("GPU stats event monitoring stopped");
                    break;
                }

                // Fetch current stats
                if let Ok(Some(stats)) = Self::fetch_gpu_stats_internal(
                    &gpu_id,
                    &gpus,
                    &gpu_stats,
                    &gpu_stats_cache,
                )
                .await
                {
                    // Only emit if values changed significantly
                    if previous_stats.has_significant_change(&stats) {
                        if let Err(e) = emit_gpu_stats(&app, &stats) {
                            warn!("Failed to emit GPU stats event: {}", e);
                        }
                        previous_stats.update(stats);
                    }
                }

                // Wait before next check
                tokio::time::sleep(GPU_STATS_MONITOR_INTERVAL).await;
            }
        });

        Ok(())
    }

    /// Stop GPU monitoring
    pub fn stop_monitoring() {
        GPU_MONITOR_RUNNING.store(false, Ordering::SeqCst);
        info!("GPU monitoring stop requested");
    }

    /// Check if GPU monitoring is currently active
    pub fn is_monitoring_active() -> bool {
        GPU_MONITOR_RUNNING.load(Ordering::SeqCst)
    }

    /// Fetch real-time GPU stats with rate limiting
    pub async fn fetch_gpu_stats(
        gpu_id: &Option<String>,
        gpus: &Arc<RwLock<Vec<GpuInfo>>>,
        gpu_stats: &Arc<RwLock<Option<GpuStats>>>,
        gpu_stats_cache: &Arc<RwLock<Option<CachedGpuStats>>>,
    ) -> Result<Option<GpuStats>, String> {
        Self::fetch_gpu_stats_internal(gpu_id, gpus, gpu_stats, gpu_stats_cache).await
    }

    /// Internal implementation of fetch_gpu_stats
    async fn fetch_gpu_stats_internal(
        gpu_id: &Option<String>,
        gpus: &Arc<RwLock<Vec<GpuInfo>>>,
        gpu_stats: &Arc<RwLock<Option<GpuStats>>>,
        gpu_stats_cache: &Arc<RwLock<Option<CachedGpuStats>>>,
    ) -> Result<Option<GpuStats>, String> {
        // Check cache first for rate limiting
        {
            let cache = gpu_stats_cache.read().await;
            if let Some(cached) = cache.as_ref() {
                if &cached.gpu_id == gpu_id {
                    let elapsed = cached.cached_at.elapsed();
                    if elapsed < GPU_STATS_CACHE_TTL {
                        return Ok(cached.stats.clone());
                    }
                }
            }
        }

        let gpu_list = gpus.read().await;

        // Find the target GPU
        let target_gpu = if let Some(id) = gpu_id {
            gpu_list.iter().find(|g| &g.id == id)
        } else {
            gpu_list.first()
        };

        let gpu = match target_gpu {
            Some(g) => g.clone(),
            None => return Ok(None),
        };
        drop(gpu_list);

        // Only fetch real stats for NVIDIA GPUs via NVML
        #[cfg(target_os = "windows")]
        {
            if gpu.vendor == GpuVendor::Nvidia && !gpu.id.starts_with("mock") {
                if let Ok(stats) = Self::fetch_nvidia_stats(&gpu.id).await {
                    // Store in state for other components
                    *gpu_stats.write().await = Some(stats.clone());
                    // Update cache with fresh data
                    *gpu_stats_cache.write().await = Some(CachedGpuStats {
                        stats: Some(stats.clone()),
                        cached_at: std::time::Instant::now(),
                        gpu_id: gpu_id.clone(),
                    });
                    return Ok(Some(stats));
                }
            }
        }

        // Return mock stats for development or non-NVIDIA GPUs
        let mock_stats = GpuStats {
            temperature: 65,
            utilization_gpu: 45,
            utilization_memory: 38,
            memory_used_mb: (gpu.vram_mb as f32 * 0.38) as u32,
            memory_total_mb: gpu.vram_mb,
            power_draw_watts: 120,
            power_limit_watts: 220,
            fan_speed: 55,
            clock_core_mhz: 1800,
            clock_memory_mhz: 7000,
        };

        *gpu_stats.write().await = Some(mock_stats.clone());
        *gpu_stats_cache.write().await = Some(CachedGpuStats {
            stats: Some(mock_stats.clone()),
            cached_at: std::time::Instant::now(),
            gpu_id: gpu_id.clone(),
        });
        Ok(Some(mock_stats))
    }

    /// Fetch real stats from NVML for NVIDIA GPUs
    #[cfg(target_os = "windows")]
    async fn fetch_nvidia_stats(
        gpu_id: &str,
    ) -> Result<GpuStats, Box<dyn std::error::Error + Send + Sync>> {
        use nvml_wrapper::Nvml;

        let nvml = Nvml::init()?;
        let device_count = nvml.device_count()?;

        // Find the device by UUID
        for i in 0..device_count {
            if let Ok(device) = nvml.device_by_index(i) {
                let uuid = device.uuid().unwrap_or_default();
                if uuid == gpu_id {
                    let temperature = device
                        .temperature(nvml_wrapper::enum_wrappers::device::TemperatureSensor::Gpu)
                        .unwrap_or(0);

                    let utilization = device
                        .utilization_rates()
                        .map(|u| (u.gpu, u.memory))
                        .unwrap_or((0, 0));

                    let memory = device
                        .memory_info()
                        .map(|m| (m.used / 1024 / 1024, m.total / 1024 / 1024))
                        .unwrap_or((0, 0));

                    let power_draw = device
                        .power_usage()
                        .map(|p| p / 1000) // Convert mW to W
                        .unwrap_or(0);

                    let power_limit = device
                        .enforced_power_limit()
                        .map(|p| p / 1000) // Convert mW to W
                        .unwrap_or(0);

                    let fan_speed = device.fan_speed(0).unwrap_or(0);

                    let clock_core = device
                        .clock_info(nvml_wrapper::enum_wrappers::device::Clock::Graphics)
                        .unwrap_or(0);

                    let clock_memory = device
                        .clock_info(nvml_wrapper::enum_wrappers::device::Clock::Memory)
                        .unwrap_or(0);

                    return Ok(GpuStats {
                        temperature,
                        utilization_gpu: utilization.0,
                        utilization_memory: utilization.1,
                        memory_used_mb: memory.0 as u32,
                        memory_total_mb: memory.1 as u32,
                        power_draw_watts: power_draw,
                        power_limit_watts: power_limit,
                        fan_speed,
                        clock_core_mhz: clock_core,
                        clock_memory_mhz: clock_memory,
                    });
                }
            }
        }

        Err(AppError::gpu_not_found(gpu_id, "fetch_nvidia_stats")
            .to_error_string()
            .into())
    }

    /// Detect NVIDIA GPUs using NVML
    #[cfg(target_os = "windows")]
    async fn detect_nvidia_gpus() -> Result<Vec<GpuInfo>, Box<dyn std::error::Error>> {
        use nvml_wrapper::Nvml;

        let nvml = Nvml::init()?;
        let device_count = nvml.device_count()?;
        let mut gpus = Vec::new();

        for i in 0..device_count {
            if let Ok(device) = nvml.device_by_index(i) {
                let name = device
                    .name()
                    .unwrap_or_else(|_| "Unknown NVIDIA GPU".to_string());
                let memory = device
                    .memory_info()
                    .map(|m| m.total / 1024 / 1024)
                    .unwrap_or(0);
                let uuid = device.uuid().unwrap_or_else(|_| format!("nvidia-{}", i));

                let vram_mb = memory as u32;
                let is_compatible = vram_mb >= 4096;
                let mut issues = Vec::new();

                if vram_mb < 4096 {
                    issues.push("Minimum 4GB VRAM required".to_string());
                }

                gpus.push(GpuInfo {
                    id: uuid,
                    name,
                    vendor: GpuVendor::Nvidia,
                    vram_mb,
                    driver_version: nvml
                        .sys_driver_version()
                        .unwrap_or_else(|_| "Unknown".to_string()),
                    cuda_cores: None, // Would need additional lookup
                    compute_units: None,
                    is_compatible,
                    compatibility_issues: issues,
                });
            }
        }

        Ok(gpus)
    }

    /// Create a mock GPU for development
    fn create_mock_gpu() -> GpuInfo {
        GpuInfo {
            id: "mock-gpu-0".to_string(),
            name: "Development GPU (Mock)".to_string(),
            vendor: GpuVendor::Nvidia,
            vram_mb: 8192,
            driver_version: "Mock Driver".to_string(),
            cuda_cores: Some(5888),
            compute_units: None,
            is_compatible: true,
            compatibility_issues: vec![],
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
        let caps = GpuService::calculate_capabilities(&gpu);

        assert!(caps.supports_sdxl, "12GB should support SDXL");
        assert_eq!(caps.max_resolution, Resolution::new(1024, 1024));
        assert_eq!(caps.min_resolution, Resolution::new(512, 512));
        assert_eq!(caps.recommended_batch_size, 4);
    }

    #[test]
    fn test_gpu_capabilities_8gb_nvidia() {
        let gpu = create_test_gpu("gpu-8gb", 8192, GpuVendor::Nvidia);
        let caps = GpuService::calculate_capabilities(&gpu);

        assert!(
            caps.supports_sdxl,
            "8GB should support SDXL with optimizations"
        );
        assert_eq!(caps.max_resolution, Resolution::new(1024, 1024));
        assert_eq!(caps.recommended_batch_size, 1);
    }

    #[test]
    fn test_images_per_hour_nvidia_8gb() {
        let gpu = create_test_gpu("nvidia-8gb", 8192, GpuVendor::Nvidia);
        let iph = GpuService::estimate_images_per_hour(&gpu);

        // NVIDIA base rate 120, 8GB is exactly 1.0 multiplier
        assert_eq!(iph, 120);
    }

    #[test]
    fn test_images_per_hour_amd_8gb() {
        let gpu = create_test_gpu("amd-8gb", 8192, GpuVendor::Amd);
        let iph = GpuService::estimate_images_per_hour(&gpu);

        // AMD base rate 80, 8GB is exactly 1.0 multiplier
        assert_eq!(iph, 80);
    }

    #[test]
    fn test_cache_ttl_constant() {
        // Verify the cache TTL is set to 500ms as specified
        assert_eq!(GPU_STATS_CACHE_TTL.as_millis(), 500);
    }
}
