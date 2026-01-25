use tauri::{Emitter, State};
use tracing::{info, instrument};

use crate::models::{WorkerConstraints, WorkerMode, WorkerSchedule, WorkerState, WorkerStatus};
use crate::services::WorkerService;
use crate::state::AppState;

/// Sync heartbeat state with worker state and installed models
/// This should be called whenever worker state changes
async fn sync_heartbeat_state(state: &AppState) {
    let worker_state = state.get_worker_state().await;
    let gpu_stats = state.get_gpu_stats().await;

    WorkerService::sync_heartbeat_state(
        &worker_state,
        gpu_stats.as_ref(),
        &state.network_client,
    )
    .await;
}

/// Get current worker state
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_worker_state(state: State<'_, AppState>) -> Result<WorkerState, String> {
    Ok(state.get_worker_state().await)
}

/// Start the worker
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn start_worker(state: State<'_, AppState>) -> Result<(), String> {
    let mut worker_state = state.get_worker_state().await;

    if WorkerService::start_worker(&mut worker_state) {
        state.set_worker_state(worker_state).await;
        sync_heartbeat_state(&state).await;
    }

    Ok(())
}

/// Pause the worker manually.
///
/// # State Transitions
/// - If in `Gaming` mode: Sets `is_paused=true` but keeps `status=Gaming`.
///   When gaming mode expires, status will transition to `Paused` instead of `Idle`.
/// - If in `Idle` or `Working`: Transitions to `Paused` and sets `is_paused=true`.
/// - If in `ConstraintViolation`: Sets `is_paused=true` for when violation clears.
/// - If in `Disabled` or `Error`: No-op.
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn pause_worker(state: State<'_, AppState>) -> Result<(), String> {
    let mut worker_state = state.get_worker_state().await;

    if WorkerService::pause_worker(&mut worker_state) {
        state.set_worker_state(worker_state).await;
        sync_heartbeat_state(&state).await;
    }

    Ok(())
}

/// Resume the worker from manual pause.
///
/// # State Transitions
/// - If `status=Paused`: Transitions to `Idle` and clears `is_paused`.
/// - If `status=Gaming` with `is_paused=true`: Clears `is_paused`.
///   Status remains `Gaming`. When gaming expires, will go to `Idle` instead of `Paused`.
/// - If `status=ConstraintViolation` with `is_paused=true`: Clears `is_paused`.
///   Status remains `ConstraintViolation`. When constraints clear, will go to `Idle`.
/// - If `is_paused=false`: No-op (nothing to resume from).
///
/// Note: This does NOT exit gaming mode or clear constraint violations.
/// Use `disable_gaming_mode()` to exit gaming mode early.
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn resume_worker(state: State<'_, AppState>) -> Result<(), String> {
    let mut worker_state = state.get_worker_state().await;

    if WorkerService::resume_worker(&mut worker_state) {
        state.set_worker_state(worker_state).await;
        sync_heartbeat_state(&state).await;
    }

    Ok(())
}

/// Enable gaming mode for specified duration.
///
/// Gaming mode is a time-limited pause that automatically expires after the specified duration.
///
/// # Arguments
/// * `duration_minutes` - How long gaming mode should last (in minutes)
///
/// # State Transitions
/// - Sets `status=Gaming`, `is_gaming_mode=true`, `gaming_mode_expires_at=Some(timestamp)`
/// - Preserves `is_paused` flag: if user was paused before gaming, they'll return to paused
/// - If already in `ConstraintViolation`: The violation takes priority, but gaming mode
///   flags are set so gaming mode will be active when violation clears
/// - If in `Disabled` or `Error`: No-op
///
/// # Auto-Expiration
/// When the duration passes:
/// - If `is_paused=true`: transitions to `Paused`
/// - If `is_paused=false`: transitions to `Idle`
/// Use `check_gaming_mode_expiration` command or poll state to handle expiration.
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn enable_gaming_mode(
    duration_minutes: u32,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut worker_state = state.get_worker_state().await;

    WorkerService::enable_gaming_mode(&mut worker_state, duration_minutes)?;

    state.set_worker_state(worker_state).await;
    sync_heartbeat_state(&state).await;

    Ok(())
}

