use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::{Mutex, RwLock};
use tracing::{info, warn};

use crate::network::messages::{PayoutStatus, WorkerEarnings};
use crate::network::NetworkClient;
use crate::services::DatabaseService;

/// Status of the earnings fetch operation
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum EarningsFetchStatus {
    Success,
    Stale,
    Error,
    NoEarningsYet,
}

/// Earnings summary for the worker
#[derive(Debug, Clone, serde::Serialize)]
pub struct EarningsSummary {
    pub total_credits: u64,
    pub pending_credits: u64,
    pub available_credits: u64,
    pub session_credits: u64,
    pub total_jobs: u64,
    pub session_jobs: u64,
    pub successful_jobs: u64,
    pub failed_jobs: u64,
    pub fetch_status: EarningsFetchStatus,
    pub error_message: Option<String>,
    pub last_fetched_at: Option<u64>,
}

/// Cached earnings data
#[derive(Debug, Clone)]
pub struct CachedEarnings {
    pub summary: EarningsSummary,
    pub fetched_at: Instant,
}

/// Payout request result
#[derive(Debug, Clone, serde::Serialize)]
pub struct PayoutResult {
    pub transaction_id: String,
    pub status: String,
    pub estimated_completion: Option<u64>,
    pub message: Option<String>,
}

/// Earnings history entry for the frontend
#[derive(Debug, Clone, serde::Serialize)]
pub struct EarningsHistoryItem {
    pub timestamp: u64,
    pub credits: u64,
    pub job_id: String,
    pub model: String,
    pub entry_type: String,
}

/// Earnings history result
#[derive(Debug, Clone, serde::Serialize)]
pub struct EarningsHistoryResult {
    pub entries: Vec<EarningsHistoryItem>,
    pub total_count: u64,
    pub has_more: bool,
}

/// Retry configuration
const MAX_RETRIES: u32 = 3;
const INITIAL_BACKOFF_MS: u64 = 500;
const MAX_BACKOFF_MS: u64 = 4000;

/// Earnings service that encapsulates all earnings-related business logic
pub struct EarningsService;

impl EarningsService {
    /// Calculate available credits from total and pending
    pub fn calculate_available_credits(total: u64, pending: u64) -> u64 {
        total.saturating_sub(pending)
    }

    /// Determine fetch status based on earnings data
    pub fn determine_fetch_status(total_earned: u64, total_jobs: u64) -> EarningsFetchStatus {
        if total_earned > 0 || total_jobs > 0 {
            EarningsFetchStatus::Success
        } else {
            EarningsFetchStatus::NoEarningsYet
        }
    }

    /// Fetch earnings with retry logic
    pub async fn fetch_earnings_with_retry(
        network_client: &Arc<Mutex<NetworkClient>>,
    ) -> Result<WorkerEarnings, String> {
        let mut last_error = String::new();
        let mut backoff_ms = INITIAL_BACKOFF_MS;

        for attempt in 0..MAX_RETRIES {
            if attempt > 0 {
                info!("Retry attempt {} after {}ms backoff", attempt, backoff_ms);
                tokio::time::sleep(Duration::from_millis(backoff_ms)).await;
                backoff_ms = (backoff_ms * 2).min(MAX_BACKOFF_MS);
            }

            let network = network_client.lock().await;
            match network.get_earnings().await {
                Ok(earnings) => {
                    info!("Successfully fetched earnings on attempt {}", attempt + 1);
                    return Ok(earnings);
                }
                Err(e) => {
                    warn!("Earnings fetch attempt {} failed: {}", attempt + 1, e);
                    last_error = e;
                }
            }
        }

        Err(last_error)
    }

