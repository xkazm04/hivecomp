//! Capability Protocol - Unified Process Lifecycle Management
//!
//! This module provides a unified abstraction for managing resources that need lifecycle management:
//! - Start/stop operations
//! - Health checking
//! - Recovery mechanisms
//! - Dependency ordering
//! - Graceful degradation
//!
//! # Architecture
//!
//! The `Capability` trait defines the interface for any resource that can be started, stopped,
//! health-checked, and recovered. The `CapabilityManager` handles lifecycle orchestration,
//! including dependency resolution and graceful degradation.
//!
//! # Example
//!
//! ```rust,ignore
//! use crate::services::capability::{Capability, CapabilityManager, CapabilityId};
//!
//! let mut manager = CapabilityManager::new();
//! manager.register(Box::new(GpuMonitorCapability::new()));
//! manager.register(Box::new(WebSocketCapability::new()));
//!
//! // Start all capabilities in dependency order
//! manager.start_all().await;
//!
//! // Check health
//! let status = manager.health_check_all().await;
//! ```

use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use tokio::sync::RwLock;
use tracing::{debug, error, info, warn};

/// Unique identifier for a capability
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct CapabilityId(pub String);

impl CapabilityId {
    pub fn new(id: impl Into<String>) -> Self {
        Self(id.into())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl std::fmt::Display for CapabilityId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl From<&str> for CapabilityId {
    fn from(s: &str) -> Self {
        Self(s.to_string())
    }
}

/// Current state of a capability
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CapabilityState {
    /// Not yet started
    Stopped,
    /// Currently starting up
    Starting,
    /// Running normally
    Running,
    /// Running but degraded (some features unavailable)
    Degraded,
    /// Currently stopping
    Stopping,
    /// Failed to start or encountered fatal error
    Failed,
    /// Recovering from failure
    Recovering,
}

impl Default for CapabilityState {
    fn default() -> Self {
        Self::Stopped
    }
}

impl std::fmt::Display for CapabilityState {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Stopped => write!(f, "stopped"),
            Self::Starting => write!(f, "starting"),
            Self::Running => write!(f, "running"),
            Self::Degraded => write!(f, "degraded"),
            Self::Stopping => write!(f, "stopping"),
            Self::Failed => write!(f, "failed"),
            Self::Recovering => write!(f, "recovering"),
        }
    }
}

/// Health status of a capability
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthStatus {
    /// Whether the capability is healthy
    pub healthy: bool,
    /// Current state
    pub state: CapabilityState,
    /// Human-readable status message
    pub message: Option<String>,
    /// Optional metrics for this capability
    pub metrics: Option<HealthMetrics>,
    /// Time of last successful health check (Unix timestamp ms)
    pub last_healthy_at: Option<i64>,
    /// Number of consecutive failures
    pub consecutive_failures: u32,
}

impl Default for HealthStatus {
    fn default() -> Self {
        Self {
            healthy: false,
            state: CapabilityState::Stopped,
            message: None,
            metrics: None,
            last_healthy_at: None,
            consecutive_failures: 0,
        }
    }
}

impl HealthStatus {
    /// Create a healthy status
    pub fn healthy(state: CapabilityState) -> Self {
        Self {
            healthy: true,
            state,
            message: None,
            metrics: None,
            last_healthy_at: Some(chrono::Utc::now().timestamp_millis()),
            consecutive_failures: 0,
        }
    }

    /// Create a healthy status with a message
    pub fn healthy_with_message(state: CapabilityState, message: impl Into<String>) -> Self {
        Self {
            healthy: true,
            state,
            message: Some(message.into()),
            metrics: None,
            last_healthy_at: Some(chrono::Utc::now().timestamp_millis()),
            consecutive_failures: 0,
        }
    }

    /// Create an unhealthy status
    pub fn unhealthy(state: CapabilityState, message: impl Into<String>) -> Self {
        Self {
            healthy: false,
            state,
            message: Some(message.into()),
            metrics: None,
            last_healthy_at: None,
            consecutive_failures: 1,
        }
    }

    /// Add metrics to this status
    pub fn with_metrics(mut self, metrics: HealthMetrics) -> Self {
        self.metrics = Some(metrics);
        self
    }
}

