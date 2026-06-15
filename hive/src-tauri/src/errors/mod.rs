//! Centralized error handling module for GPU Hive
//!
//! This module provides typed errors for all common failure scenarios in the application.
//! Each error type includes context fields like operation, timestamp, and recovery suggestions
//! to make debugging immediate and enable better error recovery UI.
//!
//! ## Standardized Command Response Pattern
//!
//! All Tauri commands should use `CommandResponse<T>` for consistent frontend-backend communication.
//! See the `response` module for details.

pub mod response;
pub mod sanitized;

pub use response::{CommandError, CommandResponse, EmptyResponse, IntoResponse};
pub use sanitized::{
    SanitizedCryptoError, SanitizedInferenceError, SanitizedIoError, SanitizedModelError,
    SanitizedNetworkError, SanitizedValidationError,
};

use serde::{Deserialize, Serialize};
use specta::Type;
use std::fmt;
use thiserror::Error;

/// Error codes for consistent error identification across the application.
/// These codes can be used by the frontend to display appropriate error messages
/// and recovery suggestions.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCode {
    // GPU Errors (1xxx)
    GpuNotDetected = 1001,
    GpuNotFound = 1002,
    GpuIncompatible = 1003,
    GpuDriverError = 1004,
    GpuMemoryInsufficient = 1005,
    GpuNvmlInitFailed = 1006,

    // Model Errors (2xxx)
    ModelNotFound = 2001,
    ModelDownloadFailed = 2002,
    ModelDownloadCancelled = 2003,
    ModelCorrupted = 2004,
    ModelIncompatible = 2005,
    ModelDeleteFailed = 2006,

    // Inference Errors (3xxx)
    InferenceTimeout = 3001,
    InferenceFailed = 3002,
    InferenceBinaryNotFound = 3003,
    InferenceProcessFailed = 3004,
    InferenceOutputMissing = 3005,
    InferenceDecryptionFailed = 3006,
    InferenceEncryptionFailed = 3007,

    // Network Errors (4xxx)
    NetworkDisconnected = 4001,
    NetworkTimeout = 4002,
    NetworkCoordinatorUnreachable = 4003,
    NetworkRegistrationFailed = 4004,
    NetworkAuthenticationFailed = 4005,
    NetworkWebSocketError = 4006,
    NetworkPayloadFetchFailed = 4007,
    NetworkResultUploadFailed = 4008,

    // Engine Errors (5xxx)
    EngineNotInstalled = 5001,
    EngineDownloadFailed = 5002,
    EngineExtractionFailed = 5003,
    EngineUnsupportedBackend = 5004,
    EngineRemovalFailed = 5005,
    EngineChecksumMismatch = 5006,

    // File System Errors (6xxx)
    FileSystemDirectoryCreateFailed = 6001,
    FileSystemFileNotFound = 6002,
    FileSystemReadFailed = 6003,
    FileSystemWriteFailed = 6004,
    FileSystemDeleteFailed = 6005,
    FileSystemPermissionDenied = 6006,

    // Configuration Errors (7xxx)
    ConfigNotFound = 7001,
    ConfigInvalid = 7002,
    ConfigSaveFailed = 7003,
    ConfigLoadFailed = 7004,

    // Job Errors (8xxx)
    JobValidationFailed = 8001,
    JobStale = 8002,
    JobCancelled = 8003,
    JobTimeout = 8004,
    JobKeyExchangeFailed = 8005,

    // General Errors (9xxx)
    InternalError = 9001,
    NotImplemented = 9002,
    InvalidInput = 9003,
    Unknown = 9999,
}

