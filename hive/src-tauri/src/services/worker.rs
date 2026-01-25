use std::sync::Arc;
use tokio::sync::Mutex;
use tracing::{info, warn};

use crate::models::{WorkerConstraints, WorkerMode, WorkerState, WorkerStatus};
use crate::network::{HeartbeatState, NetworkClient};

/// Worker service that encapsulates all worker-related business logic
pub struct WorkerService;

impl WorkerService {
    /// Validate and optionally fix worker state invariants.
    /// Logs any violations that were fixed.
    pub fn validate_worker_state(state: &mut WorkerState, context: &str) {
        let violations = state.check_and_fix_invariants();
        if !violations.is_empty() {
            warn!(
                context = context,
                violations = ?violations,
                "Fixed worker state invariant violations"
            );
        }
    }

    /// Sync heartbeat state with worker state and installed models
    pub async fn sync_heartbeat_state(
        worker_state: &WorkerState,
        gpu_stats: Option<&crate::models::GpuStats>,
        network_client: &Arc<Mutex<NetworkClient>>,
    ) {
        // Determine availability based on worker state
        let (is_available, unavailable_reason) = match worker_state.status {
            WorkerStatus::Idle => (true, None),
            WorkerStatus::Working => (false, Some("Currently processing a job".to_string())),
            WorkerStatus::Paused => (false, Some("Worker is paused".to_string())),
            WorkerStatus::Gaming => (false, Some("Gaming mode is active".to_string())),
            WorkerStatus::ConstraintViolation => {
                (false, Some("Paused due to constraint violation".to_string()))
            }
            WorkerStatus::Disabled => (false, Some("Worker is disabled".to_string())),
            WorkerStatus::Error => (false, Some("Worker is in error state".to_string())),
        };

        // Get current GPU load
        let current_load = gpu_stats
            .map(|s| s.utilization_gpu as f32)
            .unwrap_or(0.0);

        // Get installed models
        let supported_models = Self::get_installed_model_ids().await.unwrap_or_default();

        let heartbeat_state = HeartbeatState {
            is_available,
            current_load,
            supported_models,
            unavailable_reason,
        };

        // Update heartbeat state via network client
        let network = network_client.lock().await;
        network.update_heartbeat_state(heartbeat_state).await;

        info!(
            "Heartbeat state synced: available={}, status={:?}",
            is_available, worker_state.status
        );
    }

