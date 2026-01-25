use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;
use tracing::info;

use crate::state::AppState;

/// Achievement category types
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Type)]
#[serde(rename_all = "snake_case")]
pub enum AchievementCategory {
    Jobs,
    Uptime,
    Speed,
    Quality,
    Special,
}

/// Achievement tier levels
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Type)]
#[serde(rename_all = "snake_case")]
pub enum AchievementTier {
    Bronze,
    Silver,
    Gold,
    Platinum,
    Diamond,
}

/// Reputation tier for job access
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Type)]
#[serde(rename_all = "snake_case")]
pub enum ReputationTier {
    Newcomer,
    Trusted,
    Verified,
    Expert,
    Elite,
}

/// Achievement unlock status
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct Achievement {
    pub id: String,
    pub name: String,
    pub description: String,
    pub category: AchievementCategory,
    pub tier: AchievementTier,
    pub icon: String,
    pub progress: f32,
    pub unlocked: bool,
    pub unlocked_at: Option<u64>,
    pub requirement: f32,
    pub current_value: f32,
    pub points: u32,
}

/// Feedback from a job requester
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct JobFeedback {
    pub id: String,
    pub job_id: String,
    pub rating: u8,
    pub comment: Option<String>,
    pub timestamp: u64,
    pub requester_name: Option<String>,
    pub job_type: String,
}

/// Overall reputation statistics
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ReputationStats {
    pub score: u32,
    pub tier: ReputationTier,
    pub total_jobs: u64,
    pub successful_jobs: u64,
    pub failed_jobs: u64,
    pub success_rate: f32,
    pub average_rating: f32,
    pub total_ratings: u32,
    pub uptime_percent: f32,
    pub avg_completion_time_ms: u64,
    pub achievement_points: u32,
    pub tier_progress: f32,
    pub next_tier_score: u32,
    pub member_since: u64,
    pub current_streak: u32,
}

/// Status of reputation data fetch
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Type)]
#[serde(rename_all = "snake_case")]
pub enum ReputationFetchStatus {
    Idle,
    Loading,
    Success,
    Error,
}

/// Full reputation summary
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ReputationSummary {
    pub stats: ReputationStats,
    pub achievements: Vec<Achievement>,
    pub recent_feedback: Vec<JobFeedback>,
    pub fetch_status: ReputationFetchStatus,
    pub error_message: Option<String>,
    pub last_fetched_at: Option<u64>,
}

/// Public profile summary
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PublicProfileSummary {
    pub worker_id: String,
    pub display_name: Option<String>,
    pub avatar_url: Option<String>,
    pub stats: ReputationStats,
    pub achievements: Vec<Achievement>,
    pub recent_feedback: Vec<JobFeedback>,
    pub gpu_model: Option<String>,
    pub specialization_models: Vec<String>,
    pub is_online: bool,
    pub last_active_at: Option<u64>,
}

/// Get tier from score
fn get_tier_from_score(score: u32) -> ReputationTier {
    match score {
        0..=199 => ReputationTier::Newcomer,
        200..=399 => ReputationTier::Trusted,
        400..=599 => ReputationTier::Verified,
        600..=799 => ReputationTier::Expert,
        _ => ReputationTier::Elite,
    }
}

/// Get next tier threshold
fn get_next_tier_score(score: u32) -> u32 {
    match score {
        0..=199 => 200,
        200..=399 => 400,
        400..=599 => 600,
        600..=799 => 800,
        _ => 1000,
    }
}

/// Calculate tier progress percentage
fn calculate_tier_progress(score: u32) -> f32 {
    let (min, max) = match score {
        0..=199 => (0, 200),
        200..=399 => (200, 400),
        400..=599 => (400, 600),
        600..=799 => (600, 800),
        _ => (800, 1000),
    };

    if max == min {
        return 100.0;
    }

    ((score - min) as f32 / (max - min) as f32 * 100.0).min(100.0)
}

