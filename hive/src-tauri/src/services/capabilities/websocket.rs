//! WebSocket Capability Implementation
//!
//! This capability manages the WebSocket connection lifecycle, including:
//! - Connection establishment and maintenance
//! - Automatic reconnection with exponential backoff
//! - Heartbeat monitoring
//! - Connection health tracking

use async_trait::async_trait;
use std::sync::Arc;
use tokio::sync::RwLock;
use tracing::info;

use crate::network::{ClientConnectionStatus, RecoveryState};
use crate::services::capability::{
    Capability, CapabilityId, CapabilityResult, CapabilityState, HealthMetrics, HealthStatus,
    RecoveryConfig,
};

/// Internal state for WebSocket capability
struct WebSocketState {
    is_started: bool,
    connection_status: ClientConnectionStatus,
}

impl Default for WebSocketState {
    fn default() -> Self {
        Self {
            is_started: false,
            connection_status: ClientConnectionStatus::Disconnected,
        }
    }
}

/// WebSocket Capability
///
/// Manages the WebSocket connection lifecycle for coordinator communication.
/// This capability handles connection, reconnection, and health monitoring.
pub struct WebSocketCapability {
    state: Arc<RwLock<WebSocketState>>,
    /// Shared connection status (typically from NetworkClient)
    connection_status: Arc<RwLock<ClientConnectionStatus>>,
    /// Shared recovery state (typically from NetworkClient)
    recovery_state: Arc<RecoveryState>,
    /// Callback to start the connection (injected)
    start_callback: Arc<RwLock<Option<Box<dyn Fn() + Send + Sync>>>>,
    /// Callback to stop the connection (injected)
    stop_callback: Arc<RwLock<Option<Box<dyn Fn() + Send + Sync>>>>,
}

impl WebSocketCapability {
    /// Create a new WebSocket capability
    pub fn new(
        connection_status: Arc<RwLock<ClientConnectionStatus>>,
        recovery_state: Arc<RecoveryState>,
    ) -> Self {
        Self {
            state: Arc::new(RwLock::new(WebSocketState::default())),
            connection_status,
            recovery_state,
            start_callback: Arc::new(RwLock::new(None)),
            stop_callback: Arc::new(RwLock::new(None)),
        }
    }

    /// Set the start callback for connection initiation
    pub async fn set_start_callback(&self, callback: Box<dyn Fn() + Send + Sync>) {
        *self.start_callback.write().await = Some(callback);
    }

    /// Set the stop callback for connection termination
    pub async fn set_stop_callback(&self, callback: Box<dyn Fn() + Send + Sync>) {
        *self.stop_callback.write().await = Some(callback);
    }

    /// Update the connection status (called by network layer)
    pub async fn update_connection_status(&self, status: ClientConnectionStatus) {
        let mut state = self.state.write().await;
        state.connection_status = status;
    }

    /// Get connection metrics for health reporting
    async fn get_connection_metrics(&self) -> HealthMetrics {
        let reconnection = self.recovery_state.reconnection.read().await;
        let health_tracker = self.recovery_state.health_tracker.read().await;

        HealthMetrics::new()
            .with_custom(
                "reconnect_attempts",
                serde_json::json!(reconnection.attempt_count),
            )
            .with_custom(
                "current_delay_ms",
                serde_json::json!(reconnection.current_delay_ms),
            )
            .with_custom(
                "consecutive_failures",
                serde_json::json!(health_tracker.consecutive_failures()),
            )
            .with_custom("is_healthy", serde_json::json!(health_tracker.is_healthy()))
    }
}

#[async_trait]
impl Capability for WebSocketCapability {
    fn id(&self) -> CapabilityId {
        super::ids::websocket()
    }

    fn name(&self) -> &str {
        "WebSocket Connection"
    }

    fn dependencies(&self) -> Vec<CapabilityId> {
        // WebSocket depends on network capability (registration)
        vec![super::ids::network()]
    }

    fn recovery_config(&self) -> RecoveryConfig {
        // WebSocket has its own internal reconnection logic via RecoveryState
        // We use shorter delays here since the WebSocket layer handles most recovery
        RecoveryConfig {
            enabled: true,
            max_attempts: 0, // Unlimited - WebSocket handles its own reconnection
            initial_delay_ms: 500,
            max_delay_ms: 5000,
            backoff_multiplier: 1.5,
            jitter_factor: 0.2,
        }
    }

    async fn start(&self) -> CapabilityResult<()> {
        info!("Starting WebSocket capability");

        let mut state = self.state.write().await;
        state.is_started = true;

        // Execute start callback if set
        if let Some(ref callback) = *self.start_callback.read().await {
            callback();
        }

        // Note: The actual connection is managed by NetworkClient
        // This capability tracks the lifecycle state

        info!("WebSocket capability started");
        Ok(())
    }

    async fn stop(&self) -> CapabilityResult<()> {
        info!("Stopping WebSocket capability");

        let mut state = self.state.write().await;
        state.is_started = false;

        // Execute stop callback if set
        if let Some(ref callback) = *self.stop_callback.read().await {
            callback();
        }

        info!("WebSocket capability stopped");
        Ok(())
    }

