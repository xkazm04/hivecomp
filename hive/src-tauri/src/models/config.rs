use serde::{Deserialize, Serialize};
use specta::Type;

use super::{WorkerConstraints, WorkerMode, WorkerSchedule};

/// User configuration
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct UserConfig {
    /// Selected GPU ID
    pub selected_gpu_id: Option<String>,
    /// Worker mode
    pub worker_mode: WorkerMode,
    /// Worker schedule
    pub schedule: WorkerSchedule,
    /// Resource constraints
    pub constraints: WorkerConstraints,
    /// Notification settings
    pub notifications: NotificationSettings,
    /// Whether onboarding is complete
    pub onboarding_complete: bool,
    /// First run timestamp (Unix ms)
    pub first_run_at: Option<i64>,
    /// User ID (assigned by network)
    pub user_id: Option<String>,
    /// Coordinator server URL (REST API)
    #[serde(default)]
    pub coordinator_url: Option<String>,
    /// Dispatcher server URL (WebSocket)
    #[serde(default)]
    pub dispatcher_url: Option<String>,
    /// Achievement IDs the worker has pinned to the top of their public profile.
    /// Empty means rarity-based auto-suggest fills the slots instead.
    #[serde(default)]
    pub featured_achievement_ids: Vec<String>,
}

impl Default for UserConfig {
    fn default() -> Self {
        Self {
            selected_gpu_id: None,
            worker_mode: WorkerMode::default(),
            schedule: WorkerSchedule::default(),
            constraints: WorkerConstraints::default(),
            notifications: NotificationSettings::default(),
            onboarding_complete: false,
            first_run_at: None,
            user_id: None,
            coordinator_url: Some("http://localhost:8000".to_string()),
            dispatcher_url: Some("http://localhost:8001".to_string()),
            featured_achievement_ids: Vec::new(),
        }
    }
}

/// Notification settings
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct NotificationSettings {
    /// Show notifications for completed jobs
    pub on_job_complete: bool,
    /// Show notifications for earnings milestones
    pub on_earnings_milestone: bool,
    /// Show notifications for errors
    pub on_error: bool,
    /// Show notifications for worker state changes
    pub on_state_change: bool,
    /// Play sounds for notifications
    pub sound_enabled: bool,
}

impl Default for NotificationSettings {
    fn default() -> Self {
        Self {
            on_job_complete: false,
            on_earnings_milestone: true,
            on_error: true,
            on_state_change: false,
            sound_enabled: true,
        }
    }
}

/// Onboarding state
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct OnboardingState {
    /// Current step
    pub current_step: OnboardingStep,
    /// Detected GPU (if any)
    pub detected_gpu: Option<String>,
    /// Benchmark completed
    pub benchmark_complete: bool,
    /// Selected worker mode
    pub selected_mode: Option<WorkerMode>,
    /// Model downloaded
    pub model_downloaded: bool,
}

impl Default for OnboardingState {
    fn default() -> Self {
        Self {
            current_step: OnboardingStep::Welcome,
            detected_gpu: None,
            benchmark_complete: false,
            selected_mode: None,
            model_downloaded: false,
        }
    }
}

/// Onboarding step
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "kebab-case")]
pub enum OnboardingStep {
    Welcome,
    GpuDetection,
    Benchmark,
    BenchmarkResults,
    ChooseMode,
    DownloadModel,
    Complete,
}

impl Default for OnboardingStep {
    fn default() -> Self {
        OnboardingStep::Welcome
    }
}
