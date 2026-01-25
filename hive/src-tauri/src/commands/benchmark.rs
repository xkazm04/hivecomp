use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;

use crate::errors::AppError;
use crate::models::GpuVendor;
use crate::state::AppState;

/// Full benchmark result with detailed metrics
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DetailedBenchmarkResult {
    /// GPU that was benchmarked
    pub gpu_id: String,
    /// GPU name for display
    pub gpu_name: String,
    /// Raw benchmark score (higher is better)
    pub score: u32,
    /// Percentile compared to other users (0-100)
    pub percentile: u32,
    /// Percentile by GPU model (comparing similar GPUs)
    pub percentile_by_model: u32,
    /// Resolution-specific results
    pub resolution_results: Vec<ResolutionBenchmark>,
    /// Thermal throttling detected during benchmark
    pub thermal_throttling_detected: bool,
    /// Average temperature during benchmark
    pub avg_temperature_celsius: u32,
    /// Max temperature during benchmark
    pub max_temperature_celsius: u32,
    /// Power efficiency score (images per watt-hour)
    pub power_efficiency_score: f32,
    /// Estimated images per hour at 512x512
    pub estimated_images_per_hour: u32,
    /// Estimated monthly earnings in cents
    pub estimated_monthly_earnings_cents: u32,
    /// Timestamp of the benchmark
    pub timestamp: i64,
}

/// Benchmark result for a specific resolution
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ResolutionBenchmark {
    /// Resolution string (e.g., "512x512")
    pub resolution: String,
    /// Width in pixels
    pub width: u32,
    /// Height in pixels
    pub height: u32,
    /// Average generation time in milliseconds
    pub avg_time_ms: u32,
    /// Best generation time in milliseconds
    pub best_time_ms: u32,
    /// Images per hour at this resolution
    pub images_per_hour: u32,
    /// Number of test runs completed
    pub test_runs: u32,
}

