use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::{Mutex, RwLock};
use tracing::{error, info, warn};

use crate::commands::earnings::CachedEarnings;
use crate::commands::job_queue::CachedJobQueue;
use crate::commands::opportunity::CachedOpportunity;
use crate::commands::pricing::CachedPricing;
use crate::errors::{AppError, ErrorCode};
use crate::jobs::JobExecutor;
use crate::models::{
    ConstraintEnforcementConfig, ConstraintViolationStatus, GpuInfo, GpuStats, NetworkState,
    UserConfig, WorkerState,
};
use crate::network::{NetworkClient, RecoveryState, WebRTCManager};
use crate::services::{
    ConfigPersistenceService, ConstraintMonitorService, DatabaseService, WorkerCredentialsService,
};

/// Cached GPU stats with timestamp for rate limiting
#[derive(Clone, Debug)]
pub struct CachedGpuStats {
    pub stats: Option<GpuStats>,
    pub cached_at: Instant,
    pub gpu_id: Option<String>,
}

/// Application state container
/// Holds all runtime state and service handles
pub struct AppState {
    /// User configuration (in-memory cache)
    pub config: Arc<RwLock<UserConfig>>,
    /// Config persistence service (handles disk I/O)
    pub config_service: Arc<ConfigPersistenceService>,
    /// Database service for SQLite persistence (earnings, activity, job stats)
    pub database: Arc<DatabaseService>,
    /// Current worker state
    pub worker_state: Arc<RwLock<WorkerState>>,
    /// Detected GPUs
    pub gpus: Arc<RwLock<Vec<GpuInfo>>>,
    /// Current GPU stats (for selected GPU)
    pub gpu_stats: Arc<RwLock<Option<GpuStats>>>,
    /// Network state
    pub network_state: Arc<RwLock<NetworkState>>,
    /// Whether GPU monitoring is active
    pub is_monitoring: Arc<RwLock<bool>>,
    /// Network client for coordinator communication
    pub network_client: Arc<Mutex<NetworkClient>>,
    /// Job executor
    pub job_executor: Arc<Mutex<JobExecutor>>,
    /// Worker credentials service
    pub credentials_service: Arc<WorkerCredentialsService>,
    /// Cached earnings data for resilience against network failures
    pub cached_earnings: Arc<RwLock<Option<CachedEarnings>>>,
    /// Cached pricing data for dynamic pricing engine
    pub pricing_cache: Arc<RwLock<CachedPricing>>,
    /// Cached job queue data for queue visibility
    pub job_queue_cache: Arc<RwLock<CachedJobQueue>>,
    /// Cached opportunity alerts and market intelligence
    pub opportunity_cache: Arc<RwLock<CachedOpportunity>>,
    /// Constraint monitoring service for temperature/utilization enforcement
    pub constraint_monitor: Arc<ConstraintMonitorService>,
    /// Cached GPU stats with timestamp for rate limiting (500ms TTL)
    pub gpu_stats_cache: Arc<RwLock<Option<CachedGpuStats>>>,
    /// WebRTC manager for direct P2P communication with developers
    /// Initialized when network connection is established
    pub webrtc_manager: Arc<RwLock<Option<WebRTCManager>>>,
}

/// Error type for AppState initialization failures
#[derive(Debug)]
pub struct AppStateInitError {
    pub message: String,
    pub app_error: AppError,
}

impl std::fmt::Display for AppStateInitError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

impl std::error::Error for AppStateInitError {}

