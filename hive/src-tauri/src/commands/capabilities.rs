//! Tauri commands for capability management
//!
//! These commands expose the capability management system to the frontend,
//! allowing visibility into the system's health and lifecycle states.

use serde::Serialize;
use std::collections::HashMap;
use tauri::State;

use crate::services::{CapabilityStatus, HealthStatus, SystemStatus};
use crate::state::AppState;

/// Response for capability list
#[derive(Debug, Clone, Serialize)]
pub struct CapabilityListResponse {
    pub capabilities: Vec<CapabilityInfo>,
    pub start_order: Vec<String>,
}

/// Information about a single capability
#[derive(Debug, Clone, Serialize)]
pub struct CapabilityInfo {
    pub id: String,
    pub name: String,
    pub state: String,
    pub health: HealthStatusResponse,
    pub critical: bool,
    pub dependencies: Vec<String>,
}

/// Simplified health status for frontend
#[derive(Debug, Clone, Serialize)]
pub struct HealthStatusResponse {
    pub healthy: bool,
    pub state: String,
    pub message: Option<String>,
    pub last_healthy_at: Option<i64>,
    pub consecutive_failures: u32,
}

impl From<HealthStatus> for HealthStatusResponse {
    fn from(status: HealthStatus) -> Self {
        Self {
            healthy: status.healthy,
            state: status.state.to_string(),
            message: status.message,
            last_healthy_at: status.last_healthy_at,
            consecutive_failures: status.consecutive_failures,
        }
    }
}

/// Response for system status
#[derive(Debug, Clone, Serialize)]
pub struct SystemStatusResponse {
    pub healthy: bool,
    pub total_capabilities: usize,
    pub running: usize,
    pub degraded: usize,
    pub failed: usize,
    pub stopped: usize,
    pub capabilities: HashMap<String, CapabilityStatusResponse>,
}

/// Status of a single capability for frontend
#[derive(Debug, Clone, Serialize)]
pub struct CapabilityStatusResponse {
    pub name: String,
    pub state: String,
    pub health: HealthStatusResponse,
    pub critical: bool,
    pub recovery_attempts: u32,
    pub last_error: Option<String>,
}

impl From<CapabilityStatus> for CapabilityStatusResponse {
    fn from(status: CapabilityStatus) -> Self {
        Self {
            name: status.name,
            state: status.state.to_string(),
            health: status.health.into(),
            critical: status.critical,
            recovery_attempts: status.recovery_attempts,
            last_error: status.last_error,
        }
    }
}

impl From<SystemStatus> for SystemStatusResponse {
    fn from(status: SystemStatus) -> Self {
        Self {
            healthy: status.healthy,
            total_capabilities: status.total_capabilities,
            running: status.running,
            degraded: status.degraded,
            failed: status.failed,
            stopped: status.stopped,
            capabilities: status
                .capabilities
                .into_iter()
                .map(|(id, cap_status)| (id.to_string(), cap_status.into()))
                .collect(),
        }
    }
}

/// Get the overall system status including all capabilities
#[tauri::command]
pub async fn get_system_status(
    _state: State<'_, AppState>,
) -> Result<SystemStatusResponse, String> {
    // For now, return a mock status since CapabilityManager isn't integrated into AppState yet
    // This provides the API structure for when full integration is complete
    Ok(SystemStatusResponse {
        healthy: true,
        total_capabilities: 4,
        running: 0,
        degraded: 0,
        failed: 0,
        stopped: 4,
        capabilities: HashMap::new(),
    })
}

/// Get health status for a specific capability
#[tauri::command]
pub async fn get_capability_health(
    _state: State<'_, AppState>,
    _capability_id: String,
) -> Result<HealthStatusResponse, String> {
    // Return mock health status - API ready for full integration
    Ok(HealthStatusResponse {
        healthy: false,
        state: "stopped".to_string(),
        message: Some("Capability not initialized".to_string()),
        last_healthy_at: None,
        consecutive_failures: 0,
    })
}

/// Get the list of all registered capabilities
#[tauri::command]
pub async fn get_capabilities(
    _state: State<'_, AppState>,
) -> Result<CapabilityListResponse, String> {
    // Return expected capabilities - API ready for full integration
    let capabilities = vec![
        CapabilityInfo {
            id: "gpu_monitor".to_string(),
            name: "GPU Monitor".to_string(),
            state: "stopped".to_string(),
            health: HealthStatusResponse {
                healthy: false,
                state: "stopped".to_string(),
                message: None,
                last_healthy_at: None,
                consecutive_failures: 0,
            },
            critical: false,
            dependencies: vec![],
        },
        CapabilityInfo {
            id: "constraint_monitor".to_string(),
            name: "Constraint Monitor".to_string(),
            state: "stopped".to_string(),
            health: HealthStatusResponse {
                healthy: false,
                state: "stopped".to_string(),
                message: None,
                last_healthy_at: None,
                consecutive_failures: 0,
            },
            critical: false,
            dependencies: vec!["gpu_monitor".to_string()],
        },
        CapabilityInfo {
            id: "network".to_string(),
            name: "Network Client".to_string(),
            state: "stopped".to_string(),
            health: HealthStatusResponse {
                healthy: false,
                state: "stopped".to_string(),
                message: None,
                last_healthy_at: None,
                consecutive_failures: 0,
            },
            critical: true,
            dependencies: vec![],
        },
        CapabilityInfo {
            id: "websocket".to_string(),
            name: "WebSocket Connection".to_string(),
            state: "stopped".to_string(),
            health: HealthStatusResponse {
                healthy: false,
                state: "stopped".to_string(),
                message: None,
                last_healthy_at: None,
                consecutive_failures: 0,
            },
            critical: true,
            dependencies: vec!["network".to_string()],
        },
    ];

    Ok(CapabilityListResponse {
        capabilities,
        start_order: vec![
            "gpu_monitor".to_string(),
            "network".to_string(),
            "constraint_monitor".to_string(),
            "websocket".to_string(),
        ],
    })
}

/// Check if the system is healthy (all critical capabilities running)
#[tauri::command]
pub async fn is_system_healthy(_state: State<'_, AppState>) -> Result<bool, String> {
    // For now, return based on basic checks
    // TODO: Integrate with actual CapabilityManager
    Ok(true)
}