impl ErrorCode {
    /// Get a human-readable description of the error code
    pub fn description(&self) -> &'static str {
        match self {
            // GPU
            ErrorCode::GpuNotDetected => "No GPU detected on this system",
            ErrorCode::GpuNotFound => "Specified GPU not found",
            ErrorCode::GpuIncompatible => "GPU is incompatible with this application",
            ErrorCode::GpuDriverError => "GPU driver error occurred",
            ErrorCode::GpuMemoryInsufficient => "Insufficient GPU memory",
            ErrorCode::GpuNvmlInitFailed => "Failed to initialize NVIDIA Management Library",

            // Model
            ErrorCode::ModelNotFound => "Model file not found",
            ErrorCode::ModelDownloadFailed => "Model download failed",
            ErrorCode::ModelDownloadCancelled => "Model download was cancelled",
            ErrorCode::ModelCorrupted => "Model file appears to be corrupted",
            ErrorCode::ModelIncompatible => "Model is incompatible with current engine",
            ErrorCode::ModelDeleteFailed => "Failed to delete model file",

            // Inference
            ErrorCode::InferenceTimeout => "Inference operation timed out",
            ErrorCode::InferenceFailed => "Inference operation failed",
            ErrorCode::InferenceBinaryNotFound => "Inference binary (sd.cpp) not found",
            ErrorCode::InferenceProcessFailed => "Inference process failed to execute",
            ErrorCode::InferenceOutputMissing => "Expected output file was not created",
            ErrorCode::InferenceDecryptionFailed => "Failed to decrypt inference payload",
            ErrorCode::InferenceEncryptionFailed => "Failed to encrypt inference result",

            // Network
            ErrorCode::NetworkDisconnected => "Not connected to network",
            ErrorCode::NetworkTimeout => "Network operation timed out",
            ErrorCode::NetworkCoordinatorUnreachable => "Cannot reach coordinator server",
            ErrorCode::NetworkRegistrationFailed => "Worker registration failed",
            ErrorCode::NetworkAuthenticationFailed => "Authentication failed",
            ErrorCode::NetworkWebSocketError => "WebSocket connection error",
            ErrorCode::NetworkPayloadFetchFailed => "Failed to fetch job payload",
            ErrorCode::NetworkResultUploadFailed => "Failed to upload job result",

            // Engine
            ErrorCode::EngineNotInstalled => "Inference engine not installed",
            ErrorCode::EngineDownloadFailed => "Engine download failed",
            ErrorCode::EngineExtractionFailed => "Failed to extract engine archive",
            ErrorCode::EngineUnsupportedBackend => "Unsupported GPU backend",
            ErrorCode::EngineRemovalFailed => "Failed to remove engine",
            ErrorCode::EngineChecksumMismatch => "Engine binary checksum verification failed",

            // File System
            ErrorCode::FileSystemDirectoryCreateFailed => "Failed to create directory",
            ErrorCode::FileSystemFileNotFound => "File not found",
            ErrorCode::FileSystemReadFailed => "Failed to read file",
            ErrorCode::FileSystemWriteFailed => "Failed to write file",
            ErrorCode::FileSystemDeleteFailed => "Failed to delete file",
            ErrorCode::FileSystemPermissionDenied => "Permission denied",

            // Configuration
            ErrorCode::ConfigNotFound => "Configuration not found",
            ErrorCode::ConfigInvalid => "Invalid configuration",
            ErrorCode::ConfigSaveFailed => "Failed to save configuration",
            ErrorCode::ConfigLoadFailed => "Failed to load configuration",

            // Job
            ErrorCode::JobValidationFailed => "Job validation failed",
            ErrorCode::JobStale => "Job has expired",
            ErrorCode::JobCancelled => "Job was cancelled",
            ErrorCode::JobTimeout => "Job execution timed out",
            ErrorCode::JobKeyExchangeFailed => "Cryptographic key exchange failed",

            // General
            ErrorCode::InternalError => "Internal error occurred",
            ErrorCode::NotImplemented => "Feature not implemented",
            ErrorCode::InvalidInput => "Invalid input provided",
            ErrorCode::Unknown => "Unknown error occurred",
        }
    }

    /// Get recovery suggestions for this error
    pub fn recovery_suggestions(&self) -> Vec<&'static str> {
        match self {
            ErrorCode::GpuNotDetected => vec![
                "Ensure your GPU is properly installed",
                "Check if GPU drivers are installed correctly",
                "Try restarting your computer",
            ],
            ErrorCode::GpuNotFound => vec![
                "Verify the GPU ID is correct",
                "Run GPU detection again",
            ],
            ErrorCode::GpuIncompatible => vec![
                "Check minimum GPU requirements",
                "Ensure your GPU has at least 4GB VRAM",
            ],
            ErrorCode::GpuDriverError => vec![
                "Update your GPU drivers",
                "Reinstall GPU drivers",
                "Try restarting your computer",
            ],
            ErrorCode::GpuMemoryInsufficient => vec![
                "Close other GPU-intensive applications",
                "Reduce batch size or image resolution",
                "Consider upgrading your GPU",
            ],
            ErrorCode::GpuNvmlInitFailed => vec![
                "Ensure NVIDIA drivers are installed",
                "Try reinstalling NVIDIA drivers",
                "Check if NVML is available on your system",
            ],
            ErrorCode::ModelNotFound => vec![
                "Ensure the model has been downloaded",
                "Check if the model file exists in the models directory",
                "Re-download the model",
            ],
            ErrorCode::ModelDownloadFailed => vec![
                "Check your internet connection",
                "Verify you have sufficient disk space",
                "Try downloading again later",
            ],
            ErrorCode::ModelDownloadCancelled => vec![
                "You can restart the download at any time",
            ],
            ErrorCode::ModelCorrupted => vec![
                "Delete the model file and re-download",
                "Check your disk for errors",
            ],
            ErrorCode::ModelIncompatible => vec![
                "Check the model format is supported",
                "Ensure engine version matches model requirements",
            ],
            ErrorCode::ModelDeleteFailed => vec![
                "Check file permissions",
                "Ensure the file is not in use",
            ],
            ErrorCode::InferenceTimeout => vec![
                "Try a simpler prompt or smaller image size",
                "Check if your GPU is overheating",
                "Reduce batch size",
            ],
            ErrorCode::InferenceFailed => vec![
                "Check the error message for details",
                "Verify the model file is valid",
                "Try restarting the application",
            ],
            ErrorCode::InferenceBinaryNotFound => vec![
                "Download and install the inference engine",
                "Check if sd.exe exists in the bin directory",
            ],
            ErrorCode::InferenceProcessFailed => vec![
                "Check if the model is compatible",
                "Verify GPU drivers are up to date",
                "Check system logs for more details",
            ],
            ErrorCode::InferenceOutputMissing => vec![
                "Check if there's enough disk space",
                "Verify write permissions for output directory",
            ],
            ErrorCode::InferenceDecryptionFailed => vec![
                "The job payload may be corrupted",
                "Contact support if this persists",
            ],
            ErrorCode::InferenceEncryptionFailed => vec![
                "Internal encryption error occurred",
                "Contact support if this persists",
            ],
            ErrorCode::NetworkDisconnected => vec![
                "Connect to the network using the Connect button",
                "Check your internet connection",
            ],
            ErrorCode::NetworkTimeout => vec![
                "Check your internet connection",
                "Try again later",
                "The server may be experiencing high load",
            ],
            ErrorCode::NetworkCoordinatorUnreachable => vec![
                "Check your internet connection",
                "Verify the coordinator URL is correct",
                "The server may be down for maintenance",
            ],
            ErrorCode::NetworkRegistrationFailed => vec![
                "Check your email address",
                "Try again later",
            ],
            ErrorCode::NetworkAuthenticationFailed => vec![
                "Your credentials may have expired",
                "Try re-registering as a worker",
            ],
            ErrorCode::NetworkWebSocketError => vec![
                "Check your internet connection",
                "A reconnection will be attempted automatically",
            ],
            ErrorCode::NetworkPayloadFetchFailed => vec![
                "The job payload URL may be invalid",
                "Check your internet connection",
            ],
            ErrorCode::NetworkResultUploadFailed => vec![
                "Check your internet connection",
                "The result will be retried automatically",
            ],
            ErrorCode::EngineNotInstalled => vec![
                "Download and install the inference engine",
                "Go to Settings to install the engine",
            ],
            ErrorCode::EngineDownloadFailed => vec![
                "Check your internet connection",
                "Verify you have sufficient disk space",
                "Try a different backend (CUDA, ROCm, Vulkan)",
            ],
            ErrorCode::EngineExtractionFailed => vec![
                "The downloaded file may be corrupted",
                "Try downloading again",
                "Check disk space",
            ],
            ErrorCode::EngineUnsupportedBackend => vec![
                "Choose a supported backend for your GPU",
                "CUDA for NVIDIA, ROCm for AMD, Vulkan for universal support",
            ],
            ErrorCode::EngineRemovalFailed => vec![
                "Check file permissions",
                "Ensure the engine is not currently in use",
            ],
            ErrorCode::EngineChecksumMismatch => vec![
                "The downloaded engine binary did not match the expected SHA-256 hash",
                "This may indicate a corrupted download, MITM, or tampered release artifact",
                "Try downloading again from a different network",
                "If the problem persists, the embedded hash may be out of date — update the application",
            ],
            ErrorCode::FileSystemDirectoryCreateFailed => vec![
                "Check disk space",
                "Check file permissions",
                "Run as administrator if necessary",
            ],
            ErrorCode::FileSystemFileNotFound => vec![
                "Verify the file path is correct",
                "The file may have been moved or deleted",
            ],
            ErrorCode::FileSystemReadFailed => vec![
                "Check file permissions",
                "The file may be corrupted",
            ],
            ErrorCode::FileSystemWriteFailed => vec![
                "Check disk space",
                "Check file permissions",
            ],
            ErrorCode::FileSystemDeleteFailed => vec![
                "Check file permissions",
                "Ensure the file is not in use",
            ],
            ErrorCode::FileSystemPermissionDenied => vec![
                "Check file/folder permissions",
                "Try running as administrator",
            ],
            ErrorCode::ConfigNotFound => vec![
                "Configuration will be created with defaults",
            ],
            ErrorCode::ConfigInvalid => vec![
                "Reset configuration to defaults",
            ],
            ErrorCode::ConfigSaveFailed => vec![
                "Check disk space",
                "Check file permissions",
            ],
            ErrorCode::ConfigLoadFailed => vec![
                "Configuration may be corrupted",
                "Reset to defaults",
            ],
            ErrorCode::JobValidationFailed => vec![
                "The job parameters are invalid",
                "This may indicate a coordinator issue",
            ],
            ErrorCode::JobStale => vec![
                "The job expired before completion",
                "Consider upgrading GPU for faster processing",
            ],
            ErrorCode::JobCancelled => vec![
                "The job was cancelled by the coordinator",
                "No action needed",
            ],
            ErrorCode::JobTimeout => vec![
                "The job took too long to complete",
                "Consider simpler jobs or GPU upgrade",
            ],
            ErrorCode::JobKeyExchangeFailed => vec![
                "Cryptographic error occurred",
                "Contact support if this persists",
            ],
            ErrorCode::InternalError => vec![
                "Try restarting the application",
                "Contact support if this persists",
            ],
            ErrorCode::NotImplemented => vec![
                "This feature is coming soon",
            ],
            ErrorCode::InvalidInput => vec![
                "Check the input values",
                "Refer to documentation for valid inputs",
            ],
            ErrorCode::Unknown => vec![
                "Try restarting the application",
                "Contact support if this persists",
            ],
        }
    }
}

