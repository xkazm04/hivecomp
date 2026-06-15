use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;
use tracing::{info, warn};

use crate::state::AppState;

/// Fallback "now" used when the system clock is before UNIX_EPOCH (e.g. a
/// cold boot before NTP sync, a dead CMOS battery, or VM clock drift).
///
/// 2024-01-01T00:00:00Z in milliseconds. Picked so the reputation UI renders
/// sensible dates even when the wall-clock is wildly wrong, and so
/// `member_since` arithmetic never underflows.
const FALLBACK_NOW_MILLIS: u64 = 1_704_067_200_000;

/// Cutoff for the `early_adopter` achievement. Workers whose `member_since`
/// timestamp precedes this date earned the badge by joining during beta.
///
/// 2026-07-01T00:00:00Z in milliseconds.
const BETA_PERIOD_END_MILLIS: u64 = 1_782_864_000_000;

/// Get current Unix time in milliseconds, with a sane fallback.
///
/// `SystemTime::now().duration_since(UNIX_EPOCH)` returns `Err` when the
/// clock is set to a date before 1970. The previous code used
/// `unwrap_or_default()`, which yielded `Duration::ZERO` → `now_millis = 0`,
/// and subsequent `now_millis - SIXTY_DAYS_MS` underflowed `u64`
/// (panic in debug, wrap to ~1.8e19 in release — 580M years in the future).
fn current_unix_millis() -> u64 {
    match std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) {
        Ok(d) => d.as_millis() as u64,
        Err(_) => {
            warn!(
                "System clock is before UNIX_EPOCH — falling back to {} ms. \
                 Check NTP / CMOS battery.",
                FALLBACK_NOW_MILLIS
            );
            FALLBACK_NOW_MILLIS
        }
    }
}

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
    /// Network rarity: percentage of active workers holding this achievement (0-100).
    /// None when rarity data hasn't been computed yet.
    #[serde(default)]
    pub rarity_percent: Option<f32>,
    /// True when fewer than 5% of workers hold this achievement.
    #[serde(default)]
    pub is_rare: bool,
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
    /// Achievement IDs pinned to the top of the public profile (ordered, max 5).
    /// Empty when auto-suggestion should pick rare unlocked badges instead.
    #[serde(default)]
    pub featured_achievement_ids: Vec<String>,
}

/// Maximum number of achievements a worker can pin to their profile.
pub const MAX_FEATURED_ACHIEVEMENTS: usize = 5;

/// Rarity threshold below which an achievement is considered "rare" (held by < 5% of workers).
pub const RARE_THRESHOLD_PERCENT: f32 = 5.0;

/// Assign a mock rarity percent to an achievement based on its tier.
///
/// In production these values would be aggregated from coordinator-side
/// unlock counts (see `worker_selector.achievement_rarity`). The tier-based
/// fallback keeps the UI usable when the coordinator hasn't yet supplied data.
fn rarity_for_tier(tier: &AchievementTier) -> f32 {
    match tier {
        AchievementTier::Bronze => 68.0,
        AchievementTier::Silver => 32.0,
        AchievementTier::Gold => 14.0,
        AchievementTier::Platinum => 4.5,
        AchievementTier::Diamond => 0.8,
    }
}

/// Annotate achievements with rarity metadata in-place.
fn annotate_rarity(achievements: &mut [Achievement]) {
    for a in achievements.iter_mut() {
        let pct = rarity_for_tier(&a.tier);
        a.rarity_percent = Some(pct);
        a.is_rare = pct < RARE_THRESHOLD_PERCENT;
    }
}

