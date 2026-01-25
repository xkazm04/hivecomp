use serde::{Deserialize, Serialize};
use specta::Type;

/// Earnings summary
#[derive(Debug, Clone, Serialize, Deserialize, Default, Type)]
pub struct EarningsSummary {
    /// Earnings today in cents
    pub today_cents: u32,
    /// Earnings this week in cents
    pub this_week_cents: u32,
    /// Earnings this month in cents
    pub this_month_cents: u32,
    /// All-time earnings in cents
    pub all_time_cents: u32,
    /// Pending payout in cents
    pub pending_payout_cents: u32,
}

/// Daily earnings record
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DailyEarnings {
    /// Date string (YYYY-MM-DD)
    pub date: String,
    /// Earnings in cents
    pub cents: u32,
    /// Number of jobs completed
    pub jobs_completed: u32,
    /// Active time in seconds
    pub active_seconds: u32,
}

/// Job statistics
#[derive(Debug, Clone, Serialize, Deserialize, Default, Type)]
pub struct JobStats {
    /// Total jobs completed
    pub total_completed: u32,
    /// Jobs completed today
    pub today_completed: u32,
    /// Total jobs failed
    pub total_failed: u32,
    /// Average job time in milliseconds
    pub average_time_ms: u32,
    /// Total images generated
    pub total_images: u32,
    /// Images generated today
    pub today_images: u32,
}

/// Activity log entry
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ActivityEntry {
    /// Unique ID
    pub id: String,
    /// Activity type
    pub activity_type: ActivityType,
    /// Timestamp (Unix ms)
    pub timestamp: i64,
    /// Activity-specific data
    pub data: ActivityData,
}

/// Activity types
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ActivityType {
    JobCompleted,
    JobFailed,
    EarningsReceived,
    WorkerPaused,
    WorkerResumed,
    GamingModeEnabled,
    GamingModeDisabled,
    ModelDownloaded,
    Error,
}

/// Activity-specific data
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(untagged)]
pub enum ActivityData {
    JobCompleted {
        job_id: String,
        resolution: String,
        steps: u32,
        time_ms: u32,
    },
    JobFailed {
        job_id: String,
        error: String,
    },
    EarningsReceived {
        amount_cents: u32,
    },
    WorkerStateChange {
        from: String,
        to: String,
    },
    GamingMode {
        duration_minutes: Option<u32>,
    },
    ModelDownloaded {
        model_id: String,
        model_name: String,
    },
    Error {
        message: String,
    },
    Empty {},
}

impl Default for ActivityData {
    fn default() -> Self {
        ActivityData::Empty {}
    }
}

/// Generation statistics for analytics
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct GenerationStats {
    /// Resolution distribution (resolution -> count)
    pub by_resolution: Vec<(String, u32)>,
    /// Model usage distribution (model_id -> count)
    pub by_model: Vec<(String, u32)>,
    /// Hourly distribution (hour 0-23 -> count)
    pub by_hour: Vec<u32>,
}
