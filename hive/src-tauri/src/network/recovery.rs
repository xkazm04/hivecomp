use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tokio::sync::RwLock;
use tracing::{error, info, warn};

/// Configuration for exponential backoff reconnection strategy
#[derive(Debug, Clone)]
pub struct ReconnectionConfig {
    /// Initial delay before first reconnection attempt (milliseconds)
    pub initial_delay_ms: u64,
    /// Maximum delay between reconnection attempts (milliseconds)
    pub max_delay_ms: u64,
    /// Multiplier for exponential backoff
    pub backoff_multiplier: f64,
    /// Maximum number of reconnection attempts before giving up (0 = unlimited)
    pub max_attempts: u32,
    /// Jitter factor (0.0-1.0) to add randomness to delays
    pub jitter_factor: f64,
}

impl Default for ReconnectionConfig {
    fn default() -> Self {
        Self {
            initial_delay_ms: 1000,      // 1 second
            max_delay_ms: 60000,         // 60 seconds max
            backoff_multiplier: 2.0,     // Double each time
            max_attempts: 0,             // Unlimited attempts
            jitter_factor: 0.2,          // 20% jitter
        }
    }
}

/// State machine for managing reconnection attempts
#[derive(Debug, Clone)]
pub struct ReconnectionState {
    /// Number of consecutive failed attempts
    pub attempt_count: u32,
    /// Current delay for next attempt
    pub current_delay_ms: u64,
    /// Last attempt timestamp
    pub last_attempt_at: Option<Instant>,
    /// Whether we should attempt reconnection
    pub should_reconnect: bool,
    /// Reason for last disconnection
    pub last_disconnect_reason: Option<String>,
}

impl Default for ReconnectionState {
    fn default() -> Self {
        Self {
            attempt_count: 0,
            current_delay_ms: 1000,
            last_attempt_at: None,
            should_reconnect: true,
            last_disconnect_reason: None,
        }
    }
}

impl ReconnectionState {
    /// Reset state after successful connection
    pub fn reset(&mut self) {
        self.attempt_count = 0;
        self.current_delay_ms = 1000;
        self.last_attempt_at = None;
        self.should_reconnect = true;
        self.last_disconnect_reason = None;
    }

    /// Calculate next delay with exponential backoff and jitter
    pub fn calculate_next_delay(&mut self, config: &ReconnectionConfig) -> Duration {
        self.attempt_count += 1;

        // Calculate base delay with exponential backoff
        let base_delay = (config.initial_delay_ms as f64
            * config.backoff_multiplier.powi(self.attempt_count.saturating_sub(1) as i32))
            as u64;

        // Cap at max delay
        let capped_delay = base_delay.min(config.max_delay_ms);

        // Add jitter
        let jitter_range = (capped_delay as f64 * config.jitter_factor) as u64;
        let jitter = if jitter_range > 0 {
            rand::random::<u64>() % jitter_range
        } else {
            0
        };

        let delay_with_jitter = capped_delay + jitter;
        self.current_delay_ms = delay_with_jitter;
        self.last_attempt_at = Some(Instant::now());

        // Check if we've exceeded max attempts
        if config.max_attempts > 0 && self.attempt_count >= config.max_attempts {
            self.should_reconnect = false;
            warn!(
                "Exceeded maximum reconnection attempts ({}). Stopping reconnection.",
                config.max_attempts
            );
        }

        Duration::from_millis(delay_with_jitter)
    }

    /// Record disconnection with reason
    pub fn record_disconnect(&mut self, reason: String) {
        self.last_disconnect_reason = Some(reason);
    }
}

/// Status of a buffered job result
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum BufferedJobStatus {
    /// Job completed successfully, result pending upload
    PendingReport,
    /// Job failed, failure report pending
    PendingFailureReport,
    /// Report attempt in progress
    Reporting,
    /// Report failed, will retry
    RetryPending,
}

