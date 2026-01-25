use serde::{Deserialize, Serialize};
use specta::Type;

/// Constraint violation types
/// Defines what kind of constraint was exceeded
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ConstraintViolationType {
    /// GPU temperature exceeded max_temperature threshold
    TemperatureExceeded,
    /// GPU utilization exceeded max_gpu_percent threshold
    GpuUtilizationExceeded,
}

impl std::fmt::Display for ConstraintViolationType {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ConstraintViolationType::TemperatureExceeded => write!(f, "Temperature Exceeded"),
            ConstraintViolationType::GpuUtilizationExceeded => write!(f, "GPU Utilization Exceeded"),
        }
    }
}

/// Enforcement action taken when constraint is violated
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum EnforcementAction {
    /// No action - within thresholds
    None,
    /// Warning - approaching threshold (90% of limit)
    Warning,
    /// Throttled - finish current job but don't accept new ones
    Throttled,
    /// Paused - immediately stop accepting new jobs, let current job finish
    Paused,
}

impl Default for EnforcementAction {
    fn default() -> Self {
        EnforcementAction::None
    }
}

/// Current constraint violation status
/// Tracks the current state of constraint enforcement
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ConstraintViolationStatus {
    /// Whether any constraint is currently violated
    pub is_violated: bool,
    /// Type of violation (if any)
    pub violation_type: Option<ConstraintViolationType>,
    /// Current enforcement action being taken
    pub enforcement_action: EnforcementAction,
    /// Current value that triggered violation (temperature in °C or utilization %)
    pub current_value: Option<u32>,
    /// Threshold that was exceeded
    pub threshold_value: Option<u32>,
    /// Resume threshold (with hysteresis applied)
    pub resume_threshold: Option<u32>,
    /// Timestamp when violation started (Unix ms)
    pub violation_started_at: Option<i64>,
    /// Seconds remaining in grace period (0 if grace period expired)
    pub grace_period_remaining_seconds: u32,
    /// Human-readable description of current status
    pub status_message: String,
}

impl Default for ConstraintViolationStatus {
    fn default() -> Self {
        Self {
            is_violated: false,
            violation_type: None,
            enforcement_action: EnforcementAction::None,
            current_value: None,
            threshold_value: None,
            resume_threshold: None,
            violation_started_at: None,
            grace_period_remaining_seconds: 0,
            status_message: "Operating within constraints".to_string(),
        }
    }
}

/// Configuration for constraint enforcement behavior
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ConstraintEnforcementConfig {
    /// Grace period in seconds before enforcement kicks in after violation detected
    /// During grace period, current job can complete
    pub grace_period_seconds: u32,
    /// Hysteresis offset for temperature (resume at max_temp - hysteresis_offset)
    /// E.g., if max_temp=85 and hysteresis_offset=5, resume at 80°C
    pub temperature_hysteresis_celsius: u32,
    /// Hysteresis offset for GPU utilization percentage
    pub gpu_utilization_hysteresis_percent: u32,
    /// Warning threshold as percentage of limit (e.g., 90 means warn at 90% of limit)
    pub warning_threshold_percent: u32,
    /// Whether to abort current job on violation or let it finish
    pub abort_current_job_on_violation: bool,
    /// Minimum seconds between violation checks
    pub check_interval_seconds: u32,
}

impl Default for ConstraintEnforcementConfig {
    fn default() -> Self {
        Self {
            grace_period_seconds: 30,
            temperature_hysteresis_celsius: 5,
            gpu_utilization_hysteresis_percent: 10,
            warning_threshold_percent: 90,
            abort_current_job_on_violation: false, // Default: let current job finish
            check_interval_seconds: 5,
        }
    }
}

/// Constraint monitoring state
/// Tracks the internal state of the constraint monitor
#[derive(Debug, Clone, Default)]
pub struct ConstraintMonitorState {
    /// Whether monitoring is active
    pub is_monitoring: bool,
    /// Current violation status
    pub violation_status: ConstraintViolationStatus,
    /// Timestamp of last check (Unix ms)
    pub last_check_at: Option<i64>,
    /// Whether we are in recovery mode (waiting for values to drop below resume threshold)
    pub in_recovery_mode: bool,
    /// Count of consecutive violations (for debouncing)
    pub consecutive_violation_count: u32,
    /// Count of consecutive normal readings (for hysteresis exit)
    pub consecutive_normal_count: u32,
}

impl ConstraintMonitorState {
    pub fn new() -> Self {
        Self::default()
    }

    /// Reset violation state
    pub fn clear_violation(&mut self) {
        self.violation_status = ConstraintViolationStatus::default();
        self.in_recovery_mode = false;
        self.consecutive_violation_count = 0;
        self.consecutive_normal_count = 0;
    }
}

/// Result of a constraint check
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ConstraintCheckResult {
    /// Whether constraints are satisfied
    pub constraints_satisfied: bool,
    /// Type of violation if any
    pub violation_type: Option<ConstraintViolationType>,
    /// Recommended action based on current state
    pub recommended_action: EnforcementAction,
    /// Current temperature reading
    pub current_temperature: Option<u32>,
    /// Current GPU utilization reading
    pub current_gpu_utilization: Option<u32>,
    /// Whether this is a new violation (just started)
    pub is_new_violation: bool,
    /// Whether we can resume from previous violation
    pub can_resume: bool,
}

impl Default for ConstraintCheckResult {
    fn default() -> Self {
        Self {
            constraints_satisfied: true,
            violation_type: None,
            recommended_action: EnforcementAction::None,
            current_temperature: None,
            current_gpu_utilization: None,
            is_new_violation: false,
            can_resume: false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_default_enforcement_config() {
        let config = ConstraintEnforcementConfig::default();
        assert_eq!(config.grace_period_seconds, 30);
        assert_eq!(config.temperature_hysteresis_celsius, 5);
        assert_eq!(config.gpu_utilization_hysteresis_percent, 10);
        assert!(!config.abort_current_job_on_violation);
    }

    #[test]
    fn test_default_violation_status() {
        let status = ConstraintViolationStatus::default();
        assert!(!status.is_violated);
        assert_eq!(status.enforcement_action, EnforcementAction::None);
    }
}