/// Auto-suggest featured achievement IDs when the worker hasn't pinned any.
///
/// Picks up to MAX_FEATURED_ACHIEVEMENTS unlocked badges sorted by rarity
/// (rarest first), so a newcomer with a single rare unlock still gets a
/// flattering hero row instead of an empty slot strip.
fn suggest_featured(achievements: &[Achievement]) -> Vec<String> {
    let mut unlocked: Vec<&Achievement> = achievements.iter().filter(|a| a.unlocked).collect();
    unlocked.sort_by(|a, b| {
        let ra = a.rarity_percent.unwrap_or(100.0);
        let rb = b.rarity_percent.unwrap_or(100.0);
        ra.partial_cmp(&rb).unwrap_or(std::cmp::Ordering::Equal)
    });
    unlocked
        .into_iter()
        .take(MAX_FEATURED_ACHIEVEMENTS)
        .map(|a| a.id.clone())
        .collect()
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
            rarity_percent: None,
            is_rare: false,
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
            rarity_percent: None,
            is_rare: false,
        });
    }

    // SLA reliability achievements (uptime-based, distinct icons/tiering from
    // the plain uptime ladder above).
    let sla_milestones: [(&str, &str, &str, f32, u32, AchievementTier, &str); 2] = [
        (
            "priority_access_earned",
            "Priority Provider",
            "Earn priority job access through reliability",
            95.0,
            250,
            AchievementTier::Gold,
            "star",
        ),
        (
            "sla_grade_a",
            "Elite Operator",
            "Achieve Grade A reliability (99%+ uptime)",
            99.0,
            400,
            AchievementTier::Platinum,
            "shield",
        ),
    ];

    for (id, name, desc, req, points, tier, icon) in sla_milestones {
        let current = stats.uptime_percent;
        let progress = (current / req * 100.0).min(100.0);
        let unlocked = current >= req;

        achievements.push(Achievement {
            id: id.to_string(),
            name: name.to_string(),
            description: desc.to_string(),
            category: AchievementCategory::Uptime,
            tier,
            icon: icon.to_string(),
            progress,
            unlocked,
            unlocked_at: if unlocked { Some(stats.member_since + 172800000) } else { None },
            requirement: req,
            current_value: current,
            points,
            rarity_percent: None,
            is_rare: false,
        });
    }

    // Speed achievements (lower avg completion time = better, so progress is
    // inverted: req/current with a floor at 0 when no jobs have run yet).
    let speed_milestones: [(&str, &str, &str, f32, u32, AchievementTier, &str); 3] = [
        ("speed_fast", "Quick Draw", "Average job time under 30 seconds", 30000.0, 50, AchievementTier::Bronze, "zap"),
        ("speed_blazing", "Speed Demon", "Average job time under 15 seconds", 15000.0, 100, AchievementTier::Silver, "zap"),
        ("speed_lightning", "Lightning Fast", "Average job time under 10 seconds", 10000.0, 200, AchievementTier::Gold, "bolt"),
    ];

    for (id, name, desc, req, points, tier, icon) in speed_milestones {
        let current = stats.avg_completion_time_ms as f32;
        let unlocked = current > 0.0 && current <= req;
        let progress = if current <= 0.0 {
            0.0
        } else {
            (req / current * 100.0).min(100.0)
        };

        achievements.push(Achievement {
            id: id.to_string(),
            name: name.to_string(),
            description: desc.to_string(),
            category: AchievementCategory::Speed,
            tier,
            icon: icon.to_string(),
            progress,
            unlocked,
            unlocked_at: if unlocked { Some(stats.member_since + 86400000) } else { None },
            requirement: req,
            current_value: current,
            points,
            rarity_percent: None,
            is_rare: false,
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
            rarity_percent: None,
            is_rare: false,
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
            rarity_percent: None,
            is_rare: false,
        });
    }

    // Streak achievements
    let streak_milestones = [
        ("streak_7", "Week Warrior", "Complete jobs 7 days in a row", 7, 50, AchievementTier::Bronze),
        ("streak_30", "Month Master", "Complete jobs 30 days in a row", 30, 150, AchievementTier::Silver),
        ("streak_100", "Centurion", "Complete jobs 100 days in a row", 100, 500, AchievementTier::Platinum),
        ("streak_365", "Year-Round Operator", "Stay online 365 days in a row", 365, 1000, AchievementTier::Diamond),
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
            rarity_percent: None,
            is_rare: false,
        });
    }

    // Early Adopter (special): unlocked iff the worker joined before the beta
    // cutoff. Treated as a binary 0/1 stat so the frontend's generic progress
    // bar renders sensibly without needing a special case.
    {
        let unlocked = stats.member_since > 0 && stats.member_since < BETA_PERIOD_END_MILLIS;
        let current_value = if unlocked { 1.0 } else { 0.0 };
        achievements.push(Achievement {
            id: "early_adopter".to_string(),
            name: "Early Adopter".to_string(),
            description: "Joined during beta period".to_string(),
            category: AchievementCategory::Special,
            tier: AchievementTier::Gold,
            icon: "rocket".to_string(),
            progress: current_value * 100.0,
            unlocked,
            unlocked_at: if unlocked { Some(stats.member_since) } else { None },
            requirement: 1.0,
            current_value,
            points: 200,
            rarity_percent: None,
            is_rare: false,
        });
    }

    achievements
}

