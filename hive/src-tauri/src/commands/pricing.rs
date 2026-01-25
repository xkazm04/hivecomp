use chrono::{Datelike, Local, Timelike};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;
use tracing::info;

use crate::state::AppState;
use super::reputation::ReputationTier;

/// Demand level indicating current network load
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum DemandLevel {
    Low,
    Medium,
    High,
    Surge,
}

impl Default for DemandLevel {
    fn default() -> Self {
        DemandLevel::Medium
    }
}

/// Current pricing factors affecting rate calculation
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PricingFactors {
    pub base_rate_cents: u64,
    pub demand_multiplier: f64,
    pub reputation_multiplier: f64,
    pub model_multiplier: f64,
    pub time_multiplier: f64,
    pub queue_multiplier: f64,
}

impl Default for PricingFactors {
    fn default() -> Self {
        Self {
            base_rate_cents: 5, // 5 cents per image base rate
            demand_multiplier: 1.0,
            reputation_multiplier: 1.0,
            model_multiplier: 1.0,
            time_multiplier: 1.0,
            queue_multiplier: 1.0,
        }
    }
}

/// Surge pricing configuration
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SurgePricingConfig {
    pub is_active: bool,
    pub multiplier: f64,
    pub started_at: Option<u64>,
    pub estimated_end_at: Option<u64>,
    pub reason: Option<String>,
}

impl Default for SurgePricingConfig {
    fn default() -> Self {
        Self {
            is_active: false,
            multiplier: 1.0,
            started_at: None,
            estimated_end_at: None,
            reason: None,
        }
    }
}

/// Reputation-based pricing tier
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReputationPricing {
    pub score: f64,
    pub tier: ReputationTier,
    pub multiplier: f64,
    pub next_tier_threshold: Option<f64>,
    pub jobs_to_next_tier: Option<u32>,
}

impl Default for ReputationPricing {
    fn default() -> Self {
        Self {
            score: 4.0,
            tier: ReputationTier::Trusted,
            multiplier: 1.0,
            next_tier_threshold: Some(4.5),
            jobs_to_next_tier: Some(100),
        }
    }
}

/// Model-specific pricing
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ModelPricing {
    pub model_id: String,
    pub model_name: String,
    pub base_price_cents: u64,
    pub demand_multiplier: f64,
    pub queue_length: u32,
    pub avg_wait_time_seconds: u32,
    pub popularity_rank: u32,
}

/// Current pricing state for a worker
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorkerPricing {
    pub worker_id: String,
    pub current_rate_cents: u64,
    pub base_rate_cents: u64,
    pub factors: PricingFactors,
    pub surge: SurgePricingConfig,
    pub reputation: ReputationPricing,
    pub model_pricing: Vec<ModelPricing>,
    pub last_updated_at: u64,
}

/// Network-wide pricing statistics
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NetworkPricingStats {
    pub avg_rate_cents: u64,
    pub min_rate_cents: u64,
    pub max_rate_cents: u64,
    pub demand_level: DemandLevel,
    pub total_queue_length: u32,
    pub active_workers: u32,
    pub premium_workers: u32,
}

impl Default for NetworkPricingStats {
    fn default() -> Self {
        Self {
            avg_rate_cents: 5,
            min_rate_cents: 3,
            max_rate_cents: 15,
            demand_level: DemandLevel::Medium,
            total_queue_length: 0,
            active_workers: 0,
            premium_workers: 0,
        }
    }
}

/// Price prediction for a future time
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PricePrediction {
    pub timestamp: u64,
    pub predicted_rate_cents: u64,
    pub low_bound_cents: u64,
    pub high_bound_cents: u64,
    pub confidence: f64,
    pub demand_level: DemandLevel,
    pub influencing_factors: Vec<String>,
}

/// Hourly pricing forecast
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HourlyForecast {
    pub hour: u8,
    pub day_of_week: u8,
    pub avg_rate_cents: u64,
    pub demand_level: DemandLevel,
    pub historical_accuracy: f64,
}

/// Pricing alert for workers
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PricingAlert {
    pub id: String,
    pub alert_type: String,
    pub message: String,
    pub priority: String,
    pub created_at: u64,
    pub is_read: bool,
    /// Additional alert data - using HashMap for specta compatibility
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<std::collections::HashMap<String, String>>,
}

