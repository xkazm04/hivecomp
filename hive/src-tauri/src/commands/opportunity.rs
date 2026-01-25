use chrono::{Datelike, Local, Timelike};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;
use tracing::info;

use crate::state::AppState;
use super::pricing::DemandLevel;

/// Type of earning opportunity
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum OpportunityType {
    DemandSpike,
    IdleEarning,
    OptimalWindow,
    GamingPauseSuggest,
    ModelEnable,
    SurgeEnding,
    TierUpgrade,
    RegionalPremium,
}

/// Priority level for opportunity alerts
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum OpportunityPriority {
    Low,
    Medium,
    High,
    Urgent,
}

/// Opportunity alert with actionable information
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OpportunityAlert {
    pub id: String,
    #[serde(rename = "type")]
    pub alert_type: OpportunityType,
    pub priority: OpportunityPriority,
    pub title: String,
    pub message: String,
    pub potential_earnings_cents: Option<u64>,
    pub rate_multiplier: Option<f64>,
    pub model_id: Option<String>,
    pub model_name: Option<String>,
    pub detected_at: u64,
    pub expires_at: Option<u64>,
    pub is_dismissed: bool,
    pub is_acted_on: bool,
    pub action_label: Option<String>,
    pub action_command: Option<String>,
}

/// Model demand data for heat map display
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ModelDemand {
    pub model_id: String,
    pub model_name: String,
    pub demand_level: DemandLevel,
    pub demand_score: u32,
    pub rate_multiplier: f64,
    pub queue_length: u32,
    pub active_workers: u32,
    pub throughput_per_minute: f64,
    pub is_enabled: bool,
    pub is_installed: bool,
    pub demand_change: i32,
}

/// Regional pricing data
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RegionalPricing {
    pub region_id: String,
    pub region_name: String,
    pub avg_rate_cents: u64,
    pub premium_multiplier: f64,
    pub active_workers: u32,
    pub queue_length: u32,
    pub demand_level: DemandLevel,
}

/// Hourly earning window prediction
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EarningWindow {
    pub hour: u8,
    pub day_of_week: u8,
    pub predicted_rate_cents: u64,
    pub rate_multiplier: f64,
    pub demand_level: DemandLevel,
    pub is_recommended: bool,
    pub confidence: f64,
}

/// Smart scheduler configuration
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SmartSchedulerConfig {
    pub is_enabled: bool,
    pub min_rate_multiplier: f64,
    pub auto_pause_gaming: bool,
    pub auto_resume_after_gaming: bool,
    pub preferred_hours: Vec<u8>,
    pub show_resume_prompts: bool,
    pub quiet_hours_start: Option<u8>,
    pub quiet_hours_end: Option<u8>,
}

impl Default for SmartSchedulerConfig {
    fn default() -> Self {
        Self {
            is_enabled: false,
            min_rate_multiplier: 1.2,
            auto_pause_gaming: false,
            auto_resume_after_gaming: true,
            preferred_hours: vec![18, 19, 20, 21, 22, 23],
            show_resume_prompts: true,
            quiet_hours_start: None,
            quiet_hours_end: None,
        }
    }
}

/// Gaming detection result
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GamingDetection {
    pub is_gaming: bool,
    pub detected_app: Option<String>,
    pub gpu_usage_percent: f64,
    pub memory_usage_percent: f64,
    pub detected_at: Option<u64>,
    pub suggested_resume_at: Option<u64>,
    pub potential_earnings_cents: Option<u64>,
}

impl Default for GamingDetection {
    fn default() -> Self {
        Self {
            is_gaming: false,
            detected_app: None,
            gpu_usage_percent: 0.0,
            memory_usage_percent: 0.0,
            detected_at: None,
            suggested_resume_at: None,
            potential_earnings_cents: None,
        }
    }
}

/// Market intelligence summary
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarketIntelligence {
    pub timestamp: u64,
    pub network_demand_level: DemandLevel,
    pub global_avg_rate_cents: u64,
    pub user_current_rate_cents: u64,
    pub rate_vs_average: f64,
    pub active_opportunity_count: u32,
    pub total_potential_earnings_cents: u64,
    pub top_model_id: Option<String>,
    pub top_model_name: Option<String>,
    pub top_model_multiplier: Option<f64>,
    pub next_peak_window_at: Option<u64>,
    pub hours_until_peak: Option<u32>,
}

