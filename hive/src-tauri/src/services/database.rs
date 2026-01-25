//! SQLite persistence layer for earnings, activity logs, and job stats.
//!
//! # Data Strategy
//! This database is LOCAL-ONLY. Earnings shown are cached snapshots from the coordinator.
//! The coordinator is authoritative for earnings - this local DB provides:
//! - Offline viewing of last-known earnings
//! - Historical activity logs for troubleshooting
//! - Job statistics aggregation
//!
//! # Error Handling
//! - DB corruption: Auto-recreate with warning to user, data loss accepted
//! - DB locked: Retry with exponential backoff, fail gracefully after 3 attempts
//! - Missing tables: Run migrations to create them

use chrono::Utc;
use sqlx::{sqlite::SqlitePoolOptions, Pool, Sqlite, Row};
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::RwLock;
use tracing::{info, warn};

use crate::models::{ActivityData, ActivityEntry, ActivityType, DailyEarnings, EarningsSummary, JobStats};

/// Database file name
const DB_FILE_NAME: &str = "hive_data.db";

/// Current schema version for migrations
const SCHEMA_VERSION: i32 = 1;

/// Max retries for locked database
const MAX_LOCK_RETRIES: u32 = 3;

/// Database service errors
#[derive(Debug)]
pub enum DatabaseError {
    ConnectionFailed(String),
    QueryFailed(String),
    MigrationFailed(String),
    Corrupted(String),
    Locked(String),
}

impl std::fmt::Display for DatabaseError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            DatabaseError::ConnectionFailed(e) => write!(f, "Database connection failed: {}", e),
            DatabaseError::QueryFailed(e) => write!(f, "Database query failed: {}", e),
            DatabaseError::MigrationFailed(e) => write!(f, "Database migration failed: {}", e),
            DatabaseError::Corrupted(e) => write!(f, "Database corrupted: {}", e),
            DatabaseError::Locked(e) => write!(f, "Database locked: {}", e),
        }
    }
}

impl std::error::Error for DatabaseError {}

/// Database service for local persistence
pub struct DatabaseService {
    pool: Arc<RwLock<Option<Pool<Sqlite>>>>,
    db_path: PathBuf,
}

impl DatabaseService {
    /// Create a new database service
    pub fn new(data_dir: PathBuf) -> Self {
        let db_path = data_dir.join(DB_FILE_NAME);
        Self {
            pool: Arc::new(RwLock::new(None)),
            db_path,
        }
    }