    async fn health_check(&self) -> HealthStatus {
        let state = self.state.read().await;

        if !state.is_started {
            return HealthStatus::unhealthy(
                CapabilityState::Stopped,
                "WebSocket capability not started",
            );
        }

        let connection_status = *self.connection_status.read().await;
        let health_tracker = self.recovery_state.health_tracker.read().await;
        let metrics = self.get_connection_metrics().await;

        match connection_status {
            ClientConnectionStatus::Connected => {
                if health_tracker.is_healthy() {
                    HealthStatus::healthy_with_message(CapabilityState::Running, "Connected")
                        .with_metrics(metrics)
                } else {
                    let mut status = HealthStatus::unhealthy(
                        CapabilityState::Degraded,
                        format!(
                            "Connected but degraded: {} consecutive failures",
                            health_tracker.consecutive_failures()
                        ),
                    );
                    status.metrics = Some(metrics);
                    status
                }
            }
            ClientConnectionStatus::Connecting => HealthStatus::healthy_with_message(
                CapabilityState::Starting,
                "Connecting to coordinator",
            )
            .with_metrics(metrics),
            ClientConnectionStatus::Reconnecting => {
                let reconnection = self.recovery_state.reconnection.read().await;
                let mut status = HealthStatus::unhealthy(
                    CapabilityState::Recovering,
                    format!(
                        "Reconnecting (attempt {}, next delay {}ms)",
                        reconnection.attempt_count, reconnection.current_delay_ms
                    ),
                );
                status.metrics = Some(metrics);
                status
            }
            ClientConnectionStatus::Disconnected => {
                let mut status = HealthStatus::unhealthy(
                    CapabilityState::Failed,
                    "Disconnected from coordinator",
                );
                status.metrics = Some(metrics);
                status
            }
        }
    }

    async fn state(&self) -> CapabilityState {
        let state = self.state.read().await;

        if !state.is_started {
            return CapabilityState::Stopped;
        }

        let connection_status = *self.connection_status.read().await;
        let health_tracker = self.recovery_state.health_tracker.read().await;

        match connection_status {
            ClientConnectionStatus::Connected => {
                if health_tracker.is_healthy() {
                    CapabilityState::Running
                } else {
                    CapabilityState::Degraded
                }
            }
            ClientConnectionStatus::Connecting => CapabilityState::Starting,
            ClientConnectionStatus::Reconnecting => CapabilityState::Recovering,
            ClientConnectionStatus::Disconnected => CapabilityState::Failed,
        }
    }

    async fn recover(&self) -> CapabilityResult<()> {
        info!("Recovering WebSocket capability");

        // Reset recovery state
        self.recovery_state.reset_on_connect().await;

        // Restart the connection
        self.stop().await.ok();
        self.start().await
    }

    fn is_degradable(&self) -> bool {
        // WebSocket can operate in degraded mode (e.g., high latency, some failures)
        true
    }

    fn is_critical(&self) -> bool {
        // WebSocket is critical for worker operation - no jobs without coordinator connection
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::network::recovery::ReconnectionConfig;

    fn create_test_recovery_state() -> Arc<RecoveryState> {
        let config = ReconnectionConfig {
            initial_delay_ms: 1000,
            max_delay_ms: 60000,
            backoff_multiplier: 2.0,
            max_attempts: 0,
            jitter_factor: 0.2,
        };
        Arc::new(RecoveryState::new(config, 300))
    }

    #[tokio::test]
    async fn test_start_stop_lifecycle() {
        let connection_status = Arc::new(RwLock::new(ClientConnectionStatus::Disconnected));
        let recovery_state = create_test_recovery_state();

        let cap = WebSocketCapability::new(connection_status.clone(), recovery_state);

        // Initially stopped
        assert_eq!(cap.state().await, CapabilityState::Stopped);

        // Start
        cap.start().await.unwrap();
        // Note: state is still Failed because connection_status is Disconnected
        assert_eq!(cap.state().await, CapabilityState::Failed);

        // Simulate connection
        *connection_status.write().await = ClientConnectionStatus::Connected;
        assert_eq!(cap.state().await, CapabilityState::Running);

        // Stop
        cap.stop().await.unwrap();
        assert_eq!(cap.state().await, CapabilityState::Stopped);
    }

    #[tokio::test]
    async fn test_health_check_connected() {
        let connection_status = Arc::new(RwLock::new(ClientConnectionStatus::Connected));
        let recovery_state = create_test_recovery_state();

        let cap = WebSocketCapability::new(connection_status, recovery_state);
        cap.start().await.unwrap();

        let health = cap.health_check().await;
        assert!(health.healthy);
        assert_eq!(health.state, CapabilityState::Running);
    }

    #[tokio::test]
    async fn test_health_check_reconnecting() {
        let connection_status = Arc::new(RwLock::new(ClientConnectionStatus::Reconnecting));
        let recovery_state = create_test_recovery_state();

        let cap = WebSocketCapability::new(connection_status, recovery_state);
        cap.start().await.unwrap();

        let health = cap.health_check().await;
        assert!(!health.healthy);
        assert_eq!(health.state, CapabilityState::Recovering);
    }
}