/// Budget estimation request
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BudgetEstimationRequest {
    pub model_id: String,
    pub image_count: u32,
    pub time_window_hours: u32,
    pub priority: String,
    pub max_budget_cents: Option<u64>,
}

/// Budget estimation response
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BudgetEstimation {
    pub model_id: String,
    pub image_count: u32,
    pub estimated_cost_cents: u64,
    pub low_estimate_cents: u64,
    pub high_estimate_cents: u64,
    pub estimated_time_seconds: u32,
    pub current_rate_cents: u64,
    pub optimal_submit_time: Option<u64>,
    pub potential_savings_cents: u64,
    pub available_workers: u32,
    pub queue_length: u32,
}

/// Worker earnings projection
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EarningsProjection {
    pub period_hours: u32,
    pub projected_earnings_cents: u64,
    pub low_estimate_cents: u64,
    pub high_estimate_cents: u64,
    pub expected_job_count: u32,
    pub current_rate_cents: u64,
    pub assumes_online_percent: f64,
}

/// Cached pricing data
#[derive(Debug, Clone, Default)]
pub struct CachedPricing {
    pub worker_pricing: Option<WorkerPricing>,
    pub network_stats: Option<NetworkPricingStats>,
    pub alerts: Vec<PricingAlert>,
    pub last_updated: Option<std::time::Instant>,
}

// ============================================================================
// Helper Functions
// ============================================================================

/// Get reputation tier and multiplier from score
fn get_reputation_tier(score: f64) -> (ReputationTier, f64) {
    if score >= 4.8 {
        (ReputationTier::Elite, 1.5)
    } else if score >= 4.5 {
        (ReputationTier::Expert, 1.25)
    } else if score >= 4.0 {
        (ReputationTier::Verified, 1.1)
    } else if score >= 3.5 {
        (ReputationTier::Trusted, 1.0)
    } else {
        (ReputationTier::Newcomer, 0.9)
    }
}

/// Get time-based multiplier for surge pricing
fn get_time_multiplier() -> (f64, bool, Option<String>) {
    let now = Local::now();
    let hour = now.hour();
    let weekday = now.weekday();

    // Peak hours: 6 PM - 11 PM (18-23)
    // Weekend premium
    let is_weekend = matches!(weekday, chrono::Weekday::Sat | chrono::Weekday::Sun);
    let is_peak_hour = (18..=23).contains(&hour);

    let (multiplier, is_surge, reason) = match (is_weekend, is_peak_hour) {
        (true, true) => (1.4, true, Some("Weekend peak hours".to_string())),
        (true, false) => (1.2, false, None),
        (false, true) => (1.3, true, Some("Evening peak hours".to_string())),
        (false, false) => (1.0, false, None),
    };

    (multiplier, is_surge, reason)
}

/// Calculate demand multiplier based on queue length
fn get_demand_multiplier(queue_length: u32, active_workers: u32) -> (f64, DemandLevel) {
    if active_workers == 0 {
        return (1.0, DemandLevel::Low);
    }

    let jobs_per_worker = queue_length as f64 / active_workers as f64;

    if jobs_per_worker > 10.0 {
        (1.5, DemandLevel::Surge)
    } else if jobs_per_worker > 5.0 {
        (1.3, DemandLevel::High)
    } else if jobs_per_worker > 2.0 {
        (1.1, DemandLevel::Medium)
    } else {
        (1.0, DemandLevel::Low)
    }
}

/// Calculate final rate from all multipliers
fn calculate_rate(base_rate: u64, factors: &PricingFactors) -> u64 {
    let multiplied = base_rate as f64
        * factors.demand_multiplier
        * factors.reputation_multiplier
        * factors.model_multiplier
        * factors.time_multiplier
        * factors.queue_multiplier;

    multiplied.round() as u64
}

// ============================================================================
// Tauri Commands
// ============================================================================

