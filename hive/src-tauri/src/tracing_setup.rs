//! Tracing setup and command logging infrastructure
//!
//! This module provides:
//! - Enhanced tracing configuration with request IDs and execution timing
//! - In-memory storage of command logs for the developer tools UI
//! - Environment variable control for log verbosity

use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::VecDeque;
use std::sync::Arc;
use std::time::Instant;
use tracing_subscriber::{
    fmt::{self, format::FmtSpan},
    layer::SubscriberExt,
    util::SubscriberInitExt,
    EnvFilter,
};
use uuid::Uuid;

/// Maximum number of command logs to keep in memory
const MAX_COMMAND_LOG_SIZE: usize = 500;

/// A logged command invocation with timing data
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandLog {
    /// Unique request ID for this command invocation
    pub request_id: String,
    /// Name of the Tauri command
    pub command_name: String,
    /// Serialized arguments (JSON)
    pub arguments: Option<String>,
    /// Unix timestamp when the command started (milliseconds)
    pub started_at: i64,
    /// Execution duration in milliseconds
    pub duration_ms: u64,
    /// Whether the command succeeded
    pub success: bool,
    /// Error message if the command failed
    pub error: Option<String>,
    /// Log level (info, warn, error, debug, trace)
    pub level: String,
}

/// Command log filter criteria
#[derive(Debug, Clone, Serialize, Deserialize, Default, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandLogFilter {
    /// Filter by command name (partial match)
    pub command_name: Option<String>,
    /// Only show failed commands
    pub only_errors: Option<bool>,
    /// Minimum duration to include (ms)
    pub min_duration_ms: Option<u64>,
    /// Maximum number of logs to return
    pub limit: Option<usize>,
    /// Start timestamp filter (Unix millis)
    pub since: Option<i64>,
}

/// In-memory storage for command logs
#[derive(Debug)]
pub struct CommandLogStore {
    logs: RwLock<VecDeque<CommandLog>>,
}

impl CommandLogStore {
    pub fn new() -> Self {
        Self {
            logs: RwLock::new(VecDeque::with_capacity(MAX_COMMAND_LOG_SIZE)),
        }
    }

    /// Add a new command log entry
    pub fn add_log(&self, log: CommandLog) {
        let mut logs = self.logs.write();
        if logs.len() >= MAX_COMMAND_LOG_SIZE {
            logs.pop_front();
        }
        logs.push_back(log);
    }

    /// Get all logs matching the filter
    pub fn get_logs(&self, filter: &CommandLogFilter) -> Vec<CommandLog> {
        let logs = self.logs.read();
        let limit = filter.limit.unwrap_or(100);

        logs.iter()
            .rev() // Most recent first
            .filter(|log| {
                // Filter by command name
                if let Some(ref name) = filter.command_name {
                    if !log.command_name.to_lowercase().contains(&name.to_lowercase()) {
                        return false;
                    }
                }
                // Filter by errors only
                if filter.only_errors == Some(true) && log.success {
                    return false;
                }
                // Filter by minimum duration
                if let Some(min_dur) = filter.min_duration_ms {
                    if log.duration_ms < min_dur {
                        return false;
                    }
                }
                // Filter by timestamp
                if let Some(since) = filter.since {
                    if log.started_at < since {
                        return false;
                    }
                }
                true
            })
            .take(limit)
            .cloned()
            .collect()
    }

    /// Get statistics about command invocations
    pub fn get_stats(&self) -> CommandLogStats {
        let logs = self.logs.read();
        let total = logs.len();
        let errors = logs.iter().filter(|l| !l.success).count();
        let total_duration: u64 = logs.iter().map(|l| l.duration_ms).sum();
        let avg_duration = if total > 0 {
            total_duration / total as u64
        } else {
            0
        };

        // Find slowest commands
        let mut sorted: Vec<_> = logs.iter().collect();
        sorted.sort_by(|a, b| b.duration_ms.cmp(&a.duration_ms));
        let slowest = sorted
            .into_iter()
            .take(5)
            .cloned()
            .collect();

        // Count by command name
        let mut command_counts = std::collections::HashMap::new();
        for log in logs.iter() {
            *command_counts.entry(log.command_name.clone()).or_insert(0) += 1;
        }
        let mut top_commands: Vec<_> = command_counts.into_iter().collect();
        top_commands.sort_by(|a, b| b.1.cmp(&a.1));
        let top_commands = top_commands.into_iter().take(10).collect();

        CommandLogStats {
            total_commands: total,
            error_count: errors,
            avg_duration_ms: avg_duration,
            slowest_commands: slowest,
            top_commands,
        }
    }

