use std::collections::HashMap;

use chrono::Local;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;
use tracing::{error, info, warn};

use crate::network::messages::{CoordinatorJobAssignment, QueueStatsResponse};
use crate::state::AppState;

// ============================================================================
// Types
// ============================================================================

/// Work mode for the worker - determines job acceptance strategy
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum WorkModeType {
    Turbo,
    Selective,
    Balanced,
}

impl Default for WorkModeType {
    fn default() -> Self {
        WorkModeType::Balanced
    }
}

/// Job status in the queue
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum QueuedJobStatus {
    Waiting,
    Assigned,
    Processing,
    Completed,
    Failed,
    Cancelled,
}

/// Priority level for job preferences
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum JobPriority {
    Low,
    Normal,
    High,
    Premium,
}

impl Default for JobPriority {
    fn default() -> Self {
        JobPriority::Normal
    }
}

/// A queued job in the network queue
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct QueuedJob {
    pub job_id: String,
    pub model_id: String,
    pub model_name: String,
    pub status: QueuedJobStatus,
    pub credit_reward: u64,
    pub priority: JobPriority,
    pub queue_position: Option<u32>,
    pub received_at: u64,
    pub estimated_wait_seconds: Option<u32>,
    pub developer_public_key: String,
}

/// Queue statistics for visibility
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct QueueStats {
    pub total_queue_length: u32,
    pub relevant_queue_length: u32,
    pub avg_wait_time_seconds: u32,
    pub jobs_per_hour: f64,
    pub queue_depth: f64,
    pub active_workers: u32,
    pub worker_queue_position: Option<u32>,
    pub estimated_time_to_next_job: Option<u32>,
}

impl Default for QueueStats {
    fn default() -> Self {
        Self {
            total_queue_length: 0,
            relevant_queue_length: 0,
            avg_wait_time_seconds: 0,
            jobs_per_hour: 0.0,
            queue_depth: 0.0,
            active_workers: 0,
            worker_queue_position: None,
            estimated_time_to_next_job: None,
        }
    }
}

/// Queue breakdown by model
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ModelQueueInfo {
    pub model_id: String,
    pub model_name: String,
    pub queue_length: u32,
    pub avg_reward_cents: u64,
    pub avg_wait_time_seconds: u32,
    pub is_enabled: bool,
    pub worker_position: Option<u32>,
}

/// Pricing floor configuration for job filtering
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PricingFloor {
    pub min_credit_reward: u64,
    pub model_minimums: std::collections::HashMap<String, u64>,
    pub reject_below_floor: bool,
}

impl Default for PricingFloor {
    fn default() -> Self {
        Self {
            min_credit_reward: 3, // 3 cents minimum
            model_minimums: std::collections::HashMap::new(),
            reject_below_floor: false,
        }
    }
}

/// Model preference configuration
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ModelPreference {
    pub model_id: String,
    pub model_name: String,
    pub enabled: bool,
    pub priority_weight: u32,
    pub min_reward: Option<u64>,
}

/// Turbo mode settings
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TurboModeSettings {
    pub accept_any_price: bool,
    pub idle_threshold_seconds: u32,
    pub max_discount_percent: u32,
}

impl Default for TurboModeSettings {
    fn default() -> Self {
        Self {
            accept_any_price: true,
            idle_threshold_seconds: 60,
            max_discount_percent: 30,
        }
    }
}

/// Selective mode settings
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SelectiveModeSettings {
    pub premium_only: bool,
    pub min_queue_depth_for_normal: f64,
    pub wait_for_high_value: bool,
}

impl Default for SelectiveModeSettings {
    fn default() -> Self {
        Self {
            premium_only: false,
            min_queue_depth_for_normal: 3.0,
            wait_for_high_value: true,
        }
    }
}

/// Balanced mode settings
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BalancedModeSettings {
    pub target_utilization: f64,
    pub auto_adjust_pricing: bool,
}

impl Default for BalancedModeSettings {
    fn default() -> Self {
        Self {
            target_utilization: 75.0,
            auto_adjust_pricing: true,
        }
    }
}

/// Work mode configuration
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorkModeConfig {
    pub mode: WorkModeType,
    pub turbo: TurboModeSettings,
    pub selective: SelectiveModeSettings,
    pub balanced: BalancedModeSettings,
}