/// Event payload emitted when buffer overflow occurs
#[derive(Debug, Clone, Serialize)]
pub struct BufferOverflowEvent {
    /// ID of the job that was dropped
    pub dropped_job_id: String,
    /// Whether the dropped job was successful (completed work)
    pub was_successful: bool,
    /// Current buffer size after dropping
    pub buffer_size: usize,
    /// Maximum buffer capacity
    pub max_buffer_size: usize,
    /// Number of jobs dropped in this session
    pub total_dropped_this_session: u32,
    /// Timestamp of the overflow event
    pub timestamp: i64,
    /// Whether the result was persisted to disk recovery queue
    pub persisted_to_disk: bool,
}

/// Event name for buffer overflow critical alerts
pub const BUFFER_OVERFLOW_EVENT: &str = "buffer:overflow";

/// Buffered job result waiting to be reported to coordinator
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BufferedJobResult {
    /// Job ID
    pub job_id: String,
    /// Whether job succeeded
    pub success: bool,
    /// Generation time in milliseconds
    pub generation_time_ms: Option<u64>,
    /// Result hash for verification
    pub result_hash: Option<String>,
    /// Error message if failed
    pub error_message: Option<String>,
    /// When the job was completed
    pub completed_at: i64,
    /// Current status
    pub status: BufferedJobStatus,
    /// Number of report attempts
    pub report_attempts: u32,
    /// Maximum age in seconds before job is considered stale
    pub max_age_seconds: u64,
}

impl BufferedJobResult {
    pub fn new_success(
        job_id: String,
        generation_time_ms: u64,
        result_hash: Option<String>,
    ) -> Self {
        Self {
            job_id,
            success: true,
            generation_time_ms: Some(generation_time_ms),
            result_hash,
            error_message: None,
            completed_at: chrono::Utc::now().timestamp(),
            status: BufferedJobStatus::PendingReport,
            report_attempts: 0,
            max_age_seconds: 300, // 5 minutes default
        }
    }

    pub fn new_failure(job_id: String, error_message: String) -> Self {
        Self {
            job_id,
            success: false,
            generation_time_ms: None,
            result_hash: None,
            error_message: Some(error_message),
            completed_at: chrono::Utc::now().timestamp(),
            status: BufferedJobStatus::PendingFailureReport,
            report_attempts: 0,
            max_age_seconds: 300, // 5 minutes default
        }
    }

    /// Check if this job result is stale (too old to report)
    pub fn is_stale(&self) -> bool {
        let now = chrono::Utc::now().timestamp();
        let age = now - self.completed_at;
        age > self.max_age_seconds as i64
    }

    /// Check if this job result should be retried
    pub fn should_retry(&self) -> bool {
        !self.is_stale() && self.report_attempts < 5
    }

    /// Increment report attempt counter
    pub fn increment_attempts(&mut self) {
        self.report_attempts += 1;
    }
}

/// In-flight job that's currently being processed
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InFlightJob {
    /// Job ID
    pub job_id: String,
    /// When job processing started
    pub started_at: i64,
    /// Job timeout in seconds
    pub timeout_seconds: u32,
    /// Current processing stage
    pub stage: JobProcessingStage,
    /// Model being used
    pub model: String,
    /// Whether user has requested cancellation
    #[serde(default)]
    pub cancellation_requested: bool,
}

/// Processing stage for a job
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum JobProcessingStage {
    /// Fetching payload from developer
    FetchingPayload,
    /// Decrypting payload
    Decrypting,
    /// Running inference
    Generating,
    /// Encrypting result
    Encrypting,
    /// Uploading result
    Uploading,
    /// Reporting to coordinator
    Reporting,
}

impl InFlightJob {
    pub fn new(job_id: String, timeout_seconds: u32, model: String) -> Self {
        Self {
            job_id,
            started_at: chrono::Utc::now().timestamp(),
            timeout_seconds,
            stage: JobProcessingStage::FetchingPayload,
            model,
            cancellation_requested: false,
        }
    }

    /// Check if this job has timed out or been cancelled
    pub fn is_timed_out(&self) -> bool {
        if self.cancellation_requested {
            return true;
        }
        let now = chrono::Utc::now().timestamp();
        let elapsed = now - self.started_at;
        elapsed > self.timeout_seconds as i64
    }