    /// Initialize the database connection and run migrations
    pub async fn initialize(&self) -> Result<(), DatabaseError> {
        info!("Initializing database at {:?}", self.db_path);

        // Ensure parent directory exists
        if let Some(parent) = self.db_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| {
                DatabaseError::ConnectionFailed(format!("Failed to create data directory: {}", e))
            })?;
        }

        // Build connection string
        let db_url = format!("sqlite:{}?mode=rwc", self.db_path.display());

        // Create connection pool with retry for locked DB
        let pool = self.create_pool_with_retry(&db_url).await?;

        // Run migrations
        self.run_migrations(&pool).await?;

        // Store the pool
        *self.pool.write().await = Some(pool);

        info!("Database initialized successfully");
        Ok(())
    }

    /// Create connection pool with retry logic for locked database
    async fn create_pool_with_retry(&self, db_url: &str) -> Result<Pool<Sqlite>, DatabaseError> {
        let mut last_error = String::new();
        let mut backoff_ms = 100u64;

        for attempt in 0..MAX_LOCK_RETRIES {
            if attempt > 0 {
                warn!("Database connection retry attempt {} after {}ms", attempt + 1, backoff_ms);
                tokio::time::sleep(tokio::time::Duration::from_millis(backoff_ms)).await;
                backoff_ms *= 2;
            }

            match SqlitePoolOptions::new()
                .max_connections(5)
                .acquire_timeout(tokio::time::Duration::from_secs(5))
                .connect(db_url)
                .await
            {
                Ok(pool) => return Ok(pool),
                Err(e) => {
                    let error_str = e.to_string();
                    if error_str.contains("locked") || error_str.contains("busy") {
                        last_error = error_str;
                        continue;
                    }
                    // Check for corruption
                    if error_str.contains("corrupt") || error_str.contains("malformed") {
                        warn!("Database appears corrupted, attempting to recreate");
                        return self.handle_corruption(db_url).await;
                    }
                    return Err(DatabaseError::ConnectionFailed(error_str));
                }
            }
        }

        Err(DatabaseError::Locked(format!(
            "Database locked after {} retries: {}",
            MAX_LOCK_RETRIES, last_error
        )))
    }

    /// Handle database corruption by recreating
    async fn handle_corruption(&self, db_url: &str) -> Result<Pool<Sqlite>, DatabaseError> {
        warn!("Recreating corrupted database - data will be lost");

        // Backup corrupted file
        let backup_path = self.db_path.with_extension("db.corrupted");
        if self.db_path.exists() {
            let _ = std::fs::rename(&self.db_path, &backup_path);
        }

        // Create fresh database
        SqlitePoolOptions::new()
            .max_connections(5)
            .acquire_timeout(tokio::time::Duration::from_secs(5))
            .connect(db_url)
            .await
            .map_err(|e| DatabaseError::Corrupted(format!(
                "Failed to recreate database after corruption: {}", e
            )))
    }

    /// Run database migrations
    async fn run_migrations(&self, pool: &Pool<Sqlite>) -> Result<(), DatabaseError> {
        // Create schema version table if not exists
        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS schema_version (
                version INTEGER PRIMARY KEY,
                applied_at TEXT NOT NULL
            )
            "#,
        )
        .execute(pool)
        .await
        .map_err(|e| DatabaseError::MigrationFailed(e.to_string()))?;

        // Check current version
        let current_version: i32 = sqlx::query_scalar("SELECT COALESCE(MAX(version), 0) FROM schema_version")
            .fetch_one(pool)
            .await
            .unwrap_or(0);

        info!("Current schema version: {}, target: {}", current_version, SCHEMA_VERSION);

        // Apply migrations
        if current_version < 1 {
            self.migrate_v1(pool).await?;
        }

        Ok(())
    }

    /// Migration v1: Initial schema
    async fn migrate_v1(&self, pool: &Pool<Sqlite>) -> Result<(), DatabaseError> {
        info!("Applying migration v1: Initial schema");

        // Daily earnings table (cached from coordinator)
        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS daily_earnings (
                date TEXT PRIMARY KEY,
                cents INTEGER NOT NULL DEFAULT 0,
                jobs_completed INTEGER NOT NULL DEFAULT 0,
                active_seconds INTEGER NOT NULL DEFAULT 0,
                synced_at TEXT NOT NULL
            )
            "#,
        )
        .execute(pool)
        .await
        .map_err(|e| DatabaseError::MigrationFailed(e.to_string()))?;

        // Earnings summary cache (latest snapshot from coordinator)
        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS earnings_summary_cache (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                today_cents INTEGER NOT NULL DEFAULT 0,
                this_week_cents INTEGER NOT NULL DEFAULT 0,
                this_month_cents INTEGER NOT NULL DEFAULT 0,
                all_time_cents INTEGER NOT NULL DEFAULT 0,
                pending_payout_cents INTEGER NOT NULL DEFAULT 0,
                synced_at TEXT NOT NULL
            )
            "#,
        )
        .execute(pool)
        .await
        .map_err(|e| DatabaseError::MigrationFailed(e.to_string()))?;

        // Job stats (local tracking)
        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS job_stats (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                total_completed INTEGER NOT NULL DEFAULT 0,
                today_completed INTEGER NOT NULL DEFAULT 0,
                total_failed INTEGER NOT NULL DEFAULT 0,
                average_time_ms INTEGER NOT NULL DEFAULT 0,
                total_images INTEGER NOT NULL DEFAULT 0,
                today_images INTEGER NOT NULL DEFAULT 0,
                last_reset_date TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            "#,
        )
        .execute(pool)
        .await
        .map_err(|e| DatabaseError::MigrationFailed(e.to_string()))?;

        // Activity log
        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS activity_log (
                id TEXT PRIMARY KEY,
                activity_type TEXT NOT NULL,
                timestamp INTEGER NOT NULL,
                data_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            "#,
        )
        .execute(pool)
        .await
        .map_err(|e| DatabaseError::MigrationFailed(e.to_string()))?;

        // Index for activity log queries
        sqlx::query(
            r#"
            CREATE INDEX IF NOT EXISTS idx_activity_log_timestamp
            ON activity_log(timestamp DESC)
            "#,
        )
        .execute(pool)
        .await
        .map_err(|e| DatabaseError::MigrationFailed(e.to_string()))?;

        // Record migration
        let now = Utc::now().to_rfc3339();
        sqlx::query("INSERT INTO schema_version (version, applied_at) VALUES (1, ?)")
            .bind(&now)
            .execute(pool)
            .await
            .map_err(|e| DatabaseError::MigrationFailed(e.to_string()))?;

        info!("Migration v1 applied successfully");
        Ok(())
    }

    /// Get the database pool, initializing if needed
    async fn get_pool(&self) -> Result<Pool<Sqlite>, DatabaseError> {
        let pool_guard = self.pool.read().await;
        if let Some(pool) = pool_guard.as_ref() {
            return Ok(pool.clone());
        }
        drop(pool_guard);

        // Initialize if not yet done
        self.initialize().await?;

        let pool_guard = self.pool.read().await;
        pool_guard
            .as_ref()
            .cloned()
            .ok_or_else(|| DatabaseError::ConnectionFailed("Pool not initialized".to_string()))
    }

    // ==================== EARNINGS ====================

    /// Save earnings summary (cached from coordinator)
    pub async fn save_earnings_summary(&self, summary: &EarningsSummary) -> Result<(), DatabaseError> {
        let pool = self.get_pool().await?;
        let now = Utc::now().to_rfc3339();

        sqlx::query(
            r#"
            INSERT OR REPLACE INTO earnings_summary_cache
            (id, today_cents, this_week_cents, this_month_cents, all_time_cents, pending_payout_cents, synced_at)
            VALUES (1, ?, ?, ?, ?, ?, ?)
            "#,
        )
        .bind(summary.today_cents as i64)
        .bind(summary.this_week_cents as i64)
        .bind(summary.this_month_cents as i64)
        .bind(summary.all_time_cents as i64)
        .bind(summary.pending_payout_cents as i64)
        .bind(&now)
        .execute(&pool)
        .await
        .map_err(|e| DatabaseError::QueryFailed(e.to_string()))?;

        Ok(())
    }

    /// Get cached earnings summary
    pub async fn get_earnings_summary(&self) -> Result<Option<EarningsSummary>, DatabaseError> {
        let pool = self.get_pool().await?;

        let row = sqlx::query(
            r#"
            SELECT today_cents, this_week_cents, this_month_cents, all_time_cents, pending_payout_cents
            FROM earnings_summary_cache WHERE id = 1
            "#,
        )
        .fetch_optional(&pool)
        .await
        .map_err(|e| DatabaseError::QueryFailed(e.to_string()))?;

        Ok(row.map(|r| EarningsSummary {
            today_cents: r.get::<i64, _>("today_cents") as u32,
            this_week_cents: r.get::<i64, _>("this_week_cents") as u32,
            this_month_cents: r.get::<i64, _>("this_month_cents") as u32,
            all_time_cents: r.get::<i64, _>("all_time_cents") as u32,
            pending_payout_cents: r.get::<i64, _>("pending_payout_cents") as u32,
        }))
    }

    /// Save daily earnings record
    pub async fn save_daily_earnings(&self, daily: &DailyEarnings) -> Result<(), DatabaseError> {
        let pool = self.get_pool().await?;
        let now = Utc::now().to_rfc3339();

        sqlx::query(
            r#"
            INSERT OR REPLACE INTO daily_earnings
            (date, cents, jobs_completed, active_seconds, synced_at)
            VALUES (?, ?, ?, ?, ?)
            "#,
        )
        .bind(&daily.date)
        .bind(daily.cents as i64)
        .bind(daily.jobs_completed as i64)
        .bind(daily.active_seconds as i64)
        .bind(&now)
        .execute(&pool)
        .await
        .map_err(|e| DatabaseError::QueryFailed(e.to_string()))?;

        Ok(())
    }

    /// Get daily earnings for the last N days
    pub async fn get_daily_earnings(&self, days: u32) -> Result<Vec<DailyEarnings>, DatabaseError> {
        let pool = self.get_pool().await?;

        let rows = sqlx::query(
            r#"
            SELECT date, cents, jobs_completed, active_seconds
            FROM daily_earnings
            ORDER BY date DESC
            LIMIT ?
            "#,
        )
        .bind(days as i64)
        .fetch_all(&pool)
        .await
        .map_err(|e| DatabaseError::QueryFailed(e.to_string()))?;

        Ok(rows
            .into_iter()
            .map(|r| DailyEarnings {
                date: r.get("date"),
                cents: r.get::<i64, _>("cents") as u32,
                jobs_completed: r.get::<i64, _>("jobs_completed") as u32,
                active_seconds: r.get::<i64, _>("active_seconds") as u32,
            })
            .collect())
    }

    // ==================== JOB STATS ====================

    /// Get job stats, initializing if needed
    pub async fn get_job_stats(&self) -> Result<JobStats, DatabaseError> {
        let pool = self.get_pool().await?;
        let today = Utc::now().format("%Y-%m-%d").to_string();

        // First, check if we need to reset daily counters
        let row = sqlx::query(
            r#"
            SELECT total_completed, today_completed, total_failed, average_time_ms,
                   total_images, today_images, last_reset_date
            FROM job_stats WHERE id = 1
            "#,
        )
        .fetch_optional(&pool)
        .await
        .map_err(|e| DatabaseError::QueryFailed(e.to_string()))?;

        match row {
            Some(r) => {
                let last_reset: String = r.get("last_reset_date");
                let mut stats = JobStats {
                    total_completed: r.get::<i64, _>("total_completed") as u32,
                    today_completed: r.get::<i64, _>("today_completed") as u32,
                    total_failed: r.get::<i64, _>("total_failed") as u32,
                    average_time_ms: r.get::<i64, _>("average_time_ms") as u32,
                    total_images: r.get::<i64, _>("total_images") as u32,
                    today_images: r.get::<i64, _>("today_images") as u32,
                };

                // Reset daily counters if new day
                if last_reset != today {
                    stats.today_completed = 0;
                    stats.today_images = 0;
                    self.save_job_stats(&stats).await?;
                }

                Ok(stats)
            }
            None => {
                // Initialize with defaults
                let stats = JobStats::default();
                self.save_job_stats(&stats).await?;
                Ok(stats)
            }
        }
    }

    /// Save job stats
    pub async fn save_job_stats(&self, stats: &JobStats) -> Result<(), DatabaseError> {
        let pool = self.get_pool().await?;
        let today = Utc::now().format("%Y-%m-%d").to_string();
        let now = Utc::now().to_rfc3339();

        sqlx::query(
            r#"
            INSERT OR REPLACE INTO job_stats
            (id, total_completed, today_completed, total_failed, average_time_ms,
             total_images, today_images, last_reset_date, updated_at)
            VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
            "#,
        )
        .bind(stats.total_completed as i64)
        .bind(stats.today_completed as i64)
        .bind(stats.total_failed as i64)
        .bind(stats.average_time_ms as i64)
        .bind(stats.total_images as i64)
        .bind(stats.today_images as i64)
        .bind(&today)
        .bind(&now)
        .execute(&pool)
        .await
        .map_err(|e| DatabaseError::QueryFailed(e.to_string()))?;

        Ok(())
    }

    /// Increment job completed counter
    pub async fn record_job_completed(&self, time_ms: u32, images: u32) -> Result<(), DatabaseError> {
        let mut stats = self.get_job_stats().await?;

        // Update running average
        let total_jobs = stats.total_completed + 1;
        stats.average_time_ms = ((stats.average_time_ms as u64 * stats.total_completed as u64
            + time_ms as u64)
            / total_jobs as u64) as u32;

        stats.total_completed = total_jobs;
        stats.today_completed += 1;
        stats.total_images += images;
        stats.today_images += images;

        self.save_job_stats(&stats).await
    }

    /// Increment job failed counter
    pub async fn record_job_failed(&self) -> Result<(), DatabaseError> {
        let mut stats = self.get_job_stats().await?;
        stats.total_failed += 1;
        self.save_job_stats(&stats).await
    }

    // ==================== ACTIVITY LOG ====================

    /// Add an activity entry
    pub async fn add_activity(&self, entry: &ActivityEntry) -> Result<(), DatabaseError> {
        let pool = self.get_pool().await?;
        let now = Utc::now().to_rfc3339();

        let activity_type_str = match entry.activity_type {
            ActivityType::JobCompleted => "job_completed",
            ActivityType::JobFailed => "job_failed",
            ActivityType::EarningsReceived => "earnings_received",
            ActivityType::WorkerPaused => "worker_paused",
            ActivityType::WorkerResumed => "worker_resumed",
            ActivityType::GamingModeEnabled => "gaming_mode_enabled",
            ActivityType::GamingModeDisabled => "gaming_mode_disabled",
            ActivityType::ModelDownloaded => "model_downloaded",
            ActivityType::Error => "error",
        };

        let data_json = serde_json::to_string(&entry.data)
            .map_err(|e| DatabaseError::QueryFailed(format!("Failed to serialize activity data: {}", e)))?;

        sqlx::query(
            r#"
            INSERT INTO activity_log (id, activity_type, timestamp, data_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            "#,
        )
        .bind(&entry.id)
        .bind(activity_type_str)
        .bind(entry.timestamp)
        .bind(&data_json)
        .bind(&now)
        .execute(&pool)
        .await
        .map_err(|e| DatabaseError::QueryFailed(e.to_string()))?;

        Ok(())
    }

    /// Get activity log entries
    pub async fn get_activity_log(&self, limit: u32) -> Result<Vec<ActivityEntry>, DatabaseError> {
        let pool = self.get_pool().await?;

        let rows = sqlx::query(
            r#"
            SELECT id, activity_type, timestamp, data_json
            FROM activity_log
            ORDER BY timestamp DESC
            LIMIT ?
            "#,
        )
        .bind(limit as i64)
        .fetch_all(&pool)
        .await
        .map_err(|e| DatabaseError::QueryFailed(e.to_string()))?;

        let mut entries = Vec::new();
        for r in rows {
            let activity_type_str: String = r.get("activity_type");
            let activity_type = match activity_type_str.as_str() {
                "job_completed" => ActivityType::JobCompleted,
                "job_failed" => ActivityType::JobFailed,
                "earnings_received" => ActivityType::EarningsReceived,
                "worker_paused" => ActivityType::WorkerPaused,
                "worker_resumed" => ActivityType::WorkerResumed,
                "gaming_mode_enabled" => ActivityType::GamingModeEnabled,
                "gaming_mode_disabled" => ActivityType::GamingModeDisabled,
                "model_downloaded" => ActivityType::ModelDownloaded,
                "error" => ActivityType::Error,
                _ => ActivityType::Error,
            };

            let data_json: String = r.get("data_json");
            let data: ActivityData = serde_json::from_str(&data_json).unwrap_or_default();

            entries.push(ActivityEntry {
                id: r.get("id"),
                activity_type,
                timestamp: r.get("timestamp"),
                data,
            });
        }

        Ok(entries)
    }

    /// Clear all activity log entries
    pub async fn clear_activity_log(&self) -> Result<(), DatabaseError> {
        let pool = self.get_pool().await?;

        sqlx::query("DELETE FROM activity_log")
            .execute(&pool)
            .await
            .map_err(|e| DatabaseError::QueryFailed(e.to_string()))?;

        Ok(())
    }

    /// Close the database connection
    pub async fn close(&self) {
        if let Some(pool) = self.pool.write().await.take() {
            pool.close().await;
            info!("Database connection closed");
        }
    }
}