impl Default for WorkModeConfig {
    fn default() -> Self {
        Self {
            mode: WorkModeType::Balanced,
            turbo: TurboModeSettings::default(),
            selective: SelectiveModeSettings::default(),
            balanced: BalancedModeSettings::default(),
        }
    }
}

/// Worker priority settings
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorkerPrioritySettings {
    pub pricing_floor: PricingFloor,
    pub model_preferences: Vec<ModelPreference>,
    pub work_mode: WorkModeConfig,
    pub last_updated_at: u64,
}

impl Default for WorkerPrioritySettings {
    fn default() -> Self {
        Self {
            pricing_floor: PricingFloor::default(),
            model_preferences: Vec::new(),
            work_mode: WorkModeConfig::default(),
            last_updated_at: 0,
        }
    }
}

/// Cached job queue data
#[derive(Debug, Clone, Default)]
pub struct CachedJobQueue {
    pub queue_stats: Option<QueueStats>,
    pub model_queues: Vec<ModelQueueInfo>,
    pub visible_jobs: Vec<QueuedJob>,
    pub priority_settings: Option<WorkerPrioritySettings>,
    pub last_updated: Option<std::time::Instant>,
    /// Pending push-assigned jobs awaiting manual acceptance (job_id -> assignment data)
    pub pending_assignments: HashMap<String, CoordinatorJobAssignment>,
}

// ============================================================================
// Helper Functions
// ============================================================================

fn get_current_timestamp() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

// ============================================================================
// API -> Local Type Converters
// ============================================================================

/// Convert API queue stats response to local QueueStats type
fn convert_api_queue_stats(api_stats: &QueueStatsResponse, worker_is_online: bool) -> QueueStats {
    let total_pending = api_stats.total_pending;
    let active_workers = api_stats.workers_online;
    let queue_depth = if active_workers > 0 {
        total_pending as f64 / active_workers as f64
    } else {
        total_pending as f64
    };

    // Calculate avg wait time across all models
    let total_wait: u32 = api_stats.models.iter().map(|m| m.estimated_wait_seconds).sum();
    let avg_wait = if !api_stats.models.is_empty() {
        total_wait / api_stats.models.len() as u32
    } else {
        0
    };

    // Estimate jobs per hour based on queue depth
    let jobs_per_hour = if queue_depth > 3.0 {
        4.5
    } else if queue_depth > 1.5 {
        3.0
    } else {
        1.5
    };

    QueueStats {
        total_queue_length: total_pending,
        relevant_queue_length: total_pending, // All jobs are relevant since API filters by worker's models
        avg_wait_time_seconds: avg_wait.max(15),
        jobs_per_hour,
        queue_depth,
        active_workers,
        worker_queue_position: if worker_is_online {
            Some((active_workers / 3).max(1))
        } else {
            None
        },
        estimated_time_to_next_job: if worker_is_online {
            Some(((avg_wait as f64 * 0.8) as u32).max(10))
        } else {
            None
        },
    }
}

/// Convert API model queue info to local ModelQueueInfo type
fn convert_api_model_queue(api_model: &crate::network::messages::ApiModelQueueInfo) -> ModelQueueInfo {
    ModelQueueInfo {
        model_id: api_model.model.clone(),
        model_name: format_model_name(&api_model.model),
        queue_length: api_model.pending_jobs,
        avg_reward_cents: api_model.avg_credits as u64,
        avg_wait_time_seconds: api_model.estimated_wait_seconds,
        is_enabled: true, // API only returns models the worker supports
        worker_position: None, // Could be computed from position in available jobs
    }
}

/// Convert API available job to local QueuedJob type
fn convert_api_available_job(
    api_job: &crate::network::messages::ApiAvailableJob,
    position: u32,
) -> QueuedJob {
    QueuedJob {
        job_id: api_job.id.clone(),
        model_id: api_job.model.clone(),
        model_name: format_model_name(&api_job.model),
        status: QueuedJobStatus::Waiting,
        credit_reward: api_job.estimated_credits as u64,
        priority: if api_job.estimated_credits > 10 {
            JobPriority::Premium
        } else if api_job.estimated_credits > 7 {
            JobPriority::High
        } else if api_job.estimated_credits > 4 {
            JobPriority::Normal
        } else {
            JobPriority::Low
        },
        queue_position: Some(position),
        received_at: chrono::DateTime::parse_from_rfc3339(&api_job.created_at)
            .map(|dt| dt.timestamp_millis() as u64)
            .unwrap_or_else(|_| get_current_timestamp()),
        estimated_wait_seconds: Some(30), // Rough estimate
        developer_public_key: "developer_*****".to_string(), // Hidden for privacy
    }
}