/// Optional health metrics for monitoring
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthMetrics {
    /// Latency in milliseconds (e.g., for network operations)
    pub latency_ms: Option<u32>,
    /// Success rate (0.0 - 1.0)
    pub success_rate: Option<f32>,
    /// Custom metrics as key-value pairs
    pub custom: HashMap<String, serde_json::Value>,
}

impl Default for HealthMetrics {
    fn default() -> Self {
        Self {
            latency_ms: None,
            success_rate: None,
            custom: HashMap::new(),
        }
    }
}

impl HealthMetrics {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_latency(mut self, latency_ms: u32) -> Self {
        self.latency_ms = Some(latency_ms);
        self
    }

    pub fn with_success_rate(mut self, rate: f32) -> Self {
        self.success_rate = Some(rate.clamp(0.0, 1.0));
        self
    }

    pub fn with_custom(mut self, key: impl Into<String>, value: serde_json::Value) -> Self {
        self.custom.insert(key.into(), value);
        self
    }
}

/// Error type for capability operations
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapabilityError {
    /// Error code for programmatic handling
    pub code: CapabilityErrorCode,
    /// Human-readable error message
    pub message: String,
    /// Whether this error is recoverable
    pub recoverable: bool,
    /// Suggested action to take
    pub suggested_action: Option<String>,
}

impl std::fmt::Display for CapabilityError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "[{:?}] {}", self.code, self.message)
    }
}

impl std::error::Error for CapabilityError {}

impl CapabilityError {
    pub fn new(code: CapabilityErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            recoverable: code.is_recoverable(),
            suggested_action: None,
        }
    }

    pub fn with_suggestion(mut self, suggestion: impl Into<String>) -> Self {
        self.suggested_action = Some(suggestion.into());
        self
    }

    pub fn start_failed(message: impl Into<String>) -> Self {
        Self::new(CapabilityErrorCode::StartFailed, message)
    }

    pub fn stop_failed(message: impl Into<String>) -> Self {
        Self::new(CapabilityErrorCode::StopFailed, message)
    }

    pub fn health_check_failed(message: impl Into<String>) -> Self {
        Self::new(CapabilityErrorCode::HealthCheckFailed, message)
    }

    pub fn dependency_not_met(dep: &CapabilityId) -> Self {
        Self::new(
            CapabilityErrorCode::DependencyNotMet,
            format!("Required dependency '{}' is not running", dep),
        )
    }

    pub fn recovery_failed(message: impl Into<String>) -> Self {
        Self::new(CapabilityErrorCode::RecoveryFailed, message)
    }
}

/// Error codes for capability operations
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CapabilityErrorCode {
    /// Failed to start the capability
    StartFailed,
    /// Failed to stop the capability
    StopFailed,
    /// Health check failed
    HealthCheckFailed,
    /// Required dependency is not running
    DependencyNotMet,
    /// Recovery attempt failed
    RecoveryFailed,
    /// Capability not found
    NotFound,
    /// Capability already exists
    AlreadyExists,
    /// Circular dependency detected
    CircularDependency,
    /// Timeout during operation
    Timeout,
    /// Internal error
    Internal,
}

impl CapabilityErrorCode {
    /// Check if this error type is typically recoverable
    pub fn is_recoverable(&self) -> bool {
        matches!(
            self,
            Self::StartFailed | Self::HealthCheckFailed | Self::RecoveryFailed | Self::Timeout
        )
    }
}

/// Result type for capability operations
pub type CapabilityResult<T> = Result<T, CapabilityError>;

/// Configuration for capability recovery behavior
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecoveryConfig {
    /// Whether to enable automatic recovery
    pub enabled: bool,
    /// Maximum number of recovery attempts (0 = unlimited)
    pub max_attempts: u32,
    /// Initial delay between recovery attempts in milliseconds
    pub initial_delay_ms: u64,
    /// Maximum delay between recovery attempts in milliseconds
    pub max_delay_ms: u64,
    /// Backoff multiplier for exponential backoff
    pub backoff_multiplier: f32,
    /// Jitter factor (0.0 - 1.0) to add randomness to delays
    pub jitter_factor: f32,
}

impl Default for RecoveryConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            max_attempts: 5,
            initial_delay_ms: 1000,
            max_delay_ms: 60000,
            backoff_multiplier: 2.0,
            jitter_factor: 0.2,
        }
    }
}