/// Generate mock achievements based on current stats
fn generate_achievements(stats: &ReputationStats) -> Vec<Achievement> {
    let mut achievements = Vec::new();

    // Job milestones
    let job_milestones = [
        ("jobs_100", "First Century", "Complete 100 jobs", 100, 50, AchievementTier::Bronze),
        ("jobs_500", "Half Thousand", "Complete 500 jobs", 500, 100, AchievementTier::Silver),
        ("jobs_1000", "Thousand Strong", "Complete 1,000 jobs", 1000, 200, AchievementTier::Gold),
        ("jobs_5000", "Powerhouse", "Complete 5,000 jobs", 5000, 500, AchievementTier::Platinum),
        ("jobs_10000", "Legend", "Complete 10,000 jobs", 10000, 1000, AchievementTier::Diamond),
    ];

    for (id, name, desc, req, points, tier) in job_milestones {
        let current = stats.total_jobs as f32;
        let requirement = req as f32;
        let progress = (current / requirement * 100.0).min(100.0);
        let unlocked = current >= requirement;

        achievements.push(Achievement {
            id: id.to_string(),
            name: name.to_string(),
            description: desc.to_string(),
            category: AchievementCategory::Jobs,
            tier,
            icon: "trophy".to_string(),
            progress,
            unlocked,
            unlocked_at: if unlocked { Some(stats.member_since + 86400000) } else { None },
            requirement,
            current_value: current,
            points,
        });
    }

    // Uptime achievements
    let uptime_milestones = [
        ("uptime_90", "Reliable", "Maintain 90% uptime", 90.0, 50, AchievementTier::Bronze),
        ("uptime_95", "Dependable", "Maintain 95% uptime", 95.0, 100, AchievementTier::Silver),
        ("uptime_99", "Always On", "Maintain 99% uptime", 99.0, 200, AchievementTier::Gold),
        ("uptime_999", "Iron Clad", "Maintain 99.9% uptime", 99.9, 500, AchievementTier::Platinum),
    ];

    for (id, name, desc, req, points, tier) in uptime_milestones {
        let current = stats.uptime_percent;
        let progress = (current / req * 100.0).min(100.0);
        let unlocked = current >= req;

        achievements.push(Achievement {
            id: id.to_string(),
            name: name.to_string(),
            description: desc.to_string(),
            category: AchievementCategory::Uptime,
            tier,
            icon: "clock".to_string(),
            progress,
            unlocked,
            unlocked_at: if unlocked { Some(stats.member_since + 172800000) } else { None },
            requirement: req,
            current_value: current,
            points,
        });
    }

    // Quality achievements
    let quality_milestones = [
        ("quality_95", "Quality First", "Maintain 95% success rate", 95.0, 50, AchievementTier::Bronze),
        ("quality_99", "Near Perfect", "Maintain 99% success rate", 99.0, 100, AchievementTier::Silver),
        ("quality_999", "Flawless", "Maintain 99.9% success rate", 99.9, 300, AchievementTier::Gold),
    ];

    for (id, name, desc, req, points, tier) in quality_milestones {
        let current = stats.success_rate;
        let progress = (current / req * 100.0).min(100.0);
        let unlocked = current >= req;

        achievements.push(Achievement {
            id: id.to_string(),
            name: name.to_string(),
            description: desc.to_string(),
            category: AchievementCategory::Quality,
            tier,
            icon: "check-circle".to_string(),
            progress,
            unlocked,
            unlocked_at: if unlocked { Some(stats.member_since + 259200000) } else { None },
            requirement: req,
            current_value: current,
            points,
        });
    }

    // Rating achievements
    let rating_milestones = [
        ("rating_45", "Well Rated", "Maintain 4.5+ average rating", 4.5, 100, AchievementTier::Silver),
        ("rating_49", "Top Performer", "Maintain 4.9+ average rating", 4.9, 300, AchievementTier::Platinum),
    ];

    for (id, name, desc, req, points, tier) in rating_milestones {
        let current = stats.average_rating;
        let progress = (current / req * 100.0).min(100.0);
        let unlocked = current >= req;

        achievements.push(Achievement {
            id: id.to_string(),
            name: name.to_string(),
            description: desc.to_string(),
            category: AchievementCategory::Quality,
            tier,
            icon: "star".to_string(),
            progress,
            unlocked,
            unlocked_at: if unlocked { Some(stats.member_since + 345600000) } else { None },
            requirement: req,
            current_value: current,
            points,
        });
    }

    // Streak achievements
    let streak_milestones = [
        ("streak_7", "Week Warrior", "Complete jobs 7 days in a row", 7, 50, AchievementTier::Bronze),
        ("streak_30", "Month Master", "Complete jobs 30 days in a row", 30, 150, AchievementTier::Silver),
        ("streak_100", "Centurion", "Complete jobs 100 days in a row", 100, 500, AchievementTier::Platinum),
    ];

    for (id, name, desc, req, points, tier) in streak_milestones {
        let current = stats.current_streak as f32;
        let requirement = req as f32;
        let progress = (current / requirement * 100.0).min(100.0);
        let unlocked = current >= requirement;

        achievements.push(Achievement {
            id: id.to_string(),
            name: name.to_string(),
            description: desc.to_string(),
            category: AchievementCategory::Special,
            tier,
            icon: "flame".to_string(),
            progress,
            unlocked,
            unlocked_at: if unlocked { Some(stats.member_since + 432000000) } else { None },
            requirement,
            current_value: current,
            points,
        });
    }

    achievements
}