/// Format model ID to human-readable name
fn format_model_name(model_id: &str) -> String {
    match model_id {
        "stable-diffusion-xl" => "Stable Diffusion XL".to_string(),
        "stable-diffusion-1.5" => "Stable Diffusion 1.5".to_string(),
        "flux-schnell" => "Flux Schnell".to_string(),
        "sdxl-turbo" => "SDXL Turbo".to_string(),
        "flux-dev" => "Flux Dev".to_string(),
        other => other.replace('-', " ").replace('_', " "),
    }
}

// ============================================================================
// Simulated Data (Fallback when API unavailable)
// ============================================================================

/// Simulate queue data (fallback when coordinator is unavailable)
fn generate_simulated_queue_stats(worker_is_online: bool) -> QueueStats {
    let now = Local::now();
    let hour = now.hour();

    // Simulate varying queue based on time of day
    let base_queue = if (18..=23).contains(&hour) {
        // Evening peak
        35
    } else if (9..=17).contains(&hour) {
        // Daytime
        20
    } else {
        // Off-peak
        10
    };

    let active_workers = 12_u32;
    let queue_depth = base_queue as f64 / active_workers as f64;

    // Jobs per hour based on queue depth
    let jobs_per_hour = if queue_depth > 3.0 {
        4.5
    } else if queue_depth > 1.5 {
        3.0
    } else {
        1.5
    };

    let avg_wait = (base_queue as f64 / jobs_per_hour * 60.0 / active_workers as f64) as u32;

    QueueStats {
        total_queue_length: base_queue,
        relevant_queue_length: (base_queue as f64 * 0.7) as u32, // 70% are for supported models
        avg_wait_time_seconds: avg_wait.max(15),
        jobs_per_hour,
        queue_depth,
        active_workers,
        worker_queue_position: if worker_is_online { Some((active_workers / 3).max(1)) } else { None },
        estimated_time_to_next_job: if worker_is_online {
            Some(((avg_wait as f64 * 0.8) as u32).max(10))
        } else {
            None
        },
    }
}

/// Generate simulated model queue info
fn generate_model_queue_info() -> Vec<ModelQueueInfo> {
    vec![
        ModelQueueInfo {
            model_id: "stable-diffusion-xl".to_string(),
            model_name: "Stable Diffusion XL".to_string(),
            queue_length: 15,
            avg_reward_cents: 8,
            avg_wait_time_seconds: 45,
            is_enabled: true,
            worker_position: Some(3),
        },
        ModelQueueInfo {
            model_id: "stable-diffusion-1.5".to_string(),
            model_name: "Stable Diffusion 1.5".to_string(),
            queue_length: 8,
            avg_reward_cents: 4,
            avg_wait_time_seconds: 25,
            is_enabled: true,
            worker_position: Some(2),
        },
        ModelQueueInfo {
            model_id: "flux-schnell".to_string(),
            model_name: "Flux Schnell".to_string(),
            queue_length: 22,
            avg_reward_cents: 6,
            avg_wait_time_seconds: 55,
            is_enabled: true,
            worker_position: Some(5),
        },
        ModelQueueInfo {
            model_id: "sdxl-turbo".to_string(),
            model_name: "SDXL Turbo".to_string(),
            queue_length: 5,
            avg_reward_cents: 3,
            avg_wait_time_seconds: 15,
            is_enabled: false,
            worker_position: None,
        },
    ]
}