impl RecoveryConfig {
    /// Calculate the next delay based on the current attempt number
    pub fn calculate_delay(&self, attempt: u32) -> std::time::Duration {
        if !self.enabled || (self.max_attempts > 0 && attempt >= self.max_attempts) {
            return std::time::Duration::ZERO;
        }

        // Calculate base delay with exponential backoff
        let base_delay = self.initial_delay_ms as f64
            * (self.backoff_multiplier as f64).powi(attempt.saturating_sub(1) as i32);
        let capped_delay = base_delay.min(self.max_delay_ms as f64);

        // Add jitter
        let jitter_range = capped_delay * self.jitter_factor as f64;
        let jitter = rand::random::<f64>() * jitter_range * 2.0 - jitter_range;
        let final_delay = (capped_delay + jitter).max(0.0) as u64;

        std::time::Duration::from_millis(final_delay)
    }

    /// Check if more recovery attempts should be made
    pub fn should_retry(&self, attempt: u32) -> bool {
        self.enabled && (self.max_attempts == 0 || attempt < self.max_attempts)
    }
}

/// The core trait that all capabilities must implement
#[async_trait]
pub trait Capability: Send + Sync {
    /// Get the unique identifier for this capability
    fn id(&self) -> CapabilityId;

    /// Get the display name for this capability
    fn name(&self) -> &str;

    /// Get the dependencies that must be running before this capability can start
    fn dependencies(&self) -> Vec<CapabilityId> {
        Vec::new()
    }

    /// Get the recovery configuration for this capability
    fn recovery_config(&self) -> RecoveryConfig {
        RecoveryConfig::default()
    }

    /// Start the capability
    ///
    /// This method should perform any initialization needed and start background tasks.
    /// It should return quickly and not block on long-running operations.
    async fn start(&self) -> CapabilityResult<()>;

    /// Stop the capability gracefully
    ///
    /// This method should cleanly shutdown any background tasks and release resources.
    /// It should wait for pending operations to complete (with a reasonable timeout).
    async fn stop(&self) -> CapabilityResult<()>;

    /// Check the health of this capability
    ///
    /// This method should return quickly and not perform expensive operations.
    /// It should check if the capability is functioning correctly.
    async fn health_check(&self) -> HealthStatus;

    /// Attempt to recover from a failure
    ///
    /// Default implementation restarts the capability.
    /// Override to provide custom recovery logic.
    async fn recover(&self) -> CapabilityResult<()> {
        info!("Recovering capability '{}'", self.name());
        self.stop().await.ok(); // Best effort stop
        self.start().await
    }

    /// Get the current state of this capability
    async fn state(&self) -> CapabilityState;

    /// Check if this capability can be gracefully degraded
    ///
    /// A degradable capability can continue running in a limited mode
    /// when some non-critical functionality fails.
    fn is_degradable(&self) -> bool {
        false
    }

    /// Check if this capability is critical to system operation
    ///
    /// Critical capabilities will cause the system to fail if they fail.
    /// Non-critical capabilities can fail without affecting the overall system.
    fn is_critical(&self) -> bool {
        true
    }
}

/// Internal wrapper for capability with runtime state tracking
struct ManagedCapability {
    capability: Box<dyn Capability>,
    recovery_attempts: u32,
    last_error: Option<CapabilityError>,
    state_override: Option<CapabilityState>,
}

impl ManagedCapability {
    fn new(capability: Box<dyn Capability>) -> Self {
        Self {
            capability,
            recovery_attempts: 0,
            last_error: None,
            state_override: None,
        }
    }

    fn reset_recovery(&mut self) {
        self.recovery_attempts = 0;
        self.last_error = None;
    }
}

/// Manager for coordinating multiple capabilities with dependency ordering
pub struct CapabilityManager {
    capabilities: Arc<RwLock<HashMap<CapabilityId, ManagedCapability>>>,
    start_order: Arc<RwLock<Vec<CapabilityId>>>,
}

impl Default for CapabilityManager {
    fn default() -> Self {
        Self::new()
    }
}

impl CapabilityManager {
    /// Create a new capability manager
    pub fn new() -> Self {
        Self {
            capabilities: Arc::new(RwLock::new(HashMap::new())),
            start_order: Arc::new(RwLock::new(Vec::new())),
        }
    }