/// Generate mock feedback
fn generate_mock_feedback() -> Vec<JobFeedback> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    vec![
        JobFeedback {
            id: "fb_1".to_string(),
            job_id: "job_abc123".to_string(),
            rating: 5,
            comment: Some("Fast and reliable! Great quality output.".to_string()),
            timestamp: now - 3600000,
            requester_name: Some("ImageGen Pro".to_string()),
            job_type: "txt2img".to_string(),
        },
        JobFeedback {
            id: "fb_2".to_string(),
            job_id: "job_def456".to_string(),
            rating: 5,
            comment: Some("Excellent uptime, will use again.".to_string()),
            timestamp: now - 7200000,
            requester_name: Some("AI Studio".to_string()),
            job_type: "txt2img".to_string(),
        },
        JobFeedback {
            id: "fb_3".to_string(),
            job_id: "job_ghi789".to_string(),
            rating: 4,
            comment: Some("Good quality, slightly slower than expected.".to_string()),
            timestamp: now - 14400000,
            requester_name: None,
            job_type: "img2img".to_string(),
        },
        JobFeedback {
            id: "fb_4".to_string(),
            job_id: "job_jkl012".to_string(),
            rating: 5,
            comment: None,
            timestamp: now - 28800000,
            requester_name: Some("Creative Labs".to_string()),
            job_type: "txt2img".to_string(),
        },
        JobFeedback {
            id: "fb_5".to_string(),
            job_id: "job_mno345".to_string(),
            rating: 5,
            comment: Some("Perfect results, very impressed!".to_string()),
            timestamp: now - 43200000,
            requester_name: Some("DesignFlow".to_string()),
            job_type: "txt2img".to_string(),
        },
    ]
}

