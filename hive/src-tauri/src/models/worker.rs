use serde::{Deserialize, Serialize};
use specta::Type;

use super::ConstraintViolationStatus;

// =============================================================================
// TYPESTATE PATTERN FOR WORKER STATE
// =============================================================================
//
// This module implements a typestate pattern for worker state management.
// The key insight is that different states carry different data:
// - Idle: No job, no special mode
// - Working: Has a job
// - Paused: Manual pause flag
// - Gaming: Expiration timestamp + optional pending pause
// - ConstraintViolation: Violation details + underlying state flags
// - Disabled: No additional data
// - Error: Error message
//
// The typestate pattern makes invalid states unrepresentable at compile time.
// For serialization to the frontend, we convert to `WorkerStateSnapshot` which
// is a discriminated union that TypeScript can narrow automatically.
// =============================================================================

/// Current job being processed - immutable data for the Working state
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct CurrentJob {
    /// Job ID
    pub id: String,
    /// Current step in the generation
    pub step: u32,
    /// Total steps for this generation
    pub total_steps: u32,
    /// Job type/description
    pub job_type: String,
    /// Start timestamp (Unix ms)
    pub started_at: i64,
}

/// Gaming mode data - required when in Gaming state
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct GamingModeData {
    /// When gaming mode expires (Unix ms) - always present
    pub expires_at: i64,
    /// Whether user has requested pause during gaming
    /// When gaming expires, will transition to Paused if true, Idle if false
    pub pending_pause: bool,
}

/// Constraint violation data
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ConstraintViolationData {
    /// The violation status details
    pub violation: ConstraintViolationStatus,
    /// Whether user pause was requested before/during violation
    pub pending_pause: bool,
    /// Whether gaming mode was active before/during violation
    pub pending_gaming: Option<GamingModeData>,
}

/// Error state data
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ErrorData {
    /// Error message
    pub message: String,
    /// Whether we should return to paused when error is cleared
    pub pending_pause: bool,
}

// =============================================================================
// TYPESTATE TYPES - Make invalid states unrepresentable
// =============================================================================

/// Worker in Idle state - ready to accept jobs
#[derive(Debug, Clone)]
pub struct WorkerIdle {
    /// Daily statistics
    pub images_generated_today: u32,
    pub active_time_today_seconds: u32,
}

/// Worker in Working state - processing a job
#[derive(Debug, Clone)]
pub struct WorkerWorking {
    /// The current job - always present in Working state
    pub job: CurrentJob,
    /// Whether pause was requested during job
    pub pending_pause: bool,
    /// Whether gaming mode was requested during job
    pub pending_gaming: Option<GamingModeData>,
    /// Daily statistics
    pub images_generated_today: u32,
    pub active_time_today_seconds: u32,
}

/// Worker in Paused state - manually paused by user
#[derive(Debug, Clone)]
pub struct WorkerPaused {
    /// Daily statistics
    pub images_generated_today: u32,
    pub active_time_today_seconds: u32,
}

/// Worker in Gaming state - time-limited pause
#[derive(Debug, Clone)]
pub struct WorkerGaming {
    /// Gaming mode data - always present in Gaming state
    pub gaming: GamingModeData,
    /// Daily statistics
    pub images_generated_today: u32,
    pub active_time_today_seconds: u32,
}

/// Worker in ConstraintViolation state - paused due to hardware limits
#[derive(Debug, Clone)]
pub struct WorkerConstraintViolation {
    /// Constraint violation data
    pub violation_data: ConstraintViolationData,
    /// Daily statistics
    pub images_generated_today: u32,
    pub active_time_today_seconds: u32,
}

/// Worker in Disabled state - not running
#[derive(Debug, Clone)]
pub struct WorkerDisabled {
    /// Daily statistics (preserved across disable/enable)
    pub images_generated_today: u32,
    pub active_time_today_seconds: u32,
}

/// Worker in Error state - needs recovery
#[derive(Debug, Clone)]
pub struct WorkerError {
    /// Error data
    pub error: ErrorData,
    /// Daily statistics
    pub images_generated_today: u32,
    pub active_time_today_seconds: u32,
}

// =============================================================================
// THE UNIFIED TYPESTATE ENUM
// =============================================================================

/// Worker typestate - represents all possible worker states with their associated data.
///
/// This enum makes invalid states unrepresentable:
/// - Working state ALWAYS has a job
/// - Gaming state ALWAYS has expiration timestamp
/// - ConstraintViolation ALWAYS has violation details
/// - Error state ALWAYS has an error message
///
/// State transitions are implemented as methods that consume the current state
/// and produce a new state, making invalid transitions a compile error.
#[derive(Debug, Clone)]
pub enum WorkerTypestate {
    Idle(WorkerIdle),
    Working(WorkerWorking),
    Paused(WorkerPaused),
    Gaming(WorkerGaming),
    ConstraintViolation(WorkerConstraintViolation),
    Disabled(WorkerDisabled),
    Error(WorkerError),
}