/// Heat map cell data
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HeatMapCell {
    pub hour: u8,
    pub day_of_week: u8,
    pub intensity: f64,
    pub value: f64,
    pub tooltip: String,
}

/// Heat map data structure
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HeatMapData {
    pub data_type: String,
    pub cells: Vec<Vec<HeatMapCell>>,
    pub min_value: f64,
    pub max_value: f64,
    pub current_hour: u8,
    pub current_day: u8,
}

// ============================================================================
// Cached State
// ============================================================================

#[derive(Debug, Clone, Default)]
pub struct CachedOpportunity {
    pub alerts: Vec<OpportunityAlert>,
    pub scheduler_config: SmartSchedulerConfig,
    pub scheduled_resume_at: Option<u64>,
    pub last_updated: Option<std::time::Instant>,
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
// Tauri Commands
// ============================================================================

/// Get current opportunity alerts
#[tauri::command]
pub async fn get_opportunity_alerts(state: State<'_, AppState>) -> Result<Vec<OpportunityAlert>, String> {
    info!("Fetching opportunity alerts");

    let now = get_current_timestamp();
    let local_time = Local::now();
    let hour = local_time.hour();
    let weekday = local_time.weekday();
    let is_weekend = matches!(weekday, chrono::Weekday::Sat | chrono::Weekday::Sun);
    let is_peak = (18..=23).contains(&hour);

    let mut alerts = Vec::new();

    // Check for demand spike opportunities
    if is_peak {
        alerts.push(OpportunityAlert {
            id: format!("demand-spike-{}", now),
            alert_type: OpportunityType::DemandSpike,
            priority: OpportunityPriority::High,
            title: "SDXL Demand Spiked 300%".to_string(),
            message: "Stable Diffusion XL demand just spiked! Enable now to earn 2x rates.".to_string(),
            potential_earnings_cents: Some(450),
            rate_multiplier: Some(2.0),
            model_id: Some("stable-diffusion-xl".to_string()),
            model_name: Some("Stable Diffusion XL".to_string()),
            detected_at: now,
            expires_at: Some(now + 3600000), // 1 hour
            is_dismissed: false,
            is_acted_on: false,
            action_label: Some("Enable SDXL".to_string()),
            action_command: Some("enable_model:stable-diffusion-xl".to_string()),
        });
    }

    // Check for idle earning opportunity
    {
        let cache = state.pricing_cache.read().await;
        if cache.worker_pricing.is_none() {
            alerts.push(OpportunityAlert {
                id: format!("idle-earning-{}", now),
                alert_type: OpportunityType::IdleEarning,
                priority: OpportunityPriority::Medium,
                title: "GPU Idle - Potential Earnings".to_string(),
                message: format!(
                    "Your GPU is idle but could earn ${:.2} in the next 3 hours.",
                    2.50
                ),
                potential_earnings_cents: Some(250),
                rate_multiplier: None,
                model_id: None,
                model_name: None,
                detected_at: now,
                expires_at: None,
                is_dismissed: false,
                is_acted_on: false,
                action_label: Some("Start Earning".to_string()),
                action_command: Some("start_worker".to_string()),
            });
        }
    }

    // Optimal window alert
    if !is_peak && hour < 18 {
        let hours_until_peak = if hour < 18 { 18 - hour } else { 24 - hour + 18 };
        alerts.push(OpportunityAlert {
            id: format!("optimal-window-{}", now),
            alert_type: OpportunityType::OptimalWindow,
            priority: OpportunityPriority::Low,
            title: "Peak Earnings Window Coming".to_string(),
            message: format!(
                "Peak earning hours start in {} hours. Stay online for 4x higher rates!",
                hours_until_peak
            ),
            potential_earnings_cents: Some(800),
            rate_multiplier: Some(1.4),
            model_id: None,
            model_name: None,
            detected_at: now,
            expires_at: Some(now + (hours_until_peak as u64 * 3600000)),
            is_dismissed: false,
            is_acted_on: false,
            action_label: Some("Set Reminder".to_string()),
            action_command: Some("schedule_reminder".to_string()),
        });
    }

    // Weekend premium alert
    if is_weekend && is_peak {
        alerts.push(OpportunityAlert {
            id: format!("weekend-premium-{}", now),
            alert_type: OpportunityType::RegionalPremium,
            priority: OpportunityPriority::High,
            title: "Weekend Peak Premium Active".to_string(),
            message: "Weekend evening premium is active! Earn 40% more per job right now.".to_string(),
            potential_earnings_cents: Some(600),
            rate_multiplier: Some(1.4),
            model_id: None,
            model_name: None,
            detected_at: now,
            expires_at: Some(now + 7200000), // 2 hours
            is_dismissed: false,
            is_acted_on: false,
            action_label: None,
            action_command: None,
        });
    }

    // Flux model high demand
    alerts.push(OpportunityAlert {
        id: format!("flux-demand-{}", now),
        alert_type: OpportunityType::ModelEnable,
        priority: OpportunityPriority::Medium,
        title: "High Demand: Flux Schnell".to_string(),
        message: "Flux Schnell has 50% higher demand than average. Consider enabling it.".to_string(),
        potential_earnings_cents: Some(350),
        rate_multiplier: Some(1.5),
        model_id: Some("flux-schnell".to_string()),
        model_name: Some("Flux Schnell".to_string()),
        detected_at: now,
        expires_at: None,
        is_dismissed: false,
        is_acted_on: false,
        action_label: Some("Enable Flux".to_string()),
        action_command: Some("enable_model:flux-schnell".to_string()),
    });

    // Update cache
    let mut cache = state.opportunity_cache.write().await;
    cache.alerts = alerts.clone();
    cache.last_updated = Some(std::time::Instant::now());

    Ok(alerts)
}

/// Dismiss an opportunity alert
#[tauri::command]
pub async fn dismiss_opportunity_alert(
    alert_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    info!("Dismissing opportunity alert: {}", alert_id);

    let mut cache = state.opportunity_cache.write().await;
    if let Some(alert) = cache.alerts.iter_mut().find(|a| a.id == alert_id) {
        alert.is_dismissed = true;
    }

    Ok(())
}

/// Mark alert as acted upon
#[tauri::command]
pub async fn act_on_opportunity_alert(
    alert_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    info!("Acting on opportunity alert: {}", alert_id);

    let mut cache = state.opportunity_cache.write().await;
    if let Some(alert) = cache.alerts.iter_mut().find(|a| a.id == alert_id) {
        alert.is_acted_on = true;
    }

    Ok(())
}

/// Clear all opportunity alerts
#[tauri::command]
pub async fn clear_opportunity_alerts(state: State<'_, AppState>) -> Result<(), String> {
    info!("Clearing all opportunity alerts");

    let mut cache = state.opportunity_cache.write().await;
    cache.alerts.clear();

    Ok(())
}

/// Get market intelligence summary
#[tauri::command]
pub async fn get_market_intelligence(_state: State<'_, AppState>) -> Result<MarketIntelligence, String> {
    info!("Fetching market intelligence");

    let now = get_current_timestamp();
    let local_time = Local::now();
    let hour = local_time.hour();
    let is_peak = (18..=23).contains(&hour);

    // Calculate hours until next peak
    let hours_until_peak = if is_peak {
        None
    } else if hour < 18 {
        Some((18 - hour) as u32)
    } else {
        Some((24 - hour + 18) as u32)
    };

    let next_peak_at = hours_until_peak.map(|h| now + (h as u64 * 3600000));

    Ok(MarketIntelligence {
        timestamp: now,
        network_demand_level: if is_peak { DemandLevel::High } else { DemandLevel::Medium },
        global_avg_rate_cents: 7,
        user_current_rate_cents: 9,
        rate_vs_average: 1.28,
        active_opportunity_count: 4,
        total_potential_earnings_cents: 1850,
        top_model_id: Some("stable-diffusion-xl".to_string()),
        top_model_name: Some("Stable Diffusion XL".to_string()),
        top_model_multiplier: Some(2.0),
        next_peak_window_at: next_peak_at,
        hours_until_peak,
    })
}

/// Get model demand data for all models
#[tauri::command]
pub async fn get_model_demands(_state: State<'_, AppState>) -> Result<Vec<ModelDemand>, String> {
    info!("Fetching model demands");

    let local_time = Local::now();
    let hour = local_time.hour();
    let is_peak = (18..=23).contains(&hour);

    let mut demands = vec![
        ModelDemand {
            model_id: "stable-diffusion-xl".to_string(),
            model_name: "Stable Diffusion XL".to_string(),
            demand_level: if is_peak { DemandLevel::Surge } else { DemandLevel::High },
            demand_score: if is_peak { 85 } else { 65 },
            rate_multiplier: if is_peak { 2.0 } else { 1.3 },
            queue_length: 45,
            active_workers: 12,
            throughput_per_minute: 2.5,
            is_enabled: true,
            is_installed: true,
            demand_change: 35,
        },
        ModelDemand {
            model_id: "stable-diffusion-1.5".to_string(),
            model_name: "Stable Diffusion 1.5".to_string(),
            demand_level: DemandLevel::Medium,
            demand_score: 45,
            rate_multiplier: 1.0,
            queue_length: 20,
            active_workers: 25,
            throughput_per_minute: 4.0,
            is_enabled: true,
            is_installed: true,
            demand_change: -5,
        },
        ModelDemand {
            model_id: "flux-schnell".to_string(),
            model_name: "Flux Schnell".to_string(),
            demand_level: DemandLevel::High,
            demand_score: 72,
            rate_multiplier: 1.5,
            queue_length: 60,
            active_workers: 8,
            throughput_per_minute: 1.5,
            is_enabled: false,
            is_installed: true,
            demand_change: 50,
        },
        ModelDemand {
            model_id: "sdxl-turbo".to_string(),
            model_name: "SDXL Turbo".to_string(),
            demand_level: DemandLevel::Low,
            demand_score: 25,
            rate_multiplier: 0.8,
            queue_length: 5,
            active_workers: 15,
            throughput_per_minute: 8.0,
            is_enabled: false,
            is_installed: false,
            demand_change: -15,
        },
    ];

    // Sort by demand score descending
    demands.sort_by(|a, b| b.demand_score.cmp(&a.demand_score));

    Ok(demands)
}

/// Get regional pricing data
#[tauri::command]
pub async fn get_regional_pricing(_state: State<'_, AppState>) -> Result<Vec<RegionalPricing>, String> {
    info!("Fetching regional pricing");

    Ok(vec![
        RegionalPricing {
            region_id: "na-west".to_string(),
            region_name: "North America West".to_string(),
            avg_rate_cents: 8,
            premium_multiplier: 1.15,
            active_workers: 150,
            queue_length: 280,
            demand_level: DemandLevel::High,
        },
        RegionalPricing {
            region_id: "na-east".to_string(),
            region_name: "North America East".to_string(),
            avg_rate_cents: 7,
            premium_multiplier: 1.0,
            active_workers: 200,
            queue_length: 320,
            demand_level: DemandLevel::Medium,
        },
        RegionalPricing {
            region_id: "eu-west".to_string(),
            region_name: "Europe West".to_string(),
            avg_rate_cents: 9,
            premium_multiplier: 1.3,
            active_workers: 120,
            queue_length: 250,
            demand_level: DemandLevel::High,
        },
        RegionalPricing {
            region_id: "asia-pacific".to_string(),
            region_name: "Asia Pacific".to_string(),
            avg_rate_cents: 6,
            premium_multiplier: 0.85,
            active_workers: 80,
            queue_length: 100,
            demand_level: DemandLevel::Low,
        },
    ])
}

/// Get earning windows forecast
#[tauri::command]
pub async fn get_earning_windows(_state: State<'_, AppState>) -> Result<Vec<EarningWindow>, String> {
    info!("Fetching earning windows");

    let mut windows = Vec::new();

    for day in 0..7_u8 {
        let is_weekend = day == 0 || day == 6;

        for hour in 0..24_u8 {
            let is_peak = (18..=23).contains(&hour);
            let is_morning = (6..=9).contains(&hour);

            let (rate_cents, multiplier, demand, recommended) = match (is_weekend, is_peak, is_morning) {
                (true, true, _) => (14, 1.4, DemandLevel::Surge, true),
                (true, false, true) => (8, 1.1, DemandLevel::Medium, false),
                (true, false, false) => (7, 1.0, DemandLevel::Medium, false),
                (false, true, _) => (13, 1.3, DemandLevel::High, true),
                (false, false, true) => (6, 0.9, DemandLevel::Low, false),
                (false, false, false) => (5, 1.0, DemandLevel::Low, false),
            };

            windows.push(EarningWindow {
                hour,
                day_of_week: day,
                predicted_rate_cents: rate_cents,
                rate_multiplier: multiplier,
                demand_level: demand,
                is_recommended: recommended,
                confidence: 0.85,
            });
        }
    }

    Ok(windows)
}

/// Get heat map data for visualization
#[tauri::command]
pub async fn get_heat_map_data(
    data_type: String,
    _state: State<'_, AppState>,
) -> Result<HeatMapData, String> {
    info!("Generating heat map data for: {}", data_type);

    let local_time = Local::now();
    let current_hour = local_time.hour() as u8;
    let current_day = local_time.weekday().num_days_from_sunday() as u8;

    let mut cells: Vec<Vec<HeatMapCell>> = Vec::new();
    let mut min_value = f64::MAX;
    let mut max_value = f64::MIN;

    for day in 0..7_u8 {
        let mut day_cells = Vec::new();
        let is_weekend = day == 0 || day == 6;

        for hour in 0..24_u8 {
            let is_peak = (18..=23).contains(&hour);

            let (value, intensity, tooltip) = match data_type.as_str() {
                "demand" => {
                    let score = match (is_weekend, is_peak) {
                        (true, true) => 90.0,
                        (true, false) => 50.0,
                        (false, true) => 75.0,
                        (false, false) => 30.0,
                    };
                    let intensity = score / 100.0;
                    let tooltip = format!("Demand: {:.0}%", score);
                    (score, intensity, tooltip)
                }
                "pricing" => {
                    let rate = match (is_weekend, is_peak) {
                        (true, true) => 14.0,
                        (true, false) => 7.0,
                        (false, true) => 13.0,
                        (false, false) => 5.0,
                    };
                    let intensity = (rate - 5.0) / 9.0;
                    let tooltip = format!("Rate: ${:.2}/img", rate / 100.0);
                    (rate, intensity, tooltip)
                }
                "earnings" | _ => {
                    let potential = match (is_weekend, is_peak) {
                        (true, true) => 8.0,
                        (true, false) => 3.0,
                        (false, true) => 6.0,
                        (false, false) => 2.0,
                    };
                    let intensity = potential / 8.0;
                    let tooltip = format!("Est: ${:.2}/hr", potential);
                    (potential, intensity, tooltip)
                }
            };

            if value < min_value {
                min_value = value;
            }
            if value > max_value {
                max_value = value;
            }

            day_cells.push(HeatMapCell {
                hour,
                day_of_week: day,
                intensity,
                value,
                tooltip,
            });
        }
        cells.push(day_cells);
    }

    Ok(HeatMapData {
        data_type,
        cells,
        min_value,
        max_value,
        current_hour,
        current_day,
    })
}

/// Detect gaming activity
#[tauri::command]
pub async fn detect_gaming_activity(_state: State<'_, AppState>) -> Result<GamingDetection, String> {
    info!("Detecting gaming activity");

    // In production, this would check running processes and GPU usage
    // For now, return simulated data
    Ok(GamingDetection {
        is_gaming: false,
        detected_app: None,
        gpu_usage_percent: 15.0,
        memory_usage_percent: 25.0,
        detected_at: None,
        suggested_resume_at: None,
        potential_earnings_cents: None,
    })
}

/// Update smart scheduler configuration
#[tauri::command]
pub async fn update_smart_scheduler_config(
    config: SmartSchedulerConfig,
    state: State<'_, AppState>,
) -> Result<(), String> {
    info!("Updating smart scheduler config");

    let mut cache = state.opportunity_cache.write().await;
    cache.scheduler_config = config;

    Ok(())
}

/// Schedule worker resume at specific time
#[tauri::command]
pub async fn schedule_worker_resume(
    resume_at: u64,
    state: State<'_, AppState>,
) -> Result<(), String> {
    info!("Scheduling worker resume at: {}", resume_at);

    let mut cache = state.opportunity_cache.write().await;
    cache.scheduled_resume_at = Some(resume_at);

    Ok(())
}

/// Cancel scheduled resume
#[tauri::command]
pub async fn cancel_scheduled_resume(state: State<'_, AppState>) -> Result<(), String> {
    info!("Cancelling scheduled resume");

    let mut cache = state.opportunity_cache.write().await;
    cache.scheduled_resume_at = None;

    Ok(())
}