/// Get reputation summary
#[tauri::command]
pub async fn get_reputation_summary(state: State<'_, AppState>) -> Result<ReputationSummary, String> {
    let now_millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    info!("Fetching reputation summary");

    // Try to get real earnings data to derive some stats
    let cached_earnings = state.cached_earnings.read().await;
    let (total_jobs, successful_jobs, failed_jobs) = if let Some(ref earnings) = *cached_earnings {
        (
            earnings.summary.total_jobs,
            earnings.summary.successful_jobs,
            earnings.summary.failed_jobs,
        )
    } else {
        // Mock data for demo
        (1247, 1235, 12)
    };
    drop(cached_earnings);

    let success_rate = if total_jobs > 0 {
        (successful_jobs as f32 / total_jobs as f32) * 100.0
    } else {
        0.0
    };

    // Calculate reputation score based on various factors
    let base_score = (total_jobs as f32 * 0.1).min(300.0) as u32;
    let success_bonus = (success_rate * 3.0) as u32;
    let uptime_percent = 97.5_f32; // Mock uptime
    let uptime_bonus = (uptime_percent * 2.0) as u32;
    let rating_bonus = 50_u32; // From average rating

    let score = (base_score + success_bonus + uptime_bonus + rating_bonus).min(1000);
    let tier = get_tier_from_score(score);
    let tier_progress = calculate_tier_progress(score);
    let next_tier_score = get_next_tier_score(score);

    // Member since (mock: 60 days ago)
    let member_since = now_millis - (60 * 24 * 60 * 60 * 1000);

    let stats = ReputationStats {
        score,
        tier,
        total_jobs,
        successful_jobs,
        failed_jobs,
        success_rate,
        average_rating: 4.8,
        total_ratings: 156,
        uptime_percent,
        avg_completion_time_ms: 12500,
        achievement_points: 0, // Will be calculated from achievements
        tier_progress,
        next_tier_score,
        member_since,
        current_streak: 12,
    };

    // Generate achievements based on stats
    let achievements = generate_achievements(&stats);

    // Calculate total achievement points
    let achievement_points: u32 = achievements
        .iter()
        .filter(|a| a.unlocked)
        .map(|a| a.points)
        .sum();

    // Update stats with achievement points
    let stats = ReputationStats {
        achievement_points,
        ..stats
    };

    // Generate mock feedback
    let recent_feedback = generate_mock_feedback();

    Ok(ReputationSummary {
        stats,
        achievements,
        recent_feedback,
        fetch_status: ReputationFetchStatus::Success,
        error_message: None,
        last_fetched_at: Some(now_millis),
    })
}

/// Get public profile for sharing
#[tauri::command]
pub async fn get_public_profile(state: State<'_, AppState>) -> Result<PublicProfileSummary, String> {
    let now_millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    info!("Generating public profile");

    // Get reputation summary first
    let reputation = get_reputation_summary(state.clone()).await?;

    // Get worker ID from credentials
    let worker_id = state
        .credentials_service
        .get_worker_id()
        .unwrap_or_else(|| "worker_unknown".to_string());

    // Get GPU info
    let gpus = state.get_gpus().await;
    let gpu_model = gpus.first().map(|g| g.name.clone());

    // Generate display name from worker ID
    let short_id = if worker_id.len() > 8 { &worker_id[..8] } else { &worker_id };
    let display_name = Some(format!("Worker {}", short_id));

    // Filter to only unlocked achievements for public profile
    let unlocked_achievements: Vec<Achievement> = reputation
        .achievements
        .into_iter()
        .filter(|a| a.unlocked)
        .collect();

    Ok(PublicProfileSummary {
        worker_id,
        display_name,
        avatar_url: None,
        stats: reputation.stats,
        achievements: unlocked_achievements,
        recent_feedback: reputation.recent_feedback,
        gpu_model,
        specialization_models: vec!["FLUX.1-schnell".to_string(), "Stable Diffusion XL".to_string()],
        is_online: true,
        last_active_at: Some(now_millis),
    })
}

/// Get achievements list
#[tauri::command]
pub async fn get_achievements(state: State<'_, AppState>) -> Result<Vec<Achievement>, String> {
    let reputation = get_reputation_summary(state).await?;
    Ok(reputation.achievements)
}

/// Get recent feedback
#[tauri::command]
pub async fn get_recent_feedback(_state: State<'_, AppState>) -> Result<Vec<JobFeedback>, String> {
    Ok(generate_mock_feedback())
}

/// Generate shareable profile URL
#[tauri::command]
pub async fn get_profile_share_url(state: State<'_, AppState>) -> Result<String, String> {
    let worker_id = state
        .credentials_service
        .get_worker_id()
        .unwrap_or_else(|| "unknown".to_string());

    // Generate a shareable URL (in production, this would be a real URL)
    let share_url = format!("https://comqute.network/workers/{}", worker_id);

    info!("Generated profile share URL: {}", share_url);
    Ok(share_url)
}