    /// Register a capability with the manager
    ///
    /// Returns an error if a capability with the same ID already exists.
    pub async fn register(&self, capability: Box<dyn Capability>) -> CapabilityResult<()> {
        let id = capability.id();
        let mut capabilities = self.capabilities.write().await;

        if capabilities.contains_key(&id) {
            return Err(CapabilityError::new(
                CapabilityErrorCode::AlreadyExists,
                format!("Capability '{}' already registered", id),
            ));
        }

        info!("Registering capability: {} ({})", capability.name(), id);
        capabilities.insert(id, ManagedCapability::new(capability));

        // Recalculate start order
        drop(capabilities);
        self.calculate_start_order().await?;

        Ok(())
    }

    /// Unregister a capability from the manager
    pub async fn unregister(&self, id: &CapabilityId) -> CapabilityResult<()> {
        let mut capabilities = self.capabilities.write().await;

        if !capabilities.contains_key(id) {
            return Err(CapabilityError::new(
                CapabilityErrorCode::NotFound,
                format!("Capability '{}' not found", id),
            ));
        }

        // Check if any other capability depends on this one
        for (other_id, managed) in capabilities.iter() {
            if other_id != id {
                if managed.capability.dependencies().contains(id) {
                    return Err(CapabilityError::new(
                        CapabilityErrorCode::DependencyNotMet,
                        format!(
                            "Cannot unregister '{}': capability '{}' depends on it",
                            id, other_id
                        ),
                    ));
                }
            }
        }

        info!("Unregistering capability: {}", id);
        capabilities.remove(id);

        // Recalculate start order
        drop(capabilities);
        self.calculate_start_order().await?;

        Ok(())
    }

    /// Calculate the correct start order based on dependencies using topological sort
    async fn calculate_start_order(&self) -> CapabilityResult<()> {
        let capabilities = self.capabilities.read().await;
        let mut order = Vec::new();
        let mut visited = HashSet::new();
        let mut visiting = HashSet::new();

        fn visit(
            id: &CapabilityId,
            capabilities: &HashMap<CapabilityId, ManagedCapability>,
            visited: &mut HashSet<CapabilityId>,
            visiting: &mut HashSet<CapabilityId>,
            order: &mut Vec<CapabilityId>,
        ) -> CapabilityResult<()> {
            if visited.contains(id) {
                return Ok(());
            }

            if visiting.contains(id) {
                return Err(CapabilityError::new(
                    CapabilityErrorCode::CircularDependency,
                    format!("Circular dependency detected involving '{}'", id),
                ));
            }

            visiting.insert(id.clone());

            if let Some(managed) = capabilities.get(id) {
                for dep in managed.capability.dependencies() {
                    visit(&dep, capabilities, visited, visiting, order)?;
                }
            }

            visiting.remove(id);
            visited.insert(id.clone());
            order.push(id.clone());

            Ok(())
        }

        for id in capabilities.keys() {
            visit(id, &capabilities, &mut visited, &mut visiting, &mut order)?;
        }

        drop(capabilities);
        *self.start_order.write().await = order;

        Ok(())
    }

    /// Start all registered capabilities in dependency order
    pub async fn start_all(&self) -> CapabilityResult<()> {
        let order = self.start_order.read().await.clone();
        info!("Starting {} capabilities in order", order.len());

        for id in &order {
            self.start_capability(id).await?;
        }

        info!("All capabilities started successfully");
        Ok(())
    }