/// Generate mock feedback
fn generate_mock_feedback() -> Vec<JobFeedback> {
    let now = current_unix_millis();

    vec![
        JobFeedback {
            id: "fb_1".to_string(),
            job_id: "job_abc123".to_string(),
            rating: 5,
            comment: Some("Fast and reliable! Great quality output.".to_string()),
            timestamp: now.saturating_sub(3600000),
            requester_name: Some("ImageGen Pro".to_string()),
            job_type: "txt2img".to_string(),
        },
        JobFeedback {
            id: "fb_2".to_string(),
            job_id: "job_def456".to_string(),
            rating: 5,
            comment: Some("Excellent uptime, will use again.".to_string()),
            timestamp: now.saturating_sub(7200000),
            requester_name: Some("AI Studio".to_string()),
            job_type: "txt2img".to_string(),
        },
        JobFeedback {
            id: "fb_3".to_string(),
            job_id: "job_ghi789".to_string(),
            rating: 4,
            comment: Some("Good quality, slightly slower than expected.".to_string()),
            timestamp: now.saturating_sub(14400000),
            requester_name: None,
            job_type: "img2img".to_string(),
        },
        JobFeedback {
            id: "fb_4".to_string(),
            job_id: "job_jkl012".to_string(),
            rating: 5,
            comment: None,
            timestamp: now.saturating_sub(28800000),
            requester_name: Some("Creative Labs".to_string()),
            job_type: "txt2img".to_string(),
        },
        JobFeedback {
            id: "fb_5".to_string(),
            job_id: "job_mno345".to_string(),
            rating: 5,
            comment: Some("Perfect results, very impressed!".to_string()),
            timestamp: now.saturating_sub(43200000),
            requester_name: Some("DesignFlow".to_string()),
            job_type: "txt2img".to_string(),
        },
    ]
}

/// Get reputation summary
#[tauri::command]
pub async fn get_reputation_summary(state: State<'_, AppState>) -> Result<ReputationSummary, String> {
    let now_millis = current_unix_millis();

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

    // Member since (mock: 60 days ago). `saturating_sub` so a clock-skew
    // fallback or otherwise small `now_millis` cannot underflow.
    let member_since = now_millis.saturating_sub(60 * 24 * 60 * 60 * 1000);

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

    // Generate achievements based on stats, then annotate with network rarity
    let mut achievements = generate_achievements(&stats);
    annotate_rarity(&mut achievements);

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
    let now_millis = current_unix_millis();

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

    // Resolve featured achievement IDs: prefer the user's pinned selections
    // (filtered to unlocked badges only), fall back to rarity-based auto-suggest
    // so newcomers still surface their rarest unlock first.
    let saved_pins = state.config.read().await.featured_achievement_ids.clone();
    let unlocked_ids: std::collections::HashSet<&str> =
        unlocked_achievements.iter().map(|a| a.id.as_str()).collect();
    let filtered_pins: Vec<String> = saved_pins
        .into_iter()
        .filter(|id| unlocked_ids.contains(id.as_str()))
        .take(MAX_FEATURED_ACHIEVEMENTS)
        .collect();
    let featured_achievement_ids = if filtered_pins.is_empty() {
        suggest_featured(&unlocked_achievements)
    } else {
        filtered_pins
    };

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
        featured_achievement_ids,
    })
}

/// Persist the worker's pinned achievement IDs. Order is preserved.
///
/// Silently truncates to MAX_FEATURED_ACHIEVEMENTS and dedupes; passing an empty
/// vec clears pins and re-enables rarity-based auto-suggest on the next
/// `get_public_profile` call.
#[tauri::command]
pub async fn set_featured_achievements(
    state: State<'_, AppState>,
    ids: Vec<String>,
) -> Result<Vec<String>, String> {
    let mut seen = std::collections::HashSet::new();
    let normalized: Vec<String> = ids
        .into_iter()
        .filter(|id| !id.is_empty() && seen.insert(id.clone()))
        .take(MAX_FEATURED_ACHIEVEMENTS)
        .collect();

    {
        let mut config = state.config.write().await;
        config.featured_achievement_ids = normalized.clone();
    }

    // Persist to disk so pins survive restarts.
    let snapshot = state.config.read().await.clone();
    if let Err(e) = state.config_service.save_config(snapshot) {
        warn!("Failed to persist featured achievements: {:?}", e);
    }

    info!("Saved {} featured achievements", normalized.len());
    Ok(normalized)
}

/// Get the worker's current pinned achievement IDs (without resolving rarity).
#[tauri::command]
pub async fn get_featured_achievements(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    Ok(state.config.read().await.featured_achievement_ids.clone())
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
