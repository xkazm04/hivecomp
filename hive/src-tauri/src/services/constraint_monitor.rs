use std::sync::Arc;
use tokio::sync::RwLock;
use tracing::{debug, info, warn};

use crate::models::{
    ConstraintCheckResult, ConstraintEnforcementConfig, ConstraintMonitorState,
    ConstraintViolationStatus, ConstraintViolationType, EnforcementAction, GpuStats,
    WorkerConstraints,
};

/// Minimum consecutive readings required to confirm a violation (debouncing)
const MIN_CONSECUTIVE_VIOLATIONS: u32 = 2;
/// Minimum consecutive normal readings required to exit recovery mode
const MIN_CONSECUTIVE_NORMAL_FOR_RECOVERY: u32 = 3;

/// Constraint monitoring service
/// Monitors GPU temperature and utilization against configured constraints
/// Implements hysteresis for temperature thresholds and grace periods for enforcement
pub struct ConstraintMonitorService {
    state: Arc<RwLock<ConstraintMonitorState>>,
    config: Arc<RwLock<ConstraintEnforcementConfig>>,
}

impl ConstraintMonitorService {
    pub fn new() -> Self {
        Self {
            state: Arc::new(RwLock::new(ConstraintMonitorState::new())),
            config: Arc::new(RwLock::new(ConstraintEnforcementConfig::default())),
        }
    }

    /// Update enforcement configuration
    pub async fn update_config(&self, config: ConstraintEnforcementConfig) {
        let mut cfg = self.config.write().await;
        *cfg = config;
    }

    /// Get current enforcement configuration
    pub async fn get_config(&self) -> ConstraintEnforcementConfig {
        self.config.read().await.clone()
    }

    /// Start monitoring
    pub async fn start_monitoring(&self) {
        let mut state = self.state.write().await;
        state.is_monitoring = true;
        info!("Constraint monitoring started");
    }

    /// Stop monitoring
    pub async fn stop_monitoring(&self) {
        let mut state = self.state.write().await;
        state.is_monitoring = false;
        state.clear_violation();
        info!("Constraint monitoring stopped");
    }

    /// Check if monitoring is active
    pub async fn is_monitoring(&self) -> bool {
        self.state.read().await.is_monitoring
    }

    /// Get current violation status
    pub async fn get_violation_status(&self) -> ConstraintViolationStatus {
        self.state.read().await.violation_status.clone()
    }