    /// Start a specific capability (and its dependencies if needed)
    pub async fn start_capability(&self, id: &CapabilityId) -> CapabilityResult<()> {
        // First, gather information while holding a read lock
        let (current_state, deps, name) = {
            let capabilities = self.capabilities.read().await;
            let managed = capabilities
                .get(id)
                .ok_or_else(|| CapabilityError::new(CapabilityErrorCode::NotFound, format!("Capability '{}' not found", id)))?;

            let state = managed.capability.state().await;
            let deps = managed.capability.dependencies();
            let name = managed.capability.name().to_string();
            (state, deps, name)
        };

        // Check current state
        if current_state == CapabilityState::Running || current_state == CapabilityState::Degraded {
            debug!("Capability '{}' is already running", id);
            return Ok(());
        }

        // Check dependencies (with a fresh read lock)
        {
            let capabilities = self.capabilities.read().await;
            for dep_id in &deps {
                if let Some(dep_managed) = capabilities.get(dep_id) {
                    let dep_state = dep_managed.capability.state().await;
                    if dep_state != CapabilityState::Running && dep_state != CapabilityState::Degraded {
                        return Err(CapabilityError::dependency_not_met(dep_id));
                    }
                } else {
                    return Err(CapabilityError::new(
                        CapabilityErrorCode::DependencyNotMet,
                        format!("Required dependency '{}' is not registered", dep_id),
                    ));
                }
            }
        }

        info!("Starting capability: {} ({})", name, id);

        // Set state override to Starting
        {
            let mut capabilities = self.capabilities.write().await;
            if let Some(managed) = capabilities.get_mut(id) {
                managed.state_override = Some(CapabilityState::Starting);
            }
        }

        // Execute the start operation
        let result = {
            let capabilities = self.capabilities.read().await;
            let managed = capabilities.get(id).unwrap();
            managed.capability.start().await
        };

        // Update state based on result
        let mut capabilities = self.capabilities.write().await;
        let managed = capabilities.get_mut(id).unwrap();

        match result {
            Ok(()) => {
                managed.state_override = None;
                managed.reset_recovery();
                info!("Capability '{}' started successfully", name);
                Ok(())
            }
            Err(e) => {
                managed.state_override = Some(CapabilityState::Failed);
                managed.last_error = Some(e.clone());
                error!("Failed to start capability '{}': {}", name, e);
                Err(e)
            }
        }
    }

    /// Stop all capabilities in reverse dependency order
    pub async fn stop_all(&self) -> CapabilityResult<()> {
        let mut order = self.start_order.read().await.clone();
        order.reverse(); // Stop in reverse order

        info!("Stopping {} capabilities", order.len());

        let mut errors = Vec::new();

        for id in &order {
            if let Err(e) = self.stop_capability(id).await {
                // Continue stopping other capabilities even if one fails
                error!("Error stopping capability '{}': {}", id, e);
                errors.push((id.clone(), e));
            }
        }

        if errors.is_empty() {
            info!("All capabilities stopped successfully");
            Ok(())
        } else {
            let error_msg = errors
                .iter()
                .map(|(id, e)| format!("{}: {}", id, e))
                .collect::<Vec<_>>()
                .join("; ");
            Err(CapabilityError::new(
                CapabilityErrorCode::StopFailed,
                format!("Failed to stop some capabilities: {}", error_msg),
            ))
        }
    }

    /// Stop a specific capability
    pub async fn stop_capability(&self, id: &CapabilityId) -> CapabilityResult<()> {
        // First, gather information and check state with a read lock
        let (current_state, name) = {
            let capabilities = self.capabilities.read().await;
            let managed = capabilities
                .get(id)
                .ok_or_else(|| CapabilityError::new(CapabilityErrorCode::NotFound, format!("Capability '{}' not found", id)))?;

            let state = managed.capability.state().await;
            let name = managed.capability.name().to_string();
            (state, name)
        };

        // Check if already stopped
        if current_state == CapabilityState::Stopped {
            debug!("Capability '{}' is already stopped", id);
            return Ok(());
        }

        // Check if any running capability depends on this one (with a fresh read lock)
        {
            let capabilities = self.capabilities.read().await;
            for (other_id, other_managed) in capabilities.iter() {
                if other_id != id {
                    let other_state = other_managed.capability.state().await;
                    if other_state == CapabilityState::Running || other_state == CapabilityState::Degraded
                    {
                        if other_managed.capability.dependencies().contains(id) {
                            return Err(CapabilityError::new(
                                CapabilityErrorCode::DependencyNotMet,
                                format!(
                                    "Cannot stop '{}': running capability '{}' depends on it",
                                    id, other_id
                                ),
                            ));
                        }
                    }
                }
            }
        }

        info!("Stopping capability: {} ({})", name, id);

        // Set state override to Stopping
        {
            let mut capabilities = self.capabilities.write().await;
            if let Some(managed) = capabilities.get_mut(id) {
                managed.state_override = Some(CapabilityState::Stopping);
            }
        }

        // Execute the stop operation
        let result = {
            let capabilities = self.capabilities.read().await;
            let managed = capabilities.get(id).unwrap();
            managed.capability.stop().await
        };

        // Update state based on result
        let mut capabilities = self.capabilities.write().await;
        let managed = capabilities.get_mut(id).unwrap();
        managed.state_override = None;

        match result {
            Ok(()) => {
                managed.reset_recovery();
                info!("Capability '{}' stopped successfully", name);
                Ok(())
            }
            Err(e) => {
                managed.last_error = Some(e.clone());
                error!("Failed to stop capability '{}': {}", name, e);
                Err(e)
            }
        }
    }

