use serde::{Deserialize, Serialize};
use specta::Type;
use std::time::{Duration, Instant};
use tauri::State;
use tracing::{info, warn};

use crate::state::AppState;

/// Status of the earnings fetch operation
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Type)]
#[serde(rename_all = "snake_case")]
pub enum EarningsFetchStatus {
    /// Successfully fetched fresh data
    Success,
    /// Network error, showing cached/stale data
    Stale,
    /// Network error, no cached data available
    Error,
    /// No earnings yet (zero earnings, successfully fetched)
    NoEarningsYet,
}

/// Earnings summary for the worker
#[derive(Debug, Clone, Serialize, Type)]
pub struct EarningsSummary {
    pub total_credits: u64,
    pub pending_credits: u64,
    pub available_credits: u64,
    pub session_credits: u64,
    pub total_jobs: u64,
    pub session_jobs: u64,
    pub successful_jobs: u64,
    pub failed_jobs: u64,
    /// Status of the fetch operation
    pub fetch_status: EarningsFetchStatus,
    /// Error message if fetch failed
    pub error_message: Option<String>,
    /// Timestamp of last successful fetch (Unix millis)
    pub last_fetched_at: Option<u64>,
}

/// Cached earnings data
#[derive(Debug, Clone)]
pub struct CachedEarnings {
    pub summary: EarningsSummary,
    pub fetched_at: Instant,
}

/// Retry configuration with exponential backoff
const MAX_RETRIES: u32 = 3;
const INITIAL_BACKOFF_MS: u64 = 500;
const MAX_BACKOFF_MS: u64 = 4000;