/// Context information for errors
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ErrorContext {
    /// The operation that was being performed when the error occurred
    pub operation: String,
    /// Timestamp when the error occurred (Unix milliseconds)
    pub timestamp: u64,
    /// Additional context key-value pairs
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<std::collections::HashMap<String, String>>,
}

impl ErrorContext {
    /// Create a new error context with the current timestamp
    pub fn new(operation: impl Into<String>) -> Self {
        Self {
            operation: operation.into(),
            timestamp: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64,
            details: None,
        }
    }

    /// Add a detail to the context
    pub fn with_detail(mut self, key: impl Into<String>, value: impl Into<String>) -> Self {
        let details = self.details.get_or_insert_with(std::collections::HashMap::new);
        details.insert(key.into(), value.into());
        self
    }
}

/// The main application error type
#[derive(Debug, Error)]
pub struct AppError {
    /// Error code for categorization
    pub code: ErrorCode,
    /// Human-readable error message
    pub message: String,
    /// Context about when/where the error occurred
    pub context: ErrorContext,
    /// The underlying error, if any
    #[source]
    pub source: Option<Box<dyn std::error::Error + Send + Sync>>,
}

impl fmt::Display for AppError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "[{:?}] {}: {}", self.code, self.context.operation, self.message)
    }
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        use serde::ser::SerializeStruct;
        let mut state = serializer.serialize_struct("AppError", 6)?;
        state.serialize_field("code", &self.code)?;
        state.serialize_field("codeValue", &(self.code as i32))?;
        state.serialize_field("message", &self.message)?;
        state.serialize_field("description", &self.code.description())?;
        state.serialize_field("recoverySuggestions", &self.code.recovery_suggestions())?;
        state.serialize_field("context", &self.context)?;
        state.end()
    }
}

