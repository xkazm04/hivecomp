use serde::{Deserialize, Serialize};
use specta::Type;

/// Represents a detected GPU
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct GpuInfo {
    /// Unique identifier for the GPU
    pub id: String,
    /// Display name (e.g., "NVIDIA GeForce RTX 3070")
    pub name: String,
    /// Vendor: nvidia, amd, or intel
    pub vendor: GpuVendor,
    /// Total VRAM in megabytes
    pub vram_mb: u32,
    /// Driver version string
    pub driver_version: String,
    /// CUDA cores (NVIDIA only)
    pub cuda_cores: Option<u32>,
    /// Compute units (AMD only)
    pub compute_units: Option<u32>,
    /// Whether the GPU meets minimum requirements
    pub is_compatible: bool,
    /// List of compatibility issues (empty if compatible)
    pub compatibility_issues: Vec<String>,
}

/// GPU vendor types
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum GpuVendor {
    Nvidia,
    Amd,
    Intel,
    Unknown,
}

impl std::fmt::Display for GpuVendor {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            GpuVendor::Nvidia => write!(f, "NVIDIA"),
            GpuVendor::Amd => write!(f, "AMD"),
            GpuVendor::Intel => write!(f, "Intel"),
            GpuVendor::Unknown => write!(f, "Unknown"),
        }
    }
}

/// Real-time GPU statistics
#[derive(Debug, Clone, Serialize, Deserialize, Default, Type)]
pub struct GpuStats {
    /// Temperature in Celsius
    pub temperature: u32,
    /// GPU utilization percentage (0-100)
    pub utilization_gpu: u32,
    /// Memory utilization percentage (0-100)
    pub utilization_memory: u32,
    /// Used memory in MB
    pub memory_used_mb: u32,
    /// Total memory in MB
    pub memory_total_mb: u32,
    /// Current power draw in watts
    pub power_draw_watts: u32,
    /// Power limit in watts
    pub power_limit_watts: u32,
    /// Fan speed percentage (0-100)
    pub fan_speed: u32,
    /// Core clock speed in MHz
    pub clock_core_mhz: u32,
    /// Memory clock speed in MHz
    pub clock_memory_mhz: u32,
}

/// GPU capabilities assessment result
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct GpuCapabilities {
    /// Selected GPU ID
    pub gpu_id: String,
    /// Minimum compatible resolution
    pub min_resolution: Resolution,
    /// Maximum recommended resolution
    pub max_resolution: Resolution,
    /// Whether SDXL is supported
    pub supports_sdxl: bool,
    /// Recommended batch size
    pub recommended_batch_size: u32,
    /// Estimated images per hour
    pub estimated_images_per_hour: u32,
    /// Estimated monthly earnings in cents
    pub estimated_monthly_earnings_cents: u32,
}

/// Image resolution
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct Resolution {
    pub width: u32,
    pub height: u32,
}

impl Resolution {
    pub fn new(width: u32, height: u32) -> Self {
        Self { width, height }
    }

    pub fn to_string(&self) -> String {
        format!("{}x{}", self.width, self.height)
    }
}

impl Default for Resolution {
    fn default() -> Self {
        Self {
            width: 512,
            height: 512,
        }
    }
}

/// Benchmark result
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct BenchmarkResult {
    /// GPU that was benchmarked
    pub gpu_id: String,
    /// Raw benchmark score
    pub score: u32,
    /// Percentile compared to other users (0-100)
    pub percentile: u32,
    /// Time for single 512x512 image in milliseconds
    pub time_512_ms: u32,
    /// Time for single 1024x1024 image in milliseconds (if supported)
    pub time_1024_ms: Option<u32>,
    /// Estimated monthly earnings in cents
    pub estimated_monthly_earnings_cents: u32,
    /// Timestamp of the benchmark
    pub timestamp: i64,
}