/// Optimization tip with actionability
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct OptimizationTip {
    /// Unique tip ID
    pub id: String,
    /// Category: driver, power, thermal, settings
    pub category: OptimizationCategory,
    /// Severity: info, warning, critical
    pub severity: TipSeverity,
    /// Short title
    pub title: String,
    /// Detailed description
    pub description: String,
    /// Estimated performance improvement percentage
    pub estimated_improvement_percent: Option<u32>,
    /// Action to take (if applicable)
    pub action_url: Option<String>,
    /// Whether this has been addressed
    pub is_addressed: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum OptimizationCategory {
    Driver,
    Power,
    Thermal,
    Settings,
    Hardware,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum TipSeverity {
    Info,
    Warning,
    Critical,
}

/// Network benchmark comparison data
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct NetworkBenchmarkComparison {
    /// Your GPU's score
    pub your_score: u32,
    /// Your percentile in the network
    pub your_percentile: u32,
    /// Average score for your GPU model
    pub model_average_score: u32,
    /// Number of similar GPUs in network
    pub similar_gpus_count: u32,
    /// Top 10% threshold score
    pub top_10_percent_threshold: u32,
    /// Median score for your GPU model
    pub model_median_score: u32,
    /// Score distribution buckets (score_range -> count)
    pub score_distribution: Vec<ScoreBucket>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ScoreBucket {
    /// Min score in bucket
    pub min_score: u32,
    /// Max score in bucket
    pub max_score: u32,
    /// Number of GPUs in this bucket
    pub count: u32,
    /// Whether user's score falls in this bucket
    pub is_user_bucket: bool,
}

/// Run comprehensive performance benchmark
#[tauri::command]
pub async fn run_performance_benchmark(
    gpu_id: String,
    state: State<'_, AppState>,
) -> Result<DetailedBenchmarkResult, String> {
    tracing::info!("Running comprehensive benchmark for GPU: {}", gpu_id);

    let gpus = state.get_gpus().await;
    let gpu = gpus
        .iter()
        .find(|g| g.id == gpu_id)
        .ok_or_else(|| AppError::gpu_not_found(&gpu_id, "run_performance_benchmark").to_error_string())?;

    // Get current GPU stats for thermal monitoring
    let initial_stats = state.get_gpu_stats().await;
    let initial_temp = initial_stats.as_ref().map(|s| s.temperature).unwrap_or(50);

    // Simulate benchmark progress (in real implementation, this would run actual inference)
    let resolutions = vec![
        ("512x512", 512, 512),
        ("768x768", 768, 768),
        ("1024x1024", 1024, 1024),
    ];

    let mut resolution_results = Vec::new();
    let mut total_score = 0u32;
    let mut max_temp = initial_temp;
    let mut temps_sum = initial_temp;
    let mut temp_readings = 1u32;

    for (res_name, width, height) in resolutions {
        // Check if GPU can handle this resolution based on VRAM
        if height > 512 && gpu.vram_mb < 6000 {
            continue;
        }
        if height > 768 && gpu.vram_mb < 8000 {
            continue;
        }

        // Simulate benchmark delay per resolution
        tokio::time::sleep(tokio::time::Duration::from_millis(800)).await;

        // Calculate simulated times based on GPU specs
        let base_time = calculate_base_time(gpu.vram_mb, &gpu.vendor);
        let res_multiplier = (width * height) as f32 / (512.0 * 512.0);
        let avg_time = (base_time as f32 * res_multiplier.sqrt()) as u32;
        let best_time = (avg_time as f32 * 0.85) as u32;
        let images_per_hour = if avg_time > 0 { 3600000 / avg_time } else { 0 };

        total_score += images_per_hour * 10 / res_multiplier.sqrt() as u32;

        // Simulate temperature increase
        let current_temp = initial_temp + ((temp_readings * 3) % 15);
        if current_temp > max_temp {
            max_temp = current_temp;
        }
        temps_sum += current_temp;
        temp_readings += 1;

        resolution_results.push(ResolutionBenchmark {
            resolution: res_name.to_string(),
            width,
            height,
            avg_time_ms: avg_time,
            best_time_ms: best_time,
            images_per_hour,
            test_runs: 3,
        });
    }

    // Calculate final metrics
    let avg_temp = temps_sum / temp_readings;
    let thermal_throttling = max_temp > 83;

    // Calculate percentiles (simulated - in production, compare against network data)
    let (percentile, percentile_by_model) = calculate_percentiles(total_score, gpu.vram_mb);

    // Power efficiency (images per watt-hour)
    let power_draw = initial_stats.as_ref().map(|s| s.power_draw_watts).unwrap_or(150);
    let images_512 = resolution_results.first().map(|r| r.images_per_hour).unwrap_or(100);
    let power_efficiency = if power_draw > 0 {
        images_512 as f32 / power_draw as f32
    } else {
        1.0
    };

    // Estimated earnings
    let estimated_monthly = calculate_monthly_earnings(images_512, gpu.vram_mb);

    Ok(DetailedBenchmarkResult {
        gpu_id: gpu_id.clone(),
        gpu_name: gpu.name.clone(),
        score: total_score,
        percentile,
        percentile_by_model,
        resolution_results,
        thermal_throttling_detected: thermal_throttling,
        avg_temperature_celsius: avg_temp,
        max_temperature_celsius: max_temp,
        power_efficiency_score: power_efficiency,
        estimated_images_per_hour: images_512,
        estimated_monthly_earnings_cents: estimated_monthly,
        timestamp: chrono::Utc::now().timestamp_millis(),
    })
}

/// Get optimization tips based on current GPU state and benchmark results
#[tauri::command]
pub async fn get_optimization_tips(
    gpu_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<OptimizationTip>, String> {
    let gpus = state.get_gpus().await;
    let gpu = gpus
        .iter()
        .find(|g| g.id == gpu_id)
        .ok_or_else(|| AppError::gpu_not_found(&gpu_id, "get_optimization_tips").to_error_string())?;

    let stats = state.get_gpu_stats().await;
    let mut tips = Vec::new();

    // Check driver version (simulated check)
    if gpu.driver_version.contains("Unknown") || gpu.driver_version.contains("Mock") {
        tips.push(OptimizationTip {
            id: "driver_update".to_string(),
            category: OptimizationCategory::Driver,
            severity: TipSeverity::Warning,
            title: "Update GPU Drivers".to_string(),
            description: "Your GPU drivers may be outdated. Updating to the latest drivers can improve performance by 5-15%.".to_string(),
            estimated_improvement_percent: Some(10),
            action_url: match gpu.vendor {
                GpuVendor::Nvidia => Some("https://www.nvidia.com/drivers".to_string()),
                GpuVendor::Amd => Some("https://www.amd.com/en/support".to_string()),
                GpuVendor::Intel => Some("https://www.intel.com/content/www/us/en/download-center/home.html".to_string()),
                _ => None,
            },
            is_addressed: false,
        });
    }

    // Check temperature
    if let Some(s) = &stats {
        if s.temperature > 80 {
            tips.push(OptimizationTip {
                id: "thermal_critical".to_string(),
                category: OptimizationCategory::Thermal,
                severity: TipSeverity::Critical,
                title: "High Temperature Detected".to_string(),
                description: format!(
                    "Your GPU is running at {}°C, which causes thermal throttling. Clean dust from your GPU and ensure proper airflow.",
                    s.temperature
                ),
                estimated_improvement_percent: Some(20),
                action_url: None,
                is_addressed: false,
            });
        } else if s.temperature > 70 {
            tips.push(OptimizationTip {
                id: "thermal_warning".to_string(),
                category: OptimizationCategory::Thermal,
                severity: TipSeverity::Warning,
                title: "Temperature Running Warm".to_string(),
                description: format!(
                    "Your GPU is at {}°C. Consider improving case airflow or adjusting fan curves for better sustained performance.",
                    s.temperature
                ),
                estimated_improvement_percent: Some(5),
                action_url: None,
                is_addressed: false,
            });
        }

        // Check power limit
        if s.power_limit_watts > 0 && s.power_draw_watts as f32 > s.power_limit_watts as f32 * 0.95 {
            tips.push(OptimizationTip {
                id: "power_limit".to_string(),
                category: OptimizationCategory::Power,
                severity: TipSeverity::Info,
                title: "Power Limit Reached".to_string(),
                description: "Your GPU is hitting its power limit. If thermals allow, increasing the power limit in your GPU software can boost performance.".to_string(),
                estimated_improvement_percent: Some(8),
                action_url: None,
                is_addressed: false,
            });
        }

        // Check fan speed
        if s.fan_speed < 50 && s.temperature > 65 {
            tips.push(OptimizationTip {
                id: "fan_speed".to_string(),
                category: OptimizationCategory::Thermal,
                severity: TipSeverity::Info,
                title: "Consider Increasing Fan Speed".to_string(),
                description: "Your fans are running conservatively. A more aggressive fan curve could keep temperatures lower and maintain boost clocks.".to_string(),
                estimated_improvement_percent: Some(5),
                action_url: None,
                is_addressed: false,
            });
        }
    }

    // Check VRAM utilization tips
    if gpu.vram_mb >= 12000 {
        tips.push(OptimizationTip {
            id: "enable_sdxl".to_string(),
            category: OptimizationCategory::Settings,
            severity: TipSeverity::Info,
            title: "Enable Higher Resolutions".to_string(),
            description: "Your GPU has enough VRAM for 1024x1024 SDXL generation. Enable higher resolution models to earn more per job.".to_string(),
            estimated_improvement_percent: None,
            action_url: None,
            is_addressed: false,
        });
    }

    // General optimization tips
    tips.push(OptimizationTip {
        id: "background_apps".to_string(),
        category: OptimizationCategory::Settings,
        severity: TipSeverity::Info,
        title: "Close Background Applications".to_string(),
        description: "Close GPU-intensive applications (browsers with hardware acceleration, video players) while running to maximize performance.".to_string(),
        estimated_improvement_percent: Some(10),
        action_url: None,
        is_addressed: false,
    });

    Ok(tips)
}

/// Get network comparison data for the benchmark
#[tauri::command]
pub async fn get_network_benchmark_comparison(
    gpu_id: String,
    user_score: u32,
    state: State<'_, AppState>,
) -> Result<NetworkBenchmarkComparison, String> {
    let gpus = state.get_gpus().await;
    let gpu = gpus
        .iter()
        .find(|g| g.id == gpu_id)
        .ok_or_else(|| AppError::gpu_not_found(&gpu_id, "get_network_benchmark_comparison").to_error_string())?;

    // Simulate network comparison data
    // In production, this would query actual network statistics
    let (model_avg, model_median, similar_count, top_10) = get_simulated_network_stats(gpu.vram_mb, &gpu.name);

    let percentile = calculate_percentile_from_score(user_score, model_avg);

    // Generate score distribution buckets
    let bucket_size = model_avg / 5;
    let mut distribution = Vec::new();
    for i in 0..10 {
        let min = i * bucket_size;
        let max = (i + 1) * bucket_size;
        let count = if i < 5 {
            (similar_count as f32 * 0.1 * (i as f32 + 1.0)) as u32
        } else {
            (similar_count as f32 * 0.1 * (10.0 - i as f32)) as u32
        };
        distribution.push(ScoreBucket {
            min_score: min,
            max_score: max,
            count,
            is_user_bucket: user_score >= min && user_score < max,
        });
    }

    Ok(NetworkBenchmarkComparison {
        your_score: user_score,
        your_percentile: percentile,
        model_average_score: model_avg,
        similar_gpus_count: similar_count,
        top_10_percent_threshold: top_10,
        model_median_score: model_median,
        score_distribution: distribution,
    })
}

/// Get benchmark history for the user
#[tauri::command]
pub async fn get_benchmark_history(
    gpu_id: String,
    _state: State<'_, AppState>,
) -> Result<Vec<DetailedBenchmarkResult>, String> {
    // In production, this would load from persistent storage
    // For now, return empty - benchmarks are stored client-side
    tracing::info!("Getting benchmark history for GPU: {}", gpu_id);
    Ok(vec![])
}

// Helper functions

fn calculate_base_time(vram_mb: u32, vendor: &GpuVendor) -> u32 {
    let vendor_factor = match vendor {
        GpuVendor::Nvidia => 1.0,
        GpuVendor::Amd => 1.2,
        GpuVendor::Intel => 1.5,
        GpuVendor::Unknown => 1.3,
    };

    let vram_factor = match vram_mb {
        v if v >= 24000 => 0.7,
        v if v >= 16000 => 0.8,
        v if v >= 12000 => 0.9,
        v if v >= 8000 => 1.0,
        v if v >= 6000 => 1.2,
        _ => 1.5,
    };

    (2500.0 * vendor_factor * vram_factor) as u32
}

fn calculate_percentiles(score: u32, vram_mb: u32) -> (u32, u32) {
    // Simulate percentile calculation based on expected distribution
    let expected_median = match vram_mb {
        v if v >= 24000 => 15000,
        v if v >= 12000 => 10000,
        v if v >= 8000 => 7500,
        v if v >= 6000 => 5000,
        _ => 3500,
    };

    let network_percentile = if score > expected_median {
        50 + ((score - expected_median) as f32 / expected_median as f32 * 40.0).min(49.0) as u32
    } else {
        (score as f32 / expected_median as f32 * 50.0) as u32
    };

    // Model-specific percentile tends to be closer to 50 (comparing similar GPUs)
    let model_percentile = ((score as f32 / expected_median as f32 * 50.0) + 25.0).min(99.0) as u32;

    (network_percentile.min(99), model_percentile.min(99))
}

fn calculate_monthly_earnings(images_per_hour: u32, vram_mb: u32) -> u32 {
    // Base rate: ~$0.001 per image
    let base_rate_cents = 0.1;

    // VRAM bonus for higher resolution capability
    let vram_bonus = match vram_mb {
        v if v >= 24000 => 1.5,
        v if v >= 12000 => 1.3,
        v if v >= 8000 => 1.1,
        _ => 1.0,
    };

    // Hours per day active (estimated 8 hours/day average)
    let hours_per_day = 8.0;
    let days_per_month = 30.0;

    (images_per_hour as f32 * base_rate_cents * vram_bonus * hours_per_day * days_per_month) as u32
}

fn get_simulated_network_stats(vram_mb: u32, _gpu_name: &str) -> (u32, u32, u32, u32) {
    // Returns: (average_score, median_score, similar_gpu_count, top_10_threshold)
    match vram_mb {
        v if v >= 24000 => (14500, 14000, 850, 18000),
        v if v >= 16000 => (11500, 11000, 1200, 14500),
        v if v >= 12000 => (9500, 9000, 2500, 12000),
        v if v >= 8000 => (7000, 6500, 5000, 9000),
        v if v >= 6000 => (4500, 4200, 3000, 5800),
        _ => (3000, 2800, 1500, 4000),
    }
}

fn calculate_percentile_from_score(score: u32, avg: u32) -> u32 {
    if score >= avg {
        let ratio = (score - avg) as f32 / avg as f32;
        (50.0 + ratio * 40.0).min(99.0) as u32
    } else {
        let ratio = score as f32 / avg as f32;
        (ratio * 50.0) as u32
    }
}