/// Generate simulated visible jobs
fn generate_visible_jobs() -> Vec<QueuedJob> {
    let now = get_current_timestamp();

    vec![
        QueuedJob {
            job_id: format!("job-{}", uuid::Uuid::new_v4().to_string()[..8].to_string()),
            model_id: "stable-diffusion-xl".to_string(),
            model_name: "Stable Diffusion XL".to_string(),
            status: QueuedJobStatus::Waiting,
            credit_reward: 9,
            priority: JobPriority::High,
            queue_position: Some(1),
            received_at: now - 5000,
            estimated_wait_seconds: Some(12),
            developer_public_key: "dev_abc123...".to_string(),
        },
        QueuedJob {
            job_id: format!("job-{}", uuid::Uuid::new_v4().to_string()[..8].to_string()),
            model_id: "flux-schnell".to_string(),
            model_name: "Flux Schnell".to_string(),
            status: QueuedJobStatus::Waiting,
            credit_reward: 7,
            priority: JobPriority::Normal,
            queue_position: Some(2),
            received_at: now - 15000,
            estimated_wait_seconds: Some(28),
            developer_public_key: "dev_xyz789...".to_string(),
        },
        QueuedJob {
            job_id: format!("job-{}", uuid::Uuid::new_v4().to_string()[..8].to_string()),
            model_id: "stable-diffusion-1.5".to_string(),
            model_name: "Stable Diffusion 1.5".to_string(),
            status: QueuedJobStatus::Waiting,
            credit_reward: 4,
            priority: JobPriority::Low,
            queue_position: Some(3),
            received_at: now - 30000,
            estimated_wait_seconds: Some(45),
            developer_public_key: "dev_def456...".to_string(),
        },
        QueuedJob {
            job_id: format!("job-{}", uuid::Uuid::new_v4().to_string()[..8].to_string()),
            model_id: "stable-diffusion-xl".to_string(),
            model_name: "Stable Diffusion XL".to_string(),
            status: QueuedJobStatus::Waiting,
            credit_reward: 12,
            priority: JobPriority::Premium,
            queue_position: Some(4),
            received_at: now - 8000,
            estimated_wait_seconds: Some(55),
            developer_public_key: "dev_premium...".to_string(),
        },
    ]
}

// ============================================================================
// Tauri Commands
// ============================================================================

/// Get current queue statistics
#[tauri::command]
pub async fn get_queue_stats(state: State<'_, AppState>) -> Result<QueueStats, String> {
    info!("Fetching queue statistics");

    let worker_state = state.get_worker_state().await;
    let is_online = !worker_state.is_paused && !worker_state.is_gaming_mode;

    // Try to fetch from coordinator API first
    let stats = {
        let network_client = state.network_client.lock().await;
        let http = network_client.get_http_client();
        let http_guard = http.lock().await;

        if http_guard.has_auth_token() {
            match http_guard.get_queue_stats().await {
                Ok(api_stats) => {
                    info!("Fetched queue stats from coordinator API");
                    convert_api_queue_stats(&api_stats, is_online)
                }
                Err(e) => {
                    warn!("Failed to fetch queue stats from API, using simulated data: {}", e);
                    generate_simulated_queue_stats(is_online)
                }
            }
        } else {
            info!("No auth token, using simulated queue stats");
            generate_simulated_queue_stats(is_online)
        }
    };

    // Update cache
    let mut cache = state.job_queue_cache.write().await;
    cache.queue_stats = Some(stats.clone());
    cache.last_updated = Some(std::time::Instant::now());

    Ok(stats)
}

/// Get queue breakdown by model
#[tauri::command]
pub async fn get_model_queues(state: State<'_, AppState>) -> Result<Vec<ModelQueueInfo>, String> {
    info!("Fetching model queue info");

    // Try to fetch from coordinator API first
    let model_queues = {
        let network_client = state.network_client.lock().await;
        let http = network_client.get_http_client();
        let http_guard = http.lock().await;

        if http_guard.has_auth_token() {
            match http_guard.get_queue_stats().await {
                Ok(api_stats) => {
                    info!("Fetched model queues from coordinator API");
                    api_stats
                        .models
                        .iter()
                        .map(convert_api_model_queue)
                        .collect()
                }
                Err(e) => {
                    warn!("Failed to fetch model queues from API, using simulated data: {}", e);
                    generate_model_queue_info()
                }
            }
        } else {
            info!("No auth token, using simulated model queues");
            generate_model_queue_info()
        }
    };

    // Update cache
    let mut cache = state.job_queue_cache.write().await;
    cache.model_queues = model_queues.clone();

    Ok(model_queues)
}

