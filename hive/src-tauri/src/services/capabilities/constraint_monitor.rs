//! Constraint Monitor Capability Implementation
//!
//! This capability manages the constraint monitoring lifecycle, including:
//! - Temperature and GPU utilization monitoring
//! - Enforcement of configured constraints
//! - Hysteresis-based recovery

use async_trait::async_trait;
use std::sync::Arc;
use tracing::info;

use crate::models::EnforcementAction;
use crate::services::capability::{
    Capability, CapabilityId, CapabilityResult, CapabilityState, HealthMetrics, HealthStatus,
    RecoveryConfig,
};
use crate::services::ConstraintMonitorService;

/// Constraint Monitor Capability
///
/// Wraps the existing ConstraintMonitorService to provide lifecycle management.
/// This capability depends on GPU monitoring to get stats for constraint checking.
pub struct ConstraintMonitorCapability {
    service: Arc<ConstraintMonitorService>,
}

impl ConstraintMonitorCapability {
    /// Create a new constraint monitor capability wrapping an existing service
    pub fn new(service: Arc<ConstraintMonitorService>) -> Self {
        Self { service }
    }

    /// Get the underlying constraint monitor service
    pub fn service(&self) -> &Arc<ConstraintMonitorService> {
        &self.service
    }
}

#[async_trait]
impl Capability for ConstraintMonitorCapability {
    fn id(&self) -> CapabilityId {
        super::ids::constraint_monitor()
    }

    fn name(&self) -> &str {
        "Constraint Monitor"
    }

    fn dependencies(&self) -> Vec<CapabilityId> {
        // Constraint monitoring depends on GPU monitoring for stats
        vec![super::ids::gpu_monitor()]
    }

    fn recovery_config(&self) -> RecoveryConfig {
        RecoveryConfig {
            enabled: true,
            max_attempts: 5,
            initial_delay_ms: 1000,
            max_delay_ms: 30000,
            backoff_multiplier: 2.0,
            jitter_factor: 0.1,
        }
    }

    async fn start(&self) -> CapabilityResult<()> {
        info!("Starting constraint monitoring capability");
        self.service.start_monitoring().await;
        info!("Constraint monitoring started");
        Ok(())
    }

    async fn stop(&self) -> CapabilityResult<()> {
        info!("Stopping constraint monitoring capability");
        self.service.stop_monitoring().await;
        info!("Constraint monitoring stopped");
        Ok(())
    }

    async fn health_check(&self) -> HealthStatus {
        let is_monitoring = self.service.is_monitoring().await;

        if !is_monitoring {
            return HealthStatus::unhealthy(
                CapabilityState::Stopped,
                "Constraint monitoring is not active",
            );
        }

        let violation_status = self.service.get_violation_status().await;

        // Build health metrics
        let mut metrics = HealthMetrics::new();
        if let Some(current) = violation_status.current_value {
            metrics = metrics.with_custom("current_value", serde_json::json!(current));
        }
        if let Some(threshold) = violation_status.threshold_value {
            metrics = metrics.with_custom("threshold_value", serde_json::json!(threshold));
        }
        metrics = metrics.with_custom("is_violated", serde_json::json!(violation_status.is_violated));
        metrics = metrics.with_custom(
            "enforcement_action",
            serde_json::json!(format!("{:?}", violation_status.enforcement_action)),
        );

        // Determine health based on violation status
        let (state, message) = match violation_status.enforcement_action {
            EnforcementAction::None => (
                CapabilityState::Running,
                "All constraints satisfied".to_string(),
            ),
            EnforcementAction::Warning => (
                CapabilityState::Running,
                format!("Warning: {}", violation_status.status_message),
            ),
            EnforcementAction::Throttled => (
                CapabilityState::Degraded,
                format!("Throttled: {}", violation_status.status_message),
            ),
            EnforcementAction::Paused => (
                CapabilityState::Degraded,
                format!("Paused: {}", violation_status.status_message),
            ),
        };

        // Consider healthy even in warning state, degraded for throttled/paused
        let healthy = !violation_status.is_violated
            || violation_status.enforcement_action == EnforcementAction::Warning;

        if healthy {
            HealthStatus::healthy_with_message(state, message).with_metrics(metrics)
        } else {
            let mut status = HealthStatus::unhealthy(state, message);
            status.metrics = Some(metrics);
            status
        }
    }

    async fn state(&self) -> CapabilityState {
        let is_monitoring = self.service.is_monitoring().await;

        if !is_monitoring {
            return CapabilityState::Stopped;
        }

        let violation_status = self.service.get_violation_status().await;

        match violation_status.enforcement_action {
            EnforcementAction::None | EnforcementAction::Warning => CapabilityState::Running,
            EnforcementAction::Throttled | EnforcementAction::Paused => CapabilityState::Degraded,
        }
    }

    fn is_degradable(&self) -> bool {
        // Constraint monitoring can run in degraded mode (violated but still monitoring)
        true
    }

    fn is_critical(&self) -> bool {
        // Constraint monitoring is not critical - worker can function without it
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_start_stop_lifecycle() {
        let service = Arc::new(ConstraintMonitorService::new());
        let cap = ConstraintMonitorCapability::new(service.clone());

        // Initially stopped
        assert_eq!(cap.state().await, CapabilityState::Stopped);

        // Start
        cap.start().await.unwrap();
        assert_eq!(cap.state().await, CapabilityState::Running);
        assert!(cap.service.is_monitoring().await);

        // Stop
        cap.stop().await.unwrap();
        assert_eq!(cap.state().await, CapabilityState::Stopped);
        assert!(!cap.service.is_monitoring().await);
    }

    #[tokio::test]
    async fn test_health_check_when_healthy() {
        let service = Arc::new(ConstraintMonitorService::new());
        let cap = ConstraintMonitorCapability::new(service.clone());

        cap.start().await.unwrap();

        let health = cap.health_check().await;
        assert!(health.healthy);
        assert_eq!(health.state, CapabilityState::Running);
    }
}