/// Get current pricing for the worker
#[tauri::command]
pub async fn get_worker_pricing(state: State<'_, AppState>) -> Result<WorkerPricing, String> {
    info!("Fetching worker pricing");

    let now_millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    // Get worker's reputation score (simulated for now)
    let reputation_score = 4.2_f64;
    let (tier, rep_multiplier) = get_reputation_tier(reputation_score);

    // Get time-based multiplier
    let (time_multiplier, is_surge, surge_reason) = get_time_multiplier();

    // Simulate queue data (in production, fetch from coordinator)
    let queue_length = 15_u32;
    let active_workers = 8_u32;
    let (demand_multiplier, _demand_level) = get_demand_multiplier(queue_length, active_workers);

    let base_rate_cents = 5_u64;

    let factors = PricingFactors {
        base_rate_cents,
        demand_multiplier,
        reputation_multiplier: rep_multiplier,
        model_multiplier: 1.0,
        time_multiplier,
        queue_multiplier: 1.0,
    };

    let current_rate = calculate_rate(base_rate_cents, &factors);

    let surge = SurgePricingConfig {
        is_active: is_surge,
        multiplier: if is_surge { time_multiplier } else { 1.0 },
        started_at: if is_surge { Some(now_millis - 3600000) } else { None },
        estimated_end_at: if is_surge { Some(now_millis + 7200000) } else { None },
        reason: surge_reason,
    };

    let reputation = ReputationPricing {
        score: reputation_score,
        tier,
        multiplier: rep_multiplier,
        next_tier_threshold: match tier {
            ReputationTier::Newcomer => Some(3.5),
            ReputationTier::Trusted => Some(4.0),
            ReputationTier::Verified => Some(4.5),
            ReputationTier::Expert => Some(4.8),
            ReputationTier::Elite => None,
        },
        jobs_to_next_tier: match tier {
            ReputationTier::Elite => None,
            _ => Some(50),
        },
    };

    // Model pricing (simulated)
    let model_pricing = vec![
        ModelPricing {
            model_id: "stable-diffusion-xl".to_string(),
            model_name: "Stable Diffusion XL".to_string(),
            base_price_cents: 8,
            demand_multiplier: 1.2,
            queue_length: 10,
            avg_wait_time_seconds: 45,
            popularity_rank: 1,
        },
        ModelPricing {
            model_id: "stable-diffusion-1.5".to_string(),
            model_name: "Stable Diffusion 1.5".to_string(),
            base_price_cents: 4,
            demand_multiplier: 1.0,
            queue_length: 5,
            avg_wait_time_seconds: 30,
            popularity_rank: 2,
        },
        ModelPricing {
            model_id: "flux-schnell".to_string(),
            model_name: "Flux Schnell".to_string(),
            base_price_cents: 6,
            demand_multiplier: 1.5,
            queue_length: 20,
            avg_wait_time_seconds: 60,
            popularity_rank: 3,
        },
    ];

    // Update cache
    let pricing = WorkerPricing {
        worker_id: "local".to_string(),
        current_rate_cents: current_rate,
        base_rate_cents,
        factors,
        surge,
        reputation,
        model_pricing,
        last_updated_at: now_millis,
    };

    // Store in cache
    let mut cache = state.pricing_cache.write().await;
    cache.worker_pricing = Some(pricing.clone());
    cache.last_updated = Some(std::time::Instant::now());

    Ok(pricing)
}

/// Get network-wide pricing statistics
#[tauri::command]
pub async fn get_network_pricing_stats(state: State<'_, AppState>) -> Result<NetworkPricingStats, String> {
    info!("Fetching network pricing stats");

    // Simulate network stats (in production, fetch from coordinator)
    let queue_length = 45_u32;
    let active_workers = 12_u32;
    let (_demand_multiplier, demand_level) = get_demand_multiplier(queue_length, active_workers);

    let stats = NetworkPricingStats {
        avg_rate_cents: 7,
        min_rate_cents: 3,
        max_rate_cents: 18,
        demand_level,
        total_queue_length: queue_length,
        active_workers,
        premium_workers: 3,
    };

    // Update cache
    let mut cache = state.pricing_cache.write().await;
    cache.network_stats = Some(stats.clone());

    Ok(stats)
}