/// Get visible jobs in the queue
#[tauri::command]
pub async fn get_visible_jobs(state: State<'_, AppState>) -> Result<Vec<QueuedJob>, String> {
    info!("Fetching visible jobs");

    // Try to fetch from coordinator API first
    let visible_jobs = {
        let network_client = state.network_client.lock().await;
        let http = network_client.get_http_client();
        let http_guard = http.lock().await;

        if http_guard.has_auth_token() {
            match http_guard.get_available_jobs(Some(20), None).await {
                Ok(api_jobs) => {
                    info!("Fetched {} available jobs from coordinator API", api_jobs.jobs.len());
                    api_jobs
                        .jobs
                        .iter()
                        .enumerate()
                        .map(|(i, job)| convert_api_available_job(job, (i + 1) as u32))
                        .collect()
                }
                Err(e) => {
                    warn!("Failed to fetch available jobs from API, using simulated data: {}", e);
                    generate_visible_jobs()
                }
            }
        } else {
            info!("No auth token, using simulated visible jobs");
            generate_visible_jobs()
        }
    };

    // Update cache
    let mut cache = state.job_queue_cache.write().await;
    cache.visible_jobs = visible_jobs.clone();

    Ok(visible_jobs)
}

/// Get worker priority settings
#[tauri::command]
pub async fn get_priority_settings(state: State<'_, AppState>) -> Result<WorkerPrioritySettings, String> {
    info!("Fetching priority settings");

    let cache = state.job_queue_cache.read().await;

    if let Some(ref settings) = cache.priority_settings {
        Ok(settings.clone())
    } else {
        // Return default settings with model preferences
        let model_queues = generate_model_queue_info();
        let model_preferences: Vec<ModelPreference> = model_queues
            .iter()
            .map(|m| ModelPreference {
                model_id: m.model_id.clone(),
                model_name: m.model_name.clone(),
                enabled: m.is_enabled,
                priority_weight: if m.avg_reward_cents > 6 { 2 } else { 1 },
                min_reward: None,
            })
            .collect();

        let settings = WorkerPrioritySettings {
            pricing_floor: PricingFloor::default(),
            model_preferences,
            work_mode: WorkModeConfig::default(),
            last_updated_at: get_current_timestamp(),
        };

        Ok(settings)
    }
}

/// Update worker priority settings
#[tauri::command]
pub async fn update_priority_settings(
    settings: WorkerPrioritySettings,
    state: State<'_, AppState>,
) -> Result<(), String> {
    info!("Updating priority settings");

    let mut updated_settings = settings;
    updated_settings.last_updated_at = get_current_timestamp();

    // Update cache
    let mut cache = state.job_queue_cache.write().await;
    cache.priority_settings = Some(updated_settings);

    Ok(())
}

/// Set the work mode
#[tauri::command]
pub async fn set_work_mode(
    mode: WorkModeType,
    state: State<'_, AppState>,
) -> Result<WorkModeConfig, String> {
    info!("Setting work mode to {:?}", mode);

    let mut cache = state.job_queue_cache.write().await;

    let mut settings = cache.priority_settings.clone().unwrap_or_default();
    settings.work_mode.mode = mode;
    settings.last_updated_at = get_current_timestamp();

    cache.priority_settings = Some(settings.clone());

    Ok(settings.work_mode)
}

/// Update pricing floor
#[tauri::command]
pub async fn update_pricing_floor(
    pricing_floor: PricingFloor,
    state: State<'_, AppState>,
) -> Result<(), String> {
    info!("Updating pricing floor: min_credit_reward={}", pricing_floor.min_credit_reward);

    let mut cache = state.job_queue_cache.write().await;

    let mut settings = cache.priority_settings.clone().unwrap_or_default();
    settings.pricing_floor = pricing_floor;
    settings.last_updated_at = get_current_timestamp();

    cache.priority_settings = Some(settings);

    Ok(())
}