    /// Clear all logs
    pub fn clear(&self) {
        self.logs.write().clear();
    }
}

/// Statistics about command logs
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandLogStats {
    pub total_commands: usize,
    pub error_count: usize,
    pub avg_duration_ms: u64,
    pub slowest_commands: Vec<CommandLog>,
    pub top_commands: Vec<(String, usize)>,
}

// Global command log store
lazy_static::lazy_static! {
    pub static ref COMMAND_LOG_STORE: Arc<CommandLogStore> = Arc::new(CommandLogStore::new());
}

/// Initialize tracing with environment variable configuration
///
/// Environment variables:
/// - `HIVE_LOG`: Set log level (trace, debug, info, warn, error)
/// - `HIVE_LOG_JSON`: Set to "1" to enable JSON log output
/// - `RUST_LOG`: Standard Rust logging configuration
pub fn init_tracing() {
    // Determine log level from environment
    let default_filter = std::env::var("HIVE_LOG")
        .unwrap_or_else(|_| "info".to_string());

    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| {
            EnvFilter::new(format!(
                "hive_lib={},hive={},tauri=warn,reqwest=warn,tokio_tungstenite=warn",
                default_filter, default_filter
            ))
        });

    // Check if JSON output is requested
    let use_json = std::env::var("HIVE_LOG_JSON")
        .map(|v| v == "1" || v.to_lowercase() == "true")
        .unwrap_or(false);

    if use_json {
        tracing_subscriber::registry()
            .with(filter)
            .with(
                fmt::layer()
                    .json()
                    .with_span_events(FmtSpan::CLOSE)
                    .with_target(true)
                    .with_thread_ids(true)
                    .with_file(true)
                    .with_line_number(true),
            )
            .init();
    } else {
        tracing_subscriber::registry()
            .with(filter)
            .with(
                fmt::layer()
                    .with_target(true)
                    .with_thread_ids(false)
                    .with_file(false)
                    .with_line_number(false)
                    .compact(),
            )
            .init();
    }

    tracing::info!("Tracing initialized with level filter: {}", default_filter);
}

/// Helper struct for timing command execution
pub struct CommandTimer {
    pub request_id: String,
    pub command_name: String,
    pub arguments: Option<String>,
    pub started_at: Instant,
    pub start_timestamp: i64,
}

impl CommandTimer {
    pub fn new(command_name: &str, arguments: Option<String>) -> Self {
        let request_id = Uuid::new_v4().to_string()[..8].to_string();
        let start_timestamp = chrono::Utc::now().timestamp_millis();

        tracing::info!(
            request_id = %request_id,
            command = %command_name,
            args = ?arguments,
            "Command started"
        );

        Self {
            request_id,
            command_name: command_name.to_string(),
            arguments,
            started_at: Instant::now(),
            start_timestamp,
        }
    }

    pub fn finish_success<T>(self, _result: &T) {
        let duration = self.started_at.elapsed();
        let duration_ms = duration.as_millis() as u64;

        tracing::info!(
            request_id = %self.request_id,
            command = %self.command_name,
            duration_ms = %duration_ms,
            "Command completed successfully"
        );

        COMMAND_LOG_STORE.add_log(CommandLog {
            request_id: self.request_id,
            command_name: self.command_name,
            arguments: self.arguments,
            started_at: self.start_timestamp,
            duration_ms,
            success: true,
            error: None,
            level: "info".to_string(),
        });
    }

    pub fn finish_error(self, error: &str) {
        let duration = self.started_at.elapsed();
        let duration_ms = duration.as_millis() as u64;

        tracing::error!(
            request_id = %self.request_id,
            command = %self.command_name,
            duration_ms = %duration_ms,
            error = %error,
            "Command failed"
        );

        COMMAND_LOG_STORE.add_log(CommandLog {
            request_id: self.request_id,
            command_name: self.command_name,
            arguments: self.arguments,
            started_at: self.start_timestamp,
            duration_ms,
            success: false,
            error: Some(error.to_string()),
            level: "error".to_string(),
        });
    }
}

/// Macro to instrument a Tauri command with tracing
#[macro_export]
macro_rules! instrument_command {
    ($cmd_name:expr, $args:expr, $body:expr) => {{
        let timer = $crate::tracing_setup::CommandTimer::new($cmd_name, $args);
        match $body {
            Ok(result) => {
                timer.finish_success(&result);
                Ok(result)
            }
            Err(e) => {
                timer.finish_error(&e);
                Err(e)
            }
        }
    }};
}