/// Disable gaming mode manually (before expiration).
///
/// # State Transitions
/// - If `is_gaming_mode=false`: No-op (gaming mode not active)
/// - If `is_paused=true`: Transitions to `Paused`
/// - If `is_paused=false`: Transitions to `Idle`
/// - Clears `is_gaming_mode` and `gaming_mode_expires_at`
///
/// Note: If in `ConstraintViolation`, gaming mode flags are cleared but status
/// remains `ConstraintViolation` until constraints are satisfied.
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn disable_gaming_mode(state: State<'_, AppState>) -> Result<(), String> {
    let mut worker_state = state.get_worker_state().await;

    if WorkerService::disable_gaming_mode(&mut worker_state) {
        state.set_worker_state(worker_state).await;
        sync_heartbeat_state(&state).await;
    }

    Ok(())
}

/// Check and handle gaming mode expiration.
///
/// This command should be called periodically (e.g., every second) by the frontend
/// to handle automatic gaming mode expiration.
///
/// # Returns
/// `true` if gaming mode was expired and state was updated, `false` otherwise.
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn check_gaming_mode_expiration(state: State<'_, AppState>) -> Result<bool, String> {
    let mut worker_state = state.get_worker_state().await;

    if WorkerService::check_gaming_mode_expiration(&mut worker_state) {
        state.set_worker_state(worker_state).await;
        sync_heartbeat_state(&state).await;
        Ok(true)
    } else {
        Ok(false)
    }
}

/// Update worker schedule (persists to disk)
#[tauri::command]
#[instrument(skip(state, schedule), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn update_schedule(
    schedule: WorkerSchedule,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut config = state.get_config().await;
    config.schedule = schedule;
    state.set_and_persist_config(config).await
}

/// Update worker constraints (persists to disk)
#[tauri::command]
#[instrument(skip(state, constraints), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn update_constraints(
    constraints: WorkerConstraints,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut config = state.get_config().await;
    config.constraints = constraints;
    state.set_and_persist_config(config).await
}

/// Set worker mode (persists to disk)
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn set_worker_mode(
    mode: WorkerMode,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut config = state.get_config().await;
    config.worker_mode = mode;

    // Apply mode-specific defaults
    WorkerService::apply_worker_mode_defaults(mode, &mut config.constraints);

    state.set_and_persist_config(config).await
}

/// Cancel the current job being processed.
///
/// This command requests cancellation of the currently running inference job.
/// The backend will:
/// 1. Mark the job as cancelled in tracking (causes staleness check to abort)
/// 2. The job executor's staleness check will pick this up and kill the process
/// 3. Clean up any partial output files
/// 4. Emit a job_cancelled event to the frontend
///
/// # Arguments
/// * `job_id` - The ID of the job to cancel (must match current job)
///
/// # Returns
/// Ok(()) if cancellation was initiated, Err if no job is running or job ID mismatch
#[tauri::command]
#[instrument(skip(state, app), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn cancel_current_job(
    job_id: String,
    state: State<'_, AppState>,
    app: tauri::AppHandle,
) -> Result<(), String> {
    info!("Job cancellation requested for job: {}", job_id);

    // Get current worker state to check if a job is being processed
    let worker_state = state.get_worker_state().await;

    if worker_state.status != WorkerStatus::Working {
        info!("No job currently being processed, ignoring cancellation request");
        return Err("No job is currently being processed".to_string());
    }

    // Request cancellation via network client
    let network_client = state.network_client.lock().await;
    network_client.request_job_cancellation(&job_id).await;
    drop(network_client);

    info!("Job cancellation initiated for job: {}", job_id);

    // Emit cancellation requested event to frontend
    let _ = app.emit(
        "job_cancellation_requested",
        serde_json::json!({
            "job_id": job_id,
            "reason": "User requested cancellation"
        }),
    );

    Ok(())
}
