//! Network Capability Implementation
//!
//! This capability manages the network client lifecycle, including:
//! - Worker registration with the coordinator
//! - HTTP client initialization
//! - Credential management

use async_trait::async_trait;
use std::sync::Arc;
use tokio::sync::{Mutex, RwLock};
use tracing::info;

use crate::network::NetworkClient;
use crate::services::capability::{
    Capability, CapabilityId, CapabilityResult, CapabilityState, HealthMetrics, HealthStatus,
    RecoveryConfig,
};
use crate::services::WorkerCredentialsService;

/// Internal state for Network capability
struct NetworkState {
    is_started: bool,
    is_registered: bool,
    last_error: Option<String>,
}

impl Default for NetworkState {
    fn default() -> Self {
        Self {
            is_started: false,
            is_registered: false,
            last_error: None,
        }
    }
}

/// Network Capability
///
/// Manages the network client lifecycle including registration and HTTP communication.
/// This is the foundation capability that WebSocket depends on.
pub struct NetworkCapability {
    state: Arc<RwLock<NetworkState>>,
    /// Network client (typically from AppState)
    network_client: Arc<Mutex<NetworkClient>>,
    /// Credentials service for registration status
    credentials_service: Arc<WorkerCredentialsService>,
}

impl NetworkCapability {
    /// Create a new network capability
    pub fn new(
        network_client: Arc<Mutex<NetworkClient>>,
        credentials_service: Arc<WorkerCredentialsService>,
    ) -> Self {
        Self {
            state: Arc::new(RwLock::new(NetworkState::default())),
            network_client,
            credentials_service,
        }
    }

    /// Check if the worker is registered
    pub fn is_registered(&self) -> bool {
        self.credentials_service.is_registered()
    }

    /// Record a successful operation
    pub async fn record_success(&self) {
        let mut state = self.state.write().await;
        state.last_error = None;
    }

    /// Record a failed operation
    pub async fn record_failure(&self, error: String) {
        let mut state = self.state.write().await;
        state.last_error = Some(error);
    }
}

#[async_trait]
impl Capability for NetworkCapability {
    fn id(&self) -> CapabilityId {
        super::ids::network()
    }

    fn name(&self) -> &str {
        "Network Client"
    }

    fn dependencies(&self) -> Vec<CapabilityId> {
        // Network capability has no dependencies
        Vec::new()
    }

    fn recovery_config(&self) -> RecoveryConfig {
        RecoveryConfig {
            enabled: true,
            max_attempts: 5,
            initial_delay_ms: 2000,
            max_delay_ms: 60000,
            backoff_multiplier: 2.0,
            jitter_factor: 0.2,
        }
    }

    async fn start(&self) -> CapabilityResult<()> {
        info!("Starting network capability");

        let mut state = self.state.write().await;

        // Check if registered
        let is_registered = self.credentials_service.is_registered();
        state.is_registered = is_registered;
        state.is_started = true;

        if !is_registered {
            info!(
                "Network capability started but worker is not registered. \
                 Registration required before connecting."
            );
        } else {
            info!("Network capability started with valid registration");
        }

        Ok(())
    }

    async fn stop(&self) -> CapabilityResult<()> {
        info!("Stopping network capability");

        let mut state = self.state.write().await;
        state.is_started = false;

        // Disconnect the network client
        self.network_client.lock().await.disconnect().await;

        info!("Network capability stopped");
        Ok(())
    }

    async fn health_check(&self) -> HealthStatus {
        let state = self.state.read().await;

        if !state.is_started {
            return HealthStatus::unhealthy(
                CapabilityState::Stopped,
                "Network capability not started",
            );
        }

        // Check registration status
        let is_registered = self.credentials_service.is_registered();

        let mut metrics = HealthMetrics::new()
            .with_custom("is_registered", serde_json::json!(is_registered));

        if let Some(ref error) = state.last_error {
            metrics = metrics.with_custom("last_error", serde_json::json!(error));
        }

        if !is_registered {
            let mut status = HealthStatus::unhealthy(
                CapabilityState::Degraded,
                "Worker is not registered with coordinator",
            );
            status.metrics = Some(metrics);
            return status;
        }

        if let Some(ref error) = state.last_error {
            let mut status = HealthStatus::unhealthy(
                CapabilityState::Degraded,
                format!("Network error: {}", error),
            );
            status.metrics = Some(metrics);
            return status;
        }

        HealthStatus::healthy_with_message(CapabilityState::Running, "Network client ready")
            .with_metrics(metrics)
    }

    async fn state(&self) -> CapabilityState {
        let state = self.state.read().await;

        if !state.is_started {
            return CapabilityState::Stopped;
        }

        // Check registration
        if !self.credentials_service.is_registered() {
            return CapabilityState::Degraded;
        }

        if state.last_error.is_some() {
            return CapabilityState::Degraded;
        }

        CapabilityState::Running
    }

    fn is_degradable(&self) -> bool {
        // Network can operate in degraded mode (unregistered but running)
        true
    }

    fn is_critical(&self) -> bool {
        // Network is critical for worker operation
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    
    fn create_test_credentials_service() -> Arc<WorkerCredentialsService> {
        // Use a temp directory for testing
        let temp_dir = std::env::temp_dir().join("hive_test_credentials");
        Arc::new(WorkerCredentialsService::new(temp_dir))
    }

    fn create_test_network_client(
        credentials_service: Arc<WorkerCredentialsService>,
    ) -> Arc<Mutex<NetworkClient>> {
        let client = NetworkClient::new("http://localhost:8000".to_string(), "http://localhost:8001".to_string(), credentials_service);
        Arc::new(Mutex::new(client))
    }

    #[tokio::test]
    async fn test_start_stop_lifecycle() {
        let credentials_service = create_test_credentials_service();
        let network_client = create_test_network_client(credentials_service.clone());

        let cap = NetworkCapability::new(network_client, credentials_service);

        // Initially stopped
        assert_eq!(cap.state().await, CapabilityState::Stopped);

        // Start
        cap.start().await.unwrap();
        // State is degraded because not registered
        assert_eq!(cap.state().await, CapabilityState::Degraded);

        // Stop
        cap.stop().await.unwrap();
        assert_eq!(cap.state().await, CapabilityState::Stopped);
    }

    #[tokio::test]
    async fn test_health_check_not_registered() {
        let credentials_service = create_test_credentials_service();
        let network_client = create_test_network_client(credentials_service.clone());

        let cap = NetworkCapability::new(network_client, credentials_service);
        cap.start().await.unwrap();

        let health = cap.health_check().await;
        // Not registered, so degraded
        assert!(!health.healthy);
        assert_eq!(health.state, CapabilityState::Degraded);
    }
}