    /// Check constraints against current GPU stats
    /// Returns a result indicating whether constraints are satisfied and what action to take
    pub async fn check_constraints(
        &self,
        gpu_stats: &GpuStats,
        constraints: &WorkerConstraints,
    ) -> ConstraintCheckResult {
        let config = self.config.read().await.clone();
        let mut state = self.state.write().await;

        if !state.is_monitoring {
            return ConstraintCheckResult::default();
        }

        let now = chrono::Utc::now().timestamp_millis();
        state.last_check_at = Some(now);

        let current_temp = gpu_stats.temperature;
        let current_util = gpu_stats.utilization_gpu;

        // Calculate thresholds with hysteresis
        let temp_threshold = constraints.max_temperature;
        let temp_resume_threshold =
            temp_threshold.saturating_sub(config.temperature_hysteresis_celsius);

        let util_threshold = constraints.max_gpu_percent;
        let util_resume_threshold =
            util_threshold.saturating_sub(config.gpu_utilization_hysteresis_percent);

        // Calculate warning thresholds (90% of limit by default)
        let temp_warning_threshold =
            (temp_threshold as f32 * config.warning_threshold_percent as f32 / 100.0) as u32;
        let util_warning_threshold =
            (util_threshold as f32 * config.warning_threshold_percent as f32 / 100.0) as u32;

        let mut result = ConstraintCheckResult {
            current_temperature: Some(current_temp),
            current_gpu_utilization: Some(current_util),
            ..Default::default()
        };

        // Check if we're in recovery mode (waiting to resume after violation)
        if state.in_recovery_mode {
            return self.check_recovery(
                &mut state,
                &config,
                current_temp,
                current_util,
                temp_resume_threshold,
                util_resume_threshold,
                result,
                now,
            );
        }

        // Check for violations
        let temp_violated = current_temp > temp_threshold;
        let util_violated = current_util > util_threshold;

        if temp_violated || util_violated {
            // Increment consecutive violation count
            state.consecutive_violation_count += 1;
            state.consecutive_normal_count = 0;

            // Determine violation type (temperature takes priority)
            let violation_type = if temp_violated {
                ConstraintViolationType::TemperatureExceeded
            } else {
                ConstraintViolationType::GpuUtilizationExceeded
            };

            let (threshold, current, resume_threshold) = if temp_violated {
                (temp_threshold, current_temp, temp_resume_threshold)
            } else {
                (util_threshold, current_util, util_resume_threshold)
            };

            // Check if this is a new violation (requires debouncing)
            let is_new_violation = state.consecutive_violation_count == MIN_CONSECUTIVE_VIOLATIONS
                && state.violation_status.violation_started_at.is_none();

            if is_new_violation {
                info!(
                    "Constraint violation detected: {:?} - current: {}, threshold: {}",
                    violation_type, current, threshold
                );
                state.violation_status.violation_started_at = Some(now);
            }

            // Calculate grace period remaining
            let grace_remaining = if let Some(started) = state.violation_status.violation_started_at
            {
                let elapsed_ms = now - started;
                let grace_ms = config.grace_period_seconds as i64 * 1000;
                let remaining_ms = (grace_ms - elapsed_ms).max(0);
                (remaining_ms / 1000) as u32
            } else {
                config.grace_period_seconds
            };

            // Determine enforcement action
            let action = if state.consecutive_violation_count < MIN_CONSECUTIVE_VIOLATIONS {
                // Still in debounce period
                EnforcementAction::Warning
            } else if grace_remaining > 0 {
                // In grace period - throttle (don't accept new jobs)
                EnforcementAction::Throttled
            } else {
                // Grace period expired - pause worker
                EnforcementAction::Paused
            };

            // Update violation status
            state.violation_status = ConstraintViolationStatus {
                is_violated: state.consecutive_violation_count >= MIN_CONSECUTIVE_VIOLATIONS,
                violation_type: Some(violation_type),
                enforcement_action: action,
                current_value: Some(current),
                threshold_value: Some(threshold),
                resume_threshold: Some(resume_threshold),
                violation_started_at: state.violation_status.violation_started_at,
                grace_period_remaining_seconds: grace_remaining,
                status_message: format!(
                    "{}: {} (limit: {}, resume at: {})",
                    violation_type, current, threshold, resume_threshold
                ),
            };

            // If action is Paused, enter recovery mode
            if action == EnforcementAction::Paused {
                state.in_recovery_mode = true;
                warn!(
                    "Entering recovery mode - worker paused until {} drops below {}",
                    violation_type, resume_threshold
                );
            }

            result.constraints_satisfied = false;
            result.violation_type = Some(violation_type);
            result.recommended_action = action;
            result.is_new_violation = is_new_violation;
        } else {
            // No violation
            state.consecutive_violation_count = 0;
            state.consecutive_normal_count += 1;

            // Check for warnings (approaching threshold)
            let temp_warning = current_temp >= temp_warning_threshold;
            let util_warning = current_util >= util_warning_threshold;

            if temp_warning || util_warning {
                let warning_type = if temp_warning {
                    ConstraintViolationType::TemperatureExceeded
                } else {
                    ConstraintViolationType::GpuUtilizationExceeded
                };

                let (current, threshold) = if temp_warning {
                    (current_temp, temp_threshold)
                } else {
                    (current_util, util_threshold)
                };

                state.violation_status = ConstraintViolationStatus {
                    is_violated: false,
                    violation_type: Some(warning_type),
                    enforcement_action: EnforcementAction::Warning,
                    current_value: Some(current),
                    threshold_value: Some(threshold),
                    resume_threshold: None,
                    violation_started_at: None,
                    grace_period_remaining_seconds: 0,
                    status_message: format!(
                        "Warning: {} approaching limit ({}/{})",
                        warning_type, current, threshold
                    ),
                };

                result.recommended_action = EnforcementAction::Warning;
            } else {
                // Clear any previous warning/violation
                state.violation_status = ConstraintViolationStatus::default();
            }

            result.constraints_satisfied = true;
        }

        result
    }