    /// Check if this job has been cancelled by user
    pub fn is_cancelled(&self) -> bool {
        self.cancellation_requested
    }

    /// Mark this job for cancellation
    pub fn request_cancellation(&mut self) {
        self.cancellation_requested = true;
    }

    /// Calculate remaining time in seconds
    pub fn remaining_time_seconds(&self) -> i64 {
        let now = chrono::Utc::now().timestamp();
        let elapsed = now - self.started_at;
        (self.timeout_seconds as i64 - elapsed).max(0)
    }
}

/// Manager for job recovery state
pub struct JobRecoveryManager {
    /// Buffered job results waiting to be reported
    buffered_results: VecDeque<BufferedJobResult>,
    /// Maximum number of buffered results
    max_buffered_results: usize,
    /// Currently in-flight jobs
    in_flight_jobs: Vec<InFlightJob>,
    /// Stale job timeout in seconds (how old is too old to complete)
    stale_job_timeout_seconds: u64,
    /// Count of results dropped due to overflow this session
    overflow_drop_count: u32,
    /// Directory for disk persistence of overflow results
    overflow_persistence_dir: Option<PathBuf>,
}

impl Default for JobRecoveryManager {
    fn default() -> Self {
        Self {
            buffered_results: VecDeque::new(),
            max_buffered_results: 100,
            in_flight_jobs: Vec::new(),
            stale_job_timeout_seconds: 300, // 5 minutes
            overflow_drop_count: 0,
            overflow_persistence_dir: None,
        }
    }
}

impl JobRecoveryManager {
    pub fn new(max_buffered_results: usize, stale_job_timeout_seconds: u64) -> Self {
        Self {
            buffered_results: VecDeque::new(),
            max_buffered_results,
            in_flight_jobs: Vec::new(),
            stale_job_timeout_seconds,
            overflow_drop_count: 0,
            overflow_persistence_dir: None,
        }
    }

    /// Set the directory for persisting overflow results
    pub fn set_overflow_persistence_dir(&mut self, dir: PathBuf) {
        self.overflow_persistence_dir = Some(dir);
    }

    /// Get the count of dropped results this session
    pub fn get_overflow_drop_count(&self) -> u32 {
        self.overflow_drop_count
    }

    /// Persist a result to disk overflow queue
    fn persist_overflow_result(&self, result: &BufferedJobResult) -> bool {
        if let Some(dir) = &self.overflow_persistence_dir {
            // Ensure directory exists
            if let Err(e) = std::fs::create_dir_all(dir) {
                error!("Failed to create overflow directory: {}", e);
                return false;
            }

            let filename = format!("overflow_{}_{}.json", result.job_id, result.completed_at);
            let path = dir.join(&filename);

            match serde_json::to_string_pretty(result) {
                Ok(json) => match std::fs::write(&path, json) {
                    Ok(_) => {
                        info!(
                            "Persisted overflow result {} to disk at {}",
                            result.job_id,
                            path.display()
                        );
                        return true;
                    }
                    Err(e) => {
                        error!("Failed to write overflow result to disk: {}", e);
                    }
                },
                Err(e) => {
                    error!("Failed to serialize overflow result: {}", e);
                }
            }
        }
        false
    }

    /// Handle buffer overflow - emit event and persist to disk
    fn handle_overflow(
        &mut self,
        removed: &BufferedJobResult,
        app_handle: Option<&AppHandle>,
    ) {
        self.overflow_drop_count += 1;

        // Try to persist to disk
        let persisted = self.persist_overflow_result(removed);

        // Emit critical event to frontend
        let event = BufferOverflowEvent {
            dropped_job_id: removed.job_id.clone(),
            was_successful: removed.success,
            buffer_size: self.buffered_results.len(),
            max_buffer_size: self.max_buffered_results,
            total_dropped_this_session: self.overflow_drop_count,
            timestamp: chrono::Utc::now().timestamp(),
            persisted_to_disk: persisted,
        };

        // Log as critical warning
        if removed.success {
            error!(
                "CRITICAL: Dropping completed job {} due to buffer overflow. \
                 This represents lost earnings! Total dropped this session: {}. \
                 Persisted to disk: {}",
                removed.job_id, self.overflow_drop_count, persisted
            );
        } else {
            warn!(
                "Dropping failed job {} due to buffer overflow. \
                 Total dropped this session: {}",
                removed.job_id, self.overflow_drop_count
            );
        }

        // Emit event to frontend if app handle is available
        if let Some(app) = app_handle {
            if let Err(e) = app.emit(BUFFER_OVERFLOW_EVENT, &event) {
                error!("Failed to emit buffer overflow event: {}", e);
            }
        }
    }