impl AppState {
    /// Try to create AppState with proper error handling.
    /// Returns an error if critical directories cannot be created or validated.
    pub fn try_new() -> Result<Self, AppStateInitError> {
        // Get app data directory
        let app_data_dir = match directories::ProjectDirs::from("com", "gpuhive", "hive") {
            Some(dirs) => dirs.data_local_dir().to_path_buf(),
            None => {
                // Try fallback to temp directory
                let temp_dir = std::env::temp_dir().join("gpuhive");
                warn!(
                    "Could not determine standard app data directory, falling back to temp: {}",
                    temp_dir.display()
                );
                temp_dir
            }
        };

        info!("Using app data directory: {}", app_data_dir.display());

        let config_dir = app_data_dir.join("config");
        let models_dir = app_data_dir.join("models");
        let outputs_dir = app_data_dir.join("outputs");
        let bin_dir = app_data_dir.join("bin");
        // Result persistence directory - must match the path used in JobExecutor::new()
        // This is outputs_dir.parent().join("pending_results"), which resolves to app_data_dir/pending_results
        let pending_results_dir = app_data_dir.join("pending_results");

        // Create and validate directories with proper error handling
        let directories = [
            ("config", &config_dir),
            ("models", &models_dir),
            ("outputs", &outputs_dir),
            ("bin", &bin_dir),
            ("pending_results", &pending_results_dir),
        ];

        for (name, dir) in &directories {
            Self::create_and_validate_directory(name, dir)?;
        }

        // Initialize config persistence service (loads config from disk)
        let config_service = Arc::new(ConfigPersistenceService::new(config_dir.clone()));
        let loaded_config = config_service.get_config();

        // Initialize database service for SQLite persistence
        let database = Arc::new(DatabaseService::new(app_data_dir.clone()));

        // Initialize credentials service
        let credentials_service = Arc::new(WorkerCredentialsService::new(config_dir.clone()));

        // Initialize network client (use coordinator URL from loaded config)
        let coordinator_url = loaded_config
            .coordinator_url
            .clone()
            .unwrap_or_else(|| "http://localhost:8000".to_string());
        let dispatcher_url = loaded_config
            .dispatcher_url
            .clone()
            .unwrap_or_else(|| "http://localhost:8001".to_string());
        let network_client = NetworkClient::new(coordinator_url, dispatcher_url, credentials_service.clone());

        // Initialize job executor
        let job_executor = JobExecutor::new(models_dir, outputs_dir, bin_dir);

        // Initialize constraint monitor service
        let constraint_monitor = Arc::new(ConstraintMonitorService::new());

        Ok(Self {
            config: Arc::new(RwLock::new(loaded_config)),
            config_service,
            database,
            worker_state: Arc::new(RwLock::new(WorkerState::default())),
            gpus: Arc::new(RwLock::new(Vec::new())),
            gpu_stats: Arc::new(RwLock::new(None)),
            network_state: Arc::new(RwLock::new(NetworkState::default())),
            is_monitoring: Arc::new(RwLock::new(false)),
            network_client: Arc::new(Mutex::new(network_client)),
            job_executor: Arc::new(Mutex::new(job_executor)),
            credentials_service,
            cached_earnings: Arc::new(RwLock::new(None)),
            pricing_cache: Arc::new(RwLock::new(CachedPricing::default())),
            job_queue_cache: Arc::new(RwLock::new(CachedJobQueue::default())),
            opportunity_cache: Arc::new(RwLock::new(CachedOpportunity::default())),
            constraint_monitor,
            gpu_stats_cache: Arc::new(RwLock::new(None)),
            webrtc_manager: Arc::new(RwLock::new(None)),
        })
    }

