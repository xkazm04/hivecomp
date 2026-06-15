//! Worker event emitter trait and event payload types.
//!
//! This module defines the `WorkerEventEmitter` trait that abstracts how worker
//! events (connection quality changes, buffer overflows, etc.) are delivered to
//! the host environment. The Tauri desktop app implements this via `AppHandle::emit`,
//! while headless workers implement it via structured logging.

use serde::{Deserialize, Serialize};

// ── Event name constants ────────────────────────────────────────────────────

pub const CONNECTION_QUALITY_CHANGED_EVENT: &str = "connection:quality_changed";
pub const JOB_DECLINED_POOR_CONNECTION_EVENT: &str = "job:declined_poor_connection";
pub const BUFFER_OVERFLOW_EVENT: &str = "buffer:overflow";
pub const WORKER_AVAILABILITY_MISMATCH_EVENT: &str = "worker:availability-mismatch";

// ── Connection quality ──────────────────────────────────────────────────────

/// Latency thresholds for connection quality assessment (in milliseconds)
pub const LATENCY_THRESHOLD_GOOD_MS: u64 = 500;
pub const LATENCY_THRESHOLD_DEGRADED_MS: u64 = 2000;

/// Connection quality indicator based on pong latency.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ConnectionQuality {
    /// Connection is healthy with low latency (<500ms)
    Good,
    /// Connection is experiencing some delays (500ms-2000ms)
    Degraded,
    /// Connection is poor with high latency (>2000ms) or frequent failures
    Poor,
}

impl ConnectionQuality {
    /// Determine connection quality from latency in milliseconds.
    pub fn from_latency(latency_ms: u64) -> Self {
        if latency_ms < LATENCY_THRESHOLD_GOOD_MS {
            ConnectionQuality::Good
        } else if latency_ms < LATENCY_THRESHOLD_DEGRADED_MS {
            ConnectionQuality::Degraded
        } else {
            ConnectionQuality::Poor
        }
    }

    /// Get a human-readable description.
    pub fn description(&self) -> &'static str {
        match self {
            ConnectionQuality::Good => "Connection is stable",
            ConnectionQuality::Degraded => "Connection experiencing delays",
            ConnectionQuality::Poor => "Connection is unstable",
        }
    }
}

// ── Event payloads ──────────────────────────────────────────────────────────

/// Event payload for connection quality changes.
#[derive(Debug, Clone, Serialize)]
pub struct ConnectionQualityChangedEvent {
    pub previous_quality: ConnectionQuality,
    pub new_quality: ConnectionQuality,
    pub avg_latency_ms: u64,
    pub consecutive_failures: u32,
    pub timestamp: i64,
    pub description: String,
}

/// Event payload emitted when a job is declined due to poor connection.
#[derive(Debug, Clone, Serialize)]
pub struct JobDeclinedPoorConnectionEvent {
    pub job_id: String,
    pub avg_latency_ms: u64,
    pub threshold_ms: u64,
    pub sample_count: usize,
    pub timestamp: i64,
}

/// Event payload emitted when buffer overflow occurs.
#[derive(Debug, Clone, Serialize)]
pub struct BufferOverflowEvent {
    pub dropped_job_id: String,
    pub was_successful: bool,
    pub buffer_size: usize,
    pub max_buffer_size: usize,
    pub total_dropped_this_session: u32,
    pub timestamp: i64,
    pub persisted_to_disk: bool,
}

/// Worker availability mismatch payload.
///
/// Emitted when heartbeat state validation fails and the worker
/// reports as unavailable to the coordinator silently.
#[derive(Debug, Clone, Serialize)]
pub struct WorkerAvailabilityMismatchPayload {
    pub reason: String,
    pub ui_status: String,
    pub reported_status: String,
    pub timestamp: u64,
    pub occurrence_count: u32,
}

// ── WorkerEventEmitter trait ────────────────────────────────────────────────

/// Abstraction for emitting worker events to the host environment.
///
/// The Tauri desktop app implements this via `AppHandle::emit` (delivering events
/// to the React frontend). Headless workers implement this via structured logging
/// (`tracing`). This allows the network layer to emit events without depending
/// on Tauri.
pub trait WorkerEventEmitter: Send + Sync {
    /// Emit a connection quality change event.
    fn emit_connection_quality_changed(&self, event: &ConnectionQualityChangedEvent);

    /// Emit a job-declined-due-to-poor-connection event.
    fn emit_job_declined_poor_connection(&self, event: &JobDeclinedPoorConnectionEvent);

    /// Emit a buffer overflow event (critical — represents lost work).
    fn emit_buffer_overflow(&self, event: &BufferOverflowEvent);

    /// Emit a worker availability mismatch event.
    fn emit_worker_availability_mismatch(&self, event: &WorkerAvailabilityMismatchPayload);
}

/// A no-op event emitter that silently discards all events.
///
/// Useful as a default or in test contexts where events don't matter.
pub struct NoopEventEmitter;

impl WorkerEventEmitter for NoopEventEmitter {
    fn emit_connection_quality_changed(&self, _event: &ConnectionQualityChangedEvent) {}
    fn emit_job_declined_poor_connection(&self, _event: &JobDeclinedPoorConnectionEvent) {}
    fn emit_buffer_overflow(&self, _event: &BufferOverflowEvent) {}
    fn emit_worker_availability_mismatch(&self, _event: &WorkerAvailabilityMismatchPayload) {}
}

/// An event emitter that logs events via `tracing`.
///
/// Used by headless workers that have no GUI frontend.
pub struct LoggingEventEmitter;

impl WorkerEventEmitter for LoggingEventEmitter {
    fn emit_connection_quality_changed(&self, event: &ConnectionQualityChangedEvent) {
        tracing::info!(
            previous = ?event.previous_quality,
            new = ?event.new_quality,
            avg_latency_ms = event.avg_latency_ms,
            consecutive_failures = event.consecutive_failures,
            "Connection quality changed: {}",
            event.description
        );
    }

    fn emit_job_declined_poor_connection(&self, event: &JobDeclinedPoorConnectionEvent) {
        tracing::warn!(
            job_id = %event.job_id,
            avg_latency_ms = event.avg_latency_ms,
            threshold_ms = event.threshold_ms,
            sample_count = event.sample_count,
            "Job declined due to poor connection quality"
        );
    }

    fn emit_buffer_overflow(&self, event: &BufferOverflowEvent) {
        tracing::error!(
            dropped_job_id = %event.dropped_job_id,
            was_successful = event.was_successful,
            buffer_size = event.buffer_size,
            max_buffer_size = event.max_buffer_size,
            total_dropped = event.total_dropped_this_session,
            "CRITICAL: Buffer overflow — job result dropped"
        );
    }

    fn emit_worker_availability_mismatch(&self, event: &WorkerAvailabilityMismatchPayload) {
        tracing::warn!(
            reason = %event.reason,
            ui_status = %event.ui_status,
            reported_status = %event.reported_status,
            occurrence_count = event.occurrence_count,
            "Worker availability mismatch"
        );
    }
}