    /// Get earnings summary from coordinator with retry logic and caching
    pub async fn get_earnings_summary(
        network_client: &Arc<Mutex<NetworkClient>>,
        cached_earnings: &Arc<RwLock<Option<CachedEarnings>>>,
        database: &Arc<DatabaseService>,
    ) -> EarningsSummary {
        let now_millis = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;

        // Try to fetch from coordinator with retries
        match Self::fetch_earnings_with_retry(network_client).await {
            Ok(earnings) => {
                info!("Fetched earnings from coordinator");

                let has_any_earnings = earnings.credits_earned > 0 || earnings.total_jobs > 0;
                let fetch_status = if has_any_earnings {
                    EarningsFetchStatus::Success
                } else {
                    EarningsFetchStatus::NoEarningsYet
                };

                let summary = EarningsSummary {
                    total_credits: earnings.credits_earned as u64,
                    pending_credits: earnings.credits_pending as u64,
                    available_credits: earnings.credits_available as u64,
                    session_credits: 0,
                    total_jobs: earnings.total_jobs as u64,
                    session_jobs: 0,
                    // Backend doesn't provide successful/failed breakdown, use total for successful
                    successful_jobs: earnings.total_jobs as u64,
                    failed_jobs: 0,
                    fetch_status,
                    error_message: None,
                    last_fetched_at: Some(now_millis),
                };

                // Cache the successful result
                *cached_earnings.write().await = Some(CachedEarnings {
                    summary: summary.clone(),
                    fetched_at: Instant::now(),
                });

                // Persist to database
                let stats_summary = crate::models::EarningsSummary {
                    today_cents: 0,
                    this_week_cents: 0,
                    this_month_cents: 0,
                    all_time_cents: earnings.credits_earned as u32,
                    pending_payout_cents: earnings.credits_pending as u32,
                };
                if let Err(e) = database.save_earnings_summary(&stats_summary).await {
                    warn!("Failed to persist earnings to database: {}", e);
                }

                summary
            }
            Err(e) => {
                warn!(
                    "Could not fetch earnings from coordinator after {} retries: {}",
                    MAX_RETRIES, e
                );

                // Try to return cached data
                let cached = cached_earnings.read().await;
                if let Some(cached_earnings) = cached.as_ref() {
                    let cached_at_millis = cached_earnings.summary.last_fetched_at;
                    info!("Returning stale cached earnings data");

                    EarningsSummary {
                        total_credits: cached_earnings.summary.total_credits,
                        pending_credits: cached_earnings.summary.pending_credits,
                        available_credits: cached_earnings.summary.available_credits,
                        session_credits: cached_earnings.summary.session_credits,
                        total_jobs: cached_earnings.summary.total_jobs,
                        session_jobs: cached_earnings.summary.session_jobs,
                        successful_jobs: cached_earnings.summary.successful_jobs,
                        failed_jobs: cached_earnings.summary.failed_jobs,
                        fetch_status: EarningsFetchStatus::Stale,
                        error_message: Some(format!("Network error: {}. Showing cached data.", e)),
                        last_fetched_at: cached_at_millis,
                    }
                } else {
                    warn!("No cached earnings data available");
                    EarningsSummary {
                        total_credits: 0,
                        pending_credits: 0,
                        available_credits: 0,
                        session_credits: 0,
                        total_jobs: 0,
                        session_jobs: 0,
                        successful_jobs: 0,
                        failed_jobs: 0,
                        fetch_status: EarningsFetchStatus::Error,
                        error_message: Some(format!("Unable to fetch earnings: {}", e)),
                        last_fetched_at: None,
                    }
                }
            }
        }
    }

    /// Request payout of available earnings
    pub async fn request_payout(
        network_client: &Arc<Mutex<NetworkClient>>,
        amount: u64,
        wallet_address: &str,
    ) -> Result<PayoutResult, String> {
        info!(
            "Requesting payout of {} credits to {}",
            amount, wallet_address
        );

        // Validate amount
        if amount == 0 {
            return Err("Payout amount must be greater than zero".to_string());
        }

        // Validate wallet address
        if wallet_address.trim().is_empty() {
            return Err("Wallet address cannot be empty".to_string());
        }

        let network = network_client.lock().await;
        let response = network.request_payout(amount, wallet_address).await?;

        let status_str = match response.status {
            PayoutStatus::Pending => "pending",
            PayoutStatus::Processing => "processing",
            PayoutStatus::Completed => "completed",
            PayoutStatus::Failed => "failed",
            PayoutStatus::Cancelled => "cancelled",
        };

        info!(
            "Payout request submitted: transaction_id={}, status={}",
            response.transaction_id, status_str
        );

        Ok(PayoutResult {
            transaction_id: response.transaction_id,
            status: status_str.to_string(),
            estimated_completion: response.estimated_completion,
            message: response.message,
        })
    }