    /// Create a directory and validate it's writable.
    /// Returns an error with clear context if creation or validation fails.
    fn create_and_validate_directory(name: &str, path: &PathBuf) -> Result<(), AppStateInitError> {
        // Attempt to create the directory
        if let Err(e) = std::fs::create_dir_all(path) {
            let reason = match e.kind() {
                std::io::ErrorKind::PermissionDenied => {
                    "Permission denied - check folder permissions or run as administrator"
                }
                std::io::ErrorKind::ReadOnlyFilesystem => {
                    "Read-only filesystem - application cannot be installed here"
                }
                _ => "Unknown error",
            };

            let message = format!(
                "Failed to create {} directory at '{}': {} ({})",
                name,
                path.display(),
                reason,
                e
            );

            error!("{}", message);

            return Err(AppStateInitError {
                message: message.clone(),
                app_error: AppError::new(
                    ErrorCode::FileSystemDirectoryCreateFailed,
                    message,
                    "app_state_init",
                )
                .with_detail("directory_type", name.to_string())
                .with_detail("path", path.display().to_string())
                .with_detail("io_error", e.to_string()),
            });
        }

        // Validate the directory is writable by creating and removing a test file
        let test_file = path.join(".write_test");
        if let Err(e) = std::fs::write(&test_file, b"test") {
            let message = format!(
                "{} directory at '{}' is not writable: {}",
                name,
                path.display(),
                e
            );

            error!("{}", message);

            return Err(AppStateInitError {
                message: message.clone(),
                app_error: AppError::new(
                    ErrorCode::FileSystemPermissionDenied,
                    message,
                    "app_state_init",
                )
                .with_detail("directory_type", name.to_string())
                .with_detail("path", path.display().to_string())
                .with_detail("io_error", e.to_string()),
            });
        }

        // Clean up test file
        let _ = std::fs::remove_file(&test_file);

        info!("Validated {} directory: {}", name, path.display());
        Ok(())
    }
}

impl Default for AppState {
    fn default() -> Self {
        // Try to create with proper error handling, panic with clear message on failure
        Self::try_new().unwrap_or_else(|e| {
            panic!(
                "Failed to initialize application state: {}\n\nRecovery suggestions:\n\
                 - Check if you have write permissions to the application data directory\n\
                 - Ensure you have sufficient disk space\n\
                 - Try running the application as administrator\n\
                 - Check if antivirus software is blocking file creation",
                e.message
            )
        })
    }
}

impl Clone for AppState {
    fn clone(&self) -> Self {
        Self {
            config: self.config.clone(),
            config_service: self.config_service.clone(),
            database: self.database.clone(),
            worker_state: self.worker_state.clone(),
            gpus: self.gpus.clone(),
            gpu_stats: self.gpu_stats.clone(),
            network_state: self.network_state.clone(),
            is_monitoring: self.is_monitoring.clone(),
            network_client: self.network_client.clone(),
            job_executor: self.job_executor.clone(),
            credentials_service: self.credentials_service.clone(),
            cached_earnings: self.cached_earnings.clone(),
            pricing_cache: self.pricing_cache.clone(),
            job_queue_cache: self.job_queue_cache.clone(),
            opportunity_cache: self.opportunity_cache.clone(),
            constraint_monitor: self.constraint_monitor.clone(),
            gpu_stats_cache: self.gpu_stats_cache.clone(),
            webrtc_manager: self.webrtc_manager.clone(),
        }
    }
}

impl AppState {
    /// Create a new AppState, panicking with a clear error message if initialization fails.
    /// For fallible initialization, use `try_new()` instead.
    pub fn new() -> Self {
        Self::default()
    }

    /// Get the app data directory path.
    /// Returns the standard app data directory or falls back to temp directory.
    pub fn get_app_data_dir() -> PathBuf {
        directories::ProjectDirs::from("com", "gpuhive", "hive")
            .map(|dirs| dirs.data_local_dir().to_path_buf())
            .unwrap_or_else(|| std::env::temp_dir().join("gpuhive"))
    }

    /// Get current config
    pub async fn get_config(&self) -> UserConfig {
        self.config.read().await.clone()
    }

    /// Update config (in-memory only, does not persist to disk)
    pub async fn set_config(&self, config: UserConfig) {
        *self.config.write().await = config;
    }

    /// Save config to disk with atomic write pattern
    /// Returns Ok(()) on success, Err(String) on failure
    pub fn save_config_to_disk(&self, config: &UserConfig) -> Result<(), String> {
        self.config_service
            .save_config(config.clone())
            .map_err(|e| e.to_string())
    }

    /// Update config both in-memory and on disk
    pub async fn set_and_persist_config(&self, config: UserConfig) -> Result<(), String> {
        // Persist to disk first
        self.save_config_to_disk(&config)?;
        // Update in-memory state
        *self.config.write().await = config;
        Ok(())
    }