impl Clone for DatabaseService {
    fn clone(&self) -> Self {
        Self {
            pool: self.pool.clone(),
            db_path: self.db_path.clone(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[tokio::test]
    async fn test_database_initialization() {
        let temp_dir = tempdir().unwrap();
        let db = DatabaseService::new(temp_dir.path().to_path_buf());

        db.initialize().await.unwrap();

        // Verify tables were created by attempting a query
        let stats = db.get_job_stats().await.unwrap();
        assert_eq!(stats.total_completed, 0);
    }

    #[tokio::test]
    async fn test_job_stats_persistence() {
        let temp_dir = tempdir().unwrap();
        let db = DatabaseService::new(temp_dir.path().to_path_buf());
        db.initialize().await.unwrap();

        // Record some jobs
        db.record_job_completed(1000, 1).await.unwrap();
        db.record_job_completed(2000, 2).await.unwrap();
        db.record_job_failed().await.unwrap();

        let stats = db.get_job_stats().await.unwrap();
        assert_eq!(stats.total_completed, 2);
        assert_eq!(stats.total_failed, 1);
        assert_eq!(stats.total_images, 3);
        assert_eq!(stats.average_time_ms, 1500); // (1000 + 2000) / 2
    }

    #[tokio::test]
    async fn test_activity_log() {
        let temp_dir = tempdir().unwrap();
        let db = DatabaseService::new(temp_dir.path().to_path_buf());
        db.initialize().await.unwrap();

        let entry = ActivityEntry {
            id: "test-1".to_string(),
            activity_type: ActivityType::JobCompleted,
            timestamp: 1234567890,
            data: ActivityData::JobCompleted {
                job_id: "job-1".to_string(),
                resolution: "512x512".to_string(),
                steps: 20,
                time_ms: 1000,
            },
        };

        db.add_activity(&entry).await.unwrap();

        let entries = db.get_activity_log(10).await.unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].id, "test-1");
    }

    #[tokio::test]
    async fn test_earnings_persistence() {
        let temp_dir = tempdir().unwrap();
        let db = DatabaseService::new(temp_dir.path().to_path_buf());
        db.initialize().await.unwrap();

        let summary = EarningsSummary {
            today_cents: 100,
            this_week_cents: 500,
            this_month_cents: 2000,
            all_time_cents: 10000,
            pending_payout_cents: 500,
        };

        db.save_earnings_summary(&summary).await.unwrap();

        let loaded = db.get_earnings_summary().await.unwrap().unwrap();
        assert_eq!(loaded.today_cents, 100);
        assert_eq!(loaded.all_time_cents, 10000);
    }
}