    /// Get earnings history
    pub async fn get_earnings_history(
        network_client: &Arc<Mutex<NetworkClient>>,
        limit: Option<u32>,
        offset: Option<u32>,
    ) -> Result<EarningsHistoryResult, String> {
        info!(
            "Fetching earnings history (limit: {:?}, offset: {:?})",
            limit, offset
        );

        let network = network_client.lock().await;
        let response = network.get_earnings_history(limit, offset).await?;

        let entries: Vec<EarningsHistoryItem> = response
            .entries
            .into_iter()
            .map(|e| {
                let entry_type = match e.entry_type {
                    crate::network::messages::EarningsEntryType::JobCompletion => "job_completion",
                    crate::network::messages::EarningsEntryType::Bonus => "bonus",
                    crate::network::messages::EarningsEntryType::Payout => "payout",
                    crate::network::messages::EarningsEntryType::Referral => "referral",
                };
                EarningsHistoryItem {
                    timestamp: e.timestamp,
                    credits: e.credits,
                    job_id: e.job_id,
                    model: e.model,
                    entry_type: entry_type.to_string(),
                }
            })
            .collect();

        info!(
            "Fetched {} earnings history entries (total: {})",
            entries.len(),
            response.total_count
        );

        Ok(EarningsHistoryResult {
            entries,
            total_count: response.total_count,
            has_more: response.has_more,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_calculate_available_credits_normal() {
        assert_eq!(EarningsService::calculate_available_credits(10000, 2500), 7500);
    }

    #[test]
    fn test_calculate_available_credits_zero_pending() {
        assert_eq!(EarningsService::calculate_available_credits(5000, 0), 5000);
    }

    #[test]
    fn test_calculate_available_credits_all_pending() {
        assert_eq!(EarningsService::calculate_available_credits(3000, 3000), 0);
    }

    #[test]
    fn test_calculate_available_credits_overflow_protection() {
        // When pending is greater than total
        assert_eq!(EarningsService::calculate_available_credits(100, 200), 0);
    }

    #[test]
    fn test_determine_fetch_status_success_with_earnings() {
        let status = EarningsService::determine_fetch_status(1000, 5);
        assert_eq!(status, EarningsFetchStatus::Success);
    }

    #[test]
    fn test_determine_fetch_status_success_with_jobs_only() {
        let status = EarningsService::determine_fetch_status(0, 5);
        assert_eq!(status, EarningsFetchStatus::Success);
    }

    #[test]
    fn test_determine_fetch_status_no_earnings_yet() {
        let status = EarningsService::determine_fetch_status(0, 0);
        assert_eq!(status, EarningsFetchStatus::NoEarningsYet);
    }

    #[test]
    fn test_earnings_fetch_status_equality() {
        assert_eq!(EarningsFetchStatus::Success, EarningsFetchStatus::Success);
        assert_eq!(EarningsFetchStatus::Stale, EarningsFetchStatus::Stale);
        assert_eq!(EarningsFetchStatus::Error, EarningsFetchStatus::Error);
        assert_ne!(EarningsFetchStatus::Success, EarningsFetchStatus::Error);
    }

    #[test]
    fn test_retry_constants() {
        assert!(MAX_RETRIES > 0);
        assert!(INITIAL_BACKOFF_MS > 0);
        assert!(MAX_BACKOFF_MS > INITIAL_BACKOFF_MS);
    }
}