/// Update model preference
#[tauri::command]
pub async fn update_model_preference(
    model_id: String,
    enabled: bool,
    priority_weight: u32,
    min_reward: Option<u64>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    info!("Updating model preference: model_id={}, enabled={}", model_id, enabled);

    let mut cache = state.job_queue_cache.write().await;

    let mut settings = cache.priority_settings.clone().unwrap_or_default();

    if let Some(pref) = settings.model_preferences.iter_mut().find(|p| p.model_id == model_id) {
        pref.enabled = enabled;
        pref.priority_weight = priority_weight;
        pref.min_reward = min_reward;
    }

    settings.last_updated_at = get_current_timestamp();
    cache.priority_settings = Some(settings);

    Ok(())
}

/// Get queue depth analysis
#[tauri::command]
pub async fn get_queue_depth_analysis(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    info!("Getting queue depth analysis");

    let stats = get_queue_stats(state.clone()).await?;

    // Determine recommendation based on queue depth
    let (recommendation, action) = if stats.queue_depth > 5.0 {
        ("high_demand", "Consider switching to Selective mode for premium jobs")
    } else if stats.queue_depth > 2.0 {
        ("moderate_demand", "Balanced mode recommended")
    } else if stats.queue_depth > 0.5 {
        ("low_demand", "Consider switching to Turbo mode to maximize utilization")
    } else {
        ("very_low_demand", "Turbo mode recommended - accept any available jobs")
    };

    Ok(serde_json::json!({
        "queueDepth": stats.queue_depth,
        "activeWorkers": stats.active_workers,
        "totalQueueLength": stats.total_queue_length,
        "recommendation": recommendation,
        "suggestedAction": action,
        "estimatedJobsPerHour": stats.jobs_per_hour,
        "timestamp": get_current_timestamp()
    }))
}

/// Result of accepting a job from the queue
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AcceptJobResult {
    pub job_id: String,
    pub status: String,
    pub message: String,
}