impl AppError {
    /// Create a new application error
    pub fn new(
        code: ErrorCode,
        message: impl Into<String>,
        operation: impl Into<String>,
    ) -> Self {
        Self {
            code,
            message: message.into(),
            context: ErrorContext::new(operation),
            source: None,
        }
    }

    /// Create an error with a source error
    pub fn with_source<E: std::error::Error + Send + Sync + 'static>(
        code: ErrorCode,
        message: impl Into<String>,
        operation: impl Into<String>,
        source: E,
    ) -> Self {
        Self {
            code,
            message: message.into(),
            context: ErrorContext::new(operation),
            source: Some(Box::new(source)),
        }
    }

    /// Add a detail to the error context
    pub fn with_detail(mut self, key: impl Into<String>, value: impl Into<String>) -> Self {
        self.context = self.context.with_detail(key, value);
        self
    }

    /// Convert to a string representation suitable for Tauri commands
    pub fn to_error_string(&self) -> String {
        serde_json::to_string(self).unwrap_or_else(|_| self.message.clone())
    }
}

// Convenient error constructors
impl AppError {
    // GPU Errors
    pub fn gpu_not_detected(operation: impl Into<String>) -> Self {
        Self::new(ErrorCode::GpuNotDetected, "No compatible GPU detected", operation)
    }