    /// Default supported models when no local models are installed
    const DEFAULT_SUPPORTED_MODELS: &'static [&'static str] = &[
        "flux-schnell",
        "flux-dev",
        "sdxl-turbo",
        "sd-1.5",
    ];

    /// Get list of installed model IDs by scanning the models directory.
    /// Falls back to default supported models if no local models are found.
    pub async fn get_installed_model_ids() -> Result<Vec<String>, String> {
        let models_dir = if let Some(proj_dirs) =
            directories::ProjectDirs::from("com", "gpuhive", "hive")
        {
            proj_dirs.data_local_dir().join("models")
        } else {
            return Ok(Self::DEFAULT_SUPPORTED_MODELS.iter().map(|s| s.to_string()).collect());
        };

        if !models_dir.exists() {
            return Ok(Self::DEFAULT_SUPPORTED_MODELS.iter().map(|s| s.to_string()).collect());
        }

        let mut model_ids = Vec::new();

        if let Ok(mut entries) = tokio::fs::read_dir(&models_dir).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let path = entry.path();
                if path.is_file() {
                    if let Some(filename) = path.file_name().and_then(|n| n.to_str()) {
                        // Skip temp files
                        if !filename.ends_with(".downloading") {
                            model_ids.push(filename.to_string());
                        }
                    }
                }
            }
        }

        // Fall back to defaults if directory exists but is empty
        if model_ids.is_empty() {
            return Ok(Self::DEFAULT_SUPPORTED_MODELS.iter().map(|s| s.to_string()).collect());
        }

        Ok(model_ids)
    }

    /// Start the worker
    pub fn start_worker(worker_state: &mut WorkerState) -> bool {
        if worker_state.status == WorkerStatus::Disabled {
            worker_state.status = WorkerStatus::Idle;
            worker_state.is_paused = false;
            true
        } else {
            false
        }
    }

    /// Pause the worker manually.
    /// Returns true if state was changed.
    pub fn pause_worker(worker_state: &mut WorkerState) -> bool {
        match worker_state.status {
            WorkerStatus::Disabled | WorkerStatus::Error => {
                info!(
                    status = ?worker_state.status,
                    "Cannot pause worker in current state"
                );
                false
            }
            WorkerStatus::Gaming => {
                worker_state.is_paused = true;
                info!("Worker pause requested during gaming mode - will pause when gaming ends");
                Self::validate_worker_state(worker_state, "pause_worker_gaming");
                true
            }
            WorkerStatus::ConstraintViolation => {
                worker_state.is_paused = true;
                info!(
                    "Worker pause requested during constraint violation - will pause when constraints clear"
                );
                Self::validate_worker_state(worker_state, "pause_worker_constraint");
                true
            }
            _ => {
                worker_state.status = WorkerStatus::Paused;
                worker_state.is_paused = true;
                info!("Worker paused");
                Self::validate_worker_state(worker_state, "pause_worker");
                true
            }
        }
    }

    /// Resume the worker from manual pause.
    /// Returns true if state was changed.
    pub fn resume_worker(worker_state: &mut WorkerState) -> bool {
        if !worker_state.is_paused {
            info!("Worker is not paused, nothing to resume");
            return false;
        }

        worker_state.is_paused = false;

        match worker_state.status {
            WorkerStatus::Paused => {
                worker_state.status = WorkerStatus::Idle;
                info!("Worker resumed from pause");
            }
            WorkerStatus::Gaming => {
                info!("Worker resume during gaming mode - will go to Idle when gaming ends");
            }
            WorkerStatus::ConstraintViolation => {
                info!(
                    "Worker resume during constraint violation - will go to Idle when constraints clear"
                );
            }
            _ => {
                info!(
                    status = ?worker_state.status,
                    "Worker was paused but not in paused status (inconsistent state fixed)"
                );
            }
        }

        Self::validate_worker_state(worker_state, "resume_worker");
        true
    }

    /// Enable gaming mode for specified duration.
    /// Returns Ok if gaming mode was enabled, Err with reason if not possible.
    pub fn enable_gaming_mode(
        worker_state: &mut WorkerState,
        duration_minutes: u32,
    ) -> Result<(), String> {
        match worker_state.status {
            WorkerStatus::Disabled | WorkerStatus::Error => {
                info!(
                    status = ?worker_state.status,
                    "Cannot enable gaming mode in current state"
                );
                return Err(format!(
                    "Cannot enable gaming mode while worker is {:?}",
                    worker_state.status
                ));
            }
            WorkerStatus::ConstraintViolation => {
                info!("Gaming mode requested during constraint violation - will activate when constraints clear");
            }
            _ => {}
        }

        let expires_at =
            chrono::Utc::now().timestamp_millis() + (duration_minutes as i64 * 60 * 1000);

        worker_state.is_gaming_mode = true;
        worker_state.gaming_mode_expires_at = Some(expires_at);

        if worker_state.status != WorkerStatus::ConstraintViolation {
            worker_state.status = WorkerStatus::Gaming;
        }

        info!(
            duration_minutes = duration_minutes,
            expires_at = expires_at,
            is_paused = worker_state.is_paused,
            "Gaming mode enabled"
        );

        Self::validate_worker_state(worker_state, "enable_gaming_mode");
        Ok(())
    }

    /// Disable gaming mode manually.
    /// Returns true if gaming mode was disabled.
    pub fn disable_gaming_mode(worker_state: &mut WorkerState) -> bool {
        if !worker_state.is_gaming_mode {
            info!("Gaming mode is not active, nothing to disable");
            return false;
        }

        worker_state.is_gaming_mode = false;
        worker_state.gaming_mode_expires_at = None;

        match worker_state.status {
            WorkerStatus::Gaming => {
                worker_state.status = if worker_state.is_paused {
                    WorkerStatus::Paused
                } else {
                    WorkerStatus::Idle
                };
                info!(
                    is_paused = worker_state.is_paused,
                    new_status = ?worker_state.status,
                    "Gaming mode disabled"
                );
            }
            WorkerStatus::ConstraintViolation => {
                info!(
                    "Gaming mode disabled during constraint violation - status remains ConstraintViolation"
                );
            }
            _ => {
                info!(
                    status = ?worker_state.status,
                    "Gaming mode disabled from unexpected state"
                );
            }
        }

        Self::validate_worker_state(worker_state, "disable_gaming_mode");
        true
    }

    /// Check and handle gaming mode expiration.
    /// Returns true if gaming mode was expired.
    pub fn check_gaming_mode_expiration(worker_state: &mut WorkerState) -> bool {
        if worker_state.expire_gaming_mode_if_needed() {
            info!(
                is_paused = worker_state.is_paused,
                new_status = ?worker_state.status,
                "Gaming mode auto-expired"
            );

            Self::validate_worker_state(worker_state, "gaming_mode_expiration");
            true
        } else {
            false
        }
    }

    /// Apply mode-specific defaults to constraints
    pub fn apply_worker_mode_defaults(
        mode: WorkerMode,
        constraints: &mut WorkerConstraints,
    ) {
        match mode {
            WorkerMode::Gamer => {
                constraints.pause_on_fullscreen = true;
                constraints.max_gpu_percent = 70;
            }
            WorkerMode::Maximum => {
                constraints.pause_on_fullscreen = false;
                constraints.max_gpu_percent = 95;
            }
            WorkerMode::Custom => {
                // Keep current settings
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn create_default_worker_state() -> WorkerState {
        WorkerState::default()
    }

    #[test]
    fn test_start_worker_from_disabled() {
        let mut state = create_default_worker_state();
        state.status = WorkerStatus::Disabled;

        let changed = WorkerService::start_worker(&mut state);

        assert!(changed);
        assert_eq!(state.status, WorkerStatus::Idle);
        assert!(!state.is_paused);
    }

    #[test]
    fn test_start_worker_when_idle() {
        let mut state = create_default_worker_state();
        state.status = WorkerStatus::Idle;

        let changed = WorkerService::start_worker(&mut state);

        assert!(!changed);
        assert_eq!(state.status, WorkerStatus::Idle);
    }

    #[test]
    fn test_pause_worker_from_idle() {
        let mut state = create_default_worker_state();
        state.status = WorkerStatus::Idle;

        let changed = WorkerService::pause_worker(&mut state);

        assert!(changed);
        assert_eq!(state.status, WorkerStatus::Paused);
        assert!(state.is_paused);
    }

    #[test]
    fn test_pause_worker_when_gaming() {
        let mut state = create_default_worker_state();
        state.status = WorkerStatus::Gaming;
        state.is_gaming_mode = true;

        let changed = WorkerService::pause_worker(&mut state);

        assert!(changed);
        assert_eq!(state.status, WorkerStatus::Gaming); // Status unchanged
        assert!(state.is_paused); // But paused flag is set
    }

    #[test]
    fn test_resume_worker() {
        let mut state = create_default_worker_state();
        state.status = WorkerStatus::Paused;
        state.is_paused = true;

        let changed = WorkerService::resume_worker(&mut state);

        assert!(changed);
        assert_eq!(state.status, WorkerStatus::Idle);
        assert!(!state.is_paused);
    }

    #[test]
    fn test_enable_gaming_mode() {
        let mut state = create_default_worker_state();
        state.status = WorkerStatus::Idle;

        let result = WorkerService::enable_gaming_mode(&mut state, 60);

        assert!(result.is_ok());
        assert_eq!(state.status, WorkerStatus::Gaming);
        assert!(state.is_gaming_mode);
        assert!(state.gaming_mode_expires_at.is_some());
    }

    #[test]
    fn test_enable_gaming_mode_when_disabled() {
        let mut state = create_default_worker_state();
        state.status = WorkerStatus::Disabled;

        let result = WorkerService::enable_gaming_mode(&mut state, 60);

        assert!(result.is_err());
        assert_eq!(state.status, WorkerStatus::Disabled);
        assert!(!state.is_gaming_mode);
    }

    #[test]
    fn test_disable_gaming_mode() {
        let mut state = create_default_worker_state();
        state.status = WorkerStatus::Gaming;
        state.is_gaming_mode = true;
        state.is_paused = false;

        let changed = WorkerService::disable_gaming_mode(&mut state);

        assert!(changed);
        assert_eq!(state.status, WorkerStatus::Idle);
        assert!(!state.is_gaming_mode);
    }

    #[test]
    fn test_disable_gaming_mode_with_pending_pause() {
        let mut state = create_default_worker_state();
        state.status = WorkerStatus::Gaming;
        state.is_gaming_mode = true;
        state.is_paused = true; // User paused during gaming

        let changed = WorkerService::disable_gaming_mode(&mut state);

        assert!(changed);
        assert_eq!(state.status, WorkerStatus::Paused);
        assert!(!state.is_gaming_mode);
        assert!(state.is_paused);
    }

    #[test]
    fn test_apply_gamer_mode_defaults() {
        let mut constraints = WorkerConstraints::default();
        constraints.pause_on_fullscreen = false;
        constraints.max_gpu_percent = 100;

        WorkerService::apply_worker_mode_defaults(WorkerMode::Gamer, &mut constraints);

        assert!(constraints.pause_on_fullscreen);
        assert_eq!(constraints.max_gpu_percent, 70);
    }

    #[test]
    fn test_apply_maximum_mode_defaults() {
        let mut constraints = WorkerConstraints::default();
        constraints.pause_on_fullscreen = true;
        constraints.max_gpu_percent = 50;

        WorkerService::apply_worker_mode_defaults(WorkerMode::Maximum, &mut constraints);

        assert!(!constraints.pause_on_fullscreen);
        assert_eq!(constraints.max_gpu_percent, 95);
    }

    #[test]
    fn test_apply_custom_mode_keeps_settings() {
        let mut constraints = WorkerConstraints::default();
        constraints.pause_on_fullscreen = true;
        constraints.max_gpu_percent = 60;

        WorkerService::apply_worker_mode_defaults(WorkerMode::Custom, &mut constraints);

        assert!(constraints.pause_on_fullscreen);
        assert_eq!(constraints.max_gpu_percent, 60);
    }
}