    /// Handle recovery mode - check if we can resume after violation
    fn check_recovery(
        &self,
        state: &mut ConstraintMonitorState,
        _config: &ConstraintEnforcementConfig,
        current_temp: u32,
        current_util: u32,
        temp_resume_threshold: u32,
        util_resume_threshold: u32,
        mut result: ConstraintCheckResult,
        _now: i64,
    ) -> ConstraintCheckResult {
        // In recovery mode, check if values have dropped below resume thresholds
        let temp_recovered = current_temp <= temp_resume_threshold;
        let util_recovered = current_util <= util_resume_threshold;

        // Get the original violation type to know which threshold to check
        let can_resume = match state.violation_status.violation_type {
            Some(ConstraintViolationType::TemperatureExceeded) => temp_recovered,
            Some(ConstraintViolationType::GpuUtilizationExceeded) => util_recovered,
            None => temp_recovered && util_recovered,
        };

        if can_resume {
            state.consecutive_normal_count += 1;
            state.consecutive_violation_count = 0;

            if state.consecutive_normal_count >= MIN_CONSECUTIVE_NORMAL_FOR_RECOVERY {
                // Exit recovery mode
                info!(
                    "Recovery complete - constraints satisfied. Temp: {}°C (resume: {}°C), Util: {}% (resume: {}%)",
                    current_temp, temp_resume_threshold, current_util, util_resume_threshold
                );

                state.in_recovery_mode = false;
                state.clear_violation();

                result.constraints_satisfied = true;
                result.can_resume = true;
                result.recommended_action = EnforcementAction::None;
            } else {
                // Still need more consecutive normal readings
                debug!(
                    "Recovery in progress - {}/{} normal readings",
                    state.consecutive_normal_count, MIN_CONSECUTIVE_NORMAL_FOR_RECOVERY
                );

                result.constraints_satisfied = false;
                result.recommended_action = EnforcementAction::Paused;

                state.violation_status.status_message = format!(
                    "Recovering - waiting for stable readings ({}/{})",
                    state.consecutive_normal_count, MIN_CONSECUTIVE_NORMAL_FOR_RECOVERY
                );
            }
        } else {
            // Still in violation during recovery
            state.consecutive_normal_count = 0;
            state.consecutive_violation_count += 1;

            let (violation_type, current, threshold, resume_threshold) =
                if current_temp > temp_resume_threshold {
                    (
                        ConstraintViolationType::TemperatureExceeded,
                        current_temp,
                        state.violation_status.threshold_value.unwrap_or(85),
                        temp_resume_threshold,
                    )
                } else {
                    (
                        ConstraintViolationType::GpuUtilizationExceeded,
                        current_util,
                        state.violation_status.threshold_value.unwrap_or(80),
                        util_resume_threshold,
                    )
                };

            state.violation_status = ConstraintViolationStatus {
                is_violated: true,
                violation_type: Some(violation_type),
                enforcement_action: EnforcementAction::Paused,
                current_value: Some(current),
                threshold_value: Some(threshold),
                resume_threshold: Some(resume_threshold),
                violation_started_at: state.violation_status.violation_started_at,
                grace_period_remaining_seconds: 0,
                status_message: format!(
                    "Paused: {} at {} (waiting to drop below {})",
                    violation_type, current, resume_threshold
                ),
            };

            result.constraints_satisfied = false;
            result.violation_type = Some(violation_type);
            result.recommended_action = EnforcementAction::Paused;
        }

        result
    }

    /// Force clear any violation state (for manual override)
    pub async fn force_clear_violation(&self) {
        let mut state = self.state.write().await;
        state.clear_violation();
        info!("Constraint violation forcefully cleared");
    }

    /// Check if worker should accept new jobs based on current constraint status
    pub async fn can_accept_jobs(&self) -> bool {
        let state = self.state.read().await;
        match state.violation_status.enforcement_action {
            EnforcementAction::None | EnforcementAction::Warning => true,
            EnforcementAction::Throttled | EnforcementAction::Paused => false,
        }
    }

    /// Check if current job should be aborted based on constraint violation
    pub async fn should_abort_current_job(&self) -> bool {
        let state = self.state.read().await;
        let config = self.config.read().await;

        config.abort_current_job_on_violation
            && state.violation_status.enforcement_action == EnforcementAction::Paused
    }
}