    /// Perform health check on all capabilities
    pub async fn health_check_all(&self) -> HashMap<CapabilityId, HealthStatus> {
        let capabilities = self.capabilities.read().await;
        let mut results = HashMap::new();

        for (id, managed) in capabilities.iter() {
            let status = managed.capability.health_check().await;
            results.insert(id.clone(), status);
        }

        results
    }

    /// Get health status for a specific capability
    pub async fn health_check(&self, id: &CapabilityId) -> CapabilityResult<HealthStatus> {
        let capabilities = self.capabilities.read().await;

        let managed = capabilities
            .get(id)
            .ok_or_else(|| CapabilityError::new(CapabilityErrorCode::NotFound, format!("Capability '{}' not found", id)))?;

        Ok(managed.capability.health_check().await)
    }

    /// Attempt to recover a failed capability
    pub async fn recover_capability(&self, id: &CapabilityId) -> CapabilityResult<()> {
        let mut capabilities = self.capabilities.write().await;

        let managed = capabilities
            .get_mut(id)
            .ok_or_else(|| CapabilityError::new(CapabilityErrorCode::NotFound, format!("Capability '{}' not found", id)))?;

        let config = managed.capability.recovery_config();
        if !config.should_retry(managed.recovery_attempts) {
            return Err(CapabilityError::new(
                CapabilityErrorCode::RecoveryFailed,
                format!(
                    "Max recovery attempts ({}) reached for '{}'",
                    config.max_attempts, id
                ),
            ));
        }

        managed.recovery_attempts += 1;
        let attempt = managed.recovery_attempts;
        let name = managed.capability.name().to_string();

        // Set state to recovering
        managed.state_override = Some(CapabilityState::Recovering);

        // Calculate delay
        let delay = config.calculate_delay(attempt);
        info!(
            "Recovering capability '{}' (attempt {}/{}), waiting {:?}",
            name,
            attempt,
            if config.max_attempts == 0 {
                "∞".to_string()
            } else {
                config.max_attempts.to_string()
            },
            delay
        );

        // Release lock during delay and recovery
        drop(capabilities);

        // Wait before recovery
        if !delay.is_zero() {
            tokio::time::sleep(delay).await;
        }

        // Get a reference to the capability for recovery
        let capabilities_read = self.capabilities.read().await;
        let managed = capabilities_read.get(id).unwrap();
        let result = managed.capability.recover().await;
        drop(capabilities_read);

        // Update state based on result
        let mut capabilities = self.capabilities.write().await;
        let managed = capabilities.get_mut(id).unwrap();

        match result {
            Ok(()) => {
                managed.state_override = None;
                managed.reset_recovery();
                info!("Capability '{}' recovered successfully", name);
                Ok(())
            }
            Err(e) => {
                managed.state_override = Some(CapabilityState::Failed);
                managed.last_error = Some(e.clone());
                warn!("Recovery attempt {} failed for '{}': {}", attempt, name, e);
                Err(e)
            }
        }
    }

    /// Get the current state of a capability
    pub async fn get_state(&self, id: &CapabilityId) -> CapabilityResult<CapabilityState> {
        let capabilities = self.capabilities.read().await;

        let managed = capabilities
            .get(id)
            .ok_or_else(|| CapabilityError::new(CapabilityErrorCode::NotFound, format!("Capability '{}' not found", id)))?;

        // Return override state if set, otherwise query the capability
        if let Some(state) = managed.state_override {
            Ok(state)
        } else {
            Ok(managed.capability.state().await)
        }
    }

    /// Get states of all capabilities
    pub async fn get_all_states(&self) -> HashMap<CapabilityId, CapabilityState> {
        let capabilities = self.capabilities.read().await;
        let mut states = HashMap::new();

        for (id, managed) in capabilities.iter() {
            let state = if let Some(state) = managed.state_override {
                state
            } else {
                managed.capability.state().await
            };
            states.insert(id.clone(), state);
        }

        states
    }