    /// Buffer a successful job result for later reporting
    ///
    /// If `app_handle` is provided, emits a critical event when buffer overflow occurs.
    pub fn buffer_success(
        &mut self,
        job_id: String,
        generation_time_ms: u64,
        result_hash: Option<String>,
    ) {
        self.buffer_success_with_app(job_id, generation_time_ms, result_hash, None);
    }

    /// Buffer a successful job result with app handle for event emission
    pub fn buffer_success_with_app(
        &mut self,
        job_id: String,
        generation_time_ms: u64,
        result_hash: Option<String>,
        app_handle: Option<&AppHandle>,
    ) {
        let mut result = BufferedJobResult::new_success(job_id.clone(), generation_time_ms, result_hash);
        result.max_age_seconds = self.stale_job_timeout_seconds;

        // Ensure we don't exceed max buffer size
        while self.buffered_results.len() >= self.max_buffered_results {
            if let Some(removed) = self.buffered_results.pop_front() {
                self.handle_overflow(&removed, app_handle);
            }
        }

        self.buffered_results.push_back(result);
        info!("Buffered successful job result for {}", job_id);
    }

    /// Buffer a failed job result for later reporting
    ///
    /// If `app_handle` is provided, emits a critical event when buffer overflow occurs.
    pub fn buffer_failure(&mut self, job_id: String, error_message: String) {
        self.buffer_failure_with_app(job_id, error_message, None);
    }

    /// Buffer a failed job result with app handle for event emission
    pub fn buffer_failure_with_app(
        &mut self,
        job_id: String,
        error_message: String,
        app_handle: Option<&AppHandle>,
    ) {
        let mut result = BufferedJobResult::new_failure(job_id.clone(), error_message);
        result.max_age_seconds = self.stale_job_timeout_seconds;

        // Ensure we don't exceed max buffer size
        while self.buffered_results.len() >= self.max_buffered_results {
            if let Some(removed) = self.buffered_results.pop_front() {
                self.handle_overflow(&removed, app_handle);
            }
        }

        self.buffered_results.push_back(result);
        info!("Buffered failed job result for {}", job_id);
    }

    /// Get next buffered result that's ready to be reported
    pub fn get_pending_result(&mut self) -> Option<&mut BufferedJobResult> {
        // Clean up stale results first
        self.cleanup_stale_results();

        self.buffered_results.iter_mut().find(|r| {
            matches!(
                r.status,
                BufferedJobStatus::PendingReport
                    | BufferedJobStatus::PendingFailureReport
                    | BufferedJobStatus::RetryPending
            ) && r.should_retry()
        })
    }

    /// Mark a result as successfully reported
    pub fn mark_reported(&mut self, job_id: &str) {
        self.buffered_results.retain(|r| r.job_id != job_id);
        info!("Job {} successfully reported, removed from buffer", job_id);
    }

    /// Mark a result as failed to report (will retry)
    pub fn mark_report_failed(&mut self, job_id: &str) {
        if let Some(result) = self.buffered_results.iter_mut().find(|r| r.job_id == job_id) {
            result.increment_attempts();
            result.status = BufferedJobStatus::RetryPending;
            warn!(
                "Failed to report job {}, attempt {}/5",
                job_id, result.report_attempts
            );
        }
    }

    /// Clean up stale results that are too old
    fn cleanup_stale_results(&mut self) {
        let before_count = self.buffered_results.len();
        self.buffered_results.retain(|r| !r.is_stale());
        let removed = before_count - self.buffered_results.len();
        if removed > 0 {
            warn!("Removed {} stale buffered job results", removed);
        }
    }

