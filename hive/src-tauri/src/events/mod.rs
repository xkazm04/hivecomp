use serde::Serialize;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tracing::error;

use crate::models::{GpuStats, ModelDownloadProgress, WorkerState};

// Re-export event types from hive-core so existing code can use them
pub use hive_core::events::{
    BufferOverflowEvent, ConnectionQuality, ConnectionQualityChangedEvent,
    JobDeclinedPoorConnectionEvent, WorkerAvailabilityMismatchPayload, WorkerEventEmitter,
    BUFFER_OVERFLOW_EVENT, CONNECTION_QUALITY_CHANGED_EVENT,
    JOB_DECLINED_POOR_CONNECTION_EVENT, WORKER_AVAILABILITY_MISMATCH_EVENT,
};

/// Event names for Tauri-specific events (GPU, model download, etc.)
pub mod event_names {
    pub const GPU_STATS: &str = "gpu:stats";
    pub const WORKER_STATE_CHANGED: &str = "worker:state-changed";
    pub const WORKER_JOB_PROGRESS: &str = "worker:job-progress";
    pub const MODEL_DOWNLOAD_PROGRESS: &str = "model:download:progress";
    pub const NETWORK_STATUS: &str = "network:status";
    pub const BENCHMARK_PROGRESS: &str = "benchmark:progress";
    pub const WORKER_AVAILABILITY_MISMATCH: &str = "worker:availability-mismatch";
    pub const CONNECTION_QUALITY_CHANGED: &str = "connection:quality_changed";
}

/// Emit GPU stats event
pub fn emit_gpu_stats(app: &AppHandle, stats: &GpuStats) -> Result<(), tauri::Error> {
    app.emit(event_names::GPU_STATS, stats)
}

/// Emit worker state changed event
pub fn emit_worker_state(app: &AppHandle, state: &WorkerState) -> Result<(), tauri::Error> {
    app.emit(event_names::WORKER_STATE_CHANGED, state)
}

/// Job progress payload
#[derive(Debug, Clone, Serialize)]
pub struct JobProgress {
    pub job_id: String,
    pub step: u32,
    pub total_steps: u32,
    pub percent: u32,
}

/// Emit job progress event
pub fn emit_job_progress(app: &AppHandle, progress: &JobProgress) -> Result<(), tauri::Error> {
    app.emit(event_names::WORKER_JOB_PROGRESS, progress)
}

/// Emit model download progress event
pub fn emit_model_download_progress(
    app: &AppHandle,
    progress: &ModelDownloadProgress,
) -> Result<(), tauri::Error> {
    app.emit(event_names::MODEL_DOWNLOAD_PROGRESS, progress)
}

/// Network status payload
#[derive(Debug, Clone, Serialize)]
pub struct NetworkStatusPayload {
    pub connected: bool,
    pub gpus_online: u32,
    pub error: Option<String>,
}

/// Emit network status event
pub fn emit_network_status(
    app: &AppHandle,
    payload: &NetworkStatusPayload,
) -> Result<(), tauri::Error> {
    app.emit(event_names::NETWORK_STATUS, payload)
}

/// Benchmark progress payload
#[derive(Debug, Clone, Serialize)]
pub struct BenchmarkProgress {
    pub phase: String,
    pub percent: u32,
    pub message: String,
}

/// Emit benchmark progress event
pub fn emit_benchmark_progress(
    app: &AppHandle,
    progress: &BenchmarkProgress,
) -> Result<(), tauri::Error> {
    app.emit(event_names::BENCHMARK_PROGRESS, progress)
}

/// Emit worker availability mismatch event (convenience for code still using AppHandle directly)
pub fn emit_worker_availability_mismatch(
    app: &AppHandle,
    payload: &WorkerAvailabilityMismatchPayload,
) -> Result<(), tauri::Error> {
    app.emit(event_names::WORKER_AVAILABILITY_MISMATCH, payload)
}

// ── TauriEventEmitter ───────────────────────────────────────────────────────

/// Implementation of `WorkerEventEmitter` that emits events via Tauri's AppHandle.
///
/// This bridges hive-core's platform-independent event trait to the Tauri desktop
/// frontend, delivering events to the React UI via `app.emit()`.
pub struct TauriEventEmitter {
    app: AppHandle,
}

impl TauriEventEmitter {
    pub fn new(app: AppHandle) -> Self {
        Self { app }
    }

    pub fn into_arc(app: AppHandle) -> Arc<dyn WorkerEventEmitter> {
        Arc::new(Self::new(app))
    }
}

impl WorkerEventEmitter for TauriEventEmitter {
    fn emit_connection_quality_changed(&self, event: &ConnectionQualityChangedEvent) {
        if let Err(e) = self.app.emit(event_names::CONNECTION_QUALITY_CHANGED, event) {
            error!("Failed to emit connection quality change event: {}", e);
        }
    }

    fn emit_job_declined_poor_connection(&self, event: &JobDeclinedPoorConnectionEvent) {
        if let Err(e) = self.app.emit("job:declined_poor_connection", event) {
            error!("Failed to emit job declined event: {}", e);
        }
    }

    fn emit_buffer_overflow(&self, event: &BufferOverflowEvent) {
        if let Err(e) = self.app.emit("buffer:overflow", event) {
            error!("Failed to emit buffer overflow event: {}", e);
        }
    }

    fn emit_worker_availability_mismatch(&self, event: &WorkerAvailabilityMismatchPayload) {
        if let Err(e) = self.app.emit(event_names::WORKER_AVAILABILITY_MISMATCH, event) {
            error!("Failed to emit worker availability mismatch event: {}", e);
        }
    }
}
