use tauri::State;
use tracing::{info, instrument, warn};

use crate::models::{
    ConstraintCheckResult, ConstraintEnforcementConfig, ConstraintViolationStatus,
    EnforcementAction, WorkerStatus,
};
use crate::state::AppState;

/// Get current constraint violation status
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_constraint_violation_status(
    state: State<'_, AppState>,
) -> Result<ConstraintViolationStatus, String> {
    Ok(state.get_constraint_violation_status().await)
}

/// Start constraint monitoring
/// This will begin checking GPU stats against configured constraints
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn start_constraint_monitoring(state: State<'_, AppState>) -> Result<(), String> {
    // Get current constraints from config
    let config = state.get_config().await;

    // Create enforcement config from constraints
    let enforcement_config = ConstraintEnforcementConfig {
        grace_period_seconds: config.constraints.grace_period_seconds,
        temperature_hysteresis_celsius: config.constraints.temperature_hysteresis_celsius,
        gpu_utilization_hysteresis_percent: config.constraints.gpu_utilization_hysteresis_percent,
        warning_threshold_percent: 90, // Default warning at 90% of limit
        abort_current_job_on_violation: config.constraints.abort_job_on_violation,
        check_interval_seconds: 5,
    };

    // Update monitor config and start
    state
        .update_constraint_enforcement_config(enforcement_config)
        .await;
    state.constraint_monitor.start_monitoring().await;

    info!("Constraint monitoring started with config: max_temp={}°C, max_gpu={}%",
        config.constraints.max_temperature, config.constraints.max_gpu_percent);

    Ok(())
}

/// Stop constraint monitoring
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn stop_constraint_monitoring(state: State<'_, AppState>) -> Result<(), String> {
    state.constraint_monitor.stop_monitoring().await;

    // Clear any violation status in worker state
    let mut worker_state = state.get_worker_state().await;
    if worker_state.status == WorkerStatus::ConstraintViolation {
        worker_state.status = WorkerStatus::Idle;
        worker_state.constraint_violation = None;
        state.set_worker_state(worker_state).await;
    }

    info!("Constraint monitoring stopped");
    Ok(())
}

/// Check constraints manually (triggers a single check cycle)
/// Returns the result of the constraint check
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn check_constraints(
    state: State<'_, AppState>,
) -> Result<ConstraintCheckResult, String> {
    let gpu_stats = state.get_gpu_stats().await;
    let config = state.get_config().await;

    let stats = match gpu_stats {
        Some(s) => s,
        None => {
            return Ok(ConstraintCheckResult::default());
        }
    };

    let result = state
        .constraint_monitor
        .check_constraints(&stats, &config.constraints)
        .await;

    // Update worker state based on result
    let mut worker_state = state.get_worker_state().await;
    let was_working = worker_state.status == WorkerStatus::Working;

    match result.recommended_action {
        EnforcementAction::Paused => {
            // Only change status if not currently working
            if !was_working {
                worker_state.status = WorkerStatus::ConstraintViolation;
            }
            worker_state.constraint_violation =
                Some(state.constraint_monitor.get_violation_status().await);
        }
        EnforcementAction::Throttled => {
            // Keep current status but mark throttled
            worker_state.constraint_violation =
                Some(state.constraint_monitor.get_violation_status().await);
        }
        EnforcementAction::Warning => {
            // Update violation info but keep status
            worker_state.constraint_violation =
                Some(state.constraint_monitor.get_violation_status().await);
        }
        EnforcementAction::None => {
            // Clear violation if we were in constraint violation
            if worker_state.status == WorkerStatus::ConstraintViolation {
                worker_state.status = WorkerStatus::Idle;
            }
            worker_state.constraint_violation = None;
        }
    }

    state.set_worker_state(worker_state).await;

    Ok(result)
}

/// Force clear any constraint violation (manual override)
/// This allows users to resume work even if constraints are still violated
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn force_clear_constraint_violation(state: State<'_, AppState>) -> Result<(), String> {
    state.constraint_monitor.force_clear_violation().await;

    // Update worker state
    let mut worker_state = state.get_worker_state().await;
    if worker_state.status == WorkerStatus::ConstraintViolation {
        worker_state.status = WorkerStatus::Idle;
    }
    worker_state.constraint_violation = None;
    state.set_worker_state(worker_state).await;

    warn!("Constraint violation forcefully cleared by user");
    Ok(())
}

/// Check if worker can accept new jobs based on constraints
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn can_accept_jobs(state: State<'_, AppState>) -> Result<bool, String> {
    Ok(state.can_accept_jobs().await)
}

/// Update constraint enforcement configuration
#[tauri::command]
#[instrument(skip(state, config), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn update_constraint_enforcement_config(
    config: ConstraintEnforcementConfig,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state.update_constraint_enforcement_config(config.clone()).await;

    info!(
        "Constraint enforcement config updated: grace={}s, temp_hysteresis={}°C, gpu_hysteresis={}%",
        config.grace_period_seconds,
        config.temperature_hysteresis_celsius,
        config.gpu_utilization_hysteresis_percent
    );

    Ok(())
}

/// Get current constraint enforcement configuration
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_constraint_enforcement_config(
    state: State<'_, AppState>,
) -> Result<ConstraintEnforcementConfig, String> {
    Ok(state.constraint_monitor.get_config().await)
}

/// Check if constraint monitoring is active
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn is_constraint_monitoring_active(state: State<'_, AppState>) -> Result<bool, String> {
    Ok(state.constraint_monitor.is_monitoring().await)
}