    /// Get count of pending results
    pub fn pending_count(&self) -> usize {
        self.buffered_results.len()
    }

    /// Track a new in-flight job
    pub fn track_job(&mut self, job_id: String, timeout_seconds: u32, model: String) {
        // Remove any existing entry for this job
        self.in_flight_jobs.retain(|j| j.job_id != job_id);

        let job = InFlightJob::new(job_id.clone(), timeout_seconds, model);
        self.in_flight_jobs.push(job);
        info!("Now tracking in-flight job: {}", job_id);
    }

    /// Update the processing stage of an in-flight job
    pub fn update_job_stage(&mut self, job_id: &str, stage: JobProcessingStage) {
        if let Some(job) = self.in_flight_jobs.iter_mut().find(|j| j.job_id == job_id) {
            job.stage = stage;
        }
    }

    /// Remove a job from in-flight tracking
    pub fn remove_job(&mut self, job_id: &str) {
        self.in_flight_jobs.retain(|j| j.job_id != job_id);
        info!("Removed job {} from in-flight tracking", job_id);
    }

    /// Get all in-flight jobs
    pub fn get_in_flight_jobs(&self) -> &[InFlightJob] {
        &self.in_flight_jobs
    }

    /// Get timed-out jobs
    pub fn get_timed_out_jobs(&self) -> Vec<&InFlightJob> {
        self.in_flight_jobs.iter().filter(|j| j.is_timed_out()).collect()
    }

    /// Check if a specific job is stale (too old to complete) or cancelled
    pub fn is_job_stale(&self, job_id: &str) -> bool {
        self.in_flight_jobs
            .iter()
            .find(|j| j.job_id == job_id)
            .map(|j| j.is_timed_out())
            .unwrap_or(true)
    }

    /// Request cancellation of a job by user
    /// This will cause is_job_stale to return true for this job
    pub fn request_job_cancellation(&mut self, job_id: &str) {
        if let Some(job) = self.in_flight_jobs.iter_mut().find(|j| j.job_id == job_id) {
            job.request_cancellation();
            info!("Job {} marked for cancellation by user", job_id);
        } else {
            warn!("Cannot cancel job {} - not found in in-flight tracking", job_id);
        }
    }

    /// Check if a specific job has been cancelled by user
    pub fn is_job_cancelled(&self, job_id: &str) -> bool {
        self.in_flight_jobs
            .iter()
            .find(|j| j.job_id == job_id)
            .map(|j| j.is_cancelled())
            .unwrap_or(false)
    }

    /// Load persisted overflow results from disk and add them to the buffer
    ///
    /// Returns the number of results successfully loaded
    pub fn load_overflow_results(&mut self) -> usize {
        let Some(dir) = &self.overflow_persistence_dir else {
            return 0;
        };

        if !dir.exists() {
            return 0;
        }

        let mut loaded = 0;
        let entries = match std::fs::read_dir(dir) {
            Ok(entries) => entries,
            Err(e) => {
                error!("Failed to read overflow directory: {}", e);
                return 0;
            }
        };

        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().map(|e| e == "json").unwrap_or(false) {
                match std::fs::read_to_string(&path) {
                    Ok(json) => match serde_json::from_str::<BufferedJobResult>(&json) {
                        Ok(result) => {
                            if result.is_stale() {
                                info!(
                                    "Removing stale overflow result: {} (too old)",
                                    result.job_id
                                );
                                let _ = std::fs::remove_file(&path);
                            } else if self.buffered_results.len() < self.max_buffered_results {
                                info!(
                                    "Loaded overflow result {} from disk",
                                    result.job_id
                                );
                                self.buffered_results.push_back(result);
                                loaded += 1;
                                // Remove the file after successfully loading
                                let _ = std::fs::remove_file(&path);
                            } else {
                                warn!(
                                    "Cannot load overflow result {} - buffer is full",
                                    result.job_id
                                );
                            }
                        }
                        Err(e) => {
                            error!("Failed to parse overflow file {:?}: {}", path, e);
                            let _ = std::fs::remove_file(&path);
                        }
                    },
                    Err(e) => {
                        error!("Failed to read overflow file {:?}: {}", path, e);
                    }
                }
            }
        }