    /// Check if all critical capabilities are healthy
    pub async fn is_system_healthy(&self) -> bool {
        let capabilities = self.capabilities.read().await;

        for managed in capabilities.values() {
            if managed.capability.is_critical() {
                let health = managed.capability.health_check().await;
                if !health.healthy {
                    return false;
                }
            }
        }

        true
    }

    /// Get overall system status summary
    pub async fn get_system_status(&self) -> SystemStatus {
        let capabilities = self.capabilities.read().await;
        let mut status = SystemStatus {
            healthy: true,
            total_capabilities: capabilities.len(),
            running: 0,
            degraded: 0,
            failed: 0,
            stopped: 0,
            capabilities: HashMap::new(),
        };

        for (id, managed) in capabilities.iter() {
            let state = if let Some(state) = managed.state_override {
                state
            } else {
                managed.capability.state().await
            };

            let health = managed.capability.health_check().await;

            match state {
                CapabilityState::Running => status.running += 1,
                CapabilityState::Degraded => status.degraded += 1,
                CapabilityState::Failed => {
                    status.failed += 1;
                    if managed.capability.is_critical() {
                        status.healthy = false;
                    }
                }
                CapabilityState::Stopped => status.stopped += 1,
                _ => {}
            }

            status.capabilities.insert(
                id.clone(),
                CapabilityStatus {
                    name: managed.capability.name().to_string(),
                    state,
                    health,
                    critical: managed.capability.is_critical(),
                    recovery_attempts: managed.recovery_attempts,
                    last_error: managed.last_error.as_ref().map(|e| e.message.clone()),
                },
            );
        }

        status
    }

    /// Get the list of capability IDs in start order
    pub async fn get_start_order(&self) -> Vec<CapabilityId> {
        self.start_order.read().await.clone()
    }
}

/// Overall system status
#[derive(Debug, Clone, Serialize)]
pub struct SystemStatus {
    /// Whether the system is healthy (all critical capabilities running)
    pub healthy: bool,
    /// Total number of registered capabilities
    pub total_capabilities: usize,
    /// Number of running capabilities
    pub running: usize,
    /// Number of degraded capabilities
    pub degraded: usize,
    /// Number of failed capabilities
    pub failed: usize,
    /// Number of stopped capabilities
    pub stopped: usize,
    /// Status of each capability
    pub capabilities: HashMap<CapabilityId, CapabilityStatus>,
}