// =============================================================================
// STATE TRANSITIONS - Compile-time enforced valid transitions
// =============================================================================

impl WorkerIdle {
    /// Transition from Idle to Working when a job is assigned
    pub fn start_job(self, job: CurrentJob) -> WorkerWorking {
        WorkerWorking {
            job,
            pending_pause: false,
            pending_gaming: None,
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition from Idle to Paused when user requests pause
    pub fn pause(self) -> WorkerPaused {
        WorkerPaused {
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition from Idle to Gaming when gaming mode is enabled
    pub fn enable_gaming(self, expires_at: i64) -> WorkerGaming {
        WorkerGaming {
            gaming: GamingModeData {
                expires_at,
                pending_pause: false,
            },
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition from Idle to Disabled
    pub fn disable(self) -> WorkerDisabled {
        WorkerDisabled {
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition from Idle to ConstraintViolation
    pub fn constraint_violation(self, violation: ConstraintViolationStatus) -> WorkerConstraintViolation {
        WorkerConstraintViolation {
            violation_data: ConstraintViolationData {
                violation,
                pending_pause: false,
                pending_gaming: None,
            },
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition from Idle to Error
    pub fn error(self, message: String) -> WorkerError {
        WorkerError {
            error: ErrorData {
                message,
                pending_pause: false,
            },
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }
}

impl WorkerWorking {
    /// Update job progress
    pub fn update_progress(&mut self, step: u32, total_steps: u32) {
        self.job.step = step;
        self.job.total_steps = total_steps;
    }

    /// Request pause during job - will pause when job completes
    pub fn request_pause(&mut self) {
        self.pending_pause = true;
    }

    /// Cancel pending pause request
    pub fn cancel_pause_request(&mut self) {
        self.pending_pause = false;
    }

    /// Request gaming mode during job - will activate when job completes
    pub fn request_gaming(&mut self, expires_at: i64) {
        self.pending_gaming = Some(GamingModeData {
            expires_at,
            pending_pause: self.pending_pause,
        });
    }

    /// Complete job and transition to appropriate state
    pub fn complete_job(self) -> WorkerTypestate {
        let stats = (self.images_generated_today, self.active_time_today_seconds);

        if let Some(gaming) = self.pending_gaming {
            WorkerTypestate::Gaming(WorkerGaming {
                gaming,
                images_generated_today: stats.0,
                active_time_today_seconds: stats.1,
            })
        } else if self.pending_pause {
            WorkerTypestate::Paused(WorkerPaused {
                images_generated_today: stats.0,
                active_time_today_seconds: stats.1,
            })
        } else {
            WorkerTypestate::Idle(WorkerIdle {
                images_generated_today: stats.0,
                active_time_today_seconds: stats.1,
            })
        }
    }

    /// Transition to Error state
    pub fn error(self, message: String) -> WorkerError {
        WorkerError {
            error: ErrorData {
                message,
                pending_pause: self.pending_pause,
            },
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition to ConstraintViolation state
    pub fn constraint_violation(self, violation: ConstraintViolationStatus) -> WorkerConstraintViolation {
        WorkerConstraintViolation {
            violation_data: ConstraintViolationData {
                violation,
                pending_pause: self.pending_pause,
                pending_gaming: self.pending_gaming,
            },
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }
}

impl WorkerPaused {
    /// Resume from pause to Idle
    pub fn resume(self) -> WorkerIdle {
        WorkerIdle {
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Enable gaming mode while paused
    pub fn enable_gaming(self, expires_at: i64) -> WorkerGaming {
        WorkerGaming {
            gaming: GamingModeData {
                expires_at,
                pending_pause: true, // Remember we were paused
            },
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition to Disabled
    pub fn disable(self) -> WorkerDisabled {
        WorkerDisabled {
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition to ConstraintViolation
    pub fn constraint_violation(self, violation: ConstraintViolationStatus) -> WorkerConstraintViolation {
        WorkerConstraintViolation {
            violation_data: ConstraintViolationData {
                violation,
                pending_pause: true,
                pending_gaming: None,
            },
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition to Error
    pub fn error(self, message: String) -> WorkerError {
        WorkerError {
            error: ErrorData {
                message,
                pending_pause: true,
            },
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }
}

impl WorkerGaming {
    /// Request pause during gaming - will pause when gaming expires
    pub fn request_pause(&mut self) {
        self.gaming.pending_pause = true;
    }

    /// Cancel pause request during gaming
    pub fn cancel_pause_request(&mut self) {
        self.gaming.pending_pause = false;
    }

    /// Disable gaming mode manually
    pub fn disable_gaming(self) -> WorkerTypestate {
        if self.gaming.pending_pause {
            WorkerTypestate::Paused(WorkerPaused {
                images_generated_today: self.images_generated_today,
                active_time_today_seconds: self.active_time_today_seconds,
            })
        } else {
            WorkerTypestate::Idle(WorkerIdle {
                images_generated_today: self.images_generated_today,
                active_time_today_seconds: self.active_time_today_seconds,
            })
        }
    }

    /// Check if gaming mode has expired
    pub fn is_expired(&self) -> bool {
        chrono::Utc::now().timestamp_millis() > self.gaming.expires_at
    }

    /// Handle gaming mode expiration
    pub fn expire(self) -> WorkerTypestate {
        self.disable_gaming()
    }

    /// Transition to Disabled
    pub fn disable(self) -> WorkerDisabled {
        WorkerDisabled {
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition to ConstraintViolation
    pub fn constraint_violation(self, violation: ConstraintViolationStatus) -> WorkerConstraintViolation {
        WorkerConstraintViolation {
            violation_data: ConstraintViolationData {
                violation,
                pending_pause: self.gaming.pending_pause,
                pending_gaming: Some(self.gaming),
            },
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition to Error
    pub fn error(self, message: String) -> WorkerError {
        WorkerError {
            error: ErrorData {
                message,
                pending_pause: self.gaming.pending_pause,
            },
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }
}

impl WorkerConstraintViolation {
    /// Request pause during violation
    pub fn request_pause(&mut self) {
        self.violation_data.pending_pause = true;
    }

    /// Cancel pause request
    pub fn cancel_pause_request(&mut self) {
        self.violation_data.pending_pause = false;
    }

    /// Clear violation and transition to appropriate state
    pub fn clear_violation(self) -> WorkerTypestate {
        let stats = (self.images_generated_today, self.active_time_today_seconds);

        if let Some(gaming) = self.violation_data.pending_gaming {
            // Check if gaming mode has expired while we were in violation
            if chrono::Utc::now().timestamp_millis() > gaming.expires_at {
                if gaming.pending_pause || self.violation_data.pending_pause {
                    WorkerTypestate::Paused(WorkerPaused {
                        images_generated_today: stats.0,
                        active_time_today_seconds: stats.1,
                    })
                } else {
                    WorkerTypestate::Idle(WorkerIdle {
                        images_generated_today: stats.0,
                        active_time_today_seconds: stats.1,
                    })
                }
            } else {
                WorkerTypestate::Gaming(WorkerGaming {
                    gaming: GamingModeData {
                        expires_at: gaming.expires_at,
                        pending_pause: gaming.pending_pause || self.violation_data.pending_pause,
                    },
                    images_generated_today: stats.0,
                    active_time_today_seconds: stats.1,
                })
            }
        } else if self.violation_data.pending_pause {
            WorkerTypestate::Paused(WorkerPaused {
                images_generated_today: stats.0,
                active_time_today_seconds: stats.1,
            })
        } else {
            WorkerTypestate::Idle(WorkerIdle {
                images_generated_today: stats.0,
                active_time_today_seconds: stats.1,
            })
        }
    }

    /// Transition to Disabled
    pub fn disable(self) -> WorkerDisabled {
        WorkerDisabled {
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition to Error
    pub fn error(self, message: String) -> WorkerError {
        WorkerError {
            error: ErrorData {
                message,
                pending_pause: self.violation_data.pending_pause,
            },
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }
}

impl WorkerDisabled {
    /// Enable worker - transition to Idle
    pub fn enable(self) -> WorkerIdle {
        WorkerIdle {
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }

    /// Transition to Error
    pub fn error(self, message: String) -> WorkerError {
        WorkerError {
            error: ErrorData {
                message,
                pending_pause: false,
            },
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }
}

impl WorkerError {
    /// Clear error and transition to Idle or Paused
    pub fn clear_error(self) -> WorkerTypestate {
        if self.error.pending_pause {
            WorkerTypestate::Paused(WorkerPaused {
                images_generated_today: self.images_generated_today,
                active_time_today_seconds: self.active_time_today_seconds,
            })
        } else {
            WorkerTypestate::Idle(WorkerIdle {
                images_generated_today: self.images_generated_today,
                active_time_today_seconds: self.active_time_today_seconds,
            })
        }
    }

    /// Transition to Disabled
    pub fn disable(self) -> WorkerDisabled {
        WorkerDisabled {
            images_generated_today: self.images_generated_today,
            active_time_today_seconds: self.active_time_today_seconds,
        }
    }
}

// =============================================================================
// TYPESTATE METHODS - Operations on the unified enum
// =============================================================================

impl WorkerTypestate {
    /// Create a new worker in Idle state
    pub fn new() -> Self {
        WorkerTypestate::Idle(WorkerIdle {
            images_generated_today: 0,
            active_time_today_seconds: 0,
        })
    }

    /// Create a new worker in Disabled state
    pub fn new_disabled() -> Self {
        WorkerTypestate::Disabled(WorkerDisabled {
            images_generated_today: 0,
            active_time_today_seconds: 0,
        })
    }

    /// Get images generated today
    pub fn images_generated_today(&self) -> u32 {
        match self {
            WorkerTypestate::Idle(s) => s.images_generated_today,
            WorkerTypestate::Working(s) => s.images_generated_today,
            WorkerTypestate::Paused(s) => s.images_generated_today,
            WorkerTypestate::Gaming(s) => s.images_generated_today,
            WorkerTypestate::ConstraintViolation(s) => s.images_generated_today,
            WorkerTypestate::Disabled(s) => s.images_generated_today,
            WorkerTypestate::Error(s) => s.images_generated_today,
        }
    }

    /// Get active time today in seconds
    pub fn active_time_today_seconds(&self) -> u32 {
        match self {
            WorkerTypestate::Idle(s) => s.active_time_today_seconds,
            WorkerTypestate::Working(s) => s.active_time_today_seconds,
            WorkerTypestate::Paused(s) => s.active_time_today_seconds,
            WorkerTypestate::Gaming(s) => s.active_time_today_seconds,
            WorkerTypestate::ConstraintViolation(s) => s.active_time_today_seconds,
            WorkerTypestate::Disabled(s) => s.active_time_today_seconds,
            WorkerTypestate::Error(s) => s.active_time_today_seconds,
        }
    }

    /// Increment images generated today
    pub fn increment_images(&mut self, count: u32) {
        match self {
            WorkerTypestate::Idle(s) => s.images_generated_today += count,
            WorkerTypestate::Working(s) => s.images_generated_today += count,
            WorkerTypestate::Paused(s) => s.images_generated_today += count,
            WorkerTypestate::Gaming(s) => s.images_generated_today += count,
            WorkerTypestate::ConstraintViolation(s) => s.images_generated_today += count,
            WorkerTypestate::Disabled(s) => s.images_generated_today += count,
            WorkerTypestate::Error(s) => s.images_generated_today += count,
        }
    }

    /// Increment active time today
    pub fn increment_active_time(&mut self, seconds: u32) {
        match self {
            WorkerTypestate::Idle(s) => s.active_time_today_seconds += seconds,
            WorkerTypestate::Working(s) => s.active_time_today_seconds += seconds,
            WorkerTypestate::Paused(s) => s.active_time_today_seconds += seconds,
            WorkerTypestate::Gaming(s) => s.active_time_today_seconds += seconds,
            WorkerTypestate::ConstraintViolation(s) => s.active_time_today_seconds += seconds,
            WorkerTypestate::Disabled(s) => s.active_time_today_seconds += seconds,
            WorkerTypestate::Error(s) => s.active_time_today_seconds += seconds,
        }
    }

    /// Reset daily stats
    pub fn reset_daily_stats(&mut self) {
        match self {
            WorkerTypestate::Idle(s) => {
                s.images_generated_today = 0;
                s.active_time_today_seconds = 0;
            }
            WorkerTypestate::Working(s) => {
                s.images_generated_today = 0;
                s.active_time_today_seconds = 0;
            }
            WorkerTypestate::Paused(s) => {
                s.images_generated_today = 0;
                s.active_time_today_seconds = 0;
            }
            WorkerTypestate::Gaming(s) => {
                s.images_generated_today = 0;
                s.active_time_today_seconds = 0;
            }
            WorkerTypestate::ConstraintViolation(s) => {
                s.images_generated_today = 0;
                s.active_time_today_seconds = 0;
            }
            WorkerTypestate::Disabled(s) => {
                s.images_generated_today = 0;
                s.active_time_today_seconds = 0;
            }
            WorkerTypestate::Error(s) => {
                s.images_generated_today = 0;
                s.active_time_today_seconds = 0;
            }
        }
    }

    /// Check if worker can accept new jobs
    pub fn can_accept_jobs(&self) -> bool {
        matches!(self, WorkerTypestate::Idle(_))
    }

    /// Check if worker is in any paused state
    pub fn is_effectively_paused(&self) -> bool {
        matches!(
            self,
            WorkerTypestate::Paused(_) | WorkerTypestate::Gaming(_) | WorkerTypestate::ConstraintViolation(_)
        )
    }

    /// Get the current job if working
    pub fn current_job(&self) -> Option<&CurrentJob> {
        match self {
            WorkerTypestate::Working(s) => Some(&s.job),
            _ => None,
        }
    }

    /// Check if gaming mode is active
    pub fn is_gaming_mode(&self) -> bool {
        matches!(self, WorkerTypestate::Gaming(_))
    }

    /// Get gaming mode expiration if active
    pub fn gaming_mode_expires_at(&self) -> Option<i64> {
        match self {
            WorkerTypestate::Gaming(s) => Some(s.gaming.expires_at),
            WorkerTypestate::Working(s) => s.pending_gaming.as_ref().map(|g| g.expires_at),
            WorkerTypestate::ConstraintViolation(s) => {
                s.violation_data.pending_gaming.as_ref().map(|g| g.expires_at)
            }
            _ => None,
        }
    }

    /// Check if paused (manual pause, not gaming or constraint)
    pub fn is_paused(&self) -> bool {
        match self {
            WorkerTypestate::Paused(_) => true,
            WorkerTypestate::Gaming(s) => s.gaming.pending_pause,
            WorkerTypestate::Working(s) => s.pending_pause,
            WorkerTypestate::ConstraintViolation(s) => s.violation_data.pending_pause,
            WorkerTypestate::Error(s) => s.error.pending_pause,
            _ => false,
        }
    }

    /// Get error message if in error state
    pub fn last_error(&self) -> Option<&str> {
        match self {
            WorkerTypestate::Error(s) => Some(&s.error.message),
            _ => None,
        }
    }

    /// Get constraint violation if in that state
    pub fn constraint_violation(&self) -> Option<&ConstraintViolationStatus> {
        match self {
            WorkerTypestate::ConstraintViolation(s) => Some(&s.violation_data.violation),
            _ => None,
        }
    }
}

impl Default for WorkerTypestate {
    fn default() -> Self {
        Self::new()
    }
}

// =============================================================================
// LEGACY COMPATIBILITY - WorkerStatus enum and WorkerState struct
// =============================================================================
// These types are kept for backward compatibility with existing code.
// The WorkerState struct is now derived from WorkerTypestate for serialization.

/// Worker status represents the primary operational state of the worker.
/// This is a simplified enum for serialization - the actual state machine
/// logic is in WorkerTypestate.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum WorkerStatus {
    /// Idle, waiting for work. Worker is available to accept jobs.
    Idle,
    /// Actively processing a job. Worker will not accept new jobs until current job completes.
    Working,
    /// Paused by user via manual pause action. Worker will not accept jobs.
    Paused,
    /// Paused for gaming mode (time-limited pause). Worker will not accept jobs.
    Gaming,
    /// Paused due to constraint violation (temperature/utilization exceeded).
    ConstraintViolation,
    /// Disabled (worker not running). Worker must be explicitly started.
    Disabled,
    /// Error state. Worker encountered an error and needs recovery.
    Error,
}

impl Default for WorkerStatus {
    fn default() -> Self {
        WorkerStatus::Idle
    }
}

impl std::fmt::Display for WorkerStatus {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            WorkerStatus::Idle => write!(f, "Idle"),
            WorkerStatus::Working => write!(f, "Working"),
            WorkerStatus::Paused => write!(f, "Paused"),
            WorkerStatus::Gaming => write!(f, "Gaming"),
            WorkerStatus::ConstraintViolation => write!(f, "Constraint Violation"),
            WorkerStatus::Disabled => write!(f, "Disabled"),
            WorkerStatus::Error => write!(f, "Error"),
        }
    }
}

impl From<&WorkerTypestate> for WorkerStatus {
    fn from(state: &WorkerTypestate) -> Self {
        match state {
            WorkerTypestate::Idle(_) => WorkerStatus::Idle,
            WorkerTypestate::Working(_) => WorkerStatus::Working,
            WorkerTypestate::Paused(_) => WorkerStatus::Paused,
            WorkerTypestate::Gaming(_) => WorkerStatus::Gaming,
            WorkerTypestate::ConstraintViolation(_) => WorkerStatus::ConstraintViolation,
            WorkerTypestate::Disabled(_) => WorkerStatus::Disabled,
            WorkerTypestate::Error(_) => WorkerStatus::Error,
        }
    }
}

/// Legacy WorkerState struct for serialization to frontend.
/// This is derived from WorkerTypestate and is what gets sent over the wire.
/// The invariants that were previously documented and validated at runtime
/// are now enforced at compile time by WorkerTypestate.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct WorkerState {
    /// Current operational status
    pub status: WorkerStatus,
    /// Current job being processed (if any)
    pub current_job: Option<CurrentJob>,
    /// Whether user has requested manual pause
    pub is_paused: bool,
    /// Whether gaming mode is currently active
    pub is_gaming_mode: bool,
    /// Gaming mode expiration timestamp (Unix ms)
    pub gaming_mode_expires_at: Option<i64>,
    /// Number of images generated today
    pub images_generated_today: u32,
    /// Active time today in seconds
    pub active_time_today_seconds: u32,
    /// Last error message (if any)
    pub last_error: Option<String>,
    /// Current constraint violation status (if any)
    pub constraint_violation: Option<ConstraintViolationStatus>,
}

impl Default for WorkerState {
    fn default() -> Self {
        Self {
            status: WorkerStatus::Idle,
            current_job: None,
            is_paused: false,
            is_gaming_mode: false,
            gaming_mode_expires_at: None,
            images_generated_today: 0,
            active_time_today_seconds: 0,
            last_error: None,
            constraint_violation: None,
        }
    }
}

/// Convert from WorkerTypestate to WorkerState for serialization.
/// This ensures the frontend always receives a consistent, valid state.
impl From<&WorkerTypestate> for WorkerState {
    fn from(state: &WorkerTypestate) -> Self {
        match state {
            WorkerTypestate::Idle(s) => WorkerState {
                status: WorkerStatus::Idle,
                current_job: None,
                is_paused: false,
                is_gaming_mode: false,
                gaming_mode_expires_at: None,
                images_generated_today: s.images_generated_today,
                active_time_today_seconds: s.active_time_today_seconds,
                last_error: None,
                constraint_violation: None,
            },
            WorkerTypestate::Working(s) => WorkerState {
                status: WorkerStatus::Working,
                current_job: Some(s.job.clone()),
                is_paused: s.pending_pause,
                is_gaming_mode: s.pending_gaming.is_some(),
                gaming_mode_expires_at: s.pending_gaming.as_ref().map(|g| g.expires_at),
                images_generated_today: s.images_generated_today,
                active_time_today_seconds: s.active_time_today_seconds,
                last_error: None,
                constraint_violation: None,
            },
            WorkerTypestate::Paused(s) => WorkerState {
                status: WorkerStatus::Paused,
                current_job: None,
                is_paused: true,
                is_gaming_mode: false,
                gaming_mode_expires_at: None,
                images_generated_today: s.images_generated_today,
                active_time_today_seconds: s.active_time_today_seconds,
                last_error: None,
                constraint_violation: None,
            },
            WorkerTypestate::Gaming(s) => WorkerState {
                status: WorkerStatus::Gaming,
                current_job: None,
                is_paused: s.gaming.pending_pause,
                is_gaming_mode: true,
                gaming_mode_expires_at: Some(s.gaming.expires_at),
                images_generated_today: s.images_generated_today,
                active_time_today_seconds: s.active_time_today_seconds,
                last_error: None,
                constraint_violation: None,
            },
            WorkerTypestate::ConstraintViolation(s) => WorkerState {
                status: WorkerStatus::ConstraintViolation,
                current_job: None,
                is_paused: s.violation_data.pending_pause,
                is_gaming_mode: s.violation_data.pending_gaming.is_some(),
                gaming_mode_expires_at: s.violation_data.pending_gaming.as_ref().map(|g| g.expires_at),
                images_generated_today: s.images_generated_today,
                active_time_today_seconds: s.active_time_today_seconds,
                last_error: None,
                constraint_violation: Some(s.violation_data.violation.clone()),
            },
            WorkerTypestate::Disabled(s) => WorkerState {
                status: WorkerStatus::Disabled,
                current_job: None,
                is_paused: false,
                is_gaming_mode: false,
                gaming_mode_expires_at: None,
                images_generated_today: s.images_generated_today,
                active_time_today_seconds: s.active_time_today_seconds,
                last_error: None,
                constraint_violation: None,
            },
            WorkerTypestate::Error(s) => WorkerState {
                status: WorkerStatus::Error,
                current_job: None,
                is_paused: s.error.pending_pause,
                is_gaming_mode: false,
                gaming_mode_expires_at: None,
                images_generated_today: s.images_generated_today,
                active_time_today_seconds: s.active_time_today_seconds,
                last_error: Some(s.error.message.clone()),
                constraint_violation: None,
            },
        }
    }
}

/// Convert from WorkerState to WorkerTypestate.
/// This allows parsing deserialized state back into the typestate pattern.
/// Note: This conversion may need to fix invalid states.
impl From<WorkerState> for WorkerTypestate {
    fn from(state: WorkerState) -> Self {
        match state.status {
            WorkerStatus::Idle => {
                if state.is_paused {
                    // Invalid: idle with pause flag should be paused
                    WorkerTypestate::Paused(WorkerPaused {
                        images_generated_today: state.images_generated_today,
                        active_time_today_seconds: state.active_time_today_seconds,
                    })
                } else {
                    WorkerTypestate::Idle(WorkerIdle {
                        images_generated_today: state.images_generated_today,
                        active_time_today_seconds: state.active_time_today_seconds,
                    })
                }
            }
            WorkerStatus::Working => {
                if let Some(job) = state.current_job {
                    WorkerTypestate::Working(WorkerWorking {
                        job,
                        pending_pause: state.is_paused,
                        pending_gaming: if state.is_gaming_mode {
                            state.gaming_mode_expires_at.map(|expires_at| GamingModeData {
                                expires_at,
                                pending_pause: state.is_paused,
                            })
                        } else {
                            None
                        },
                        images_generated_today: state.images_generated_today,
                        active_time_today_seconds: state.active_time_today_seconds,
                    })
                } else {
                    // Invalid: working without job, recover to idle/paused
                    if state.is_paused {
                        WorkerTypestate::Paused(WorkerPaused {
                            images_generated_today: state.images_generated_today,
                            active_time_today_seconds: state.active_time_today_seconds,
                        })
                    } else {
                        WorkerTypestate::Idle(WorkerIdle {
                            images_generated_today: state.images_generated_today,
                            active_time_today_seconds: state.active_time_today_seconds,
                        })
                    }
                }
            }
            WorkerStatus::Paused => WorkerTypestate::Paused(WorkerPaused {
                images_generated_today: state.images_generated_today,
                active_time_today_seconds: state.active_time_today_seconds,
            }),
            WorkerStatus::Gaming => {
                if let Some(expires_at) = state.gaming_mode_expires_at {
                    WorkerTypestate::Gaming(WorkerGaming {
                        gaming: GamingModeData {
                            expires_at,
                            pending_pause: state.is_paused,
                        },
                        images_generated_today: state.images_generated_today,
                        active_time_today_seconds: state.active_time_today_seconds,
                    })
                } else {
                    // Invalid: gaming without expiration, recover to idle/paused
                    if state.is_paused {
                        WorkerTypestate::Paused(WorkerPaused {
                            images_generated_today: state.images_generated_today,
                            active_time_today_seconds: state.active_time_today_seconds,
                        })
                    } else {
                        WorkerTypestate::Idle(WorkerIdle {
                            images_generated_today: state.images_generated_today,
                            active_time_today_seconds: state.active_time_today_seconds,
                        })
                    }
                }
            }
            WorkerStatus::ConstraintViolation => {
                let violation = state.constraint_violation.unwrap_or_default();
                WorkerTypestate::ConstraintViolation(WorkerConstraintViolation {
                    violation_data: ConstraintViolationData {
                        violation,
                        pending_pause: state.is_paused,
                        pending_gaming: if state.is_gaming_mode {
                            state.gaming_mode_expires_at.map(|expires_at| GamingModeData {
                                expires_at,
                                pending_pause: state.is_paused,
                            })
                        } else {
                            None
                        },
                    },
                    images_generated_today: state.images_generated_today,
                    active_time_today_seconds: state.active_time_today_seconds,
                })
            }
            WorkerStatus::Disabled => WorkerTypestate::Disabled(WorkerDisabled {
                images_generated_today: state.images_generated_today,
                active_time_today_seconds: state.active_time_today_seconds,
            }),
            WorkerStatus::Error => {
                let message = state.last_error.unwrap_or_else(|| "Unknown error".to_string());
                WorkerTypestate::Error(WorkerError {
                    error: ErrorData {
                        message,
                        pending_pause: state.is_paused,
                    },
                    images_generated_today: state.images_generated_today,
                    active_time_today_seconds: state.active_time_today_seconds,
                })
            }
        }
    }
}

impl WorkerState {
    /// Check if gaming mode has expired based on current time.
    ///
    /// # Returns
    /// `true` if gaming mode is active and has expired, `false` otherwise.
    pub fn is_gaming_mode_expired(&self) -> bool {
        if !self.is_gaming_mode {
            return false;
        }
        match self.gaming_mode_expires_at {
            Some(expires_at) => chrono::Utc::now().timestamp_millis() > expires_at,
            None => true, // No expiration set is treated as expired (invariant violation)
        }
    }

    /// Handle gaming mode expiration by transitioning to appropriate state.
    ///
    /// This should be called periodically to check and handle gaming mode expiration.
    /// It follows the documented behavior:
    /// - If is_paused is true, transitions to Paused
    /// - Otherwise, transitions to Idle
    ///
    /// # Returns
    /// `true` if gaming mode was expired and state was updated, `false` otherwise.
    pub fn expire_gaming_mode_if_needed(&mut self) -> bool {
        if !self.is_gaming_mode_expired() {
            return false;
        }

        // Expire gaming mode
        self.is_gaming_mode = false;
        self.gaming_mode_expires_at = None;

        // Determine next status based on is_paused flag
        if self.status == WorkerStatus::Gaming {
            self.status = if self.is_paused {
                WorkerStatus::Paused
            } else {
                WorkerStatus::Idle
            };
        }

        true
    }

    /// Determine the effective pause status considering all pause-like states.
    ///
    /// # Returns
    /// `true` if the worker is in any paused state (Paused, Gaming, ConstraintViolation)
    pub fn is_effectively_paused(&self) -> bool {
        matches!(
            self.status,
            WorkerStatus::Paused | WorkerStatus::Gaming | WorkerStatus::ConstraintViolation
        )
    }

    /// Check if the worker can accept new jobs.
    ///
    /// # Returns
    /// `true` if the worker is in Idle status, `false` otherwise.
    pub fn can_accept_jobs(&self) -> bool {
        self.status == WorkerStatus::Idle
    }

    /// Validate all state invariants and return any violations found.
    /// Note: When using WorkerTypestate, invariants are enforced at compile time,
    /// but this method is kept for backward compatibility with code that uses
    /// WorkerState directly.
    pub fn validate_invariants(&self) -> Vec<&'static str> {
        let mut violations = Vec::new();

        if self.status == WorkerStatus::Gaming && !self.is_gaming_mode {
            violations.push("Gaming status without is_gaming_mode flag");
        }
        if self.is_gaming_mode && self.gaming_mode_expires_at.is_none() {
            violations.push("Gaming mode without expiration");
        }
        if self.status == WorkerStatus::Paused && !self.is_paused {
            violations.push("Paused status without is_paused flag");
        }
        if self.status == WorkerStatus::Working && self.current_job.is_none() {
            violations.push("Working status without current_job");
        }
        if self.status == WorkerStatus::Idle && self.is_paused {
            violations.push("Idle status with is_paused flag");
        }

        violations
    }

    /// Check and fix any invariant violations.
    /// Returns list of violations that were fixed.
    pub fn check_and_fix_invariants(&mut self) -> Vec<&'static str> {
        let mut fixed = Vec::new();

        if self.status == WorkerStatus::Gaming && !self.is_gaming_mode {
            self.status = if self.is_paused {
                WorkerStatus::Paused
            } else {
                WorkerStatus::Idle
            };
            fixed.push("Fixed Gaming status without flag");
        }

        if self.is_gaming_mode && self.gaming_mode_expires_at.is_none() {
            self.is_gaming_mode = false;
            if self.status == WorkerStatus::Gaming {
                self.status = if self.is_paused {
                    WorkerStatus::Paused
                } else {
                    WorkerStatus::Idle
                };
            }
            fixed.push("Fixed gaming mode without expiration");
        }

        if self.status == WorkerStatus::Paused && !self.is_paused {
            self.is_paused = true;
            fixed.push("Fixed Paused status without flag");
        }

        if self.status == WorkerStatus::Working && self.current_job.is_none() {
            self.status = if self.is_paused {
                WorkerStatus::Paused
            } else if self.is_gaming_mode {
                WorkerStatus::Gaming
            } else {
                WorkerStatus::Idle
            };
            fixed.push("Fixed Working status without job");
        }

        if self.status == WorkerStatus::Idle && self.is_paused {
            self.status = WorkerStatus::Paused;
            fixed.push("Fixed Idle status with paused flag");
        }

        fixed
    }
}

/// Worker mode selection
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum WorkerMode {
    /// Gamer mode: auto-pause during gaming, lower GPU usage
    Gamer,
    /// Maximum mode: always on, full GPU utilization
    Maximum,
    /// Custom: user-defined schedule and constraints
    Custom,
}

impl Default for WorkerMode {
    fn default() -> Self {
        WorkerMode::Gamer
    }
}

/// Schedule for worker operation
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct WorkerSchedule {
    /// Whether scheduling is enabled
    pub enabled: bool,
    /// Active hours (0-23) for each day of week (0=Sunday)
    pub active_hours: Vec<DaySchedule>,
}

impl Default for WorkerSchedule {
    fn default() -> Self {
        Self {
            enabled: false,
            active_hours: (0..7).map(|_| DaySchedule::default()).collect(),
        }
    }
}

/// Schedule for a single day
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct DaySchedule {
    /// Whether this day is enabled
    pub enabled: bool,
    /// Start hour (0-23)
    pub start_hour: u8,
    /// End hour (0-23)
    pub end_hour: u8,
}

impl Default for DaySchedule {
    fn default() -> Self {
        Self {
            enabled: true,
            start_hour: 0,
            end_hour: 24,
        }
    }
}

/// Resource constraints
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct WorkerConstraints {
    /// Maximum GPU utilization percentage (0-100)
    pub max_gpu_percent: u32,
    /// Maximum GPU temperature in Celsius
    pub max_temperature: u32,
    /// Whether to auto-pause during fullscreen apps
    pub pause_on_fullscreen: bool,
    /// Process names to pause for (e.g., game executables)
    pub pause_for_processes: Vec<String>,
    /// Grace period in seconds before enforcement kicks in after violation detected
    /// During grace period, current job can complete
    #[serde(default = "default_grace_period")]
    pub grace_period_seconds: u32,
    /// Hysteresis offset for temperature (resume at max_temp - hysteresis_offset)
    /// E.g., if max_temp=85 and hysteresis=5, resume at 80°C
    #[serde(default = "default_temperature_hysteresis")]
    pub temperature_hysteresis_celsius: u32,
    /// Hysteresis offset for GPU utilization percentage
    #[serde(default = "default_gpu_hysteresis")]
    pub gpu_utilization_hysteresis_percent: u32,
    /// Whether to abort current job on violation or let it finish
    #[serde(default)]
    pub abort_job_on_violation: bool,
}

fn default_grace_period() -> u32 {
    30
}

fn default_temperature_hysteresis() -> u32 {
    5
}

fn default_gpu_hysteresis() -> u32 {
    10
}

impl Default for WorkerConstraints {
    fn default() -> Self {
        Self {
            max_gpu_percent: 80,
            max_temperature: 85,
            pause_on_fullscreen: true,
            pause_for_processes: Vec::new(),
            grace_period_seconds: 30,
            temperature_hysteresis_celsius: 5,
            gpu_utilization_hysteresis_percent: 10,
            abort_job_on_violation: false,
        }
    }
}
