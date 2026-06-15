use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use thiserror::Error;
use tokio::fs;
use tracing::{error, info, warn};

/// Errors for result persistence operations
#[derive(Error, Debug)]
pub enum PersistenceError {
    #[error("IO error: {0}")]
    IoError(#[from] std::io::Error),
    #[error("Serialization error: {0}")]
    SerializationError(#[from] serde_json::Error),
}

/// Persisted job result for retry across app restarts
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersistedJobResult {
    pub job_id: String,
    pub result_url: String,
    pub encrypted_image: Option<String>,
    pub nonce: String,
    pub worker_pubkey: String,
    pub generation_time_ms: u64,
    pub result_hash: String,
    pub retry_count: u32,
    pub created_at: i64,
}

impl PersistedJobResult {
    pub fn new(
        job_id: String,
        result_url: String,
        encrypted_image: Option<String>,
        nonce: String,
        worker_pubkey: String,
        generation_time_ms: u64,
        result_hash: String,
    ) -> Self {
        Self {
            job_id,
            result_url,
            encrypted_image,
            nonce,
            worker_pubkey,
            generation_time_ms,
            result_hash,
            retry_count: 0,
            created_at: chrono::Utc::now().timestamp(),
        }
    }

    /// Check if result is stale.
    ///
    /// Aligned with the coordinator's JOBS NATS stream max_age (24h) — outside
    /// that window the coordinator will no longer accept the completion, so
    /// disk-resident results genuinely become unredeemable. The previous 5-minute
    /// window destroyed completed-but-undelivered results across overnight or
    /// reboot gaps, silently forfeiting worker payment.
    pub fn is_stale(&self) -> bool {
        let now = chrono::Utc::now().timestamp();
        let age = now - self.created_at;
        age > STALE_AFTER_SECONDS
    }

    /// Whether we've exhausted the per-result retry budget. Only stale results
    /// that have also exhausted retries are eligible for deletion — that way a
    /// long offline gap (lunch, overnight, reboot) does not destroy a result
    /// that hasn't actually been tried enough times.
    pub fn retries_exhausted(&self) -> bool {
        self.retry_count >= MAX_DELIVERY_ATTEMPTS
    }
}

/// Stale-after window for persisted job results, in seconds.
/// Matches the coordinator's JOBS NATS stream `max_age` (24h).
pub const STALE_AFTER_SECONDS: i64 = 24 * 60 * 60;

/// Maximum number of delivery attempts before a persisted result may be
/// purged from disk. Combined with `STALE_AFTER_SECONDS`, both conditions
/// must hold for purge — a stale result with remaining retries is kept so
/// the next app launch can try again.
pub const MAX_DELIVERY_ATTEMPTS: u32 = 5;

/// Manager for persisting job results to disk
pub struct ResultPersistence {
    results_dir: PathBuf,
}

impl ResultPersistence {
    pub fn new(results_dir: PathBuf) -> Self {
        Self { results_dir }
    }

    /// Ensure the results directory exists
    async fn ensure_dir(&self) -> Result<(), PersistenceError> {
        if !self.results_dir.exists() {
            fs::create_dir_all(&self.results_dir).await?;
        }
        Ok(())
    }

    /// Get the file path for a job result
    fn result_path(&self, job_id: &str) -> PathBuf {
        self.results_dir.join(format!("{}.json", job_id))
    }

    /// Save a job result to disk
    pub async fn save_result(&self, result: &PersistedJobResult) -> Result<(), PersistenceError> {
        self.ensure_dir().await?;

        let path = self.result_path(&result.job_id);
        let json = serde_json::to_string_pretty(result)?;
        fs::write(&path, json).await?;

        info!("Persisted job result {} to disk", result.job_id);
        Ok(())
    }

    /// Load a job result from disk
    pub async fn load_result(&self, job_id: &str) -> Result<Option<PersistedJobResult>, PersistenceError> {
        let path = self.result_path(job_id);

        if !path.exists() {
            return Ok(None);
        }

        let json = fs::read_to_string(&path).await?;
        let result: PersistedJobResult = serde_json::from_str(&json)?;

        Ok(Some(result))
    }

    /// Update the retry count for a persisted result
    pub async fn update_retry_count(&self, job_id: &str, retry_count: u32) -> Result<(), PersistenceError> {
        if let Some(mut result) = self.load_result(job_id).await? {
            result.retry_count = retry_count;
            self.save_result(&result).await?;
        }
        Ok(())
    }

    /// Delete a job result from disk (after successful upload)
    pub async fn delete_result(&self, job_id: &str) -> Result<(), PersistenceError> {
        let path = self.result_path(job_id);

        if path.exists() {
            fs::remove_file(&path).await?;
            info!("Deleted persisted job result {} from disk", job_id);
        }

        Ok(())
    }

    /// Load all pending results (for retry on app restart)
    pub async fn load_pending_results(&self) -> Result<Vec<PersistedJobResult>, PersistenceError> {
        self.ensure_dir().await?;

        let mut results = Vec::new();
        let mut entries = fs::read_dir(&self.results_dir).await?;

        while let Some(entry) = entries.next_entry().await? {
            let path = entry.path();

            if path.extension().map(|e| e == "json").unwrap_or(false) {
                match fs::read_to_string(&path).await {
                    Ok(json) => {
                        match serde_json::from_str::<PersistedJobResult>(&json) {
                            Ok(result) => {
                                if result.is_stale() && result.retries_exhausted() {
                                    // Only purge results that are *both* outside the
                                    // coordinator's acceptance window *and* have used up
                                    // their retry budget. This prevents silent forfeiture
                                    // of completed jobs across long offline gaps.
                                    warn!(
                                        "Removing persisted result {} (stale and retries exhausted: {}/{})",
                                        result.job_id, result.retry_count, MAX_DELIVERY_ATTEMPTS
                                    );
                                    let _ = fs::remove_file(&path).await;
                                } else {
                                    if result.is_stale() {
                                        warn!(
                                            "Persisted result {} is stale ({}s) but retains {} retries — keeping for redelivery",
                                            result.job_id,
                                            chrono::Utc::now().timestamp() - result.created_at,
                                            MAX_DELIVERY_ATTEMPTS - result.retry_count
                                        );
                                    }
                                    results.push(result);
                                }
                            }
                            Err(e) => {
                                error!("Failed to parse persisted result {:?}: {}", path, e);
                                // Remove corrupted file
                                let _ = fs::remove_file(&path).await;
                            }
                        }
                    }
                    Err(e) => {
                        error!("Failed to read persisted result {:?}: {}", path, e);
                    }
                }
            }
        }

        info!("Loaded {} pending results from disk", results.len());
        Ok(results)
    }

    /// Clean up all stale results
    pub async fn cleanup_stale(&self) -> Result<usize, PersistenceError> {
        self.ensure_dir().await?;

        let mut cleaned = 0;
        let mut entries = fs::read_dir(&self.results_dir).await?;

        while let Some(entry) = entries.next_entry().await? {
            let path = entry.path();

            if path.extension().map(|e| e == "json").unwrap_or(false) {
                if let Ok(json) = fs::read_to_string(&path).await {
                    if let Ok(result) = serde_json::from_str::<PersistedJobResult>(&json) {
                        // Only delete results that are both stale and have
                        // exhausted their retry budget — see `is_stale` /
                        // `retries_exhausted` docs for rationale.
                        if result.is_stale() && result.retries_exhausted() {
                            let _ = fs::remove_file(&path).await;
                            cleaned += 1;
                        }
                    }
                }
            }
        }

        if cleaned > 0 {
            info!("Cleaned up {} stale + retry-exhausted persisted results", cleaned);
        }

        Ok(cleaned)
    }
}

/// Retry configuration with exponential backoff
#[derive(Debug, Clone)]
pub struct RetryConfig {
    /// Maximum number of retry attempts
    pub max_retries: u32,
    /// Initial delay in milliseconds (1s)
    pub initial_delay_ms: u64,
    /// Backoff multiplier
    pub backoff_multiplier: f64,
}

impl Default for RetryConfig {
    fn default() -> Self {
        Self {
            max_retries: 3,
            initial_delay_ms: 1000, // 1 second
            backoff_multiplier: 2.0, // 1s, 2s, 4s
        }
    }
}

impl RetryConfig {
    /// Calculate delay for a specific retry attempt (0-indexed)
    pub fn delay_for_attempt(&self, attempt: u32) -> std::time::Duration {
        let delay_ms = (self.initial_delay_ms as f64 * self.backoff_multiplier.powi(attempt as i32)) as u64;
        std::time::Duration::from_millis(delay_ms)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_retry_delays() {
        let config = RetryConfig::default();

        // First attempt: 1s
        assert_eq!(config.delay_for_attempt(0).as_millis(), 1000);
        // Second attempt: 2s
        assert_eq!(config.delay_for_attempt(1).as_millis(), 2000);
        // Third attempt: 4s
        assert_eq!(config.delay_for_attempt(2).as_millis(), 4000);
    }

    fn make_result(retry_count: u32, age_seconds: i64) -> PersistedJobResult {
        PersistedJobResult {
            job_id: "j1".into(),
            result_url: "https://example.test/r".into(),
            encrypted_image: None,
            nonce: "n".into(),
            worker_pubkey: "pk".into(),
            generation_time_ms: 1234,
            result_hash: "h".into(),
            retry_count,
            created_at: chrono::Utc::now().timestamp() - age_seconds,
        }
    }

    #[test]
    fn fresh_result_is_not_stale() {
        // A 6-minute-old result used to be considered stale (>300s). It must
        // not be now — workers were silently forfeiting payment on overnight
        // or reboot gaps.
        let r = make_result(0, 6 * 60);
        assert!(!r.is_stale());
        assert!(!r.retries_exhausted());
    }

    #[test]
    fn old_result_with_retries_left_is_not_purged() {
        // Past the 24h window but retries remain — keep it so the next launch
        // can attempt delivery.
        let r = make_result(0, STALE_AFTER_SECONDS + 1);
        assert!(r.is_stale());
        assert!(!r.retries_exhausted());
    }

    #[test]
    fn purge_only_when_stale_and_exhausted() {
        let r = make_result(MAX_DELIVERY_ATTEMPTS, STALE_AFTER_SECONDS + 1);
        assert!(r.is_stale());
        assert!(r.retries_exhausted());
    }
}