        if loaded > 0 {
            info!("Loaded {} overflow results from disk recovery queue", loaded);
        }

        loaded
    }

    /// Get list of persisted overflow files (for debugging/UI display)
    pub fn get_overflow_file_count(&self) -> usize {
        let Some(dir) = &self.overflow_persistence_dir else {
            return 0;
        };

        if !dir.exists() {
            return 0;
        }

        std::fs::read_dir(dir)
            .map(|entries| {
                entries
                    .filter_map(|e| e.ok())
                    .filter(|e| {
                        e.path()
                            .extension()
                            .map(|ext| ext == "json")
                            .unwrap_or(false)
                    })
                    .count()
            })
            .unwrap_or(0)
    }
}

/// Threshold for pong latency in milliseconds that indicates poor connection
/// If moving average exceeds this, jobs should be declined
pub const POOR_CONNECTION_LATENCY_THRESHOLD_MS: u64 = 5000; // 5 seconds

/// Latency thresholds for connection quality assessment (in milliseconds)
pub const LATENCY_THRESHOLD_GOOD_MS: u64 = 500; // Under 500ms = Good
pub const LATENCY_THRESHOLD_DEGRADED_MS: u64 = 2000; // 500ms-2000ms = Degraded

/// Connection quality indicator based on pong latency
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ConnectionQuality {
    /// Connection is healthy with low latency (<500ms)
    Good,
    /// Connection is experiencing some delays (500ms-2000ms)
    Degraded,
    /// Connection is poor with high latency (>2000ms) or frequent failures
    Poor,
}

impl ConnectionQuality {
    /// Determine connection quality from latency in milliseconds
    pub fn from_latency(latency_ms: u64) -> Self {
        if latency_ms < LATENCY_THRESHOLD_GOOD_MS {
            ConnectionQuality::Good
        } else if latency_ms < LATENCY_THRESHOLD_DEGRADED_MS {
            ConnectionQuality::Degraded
        } else {
            ConnectionQuality::Poor
        }
    }

    /// Get a human-readable description
    pub fn description(&self) -> &'static str {
        match self {
            ConnectionQuality::Good => "Connection is stable",
            ConnectionQuality::Degraded => "Connection experiencing delays",
            ConnectionQuality::Poor => "Connection is unstable",
        }
    }
}

/// Event payload for connection quality changes
#[derive(Debug, Clone, Serialize)]
pub struct ConnectionQualityChangedEvent {
    /// Previous quality level
    pub previous_quality: ConnectionQuality,
    /// New quality level
    pub new_quality: ConnectionQuality,
    /// Current average latency in milliseconds
    pub avg_latency_ms: u64,
    /// Number of consecutive failures (if any)
    pub consecutive_failures: u32,
    /// Timestamp when the quality changed
    pub timestamp: i64,
    /// Human-readable description of the new quality
    pub description: String,
}

/// Event name for connection quality changes
pub const CONNECTION_QUALITY_CHANGED_EVENT: &str = "connection:quality_changed";

/// Event payload emitted when a job is declined due to poor connection
#[derive(Debug, Clone, Serialize)]
pub struct JobDeclinedPoorConnectionEvent {
    /// ID of the job that was declined
    pub job_id: String,
    /// Current average pong latency in milliseconds
    pub avg_latency_ms: u64,
    /// Threshold that was exceeded
    pub threshold_ms: u64,
    /// Number of latency samples in the moving average
    pub sample_count: usize,
    /// Timestamp of the decline event
    pub timestamp: i64,
}

/// Event name for job declined due to poor connection alerts
pub const JOB_DECLINED_POOR_CONNECTION_EVENT: &str = "job:declined_poor_connection";