/// Accept a job from the visible queue and start processing it
///
/// This acknowledges the push-assigned job via WebSocket (v2 architecture),
/// simulates execution, and reports completion.
#[tauri::command]
pub async fn accept_queue_job(
    job_id: String,
    state: State<'_, AppState>,
) -> Result<AcceptJobResult, String> {
    info!("Accepting job from queue: {}", job_id);

    // Look up the pending assignment details
    let assignment = {
        let cache = state.job_queue_cache.read().await;
        cache.pending_assignments.get(&job_id).cloned()
    };

    let assignment = match assignment {
        Some(a) => a,
        None => {
            warn!("No pending assignment found for job {}", job_id);
            return Err("Job assignment not found. It may have expired.".to_string());
        }
    };

    // Acknowledge the job via WebSocket (v2 architecture)
    {
        let network = state.network_client.lock().await;
        if let Err(e) = network.acknowledge_job(&job_id, true, None).await {
            error!("Failed to acknowledge job {}: {}", job_id, e);
            return Err(format!("Failed to acknowledge job: {}", e));
        }
        info!("Job {} acknowledged via WebSocket", job_id);
    }

    // Remove from queue cache and pending assignments
    {
        let mut cache = state.job_queue_cache.write().await;
        cache.visible_jobs.retain(|j| j.job_id != job_id);
        cache.pending_assignments.remove(&job_id);
    }

    // Update worker status to busy
    {
        let mut worker_state = state.get_worker_state().await;
        worker_state.status = crate::models::WorkerStatus::Working;
        worker_state.current_job = Some(crate::models::CurrentJob {
            id: assignment.job_id.clone(),
            step: 0,
            total_steps: assignment.steps,
            job_type: format!(
                "{} {}x{}",
                assignment.model, assignment.width, assignment.height
            ),
            started_at: chrono::Utc::now().timestamp_millis(),
        });
        state.set_worker_state(worker_state).await;
    }

    // Generate test image
    let start = std::time::Instant::now();
    info!(
        "Generating test image for {} (model: {}, {}x{}, {} steps)",
        job_id, assignment.model, assignment.width, assignment.height, assignment.steps
    );

    let (png_bytes, file_path) = crate::jobs::test_image::generate_and_save(
        assignment.width,
        assignment.height,
        &assignment.model,
        assignment.steps,
        &job_id,
    );

    let generation_time_ms = start.elapsed().as_millis() as u64;

    // Compute SHA-256 hash of the image
    use sha2::{Sha256, Digest};
    let mut hasher = Sha256::new();
    hasher.update(&png_bytes);
    let hash_bytes = hasher.finalize();
    let result_hash = format!("sha256:{}", hex::encode(hash_bytes));

    info!(
        "Image generated: {} bytes, saved to {:?}, hash: {}",
        png_bytes.len(),
        file_path,
        &result_hash[..20]
    );

    // Deliver image to result_url if provided
    if !assignment.result_url.is_empty() {
        info!("Delivering image to result_url: {}", assignment.result_url);
        let image_base64 = base64::Engine::encode(
            &base64::engine::general_purpose::STANDARD,
            &png_bytes,
        );
        let payload = serde_json::json!({
            "job_id": job_id,
            "success": true,
            "image_base64": image_base64,
            "generation_time_ms": generation_time_ms,
            "result_hash": result_hash,
            "width": assignment.width,
            "height": assignment.height,
            "model": assignment.model,
        });

        let client = reqwest::Client::new();
        match client
            .post(&assignment.result_url)
            .json(&payload)
            .timeout(std::time::Duration::from_secs(10))
            .send()
            .await
        {
            Ok(resp) => {
                info!("Result delivered to {}: status {}", assignment.result_url, resp.status());
            }
            Err(e) => {
                warn!("Failed to deliver result to {}: {}", assignment.result_url, e);
            }
        }
    }

    // Report completion via WebSocket (v2 architecture)
    {
        let network = state.network_client.lock().await;
        if let Err(e) = network
            .send_job_completed_ws(&job_id, Some(result_hash.clone()), Some(generation_time_ms))
            .await
        {
            error!("Failed to report job completion: {}", e);
        }
    }

    info!(
        "Job {} completed in {}ms, image saved to {:?}",
        job_id, generation_time_ms, file_path
    );

    // Update worker status back to idle and sync heartbeat
    {
        let mut worker_state = state.get_worker_state().await;
        worker_state.status = crate::models::WorkerStatus::Idle;
        worker_state.current_job = None;
        state.set_worker_state(worker_state).await;

        let updated_state = state.get_worker_state().await;
        let gpu_stats = state.get_gpu_stats().await;
        crate::services::WorkerService::sync_heartbeat_state(
            &updated_state,
            gpu_stats.as_ref(),
            &state.network_client,
        )
        .await;
    }

    Ok(AcceptJobResult {
        job_id: job_id.clone(),
        status: "completed".to_string(),
        message: format!("Job {} accepted and completed (simulated).", job_id),
    })
}

/// Get job details for a specific job from the coordinator
#[tauri::command]
pub async fn get_job_details(
    job_id: String,
    state: State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    info!("Fetching job details for: {}", job_id);

    // First check cache
    let cache = state.job_queue_cache.read().await;
    if let Some(job) = cache.visible_jobs.iter().find(|j| j.job_id == job_id) {
        return Ok(serde_json::json!({
            "jobId": job.job_id,
            "modelId": job.model_id,
            "modelName": job.model_name,
            "status": format!("{:?}", job.status).to_lowercase(),
            "creditReward": job.credit_reward,
            "priority": format!("{:?}", job.priority).to_lowercase(),
            "queuePosition": job.queue_position,
            "receivedAt": job.received_at,
            "estimatedWaitSeconds": job.estimated_wait_seconds,
        }));
    }
    drop(cache);

    // If not in cache, try to fetch from API
    let network_client = state.network_client.lock().await;
    let http = network_client.get_http_client();
    let http_guard = http.lock().await;

    if !http_guard.has_auth_token() {
        return Err("Worker not authenticated".to_string());
    }

    // For now, return error if not in cache since we don't have a dedicated job details endpoint for workers
    Err(format!("Job {} not found in cache", job_id))
}

use chrono::Timelike;

// ============================================================================
// Worker Job History Types (for frontend consumption)
// ============================================================================

/// Job summary for history display
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorkerJobHistoryItem {
    pub id: String,
    pub model: String,
    pub model_name: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub status: String,
    pub estimated_credits: i32,
    pub actual_credits: Option<i32>,
    pub created_at: String,
    pub assigned_at: Option<String>,
    pub started_at: Option<String>,
    pub completed_at: Option<String>,
    pub generation_time_ms: Option<i32>,
    pub error_message: Option<String>,
}

