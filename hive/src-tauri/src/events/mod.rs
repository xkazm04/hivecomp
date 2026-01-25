use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::models::{GpuStats, ModelDownloadProgress, WorkerState};

/// Event names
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

/// Worker availability mismatch payload
///
/// Emitted when heartbeat state validation fails and the worker
/// reports as unavailable to the coordinator silently.
#[derive(Debug, Clone, Serialize)]
pub struct WorkerAvailabilityMismatchPayload {
    /// The validation error that caused the mismatch
    pub reason: String,
    /// What the UI currently shows as the worker status
    pub ui_status: String,
    /// What was reported to the coordinator
    pub reported_status: String,
    /// Timestamp when this occurred
    pub timestamp: u64,
    /// Number of times this has occurred in the session
    pub occurrence_count: u32,
}

/// Emit worker availability mismatch event
pub fn emit_worker_availability_mismatch(
    app: &AppHandle,
    payload: &WorkerAvailabilityMismatchPayload,
) -> Result<(), tauri::Error> {
    app.emit(event_names::WORKER_AVAILABILITY_MISMATCH, payload)
}