/// Connection health tracker for monitoring connection quality
#[derive(Debug, Clone)]
pub struct ConnectionHealthTracker {
    /// Recent ping times in milliseconds
    ping_times: VecDeque<u64>,
    /// Maximum number of ping samples to keep
    max_samples: usize,
    /// Number of consecutive failures
    consecutive_failures: u32,
    /// Last successful communication timestamp
    last_success_at: Option<Instant>,
    /// Whether connection is considered healthy
    is_healthy: bool,
    /// Recent pong latencies for moving average calculation (milliseconds)
    pong_latencies: VecDeque<u64>,
    /// Maximum number of pong latency samples for moving average
    max_pong_samples: usize,
    /// Timestamp when last ping was sent (for latency measurement)
    last_ping_sent_at: Option<Instant>,
}

impl Default for ConnectionHealthTracker {
    fn default() -> Self {
        Self {
            ping_times: VecDeque::new(),
            max_samples: 30,
            consecutive_failures: 0,
            last_success_at: None,
            is_healthy: true,
            pong_latencies: VecDeque::new(),
            max_pong_samples: 10, // Use last 10 pong responses for moving average
            last_ping_sent_at: None,
        }
    }
}

impl ConnectionHealthTracker {
    /// Record a successful ping with latency
    pub fn record_success(&mut self, latency_ms: u64) {
        self.consecutive_failures = 0;
        self.last_success_at = Some(Instant::now());
        self.is_healthy = true;

        while self.ping_times.len() >= self.max_samples {
            self.ping_times.pop_front();
        }
        self.ping_times.push_back(latency_ms);
    }

    /// Record a communication failure
    pub fn record_failure(&mut self) {
        self.consecutive_failures += 1;
        if self.consecutive_failures >= 3 {
            self.is_healthy = false;
        }
    }

    /// Record that a ping was sent (call this when sending a ping)
    pub fn record_ping_sent(&mut self) {
        self.last_ping_sent_at = Some(Instant::now());
    }

    /// Record that a pong was received (call this when receiving a pong)
    /// This calculates the latency from the last ping sent
    pub fn record_pong_received(&mut self) {
        if let Some(ping_sent_at) = self.last_ping_sent_at.take() {
            let latency_ms = ping_sent_at.elapsed().as_millis() as u64;

            // Add to pong latencies for moving average
            while self.pong_latencies.len() >= self.max_pong_samples {
                self.pong_latencies.pop_front();
            }
            self.pong_latencies.push_back(latency_ms);

            // Also record as general success
            self.record_success(latency_ms);

            // Log if latency is concerning
            if latency_ms > POOR_CONNECTION_LATENCY_THRESHOLD_MS / 2 {
                warn!(
                    "High pong latency detected: {}ms (threshold: {}ms)",
                    latency_ms, POOR_CONNECTION_LATENCY_THRESHOLD_MS
                );
            }
        } else {
            // Pong received without a tracked ping - just mark success
            self.record_success(0);
        }
    }

    /// Get the moving average of pong latencies in milliseconds
    /// Returns None if no pong latency samples have been recorded
    pub fn pong_latency_moving_average(&self) -> Option<u64> {
        if self.pong_latencies.is_empty() {
            return None;
        }
        Some(self.pong_latencies.iter().sum::<u64>() / self.pong_latencies.len() as u64)
    }

    /// Get the number of pong latency samples
    pub fn pong_latency_sample_count(&self) -> usize {
        self.pong_latencies.len()
    }

    /// Check if connection quality is good enough for job acceptance
    ///
    /// Returns true if:
    /// - Connection is healthy (no consecutive failures)
    /// - Pong latency moving average is below threshold (5 seconds)
    ///
    /// Returns false (poor connection) if:
    /// - Connection is unhealthy (consecutive failures)
    /// - Pong latency moving average exceeds threshold
    pub fn is_connection_quality_good_for_jobs(&self) -> bool {
        // Must be healthy first
        if !self.is_healthy {
            return false;
        }

        // Check pong latency moving average
        if let Some(avg_latency) = self.pong_latency_moving_average() {
            if avg_latency > POOR_CONNECTION_LATENCY_THRESHOLD_MS {
                return false;
            }
        }
        // If no samples yet, assume good (benefit of the doubt for initial connection)

        true
    }

