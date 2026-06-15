//! HTTP health check endpoint.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;

use axum::{extract::State, routing::get, Json, Router};
use serde::Serialize;

/// Shared health state.
#[derive(Clone)]
pub struct HealthState {
    pub healthy: Arc<AtomicBool>,
    pub jobs_processed: Arc<AtomicU64>,
    pub jobs_failed: Arc<AtomicU64>,
    pub active_jobs: Arc<AtomicU64>,
}

impl HealthState {
    pub fn new() -> Self {
        Self {
            healthy: Arc::new(AtomicBool::new(true)),
            jobs_processed: Arc::new(AtomicU64::new(0)),
            jobs_failed: Arc::new(AtomicU64::new(0)),
            active_jobs: Arc::new(AtomicU64::new(0)),
        }
    }
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
    worker_type: &'static str,
    jobs_processed: u64,
    jobs_failed: u64,
    active_jobs: u64,
}

async fn health_check(State(state): State<HealthState>) -> Json<HealthResponse> {
    let is_healthy = state.healthy.load(Ordering::Relaxed);
    Json(HealthResponse {
        status: if is_healthy { "healthy" } else { "unhealthy" },
        worker_type: "cloud_gpu",
        jobs_processed: state.jobs_processed.load(Ordering::Relaxed),
        jobs_failed: state.jobs_failed.load(Ordering::Relaxed),
        active_jobs: state.active_jobs.load(Ordering::Relaxed),
    })
}

/// Create the health check router.
pub fn health_router(state: HealthState) -> Router {
    Router::new()
        .route("/health", get(health_check))
        .with_state(state)
}
