//! Capability implementations for various system components
//!
//! This module contains concrete implementations of the `Capability` trait
//! for different system components that need lifecycle management.

pub mod constraint_monitor;
pub mod gpu_monitor;
pub mod network;
pub mod websocket;

pub use constraint_monitor::ConstraintMonitorCapability;
pub use gpu_monitor::GpuMonitorCapability;
pub use network::NetworkCapability;
pub use websocket::WebSocketCapability;

// Re-export capability IDs for convenience
use super::capability::CapabilityId;

/// Well-known capability IDs
pub mod ids {
    use super::CapabilityId;

    /// GPU monitoring capability
    pub fn gpu_monitor() -> CapabilityId {
        CapabilityId::new("gpu_monitor")
    }

    /// Constraint monitoring capability
    pub fn constraint_monitor() -> CapabilityId {
        CapabilityId::new("constraint_monitor")
    }

    /// WebSocket connection capability
    pub fn websocket() -> CapabilityId {
        CapabilityId::new("websocket")
    }

    /// Network client capability
    pub fn network() -> CapabilityId {
        CapabilityId::new("network")
    }
}
