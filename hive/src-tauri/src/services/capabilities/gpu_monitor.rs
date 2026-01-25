//! GPU Monitoring Capability Implementation
//!
//! This capability manages the GPU monitoring lifecycle, including:
//! - Starting/stopping GPU stats polling
//! - Health checking based on GPU availability
//! - Graceful degradation when GPU monitoring is unavailable

use async_trait::async_trait;
use std::sync::Arc;
use tokio::sync::RwLock;
use tracing::info;

use crate::models::GpuStats;
use crate::services::capability::{
    Capability, CapabilityId, CapabilityResult, CapabilityState, HealthMetrics, HealthStatus,
    RecoveryConfig,
};

/// Internal state for GPU monitoring capability
struct GpuMonitorState {
    is_monitoring: bool,
    last_stats: Option<GpuStats>,
    last_fetch_error: Option<String>,
    consecutive_failures: u32,
}

impl Default for GpuMonitorState {
    fn default() -> Self {
        Self {
            is_monitoring: false,
            last_stats: None,
            last_fetch_error: None,
            consecutive_failures: 0,
        }
    }
}

/// GPU Monitoring Capability
///
/// Manages the lifecycle of GPU monitoring operations.
/// This capability polls GPU stats and maintains monitoring state.
pub struct GpuMonitorCapability {
    state: Arc<RwLock<GpuMonitorState>>,
    /// Shared GPU stats storage (typically from AppState)
    gpu_stats: Arc<RwLock<Option<GpuStats>>>,
    /// Shared monitoring flag (typically from AppState)
    is_monitoring_flag: Arc<RwLock<bool>>,
}

impl GpuMonitorCapability {
    /// Create a new GPU monitoring capability
    pub fn new(
        gpu_stats: Arc<RwLock<Option<GpuStats>>>,
        is_monitoring_flag: Arc<RwLock<bool>>,
    ) -> Self {
        Self {
            state: Arc::new(RwLock::new(GpuMonitorState::default())),
            gpu_stats,
            is_monitoring_flag,
        }
    }

    /// Record a successful stats fetch
    pub async fn record_success(&self, stats: GpuStats) {
        let mut state = self.state.write().await;
        state.last_stats = Some(stats.clone());
        state.last_fetch_error = None;
        state.consecutive_failures = 0;

        // Update shared state
        *self.gpu_stats.write().await = Some(stats);
    }

    /// Record a failed stats fetch
    pub async fn record_failure(&self, error: String) {
        let mut state = self.state.write().await;
        state.last_fetch_error = Some(error);
        state.consecutive_failures += 1;
    }

    /// Get the last fetched GPU stats
    pub async fn get_last_stats(&self) -> Option<GpuStats> {
        self.state.read().await.last_stats.clone()
    }
}

#[async_trait]
impl Capability for GpuMonitorCapability {
    fn id(&self) -> CapabilityId {
        super::ids::gpu_monitor()
    }

    fn name(&self) -> &str {
        "GPU Monitor"
    }

    fn dependencies(&self) -> Vec<CapabilityId> {
        // GPU monitoring has no dependencies
        Vec::new()
    }

    fn recovery_config(&self) -> RecoveryConfig {
        RecoveryConfig {
            enabled: true,
            max_attempts: 3,
            initial_delay_ms: 2000,
            max_delay_ms: 30000,
            backoff_multiplier: 2.0,
            jitter_factor: 0.1,
        }
    }

    async fn start(&self) -> CapabilityResult<()> {
        info!("Starting GPU monitoring capability");

        let mut state = self.state.write().await;
        state.is_monitoring = true;
        state.consecutive_failures = 0;

        // Update shared monitoring flag
        *self.is_monitoring_flag.write().await = true;

        info!("GPU monitoring started");
        Ok(())
    }

    async fn stop(&self) -> CapabilityResult<()> {
        info!("Stopping GPU monitoring capability");

        let mut state = self.state.write().await;
        state.is_monitoring = false;

        // Update shared monitoring flag
        *self.is_monitoring_flag.write().await = false;

        info!("GPU monitoring stopped");
        Ok(())
    }