/// Helper function to fetch earnings with retry logic
async fn fetch_earnings_with_retry(
    state: &State<'_, AppState>,
) -> Result<crate::network::messages::WorkerEarnings, String> {
    let mut last_error = String::new();
    let mut backoff_ms = INITIAL_BACKOFF_MS;

    for attempt in 0..MAX_RETRIES {
        if attempt > 0 {
            info!("Retry attempt {} after {}ms backoff", attempt, backoff_ms);
            tokio::time::sleep(Duration::from_millis(backoff_ms)).await;
            backoff_ms = (backoff_ms * 2).min(MAX_BACKOFF_MS);
        }

        let network = state.network_client.lock().await;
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
#[tauri::command]
pub async fn get_earnings_summary(state: State<'_, AppState>) -> Result<EarningsSummary, String> {
    let now_millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    // Try to fetch from coordinator with retries
    match fetch_earnings_with_retry(&state).await {
        Ok(earnings) => {
            info!("Fetched earnings from coordinator");

            // Determine if this is "no earnings yet" vs actual earnings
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
                session_credits: 0, // Session tracking done locally
                total_jobs: earnings.total_jobs as u64,
                session_jobs: 0,
                // Backend doesn't provide successful/failed breakdown, use total for successful
                successful_jobs: earnings.total_jobs as u64,
                failed_jobs: 0,
                fetch_status,
                error_message: None,
                last_fetched_at: Some(now_millis),
            };

            // Cache the successful result in memory
            *state.cached_earnings.write().await = Some(CachedEarnings {
                summary: summary.clone(),
                fetched_at: Instant::now(),
            });

            // Also persist earnings to SQLite for offline viewing
            // Convert to the stats model format for persistence
            let stats_summary = crate::models::EarningsSummary {
                today_cents: 0, // These fields come from daily earnings aggregation
                this_week_cents: 0,
                this_month_cents: 0,
                all_time_cents: earnings.credits_earned as u32,
                pending_payout_cents: earnings.credits_pending as u32,
            };
            if let Err(e) = state.database.save_earnings_summary(&stats_summary).await {
                warn!("Failed to persist earnings to database: {}", e);
            }

            Ok(summary)
        }
        Err(e) => {
            warn!("Could not fetch earnings from coordinator after {} retries: {}", MAX_RETRIES, e);

            // Try to return cached data if available
            let cached = state.cached_earnings.read().await;
            if let Some(cached_earnings) = cached.as_ref() {
                let cached_at_millis = cached_earnings.summary.last_fetched_at;
                info!("Returning stale cached earnings data");

                Ok(EarningsSummary {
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
                })
            } else {
                // No cached data, return error state
                warn!("No cached earnings data available");
                Ok(EarningsSummary {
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
                })
            }
        }
    }
}

/// Payout request result
#[derive(Debug, Clone, Serialize, Type)]
pub struct PayoutResult {
    pub transaction_id: String,
    pub status: String,
    pub estimated_completion: Option<u64>,
    pub message: Option<String>,
}

/// Request payout of available earnings
#[tauri::command]
pub async fn request_payout(
    amount: u64,
    wallet_address: String,
    state: State<'_, AppState>,
) -> Result<PayoutResult, String> {
    info!("Requesting payout of {} credits to {}", amount, wallet_address);

    // Validate amount
    if amount == 0 {
        return Err("Payout amount must be greater than zero".to_string());
    }

    // Validate wallet address format (basic check)
    if wallet_address.trim().is_empty() {
        return Err("Wallet address cannot be empty".to_string());
    }

    let network = state.network_client.lock().await;
    let response = network.request_payout(amount, &wallet_address).await?;

    let status_str = match response.status {
        crate::network::messages::PayoutStatus::Pending => "pending",
        crate::network::messages::PayoutStatus::Processing => "processing",
        crate::network::messages::PayoutStatus::Completed => "completed",
        crate::network::messages::PayoutStatus::Failed => "failed",
        crate::network::messages::PayoutStatus::Cancelled => "cancelled",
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

/// Earnings history entry for the frontend
#[derive(Debug, Clone, Serialize, Type)]
pub struct EarningsHistoryItem {
    pub timestamp: u64,
    pub credits: u64,
    pub job_id: String,
    pub model: String,
    pub entry_type: String,
}

/// Earnings history result
#[derive(Debug, Clone, Serialize, Type)]
pub struct EarningsHistoryResult {
    pub entries: Vec<EarningsHistoryItem>,
    pub total_count: u64,
    pub has_more: bool,
}

/// Get earnings history
#[tauri::command]
pub async fn get_earnings_history(
    limit: Option<u32>,
    offset: Option<u32>,
    state: State<'_, AppState>,
) -> Result<EarningsHistoryResult, String> {
    info!(
        "Fetching earnings history (limit: {:?}, offset: {:?})",
        limit, offset
    );

    let network = state.network_client.lock().await;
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

/// Calculate available credits from total and pending
/// This is a pure function that can be easily tested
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

#[cfg(test)]
mod tests {
    use super::*;

    // EarningsFetchStatus Tests

    #[test]
    fn test_earnings_fetch_status_equality() {
        assert_eq!(EarningsFetchStatus::Success, EarningsFetchStatus::Success);
        assert_eq!(EarningsFetchStatus::Stale, EarningsFetchStatus::Stale);
        assert_eq!(EarningsFetchStatus::Error, EarningsFetchStatus::Error);
        assert_eq!(EarningsFetchStatus::NoEarningsYet, EarningsFetchStatus::NoEarningsYet);

        assert_ne!(EarningsFetchStatus::Success, EarningsFetchStatus::Error);
    }

    // Calculate Available Credits Tests

    #[test]
    fn test_calculate_available_credits_normal() {
        assert_eq!(calculate_available_credits(10000, 2500), 7500);
    }

    #[test]
    fn test_calculate_available_credits_zero_pending() {
        assert_eq!(calculate_available_credits(5000, 0), 5000);
    }

    #[test]
    fn test_calculate_available_credits_all_pending() {
        assert_eq!(calculate_available_credits(3000, 3000), 0);
    }

    #[test]
    fn test_calculate_available_credits_zero_total() {
        assert_eq!(calculate_available_credits(0, 0), 0);
    }

    #[test]
    fn test_calculate_available_credits_overflow_protection() {
        // When pending is greater than total (edge case/error condition)
        // saturating_sub should return 0, not overflow
        assert_eq!(calculate_available_credits(100, 200), 0);
    }

    #[test]
    fn test_calculate_available_credits_large_values() {
        let total: u64 = 1_000_000_000; // 1 billion
        let pending: u64 = 250_000_000; // 250 million
        assert_eq!(calculate_available_credits(total, pending), 750_000_000);
    }

    #[test]
    fn test_calculate_available_credits_max_u64() {
        let total: u64 = u64::MAX;
        let pending: u64 = 1;
        assert_eq!(calculate_available_credits(total, pending), u64::MAX - 1);
    }

    // Determine Fetch Status Tests

    #[test]
    fn test_determine_fetch_status_success_with_earnings() {
        let status = determine_fetch_status(1000, 5);
        assert_eq!(status, EarningsFetchStatus::Success);
    }

    #[test]
    fn test_determine_fetch_status_success_with_jobs_only() {
        let status = determine_fetch_status(0, 5);
        assert_eq!(status, EarningsFetchStatus::Success);
    }

    #[test]
    fn test_determine_fetch_status_success_with_earnings_only() {
        let status = determine_fetch_status(1000, 0);
        assert_eq!(status, EarningsFetchStatus::Success);
    }

    #[test]
    fn test_determine_fetch_status_no_earnings_yet() {
        let status = determine_fetch_status(0, 0);
        assert_eq!(status, EarningsFetchStatus::NoEarningsYet);
    }

    // EarningsSummary Tests

    #[test]
    fn test_earnings_summary_creation() {
        let summary = EarningsSummary {
            total_credits: 10000,
            pending_credits: 2500,
            available_credits: 7500,
            session_credits: 500,
            total_jobs: 100,
            session_jobs: 5,
            successful_jobs: 95,
            failed_jobs: 5,
            fetch_status: EarningsFetchStatus::Success,
            error_message: None,
            last_fetched_at: Some(1234567890),
        };

        assert_eq!(summary.total_credits, 10000);
        assert_eq!(summary.pending_credits, 2500);
        assert_eq!(summary.available_credits, 7500);
        assert_eq!(summary.session_credits, 500);
        assert_eq!(summary.total_jobs, 100);
        assert_eq!(summary.session_jobs, 5);
        assert_eq!(summary.successful_jobs, 95);
        assert_eq!(summary.failed_jobs, 5);
        assert_eq!(summary.fetch_status, EarningsFetchStatus::Success);
        assert!(summary.error_message.is_none());
        assert_eq!(summary.last_fetched_at, Some(1234567890));
    }

    #[test]
    fn test_earnings_summary_with_error() {
        let summary = EarningsSummary {
            total_credits: 0,
            pending_credits: 0,
            available_credits: 0,
            session_credits: 0,
            total_jobs: 0,
            session_jobs: 0,
            successful_jobs: 0,
            failed_jobs: 0,
            fetch_status: EarningsFetchStatus::Error,
            error_message: Some("Network timeout".to_string()),
            last_fetched_at: None,
        };

        assert_eq!(summary.fetch_status, EarningsFetchStatus::Error);
        assert_eq!(summary.error_message, Some("Network timeout".to_string()));
        assert!(summary.last_fetched_at.is_none());
    }

    #[test]
    fn test_earnings_summary_stale_status() {
        let summary = EarningsSummary {
            total_credits: 5000,
            pending_credits: 1000,
            available_credits: 4000,
            session_credits: 0,
            total_jobs: 50,
            session_jobs: 0,
            successful_jobs: 48,
            failed_jobs: 2,
            fetch_status: EarningsFetchStatus::Stale,
            error_message: Some("Network error: timeout. Showing cached data.".to_string()),
            last_fetched_at: Some(1234567890),
        };

        assert_eq!(summary.fetch_status, EarningsFetchStatus::Stale);
        assert!(summary.error_message.is_some());
        // Stale data should still have cached values
        assert_eq!(summary.total_credits, 5000);
    }

    // Serialization Tests

    #[test]
    fn test_earnings_fetch_status_serialization() {
        let success = EarningsFetchStatus::Success;
        let json = serde_json::to_string(&success).unwrap();
        assert_eq!(json, "\"success\"");

        let stale = EarningsFetchStatus::Stale;
        let json = serde_json::to_string(&stale).unwrap();
        assert_eq!(json, "\"stale\"");

        let error = EarningsFetchStatus::Error;
        let json = serde_json::to_string(&error).unwrap();
        assert_eq!(json, "\"error\"");

        let no_earnings = EarningsFetchStatus::NoEarningsYet;
        let json = serde_json::to_string(&no_earnings).unwrap();
        assert_eq!(json, "\"no_earnings_yet\"");
    }

    #[test]
    fn test_earnings_fetch_status_deserialization() {
        let success: EarningsFetchStatus = serde_json::from_str("\"success\"").unwrap();
        assert_eq!(success, EarningsFetchStatus::Success);

        let stale: EarningsFetchStatus = serde_json::from_str("\"stale\"").unwrap();
        assert_eq!(stale, EarningsFetchStatus::Stale);

        let error: EarningsFetchStatus = serde_json::from_str("\"error\"").unwrap();
        assert_eq!(error, EarningsFetchStatus::Error);

        let no_earnings: EarningsFetchStatus = serde_json::from_str("\"no_earnings_yet\"").unwrap();
        assert_eq!(no_earnings, EarningsFetchStatus::NoEarningsYet);
    }

    #[test]
    fn test_earnings_summary_serialization() {
        let summary = EarningsSummary {
            total_credits: 100,
            pending_credits: 25,
            available_credits: 75,
            session_credits: 10,
            total_jobs: 5,
            session_jobs: 1,
            successful_jobs: 4,
            failed_jobs: 1,
            fetch_status: EarningsFetchStatus::Success,
            error_message: None,
            last_fetched_at: Some(1000),
        };

        let json = serde_json::to_string(&summary).unwrap();
        assert!(json.contains("\"total_credits\":100"));
        assert!(json.contains("\"pending_credits\":25"));
        assert!(json.contains("\"available_credits\":75"));
        assert!(json.contains("\"fetch_status\":\"success\""));
    }

    // Consistency Tests

    #[test]
    fn test_earnings_values_consistency() {
        let total = 10000u64;
        let pending = 2500u64;
        let available = calculate_available_credits(total, pending);

        // Available should always equal total - pending (or 0 if negative)
        assert_eq!(available, 7500);
        assert_eq!(total - pending, available);
    }

    #[test]
    fn test_job_counts_consistency() {
        let summary = EarningsSummary {
            total_credits: 1000,
            pending_credits: 0,
            available_credits: 1000,
            session_credits: 100,
            total_jobs: 100,
            session_jobs: 10,
            successful_jobs: 90,
            failed_jobs: 10,
            fetch_status: EarningsFetchStatus::Success,
            error_message: None,
            last_fetched_at: Some(1234567890),
        };

        // Successful + failed should equal total (assuming all jobs are accounted for)
        assert_eq!(summary.successful_jobs + summary.failed_jobs, summary.total_jobs);
    }

    // Retry Configuration Tests

    #[test]
    fn test_retry_constants() {
        assert!(MAX_RETRIES > 0);
        assert!(INITIAL_BACKOFF_MS > 0);
        assert!(MAX_BACKOFF_MS > INITIAL_BACKOFF_MS);
        assert!(MAX_BACKOFF_MS >= INITIAL_BACKOFF_MS * 2u64.pow(MAX_RETRIES - 1));
    }

    #[test]
    fn test_exponential_backoff_calculation() {
        // Verify backoff doubles each time (up to max)
        let mut backoff = INITIAL_BACKOFF_MS;

        for _ in 1..MAX_RETRIES {
            let next_backoff = (backoff * 2).min(MAX_BACKOFF_MS);
            assert!(next_backoff >= backoff);
            backoff = next_backoff;
        }

        // Final backoff should not exceed max
        assert!(backoff <= MAX_BACKOFF_MS);
    }
}
