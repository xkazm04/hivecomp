use tauri::State;
use tracing::instrument;

use crate::models::{BenchmarkResult, WorkerMode};
use crate::state::AppState;

/// Run GPU benchmark
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn run_benchmark(
    gpu_id: String,
    _state: State<'_, AppState>,
) -> Result<BenchmarkResult, String> {
    tracing::info!("Running benchmark for GPU: {}", gpu_id);

    // Simulate benchmark delay
    tokio::time::sleep(tokio::time::Duration::from_secs(3)).await;

    // Return mock result
    Ok(BenchmarkResult {
        gpu_id,
        score: 8750,
        percentile: 72,
        time_512_ms: 2800,
        time_1024_ms: Some(8500),
        estimated_monthly_earnings_cents: 4500, // ~$45/month
        timestamp: chrono::Utc::now().timestamp_millis(),
    })
}

/// Complete onboarding (persists to disk)
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn complete_onboarding(
    selected_mode: WorkerMode,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut config = state.get_config().await;

    config.onboarding_complete = true;
    config.worker_mode = selected_mode;
    config.first_run_at = Some(chrono::Utc::now().timestamp_millis());

    // Apply mode-specific defaults
    match selected_mode {
        WorkerMode::Gamer => {
            config.constraints.pause_on_fullscreen = true;
            config.constraints.max_gpu_percent = 70;
        }
        WorkerMode::Maximum => {
            config.constraints.pause_on_fullscreen = false;
            config.constraints.max_gpu_percent = 95;
        }
        WorkerMode::Custom => {}
    }

    state.set_and_persist_config(config).await
}

/// Get estimated earnings based on GPU capabilities
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_earnings_estimate(
    gpu_id: String,
    state: State<'_, AppState>,
) -> Result<u32, String> {
    let gpus = state.get_gpus().await;
    let gpu = gpus
        .iter()
        .find(|g| g.id == gpu_id)
        .ok_or_else(|| "GPU not found".to_string())?;

    // Simple estimation based on VRAM
    let base_monthly = match gpu.vram_mb {
        v if v >= 24000 => 12000, // $120/month for high-end
        v if v >= 12000 => 7500,  // $75/month
        v if v >= 8000 => 4500,   // $45/month
        v if v >= 6000 => 2500,   // $25/month
        _ => 1500,                // $15/month for 4GB
    };

    Ok(base_monthly)
}

/// Skip benchmark (use estimates instead)
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn skip_benchmark(
    gpu_id: String,
    state: State<'_, AppState>,
) -> Result<BenchmarkResult, String> {
    // Return estimated result without actually benchmarking
    let gpus = state.get_gpus().await;
    let gpu = gpus
        .iter()
        .find(|g| g.id == gpu_id)
        .ok_or_else(|| "GPU not found".to_string())?;

    // Estimate based on GPU specs
    let (score, time_512, time_1024, earnings) = match gpu.vram_mb {
        v if v >= 24000 => (12000, 1500, Some(4500), 12000),
        v if v >= 12000 => (9500, 2200, Some(7000), 7500),
        v if v >= 8000 => (7500, 3000, Some(9000), 4500),
        v if v >= 6000 => (5500, 4000, None, 2500),
        _ => (3500, 5500, None, 1500),
    };

    Ok(BenchmarkResult {
        gpu_id,
        score,
        percentile: 50, // Unknown without actual benchmark
        time_512_ms: time_512,
        time_1024_ms: time_1024,
        estimated_monthly_earnings_cents: earnings,
        timestamp: chrono::Utc::now().timestamp_millis(),
    })
}

// Note: Worker registration commands are in network.rs to avoid duplication
// Use: register_worker, is_worker_registered, get_network_status from commands::network