    pub fn gpu_not_found(gpu_id: &str, operation: impl Into<String>) -> Self {
        Self::new(ErrorCode::GpuNotFound, format!("GPU '{}' not found", gpu_id), operation)
            .with_detail("gpu_id", gpu_id)
    }

    pub fn gpu_incompatible(gpu_id: &str, reason: &str, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::GpuIncompatible,
            format!("GPU '{}' is incompatible: {}", gpu_id, reason),
            operation,
        )
        .with_detail("gpu_id", gpu_id)
        .with_detail("reason", reason)
    }

    pub fn gpu_memory_insufficient(available_mb: u32, required_mb: u32, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::GpuMemoryInsufficient,
            format!("Insufficient GPU memory: {}MB available, {}MB required", available_mb, required_mb),
            operation,
        )
        .with_detail("available_mb", available_mb.to_string())
        .with_detail("required_mb", required_mb.to_string())
    }

    // Model Errors
    pub fn model_not_found(model_id: &str, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::ModelNotFound,
            format!("Model '{}' not found", model_id),
            operation,
        )
        .with_detail("model_id", model_id)
    }

    pub fn model_download_failed(model_id: &str, reason: &str, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::ModelDownloadFailed,
            format!("Failed to download model '{}': {}", model_id, reason),
            operation,
        )
        .with_detail("model_id", model_id)
        .with_detail("reason", reason)
    }

    pub fn model_download_cancelled(model_id: &str) -> Self {
        Self::new(
            ErrorCode::ModelDownloadCancelled,
            format!("Download cancelled for model '{}'", model_id),
            "download_model",
        )
        .with_detail("model_id", model_id)
    }

    // Inference Errors
    pub fn inference_timeout(timeout_ms: u64, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::InferenceTimeout,
            format!("Inference timed out after {}ms", timeout_ms),
            operation,
        )
        .with_detail("timeout_ms", timeout_ms.to_string())
    }

    pub fn inference_binary_not_found(expected_path: &str, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::InferenceBinaryNotFound,
            format!("Inference binary not found at: {}", expected_path),
            operation,
        )
        .with_detail("expected_path", expected_path)
    }

    pub fn inference_failed(reason: &str, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::InferenceFailed,
            format!("Inference failed: {}", reason),
            operation,
        )
        .with_detail("reason", reason)
    }

    pub fn inference_output_missing(output_path: &str, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::InferenceOutputMissing,
            format!("Expected output not found at: {}", output_path),
            operation,
        )
        .with_detail("output_path", output_path)
    }

    // Network Errors
    pub fn network_disconnected(operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::NetworkDisconnected,
            "Not connected to the network",
            operation,
        )
    }

    pub fn network_timeout(timeout_secs: u64, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::NetworkTimeout,
            format!("Network operation timed out after {}s", timeout_secs),
            operation,
        )
        .with_detail("timeout_secs", timeout_secs.to_string())
    }

    pub fn coordinator_unreachable(url: &str, reason: &str, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::NetworkCoordinatorUnreachable,
            format!("Cannot reach coordinator at {}: {}", url, reason),
            operation,
        )
        .with_detail("url", url)
        .with_detail("reason", reason)
    }

    pub fn registration_failed(reason: &str) -> Self {
        Self::new(
            ErrorCode::NetworkRegistrationFailed,
            format!("Worker registration failed: {}", reason),
            "register_worker",
        )
        .with_detail("reason", reason)
    }

    // Engine Errors
    pub fn engine_not_installed(operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::EngineNotInstalled,
            "Inference engine is not installed",
            operation,
        )
    }

    pub fn engine_download_failed(backend: &str, reason: &str, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::EngineDownloadFailed,
            format!("Failed to download {} engine: {}", backend, reason),
            operation,
        )
        .with_detail("backend", backend)
        .with_detail("reason", reason)
    }

    pub fn engine_unsupported_backend(backend: &str) -> Self {
        Self::new(
            ErrorCode::EngineUnsupportedBackend,
            format!("Unsupported GPU backend: {}", backend),
            "download_engine",
        )
        .with_detail("backend", backend)
    }

    pub fn engine_checksum_mismatch(backend: &str, expected: &str, actual: &str) -> Self {
        Self::new(
            ErrorCode::EngineChecksumMismatch,
            format!(
                "Engine binary integrity check failed for {} backend: expected SHA-256 {}, got {}",
                backend, expected, actual
            ),
            "download_engine",
        )
        .with_detail("backend", backend)
        .with_detail("expected_sha256", expected)
        .with_detail("actual_sha256", actual)
    }

    // File System Errors
    pub fn directory_create_failed(path: &str, reason: &str, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::FileSystemDirectoryCreateFailed,
            format!("Failed to create directory '{}': {}", path, reason),
            operation,
        )
        .with_detail("path", path)
        .with_detail("reason", reason)
    }

    pub fn file_not_found(path: &str, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::FileSystemFileNotFound,
            format!("File not found: {}", path),
            operation,
        )
        .with_detail("path", path)
    }

    pub fn file_read_failed(path: &str, reason: &str, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::FileSystemReadFailed,
            format!("Failed to read file '{}': {}", path, reason),
            operation,
        )
        .with_detail("path", path)
        .with_detail("reason", reason)
    }

    pub fn file_write_failed(path: &str, reason: &str, operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::FileSystemWriteFailed,
            format!("Failed to write file '{}': {}", path, reason),
            operation,
        )
        .with_detail("path", path)
        .with_detail("reason", reason)
    }

    // Configuration Errors
    pub fn config_not_found(operation: impl Into<String>) -> Self {
        Self::new(
            ErrorCode::ConfigNotFound,
            "Configuration not found",
            operation,
        )
    }

    pub fn app_data_dir_not_found() -> Self {
        Self::new(
            ErrorCode::FileSystemDirectoryCreateFailed,
            "Could not determine application data directory",
            "get_app_data_dir",
        )
    }

    // Internal Errors
    pub fn internal(message: impl Into<String>, operation: impl Into<String>) -> Self {
        Self::new(ErrorCode::InternalError, message, operation)
    }

    pub fn not_implemented(feature: &str) -> Self {
        Self::new(
            ErrorCode::NotImplemented,
            format!("{} is not yet implemented", feature),
            feature,
        )
    }
}