/// Status of a single capability
#[derive(Debug, Clone, Serialize)]
pub struct CapabilityStatus {
    /// Display name
    pub name: String,
    /// Current state
    pub state: CapabilityState,
    /// Health status
    pub health: HealthStatus,
    /// Whether this is a critical capability
    pub critical: bool,
    /// Number of recovery attempts
    pub recovery_attempts: u32,
    /// Last error message if any
    pub last_error: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};

    struct TestCapability {
        id: CapabilityId,
        name: String,
        deps: Vec<CapabilityId>,
        is_running: Arc<AtomicBool>,
        start_count: Arc<AtomicU32>,
        stop_count: Arc<AtomicU32>,
        should_fail_start: Arc<AtomicBool>,
    }

    impl TestCapability {
        fn new(id: &str, name: &str) -> Self {
            Self {
                id: CapabilityId::new(id),
                name: name.to_string(),
                deps: Vec::new(),
                is_running: Arc::new(AtomicBool::new(false)),
                start_count: Arc::new(AtomicU32::new(0)),
                stop_count: Arc::new(AtomicU32::new(0)),
                should_fail_start: Arc::new(AtomicBool::new(false)),
            }
        }

        fn with_dependency(mut self, dep: &str) -> Self {
            self.deps.push(CapabilityId::new(dep));
            self
        }
    }

    #[async_trait]
    impl Capability for TestCapability {
        fn id(&self) -> CapabilityId {
            self.id.clone()
        }

        fn name(&self) -> &str {
            &self.name
        }

        fn dependencies(&self) -> Vec<CapabilityId> {
            self.deps.clone()
        }

        async fn start(&self) -> CapabilityResult<()> {
            self.start_count.fetch_add(1, Ordering::SeqCst);
            if self.should_fail_start.load(Ordering::SeqCst) {
                return Err(CapabilityError::start_failed("Intentional failure"));
            }
            self.is_running.store(true, Ordering::SeqCst);
            Ok(())
        }

        async fn stop(&self) -> CapabilityResult<()> {
            self.stop_count.fetch_add(1, Ordering::SeqCst);
            self.is_running.store(false, Ordering::SeqCst);
            Ok(())
        }

        async fn health_check(&self) -> HealthStatus {
            if self.is_running.load(Ordering::SeqCst) {
                HealthStatus::healthy(CapabilityState::Running)
            } else {
                HealthStatus::unhealthy(CapabilityState::Stopped, "Not running")
            }
        }

        async fn state(&self) -> CapabilityState {
            if self.is_running.load(Ordering::SeqCst) {
                CapabilityState::Running
            } else {
                CapabilityState::Stopped
            }
        }
    }

    #[tokio::test]
    async fn test_register_and_start() {
        let manager = CapabilityManager::new();
        let cap = TestCapability::new("test", "Test Capability");

        manager.register(Box::new(cap)).await.unwrap();
        manager.start_all().await.unwrap();

        let state = manager.get_state(&CapabilityId::new("test")).await.unwrap();
        assert_eq!(state, CapabilityState::Running);
    }

    #[tokio::test]
    async fn test_dependency_order() {
        let manager = CapabilityManager::new();

        let cap_a = TestCapability::new("a", "Capability A");
        let cap_b = TestCapability::new("b", "Capability B").with_dependency("a");
        let cap_c = TestCapability::new("c", "Capability C").with_dependency("b");

        // Register in wrong order
        manager.register(Box::new(cap_c)).await.unwrap();
        manager.register(Box::new(cap_a)).await.unwrap();
        manager.register(Box::new(cap_b)).await.unwrap();

        // Start order should be correct
        let order = manager.get_start_order().await;
        let order_strs: Vec<&str> = order.iter().map(|id| id.as_str()).collect();
        assert_eq!(order_strs, vec!["a", "b", "c"]);

        // All should start successfully
        manager.start_all().await.unwrap();

        let states = manager.get_all_states().await;
        assert_eq!(
            states.get(&CapabilityId::new("a")),
            Some(&CapabilityState::Running)
        );
        assert_eq!(
            states.get(&CapabilityId::new("b")),
            Some(&CapabilityState::Running)
        );
        assert_eq!(
            states.get(&CapabilityId::new("c")),
            Some(&CapabilityState::Running)
        );
    }

    #[tokio::test]
    async fn test_circular_dependency_detection() {
        let manager = CapabilityManager::new();

        let cap_a = TestCapability::new("a", "A").with_dependency("b");
        let cap_b = TestCapability::new("b", "B").with_dependency("a");

        manager.register(Box::new(cap_a)).await.unwrap();
        let result = manager.register(Box::new(cap_b)).await;

        assert!(result.is_err());
        if let Err(e) = result {
            assert_eq!(e.code, CapabilityErrorCode::CircularDependency);
        }
    }

    #[tokio::test]
    async fn test_stop_with_dependencies() {
        let manager = CapabilityManager::new();

        let cap_a = TestCapability::new("a", "A");
        let cap_b = TestCapability::new("b", "B").with_dependency("a");

        manager.register(Box::new(cap_a)).await.unwrap();
        manager.register(Box::new(cap_b)).await.unwrap();
        manager.start_all().await.unwrap();

        // Cannot stop A while B is running
        let result = manager.stop_capability(&CapabilityId::new("a")).await;
        assert!(result.is_err());

        // Can stop B first, then A
        manager.stop_capability(&CapabilityId::new("b")).await.unwrap();
        manager.stop_capability(&CapabilityId::new("a")).await.unwrap();
    }

    #[tokio::test]
    async fn test_recovery_config_delay() {
        let config = RecoveryConfig {
            enabled: true,
            max_attempts: 5,
            initial_delay_ms: 1000,
            max_delay_ms: 30000,
            backoff_multiplier: 2.0,
            jitter_factor: 0.0, // No jitter for predictable test
        };

        assert_eq!(config.calculate_delay(1).as_millis(), 1000);
        assert_eq!(config.calculate_delay(2).as_millis(), 2000);
        assert_eq!(config.calculate_delay(3).as_millis(), 4000);
        assert_eq!(config.calculate_delay(4).as_millis(), 8000);
        assert_eq!(config.calculate_delay(5).as_millis(), 16000);
        assert_eq!(config.calculate_delay(6).as_millis(), 0); // Beyond max attempts
    }
}