    async fn health_check(&self) -> HealthStatus {
        let state = self.state.read().await;

        if !state.is_monitoring {
            return HealthStatus::unhealthy(CapabilityState::Stopped, "Monitoring is not active");
        }

        // Consider unhealthy if we've had too many consecutive failures
        if state.consecutive_failures >= 3 {
            return HealthStatus::unhealthy(
                CapabilityState::Degraded,
                format!(
                    "GPU stats fetch failing: {} consecutive failures. Last error: {}",
                    state.consecutive_failures,
                    state.last_fetch_error.as_deref().unwrap_or("unknown")
                ),
            );
        }

        // Build health metrics if we have stats
        let metrics = state.last_stats.as_ref().map(|stats| {
            HealthMetrics::new()
                .with_custom(
                    "temperature",
                    serde_json::Value::Number(stats.temperature.into()),
                )
                .with_custom(
                    "utilization",
                    serde_json::Value::Number(stats.utilization_gpu.into()),
                )
                .with_custom(
                    "memory_used_mb",
                    serde_json::Value::Number(stats.memory_used_mb.into()),
                )
        });

        let message = if let Some(ref stats) = state.last_stats {
            format!(
                "GPU: {}°C, {}% utilization, {}/{}MB memory",
                stats.temperature,
                stats.utilization_gpu,
                stats.memory_used_mb,
                stats.memory_total_mb
            )
        } else {
            "Monitoring active, awaiting first stats".to_string()
        };

        let mut status = HealthStatus::healthy_with_message(CapabilityState::Running, message);
        if let Some(m) = metrics {
            status = status.with_metrics(m);
        }
        status
    }

    async fn state(&self) -> CapabilityState {
        let state = self.state.read().await;

        if !state.is_monitoring {
            return CapabilityState::Stopped;
        }

        // Check for degraded state
        if state.consecutive_failures >= 3 {
            return CapabilityState::Degraded;
        }

        CapabilityState::Running
    }

    fn is_degradable(&self) -> bool {
        // GPU monitoring can run in degraded mode
        true
    }

    fn is_critical(&self) -> bool {
        // GPU monitoring is not critical - the worker can function without it
        // but with reduced functionality
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn create_test_stats() -> GpuStats {
        GpuStats {
            temperature: 65,
            utilization_gpu: 30,
            utilization_memory: 40,
            memory_used_mb: 4096,
            memory_total_mb: 8192,
            power_draw_watts: 150,
            power_limit_watts: 250,
            fan_speed: 45,
            clock_core_mhz: 1800,
            clock_memory_mhz: 7000,
        }
    }

    #[tokio::test]
    async fn test_start_stop_lifecycle() {
        let gpu_stats = Arc::new(RwLock::new(None));
        let is_monitoring = Arc::new(RwLock::new(false));

        let cap = GpuMonitorCapability::new(gpu_stats.clone(), is_monitoring.clone());

        // Initially stopped
        assert_eq!(cap.state().await, CapabilityState::Stopped);

        // Start
        cap.start().await.unwrap();
        assert_eq!(cap.state().await, CapabilityState::Running);
        assert!(*is_monitoring.read().await);

        // Stop
        cap.stop().await.unwrap();
        assert_eq!(cap.state().await, CapabilityState::Stopped);
        assert!(!*is_monitoring.read().await);
    }

    #[tokio::test]
    async fn test_health_check_with_stats() {
        let gpu_stats = Arc::new(RwLock::new(None));
        let is_monitoring = Arc::new(RwLock::new(false));

        let cap = GpuMonitorCapability::new(gpu_stats.clone(), is_monitoring.clone());
        cap.start().await.unwrap();

        // Record some stats
        cap.record_success(create_test_stats()).await;

        let health = cap.health_check().await;
        assert!(health.healthy);
        assert!(health.metrics.is_some());
    }

    #[tokio::test]
    async fn test_degraded_state_on_failures() {
        let gpu_stats = Arc::new(RwLock::new(None));
        let is_monitoring = Arc::new(RwLock::new(false));

        let cap = GpuMonitorCapability::new(gpu_stats.clone(), is_monitoring.clone());
        cap.start().await.unwrap();

        // Record multiple failures
        for _ in 0..3 {
            cap.record_failure("NVML error".to_string()).await;
        }

        assert_eq!(cap.state().await, CapabilityState::Degraded);
        let health = cap.health_check().await;
        assert!(!health.healthy);
    }
}