    /// Get details about why connection quality might be poor
    /// Returns (is_good, avg_latency_ms, threshold_ms)
    pub fn get_connection_quality_details(&self) -> (bool, Option<u64>, u64) {
        let is_good = self.is_connection_quality_good_for_jobs();
        let avg_latency = self.pong_latency_moving_average();
        (is_good, avg_latency, POOR_CONNECTION_LATENCY_THRESHOLD_MS)
    }

    /// Get average ping time
    pub fn average_ping_ms(&self) -> Option<u64> {
        if self.ping_times.is_empty() {
            return None;
        }
        Some(self.ping_times.iter().sum::<u64>() / self.ping_times.len() as u64)
    }

    /// Check if connection is healthy
    pub fn is_healthy(&self) -> bool {
        self.is_healthy
    }

    /// Get consecutive failure count
    pub fn consecutive_failures(&self) -> u32 {
        self.consecutive_failures
    }

    /// Time since last success
    pub fn time_since_success(&self) -> Option<Duration> {
        self.last_success_at.map(|t| t.elapsed())
    }

    /// Reset health tracker
    pub fn reset(&mut self) {
        self.ping_times.clear();
        self.consecutive_failures = 0;
        self.last_success_at = None;
        self.is_healthy = true;
        self.pong_latencies.clear();
        self.last_ping_sent_at = None;
    }

    /// Get current connection quality based on latency and health status
    pub fn get_connection_quality(&self) -> ConnectionQuality {
        // If connection is unhealthy due to failures, return Poor
        if !self.is_healthy || self.consecutive_failures >= 2 {
            return ConnectionQuality::Poor;
        }

        // Use moving average latency if available
        if let Some(avg_latency) = self.pong_latency_moving_average() {
            return ConnectionQuality::from_latency(avg_latency);
        }

        // Default to Good if no samples yet
        ConnectionQuality::Good
    }

    /// Get the latest pong latency (most recent sample)
    pub fn latest_pong_latency(&self) -> Option<u64> {
        self.pong_latencies.back().copied()
    }
}

/// Thread-safe wrapper for recovery components
pub struct RecoveryState {
    pub reconnection: Arc<RwLock<ReconnectionState>>,
    pub reconnection_config: ReconnectionConfig,
    pub job_recovery: Arc<RwLock<JobRecoveryManager>>,
    pub health_tracker: Arc<RwLock<ConnectionHealthTracker>>,
}

impl Default for RecoveryState {
    fn default() -> Self {
        Self {
            reconnection: Arc::new(RwLock::new(ReconnectionState::default())),
            reconnection_config: ReconnectionConfig::default(),
            job_recovery: Arc::new(RwLock::new(JobRecoveryManager::default())),
            health_tracker: Arc::new(RwLock::new(ConnectionHealthTracker::default())),
        }
    }
}

impl RecoveryState {
    pub fn new(config: ReconnectionConfig, stale_job_timeout_seconds: u64) -> Self {
        Self {
            reconnection: Arc::new(RwLock::new(ReconnectionState::default())),
            reconnection_config: config,
            job_recovery: Arc::new(RwLock::new(JobRecoveryManager::new(100, stale_job_timeout_seconds))),
            health_tracker: Arc::new(RwLock::new(ConnectionHealthTracker::default())),
        }
    }

    /// Reset all recovery state (call on successful connection)
    pub async fn reset_on_connect(&self) {
        self.reconnection.write().await.reset();
        self.health_tracker.write().await.reset();
        info!("Recovery state reset on successful connection");
    }

    /// Get next reconnection delay
    pub async fn get_next_delay(&self) -> Duration {
        self.reconnection.write().await.calculate_next_delay(&self.reconnection_config)
    }

    /// Check if we should attempt reconnection
    pub async fn should_reconnect(&self) -> bool {
        self.reconnection.read().await.should_reconnect
    }

    /// Record disconnection
    pub async fn record_disconnect(&self, reason: String) {
        self.reconnection.write().await.record_disconnect(reason);
    }
}