/// Worker job history response
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorkerJobHistoryResult {
    pub jobs: Vec<WorkerJobHistoryItem>,
    pub total: u32,
    pub limit: u32,
    pub offset: u32,
}

/// Worker queue status response
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorkerQueueStatusResult {
    pub active: Vec<WorkerJobHistoryItem>,
    pub pending: Vec<WorkerJobHistoryItem>,
    pub queue_size: u32,
}

// ============================================================================
// Worker Job History Commands
// ============================================================================

/// Get worker's job history from the coordinator
#[tauri::command]
pub async fn get_worker_job_history(
    state: State<'_, AppState>,
    status: Option<String>,
    limit: Option<u32>,
    offset: Option<u32>,
) -> Result<WorkerJobHistoryResult, String> {
    info!(
        "Fetching worker job history: status={:?}, limit={:?}, offset={:?}",
        status, limit, offset
    );

    let network_client = state.network_client.lock().await;
    let http = network_client.get_http_client();
    let http_guard = http.lock().await;

    if !http_guard.has_auth_token() {
        return Err("Worker not authenticated. Please connect to the network first.".to_string());
    }

    match http_guard
        .get_worker_job_history(status.as_deref(), limit, offset)
        .await
    {
        Ok(response) => {
            info!("Fetched {} jobs from history (total: {})", response.jobs.len(), response.total);
            let jobs: Vec<WorkerJobHistoryItem> = response
                .jobs
                .into_iter()
                .map(|j| WorkerJobHistoryItem {
                    id: j.id,
                    model: j.model.clone(),
                    model_name: format_model_name(&j.model),
                    width: j.width,
                    height: j.height,
                    steps: j.steps,
                    status: j.status,
                    estimated_credits: j.estimated_credits,
                    actual_credits: j.actual_credits,
                    created_at: j.created_at,
                    assigned_at: j.assigned_at,
                    started_at: j.started_at,
                    completed_at: j.completed_at,
                    generation_time_ms: j.generation_time_ms,
                    error_message: j.error_message,
                })
                .collect();

            Ok(WorkerJobHistoryResult {
                jobs,
                total: response.total,
                limit: response.limit,
                offset: response.offset,
            })
        }
        Err(e) => {
            error!("Failed to fetch worker job history: {}", e);
            Err(format!("Failed to fetch job history: {}", e))
        }
    }
}

/// Get worker's current queue status (active + pending jobs)
#[tauri::command]
pub async fn get_worker_queue_status(
    state: State<'_, AppState>,
) -> Result<WorkerQueueStatusResult, String> {
    info!("Fetching worker queue status");

    let network_client = state.network_client.lock().await;
    let http = network_client.get_http_client();
    let http_guard = http.lock().await;

    if !http_guard.has_auth_token() {
        return Err("Worker not authenticated. Please connect to the network first.".to_string());
    }

    match http_guard.get_worker_queue().await {
        Ok(response) => {
            info!(
                "Worker queue: {} active, {} pending",
                response.active.len(),
                response.pending.len()
            );

            let convert_jobs = |jobs: Vec<crate::network::messages::WorkerJobSummary>| -> Vec<WorkerJobHistoryItem> {
                jobs.into_iter()
                    .map(|j| WorkerJobHistoryItem {
                        id: j.id,
                        model: j.model.clone(),
                        model_name: format_model_name(&j.model),
                        width: j.width,
                        height: j.height,
                        steps: j.steps,
                        status: j.status,
                        estimated_credits: j.estimated_credits,
                        actual_credits: j.actual_credits,
                        created_at: j.created_at,
                        assigned_at: j.assigned_at,
                        started_at: j.started_at,
                        completed_at: j.completed_at,
                        generation_time_ms: j.generation_time_ms,
                        error_message: j.error_message,
                    })
                    .collect()
            };

            Ok(WorkerQueueStatusResult {
                active: convert_jobs(response.active),
                pending: convert_jobs(response.pending),
                queue_size: response.queue_size,
            })
        }
        Err(e) => {
            error!("Failed to fetch worker queue status: {}", e);
            Err(format!("Failed to fetch queue status: {}", e))
        }
    }
}