/// Get price predictions for future time periods
#[tauri::command]
pub async fn get_price_predictions(
    hours_ahead: u32,
    _state: State<'_, AppState>,
) -> Result<Vec<PricePrediction>, String> {
    info!("Generating price predictions for {} hours ahead", hours_ahead);

    let now = Local::now();
    let now_millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    let mut predictions = Vec::new();

    for i in 1..=hours_ahead {
        let future_time = now + chrono::Duration::hours(i as i64);
        let future_hour = future_time.hour();
        let future_weekday = future_time.weekday();

        let is_weekend = matches!(future_weekday, chrono::Weekday::Sat | chrono::Weekday::Sun);
        let is_peak = (18..=23).contains(&future_hour);

        let (base_multiplier, demand_level, factors) = match (is_weekend, is_peak) {
            (true, true) => (1.4, DemandLevel::Surge, vec!["Weekend".to_string(), "Peak hours".to_string()]),
            (true, false) => (1.2, DemandLevel::Medium, vec!["Weekend".to_string()]),
            (false, true) => (1.3, DemandLevel::High, vec!["Peak hours".to_string()]),
            (false, false) => (1.0, DemandLevel::Low, vec!["Off-peak".to_string()]),
        };

        let predicted_rate = (5.0_f64 * base_multiplier).round() as u64;
        let variance = (predicted_rate as f64 * 0.15).round() as u64;

        predictions.push(PricePrediction {
            timestamp: now_millis + (i as u64 * 3600000),
            predicted_rate_cents: predicted_rate,
            low_bound_cents: predicted_rate.saturating_sub(variance),
            high_bound_cents: predicted_rate + variance,
            confidence: 0.85 - (i as f64 * 0.02).min(0.3),
            demand_level,
            influencing_factors: factors,
        });
    }

    Ok(predictions)
}

/// Get hourly forecast for the week
#[tauri::command]
pub async fn get_hourly_forecast(_state: State<'_, AppState>) -> Result<Vec<HourlyForecast>, String> {
    info!("Generating hourly forecast");

    let mut forecasts = Vec::new();

    for day in 0..7_u8 {
        for hour in 0..24_u8 {
            let is_weekend = day == 0 || day == 6;
            let is_peak = (18..=23).contains(&hour);

            let (avg_rate, demand_level) = match (is_weekend, is_peak) {
                (true, true) => (10, DemandLevel::Surge),
                (true, false) => (7, DemandLevel::Medium),
                (false, true) => (9, DemandLevel::High),
                (false, false) => (5, DemandLevel::Low),
            };

            forecasts.push(HourlyForecast {
                hour,
                day_of_week: day,
                avg_rate_cents: avg_rate,
                demand_level,
                historical_accuracy: 0.82,
            });
        }
    }

    Ok(forecasts)
}

/// Estimate budget for developer jobs
#[tauri::command]
pub async fn estimate_budget(
    request: BudgetEstimationRequest,
    _state: State<'_, AppState>,
) -> Result<BudgetEstimation, String> {
    info!("Estimating budget for {} images of model {}", request.image_count, request.model_id);

    let now_millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    // Base rate varies by model
    let base_rate = match request.model_id.as_str() {
        "stable-diffusion-xl" => 8_u64,
        "stable-diffusion-1.5" => 4_u64,
        "flux-schnell" => 6_u64,
        _ => 5_u64,
    };

    // Priority multiplier
    let priority_mult = match request.priority.as_str() {
        "high" => 1.5,
        "normal" => 1.0,
        "low" => 0.8,
        _ => 1.0,
    };

    // Get current time multiplier
    let (time_mult, _, _) = get_time_multiplier();

    let current_rate = (base_rate as f64 * time_mult * priority_mult).round() as u64;
    let estimated_cost = current_rate * request.image_count as u64;

    // Calculate variance
    let variance = (estimated_cost as f64 * 0.2).round() as u64;

    // Simulate queue data
    let queue_length = 15_u32;
    let available_workers = 8_u32;

    // Estimate time based on queue and workers
    let images_per_minute = (available_workers as f64 * 2.0) as u32; // ~2 images/min per worker
    let estimated_time = ((request.image_count + queue_length) as f64 / images_per_minute as f64 * 60.0) as u32;

    // Find optimal submit time (when rates are lowest)
    let now = Local::now();
    let optimal_hour = if now.hour() < 6 || now.hour() >= 23 {
        None // Already in off-peak
    } else {
        // Suggest tomorrow early morning
        Some(now_millis + ((24 - now.hour() + 2) as u64 * 3600000))
    };

    let potential_savings = if optimal_hour.is_some() {
        (estimated_cost as f64 * 0.15).round() as u64
    } else {
        0
    };

    Ok(BudgetEstimation {
        model_id: request.model_id,
        image_count: request.image_count,
        estimated_cost_cents: estimated_cost,
        low_estimate_cents: estimated_cost.saturating_sub(variance),
        high_estimate_cents: estimated_cost + variance,
        estimated_time_seconds: estimated_time,
        current_rate_cents: current_rate,
        optimal_submit_time: optimal_hour,
        potential_savings_cents: potential_savings,
        available_workers,
        queue_length,
    })
}

