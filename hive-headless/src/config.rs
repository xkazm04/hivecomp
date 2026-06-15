//! Environment variable configuration for the headless GPU worker.

use std::env;
use std::path::PathBuf;

/// Configuration loaded from environment variables.
#[derive(Debug, Clone)]
pub struct Config {
    /// Coordinator API base URL (e.g. http://localhost:8000)
    pub coordinator_url: String,
    /// Dispatcher WebSocket URL (e.g. ws://localhost:8001)
    pub dispatcher_url: String,
    /// Unique node identifier for this worker instance
    pub node_id: String,
    /// Region identifier
    pub region: String,
    /// Directory containing sd.cpp model files
    pub models_dir: PathBuf,
    /// Directory for sd.cpp binary
    pub bin_dir: PathBuf,
    /// Directory for temporary inference outputs
    pub outputs_dir: PathBuf,
    /// Port for HTTP health check endpoint
    pub health_port: u16,
    /// GPU name reported during registration
    pub gpu_name: String,
    /// GPU VRAM in MB reported during registration
    pub gpu_vram_mb: u32,
}

impl Config {
    /// Load configuration from environment variables.
    ///
    /// # Panics
    /// Panics if required env vars (`HIVE_COORDINATOR_URL`, `HIVE_DISPATCHER_URL`) are missing.
    pub fn from_env() -> Self {
        Self {
            coordinator_url: env::var("HIVE_COORDINATOR_URL")
                .expect("HIVE_COORDINATOR_URL is required"),
            dispatcher_url: env::var("HIVE_DISPATCHER_URL")
                .expect("HIVE_DISPATCHER_URL is required"),
            node_id: env::var("HIVE_NODE_ID")
                .unwrap_or_else(|_| "cloud-gpu-1".to_string()),
            region: env::var("HIVE_REGION")
                .unwrap_or_else(|_| "us-east-1".to_string()),
            models_dir: PathBuf::from(
                env::var("HIVE_MODELS_DIR")
                    .unwrap_or_else(|_| "/opt/hive/models".to_string()),
            ),
            bin_dir: PathBuf::from(
                env::var("HIVE_BIN_DIR")
                    .unwrap_or_else(|_| "/opt/hive/bin".to_string()),
            ),
            outputs_dir: PathBuf::from(
                env::var("HIVE_OUTPUTS_DIR")
                    .unwrap_or_else(|_| "/tmp/hive-outputs".to_string()),
            ),
            health_port: env::var("HIVE_HEALTH_PORT")
                .unwrap_or_else(|_| "9090".to_string())
                .parse()
                .unwrap_or(9090),
            gpu_name: env::var("HIVE_GPU_NAME")
                .unwrap_or_else(|_| "RTX 4000 Ada".to_string()),
            gpu_vram_mb: env::var("HIVE_GPU_VRAM_MB")
                .unwrap_or_else(|_| "20480".to_string())
                .parse()
                .unwrap_or(20480),
        }
    }
}