    /// Get current worker state
    pub async fn get_worker_state(&self) -> WorkerState {
        self.worker_state.read().await.clone()
    }

    /// Update worker state
    pub async fn set_worker_state(&self, state: WorkerState) {
        *self.worker_state.write().await = state;
    }

    /// Get detected GPUs
    pub async fn get_gpus(&self) -> Vec<GpuInfo> {
        self.gpus.read().await.clone()
    }

    /// Set detected GPUs
    pub async fn set_gpus(&self, gpus: Vec<GpuInfo>) {
        *self.gpus.write().await = gpus;
    }

    /// Get current GPU stats
    pub async fn get_gpu_stats(&self) -> Option<GpuStats> {
        self.gpu_stats.read().await.clone()
    }

    /// Update GPU stats
    pub async fn set_gpu_stats(&self, stats: Option<GpuStats>) {
        *self.gpu_stats.write().await = stats;
    }

    /// Get network state
    pub async fn get_network_state(&self) -> NetworkState {
        self.network_state.read().await.clone()
    }

    /// Update network state
    pub async fn set_network_state(&self, state: NetworkState) {
        *self.network_state.write().await = state;
    }

    /// Check if monitoring is active
    pub async fn is_monitoring(&self) -> bool {
        *self.is_monitoring.read().await
    }

    /// Set monitoring state
    pub async fn set_monitoring(&self, active: bool) {
        *self.is_monitoring.write().await = active;
    }

    /// Get the recovery state from network client
    pub async fn get_recovery_state(&self) -> Arc<RecoveryState> {
        self.network_client.lock().await.get_recovery_state()
    }

    /// Get extended connection info including recovery details
    pub async fn get_connection_info(&self) -> crate::network::ConnectionInfo {
        self.network_client.lock().await.get_connection_info().await
    }

    /// Get constraint violation status from the monitor
    pub async fn get_constraint_violation_status(&self) -> ConstraintViolationStatus {
        self.constraint_monitor.get_violation_status().await
    }

    /// Update constraint enforcement configuration
    pub async fn update_constraint_enforcement_config(&self, config: ConstraintEnforcementConfig) {
        self.constraint_monitor.update_config(config).await;
    }

    /// Check if worker can accept new jobs based on constraint status
    pub async fn can_accept_jobs(&self) -> bool {
        self.constraint_monitor.can_accept_jobs().await
    }

    /// Check if current job should be aborted due to constraint violation
    pub async fn should_abort_current_job(&self) -> bool {
        self.constraint_monitor.should_abort_current_job().await
    }

    /// Get cached GPU stats if they exist and are still valid (within TTL)
    pub async fn get_cached_gpu_stats(&self, gpu_id: &Option<String>) -> Option<CachedGpuStats> {
        let cache = self.gpu_stats_cache.read().await;
        if let Some(cached) = cache.as_ref() {
            // Check if this is for the same GPU
            if &cached.gpu_id == gpu_id {
                return Some(cached.clone());
            }
        }
        None
    }

    /// Update the GPU stats cache with fresh data
    pub async fn set_cached_gpu_stats(&self, stats: Option<GpuStats>, gpu_id: Option<String>) {
        let cached = CachedGpuStats {
            stats,
            cached_at: Instant::now(),
            gpu_id,
        };
        *self.gpu_stats_cache.write().await = Some(cached);
    }

    /// Set the WebRTC manager (called when network connection is established)
    pub async fn set_webrtc_manager(&self, manager: WebRTCManager) {
        *self.webrtc_manager.write().await = Some(manager);
    }

    /// Clear the WebRTC manager (called when network connection is closed)
    pub async fn clear_webrtc_manager(&self) {
        if let Some(manager) = self.webrtc_manager.write().await.take() {
            manager.close_all().await;
        }
    }

    /// Check if WebRTC manager is initialized
    pub async fn has_webrtc_manager(&self) -> bool {
        self.webrtc_manager.read().await.is_some()
    }
}
