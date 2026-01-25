use std::sync::Arc;
use tracing::{info, warn};

use crate::models::{ActivityData, ActivityEntry, ActivityType, DailyEarnings, EarningsSummary, JobStats};
use crate::services::DatabaseService;

/// Stats service that encapsulates all statistics-related business logic
pub struct StatsService;

impl StatsService {
    /// Get earnings summary from local SQLite cache
    pub async fn get_earnings(database: &Arc<DatabaseService>) -> EarningsSummary {
        match database.get_earnings_summary().await {
            Ok(Some(summary)) => summary,
            Ok(None) => {
                // No cached earnings yet
                EarningsSummary::default()
            }
            Err(e) => {
                warn!("Failed to read earnings from database: {}", e);
                EarningsSummary::default()
            }
        }
    }

    /// Get job statistics from local SQLite database
    pub async fn get_job_stats(database: &Arc<DatabaseService>) -> JobStats {
        match database.get_job_stats().await {
            Ok(stats) => stats,
            Err(e) => {
                warn!("Failed to read job stats from database: {}", e);
                JobStats::default()
            }
        }
    }

    /// Get activity log from local SQLite database
    pub async fn get_activity_log(
        database: &Arc<DatabaseService>,
        limit: u32,
    ) -> Vec<ActivityEntry> {
        match database.get_activity_log(limit).await {
            Ok(entries) => entries,
            Err(e) => {
                warn!("Failed to read activity log from database: {}", e);
                vec![]
            }
        }
    }

    /// Get daily earnings history from local SQLite database
    pub async fn get_daily_earnings(
        database: &Arc<DatabaseService>,
        days: u32,
    ) -> Vec<DailyEarnings> {
        match database.get_daily_earnings(days).await {
            Ok(earnings) => earnings,
            Err(e) => {
                warn!("Failed to read daily earnings from database: {}", e);
                vec![]
            }
        }
    }

    /// Clear activity log
    pub async fn clear_activity_log(database: &Arc<DatabaseService>) -> Result<(), String> {
        database
            .clear_activity_log()
            .await
            .map_err(|e| format!("Failed to clear activity log: {}", e))
    }

    /// Record a job completion to the database
    pub async fn record_job_completion(
        database: &Arc<DatabaseService>,
        job_id: &str,
        resolution: &str,
        steps: u32,
        time_ms: u32,
        images: u32,
    ) {
        // Record job stats
        if let Err(e) = database.record_job_completed(time_ms, images).await {
            warn!("Failed to record job completion stats: {}", e);
        }

        // Record activity entry
        let entry = ActivityEntry {
            id: uuid::Uuid::new_v4().to_string(),
            activity_type: ActivityType::JobCompleted,
            timestamp: chrono::Utc::now().timestamp_millis(),
            data: ActivityData::JobCompleted {
                job_id: job_id.to_string(),
                resolution: resolution.to_string(),
                steps,
                time_ms,
            },
        };

        if let Err(e) = database.add_activity(&entry).await {
            warn!("Failed to record job completion activity: {}", e);
        } else {
            info!("Recorded job completion for {} in database", job_id);
        }
    }

    /// Record a job failure to the database
    pub async fn record_job_failure(
        database: &Arc<DatabaseService>,
        job_id: &str,
        error: &str,
    ) {
        // Record job stats
        if let Err(e) = database.record_job_failed().await {
            warn!("Failed to record job failure stats: {}", e);
        }

        // Record activity entry
        let entry = ActivityEntry {
            id: uuid::Uuid::new_v4().to_string(),
            activity_type: ActivityType::JobFailed,
            timestamp: chrono::Utc::now().timestamp_millis(),
            data: ActivityData::JobFailed {
                job_id: job_id.to_string(),
                error: error.to_string(),
            },
        };

        if let Err(e) = database.add_activity(&entry).await {
            warn!("Failed to record job failure activity: {}", e);
        } else {
            info!("Recorded job failure for {} in database", job_id);
        }
    }

    /// Record worker state change to the database
    pub async fn record_worker_state_change(
        database: &Arc<DatabaseService>,
        from: &str,
        to: &str,
    ) {
        let activity_type = if to == "paused" {
            ActivityType::WorkerPaused
        } else if to == "active" || to == "running" {
            ActivityType::WorkerResumed
        } else {
            return; // Only log pause/resume events
        };

        let entry = ActivityEntry {
            id: uuid::Uuid::new_v4().to_string(),
            activity_type,
            timestamp: chrono::Utc::now().timestamp_millis(),
            data: ActivityData::WorkerStateChange {
                from: from.to_string(),
                to: to.to_string(),
            },
        };

        if let Err(e) = database.add_activity(&entry).await {
            warn!("Failed to record worker state change activity: {}", e);
        }
    }

    /// Record gaming mode state change to the database
    pub async fn record_gaming_mode_change(
        database: &Arc<DatabaseService>,
        enabled: bool,
        duration_minutes: Option<u32>,
    ) {
        let activity_type = if enabled {
            ActivityType::GamingModeEnabled
        } else {
            ActivityType::GamingModeDisabled
        };

        let entry = ActivityEntry {
            id: uuid::Uuid::new_v4().to_string(),
            activity_type,
            timestamp: chrono::Utc::now().timestamp_millis(),
            data: ActivityData::GamingMode { duration_minutes },
        };

        if let Err(e) = database.add_activity(&entry).await {
            warn!("Failed to record gaming mode change activity: {}", e);
        }
    }

    /// Record model downloaded to the database
    pub async fn record_model_downloaded(
        database: &Arc<DatabaseService>,
        model_id: &str,
        model_name: &str,
    ) {
        let entry = ActivityEntry {
            id: uuid::Uuid::new_v4().to_string(),
            activity_type: ActivityType::ModelDownloaded,
            timestamp: chrono::Utc::now().timestamp_millis(),
            data: ActivityData::ModelDownloaded {
                model_id: model_id.to_string(),
                model_name: model_name.to_string(),
            },
        };

        if let Err(e) = database.add_activity(&entry).await {
            warn!("Failed to record model downloaded activity: {}", e);
        } else {
            info!("Recorded model download {} in database", model_name);
        }
    }

    /// Record error to the database
    pub async fn record_error(database: &Arc<DatabaseService>, message: &str) {
        let entry = ActivityEntry {
            id: uuid::Uuid::new_v4().to_string(),
            activity_type: ActivityType::Error,
            timestamp: chrono::Utc::now().timestamp_millis(),
            data: ActivityData::Error {
                message: message.to_string(),
            },
        };

        if let Err(e) = database.add_activity(&entry).await {
            warn!("Failed to record error activity: {}", e);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // These tests would require mocking the DatabaseService
    // For now, we provide basic structural tests

    #[test]
    fn test_stats_service_exists() {
        // Ensure the service struct exists
        let _ = StatsService;
    }
}