/// Convert AppError to String for Tauri command results
impl From<AppError> for String {
    fn from(error: AppError) -> String {
        error.to_error_string()
    }
}

/// Result type alias for commands
pub type CommandResult<T> = Result<T, String>;

/// Extension trait to convert AppError to command result
pub trait IntoCommandResult<T> {
    fn into_command_result(self) -> CommandResult<T>;
}

impl<T> IntoCommandResult<T> for Result<T, AppError> {
    fn into_command_result(self) -> CommandResult<T> {
        self.map_err(|e| e.to_error_string())
    }
}

/// Helper macro to create AppError with automatic operation name from function
#[macro_export]
macro_rules! app_error {
    ($code:expr, $message:expr) => {
        $crate::errors::AppError::new($code, $message, stringify!(function))
    };
    ($code:expr, $message:expr, $operation:expr) => {
        $crate::errors::AppError::new($code, $message, $operation)
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_error_code_description() {
        assert_eq!(
            ErrorCode::GpuNotDetected.description(),
            "No GPU detected on this system"
        );
    }

    #[test]
    fn test_error_code_recovery_suggestions() {
        let suggestions = ErrorCode::GpuNotDetected.recovery_suggestions();
        assert!(!suggestions.is_empty());
    }

    #[test]
    fn test_app_error_serialization() {
        let error = AppError::gpu_not_found("gpu-123", "test_operation");
        let json = serde_json::to_string(&error).unwrap();
        assert!(json.contains("GPU_NOT_FOUND"));
        assert!(json.contains("gpu-123"));
    }

    #[test]
    fn test_error_context_with_details() {
        let context = ErrorContext::new("test_op")
            .with_detail("key1", "value1")
            .with_detail("key2", "value2");

        let details = context.details.unwrap();
        assert_eq!(details.get("key1"), Some(&"value1".to_string()));
        assert_eq!(details.get("key2"), Some(&"value2".to_string()));
    }
}