/// Get earnings projection for worker
#[tauri::command]
pub async fn get_earnings_projection(
    period_hours: u32,
    state: State<'_, AppState>,
) -> Result<EarningsProjection, String> {
    info!("Generating earnings projection for {} hours", period_hours);

    // Get current pricing
    let pricing = get_worker_pricing(state).await?;

    // Assume average jobs per hour (varies by demand)
    let jobs_per_hour = match pricing.surge.is_active {
        true => 4.0,
        false => 2.5,
    };

    let expected_jobs = (jobs_per_hour * period_hours as f64).round() as u32;
    let projected_earnings = pricing.current_rate_cents * expected_jobs as u64;

    // Calculate variance
    let variance = (projected_earnings as f64 * 0.25).round() as u64;

    Ok(EarningsProjection {
        period_hours,
        projected_earnings_cents: projected_earnings,
        low_estimate_cents: projected_earnings.saturating_sub(variance),
        high_estimate_cents: projected_earnings + variance,
        expected_job_count: expected_jobs,
        current_rate_cents: pricing.current_rate_cents,
        assumes_online_percent: 100.0,
    })
}

/// Get pricing alerts for worker
#[tauri::command]
pub async fn get_pricing_alerts(state: State<'_, AppState>) -> Result<Vec<PricingAlert>, String> {
    info!("Fetching pricing alerts");

    let now_millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    let cache = state.pricing_cache.read().await;

    let mut alerts = cache.alerts.clone();

    // Generate dynamic alerts based on current conditions
    if let Some(ref pricing) = cache.worker_pricing {
        if pricing.surge.is_active {
            let mut data = std::collections::HashMap::new();
            data.insert("multiplier".to_string(), pricing.surge.multiplier.to_string());
            if let Some(ref reason) = pricing.surge.reason {
                data.insert("reason".to_string(), reason.clone());
            }

            let surge_alert = PricingAlert {
                id: format!("surge-{}", now_millis),
                alert_type: "surge_start".to_string(),
                message: format!(
                    "Surge pricing active! Earn {:.0}% more per job.",
                    (pricing.surge.multiplier - 1.0) * 100.0
                ),
                priority: "high".to_string(),
                created_at: pricing.surge.started_at.unwrap_or(now_millis),
                is_read: false,
                data: Some(data),
            };

            // Only add if not already present
            if !alerts.iter().any(|a| a.alert_type == "surge_start") {
                alerts.push(surge_alert);
            }
        }

        // Check for tier upgrade proximity
        if let Some(jobs_needed) = pricing.reputation.jobs_to_next_tier {
            if jobs_needed <= 10 {
                let mut data = std::collections::HashMap::new();
                data.insert("jobs_needed".to_string(), jobs_needed.to_string());
                data.insert("current_tier".to_string(), format!("{:?}", pricing.reputation.tier));

                let tier_alert = PricingAlert {
                    id: format!("tier-{}", now_millis),
                    alert_type: "tier_upgrade".to_string(),
                    message: format!(
                        "Only {} jobs until you reach the next reputation tier!",
                        jobs_needed
                    ),
                    priority: "medium".to_string(),
                    created_at: now_millis,
                    is_read: false,
                    data: Some(data),
                };

                if !alerts.iter().any(|a| a.alert_type == "tier_upgrade") {
                    alerts.push(tier_alert);
                }
            }
        }
    }

    Ok(alerts)
}

/// Mark pricing alert as read
#[tauri::command]
pub async fn mark_alert_read(alert_id: String, state: State<'_, AppState>) -> Result<(), String> {
    info!("Marking alert {} as read", alert_id);

    let mut cache = state.pricing_cache.write().await;
    if let Some(alert) = cache.alerts.iter_mut().find(|a| a.id == alert_id) {
        alert.is_read = true;
    }

    Ok(())
}

/// Clear all pricing alerts
#[tauri::command]
pub async fn clear_pricing_alerts(state: State<'_, AppState>) -> Result<(), String> {
    info!("Clearing all pricing alerts");

    let mut cache = state.pricing_cache.write().await;
    cache.alerts.clear();

    Ok(())
}