impl Default for ConstraintMonitorService {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn create_test_gpu_stats(temp: u32, util: u32) -> GpuStats {
        GpuStats {
            temperature: temp,
            utilization_gpu: util,
            utilization_memory: 50,
            memory_used_mb: 4096,
            memory_total_mb: 8192,
            power_draw_watts: 200,
            power_limit_watts: 300,
            fan_speed: 60,
            clock_core_mhz: 1800,
            clock_memory_mhz: 7000,
        }
    }

    fn create_test_constraints() -> WorkerConstraints {
        WorkerConstraints {
            max_gpu_percent: 80,
            max_temperature: 85,
            pause_on_fullscreen: true,
            pause_for_processes: vec![],
            grace_period_seconds: 10,
            temperature_hysteresis_celsius: 5,
            gpu_utilization_hysteresis_percent: 5,
            abort_job_on_violation: false,
        }
    }

    #[tokio::test]
    async fn test_no_violation() {
        let service = ConstraintMonitorService::new();
        service.start_monitoring().await;

        let stats = create_test_gpu_stats(70, 60);
        let constraints = create_test_constraints();

        let result = service.check_constraints(&stats, &constraints).await;

        assert!(result.constraints_satisfied);
        assert!(result.violation_type.is_none());
        assert_eq!(result.recommended_action, EnforcementAction::None);
    }

    #[tokio::test]
    async fn test_temperature_violation() {
        let service = ConstraintMonitorService::new();
        service.start_monitoring().await;

        let stats = create_test_gpu_stats(90, 60); // Temp exceeds 85
        let constraints = create_test_constraints();

        // First check - debouncing
        let result1 = service.check_constraints(&stats, &constraints).await;
        assert_eq!(result1.recommended_action, EnforcementAction::Warning);

        // Second check - violation confirmed
        let result2 = service.check_constraints(&stats, &constraints).await;
        assert!(!result2.constraints_satisfied);
        assert_eq!(
            result2.violation_type,
            Some(ConstraintViolationType::TemperatureExceeded)
        );
    }

    #[tokio::test]
    async fn test_gpu_utilization_violation() {
        let service = ConstraintMonitorService::new();
        service.start_monitoring().await;

        let stats = create_test_gpu_stats(70, 90); // Util exceeds 80
        let constraints = create_test_constraints();

        // First check - debouncing
        service.check_constraints(&stats, &constraints).await;

        // Second check - violation confirmed
        let result = service.check_constraints(&stats, &constraints).await;
        assert!(!result.constraints_satisfied);
        assert_eq!(
            result.violation_type,
            Some(ConstraintViolationType::GpuUtilizationExceeded)
        );
    }

    #[tokio::test]
    async fn test_hysteresis_recovery() {
        let service = ConstraintMonitorService::new();
        service.start_monitoring().await;

        let constraints = create_test_constraints();

        // Trigger violation
        let hot_stats = create_test_gpu_stats(90, 60);
        service.check_constraints(&hot_stats, &constraints).await;
        service.check_constraints(&hot_stats, &constraints).await;

        // Drop to just below threshold (85) - should still be in recovery
        let cooling_stats = create_test_gpu_stats(84, 60);
        let result = service.check_constraints(&cooling_stats, &constraints).await;
        assert!(!result.constraints_satisfied); // Still above resume threshold (80)

        // Drop below resume threshold (80)
        let cool_stats = create_test_gpu_stats(78, 60);
        for _ in 0..MIN_CONSECUTIVE_NORMAL_FOR_RECOVERY {
            service.check_constraints(&cool_stats, &constraints).await;
        }

        let final_result = service.check_constraints(&cool_stats, &constraints).await;
        assert!(final_result.constraints_satisfied);
    }

    #[tokio::test]
    async fn test_can_accept_jobs() {
        let service = ConstraintMonitorService::new();
        service.start_monitoring().await;

        assert!(service.can_accept_jobs().await);

        // Trigger violation
        let hot_stats = create_test_gpu_stats(90, 60);
        let constraints = create_test_constraints();

        service.check_constraints(&hot_stats, &constraints).await;
        service.check_constraints(&hot_stats, &constraints).await;

        // Wait for grace period to expire simulation (manual override for test)
        {
            let mut state = service.state.write().await;
            state.violation_status.enforcement_action = EnforcementAction::Paused;
        }

        assert!(!service.can_accept_jobs().await);
    }
}
