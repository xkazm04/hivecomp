//! Standardized command response types for Tauri IPC
//!
//! This module provides `CommandResponse<T>` - a consistent wrapper for all Tauri command returns.
//! It ensures type-safe error handling with auto-generated TypeScript types via specta.
//!
//! ## Usage
//!
//! ```rust
//! use crate::errors::response::{CommandResponse, IntoResponse};
//!
//! #[tauri::command]
//! pub async fn my_command() -> CommandResponse<MyData> {
//!     // Success case
//!     CommandResponse::success(my_data)
//!
//!     // Or with error
//!     AppError::model_not_found("model-123", "my_command").into_response()
//! }
//! ```

use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::HashMap;

use super::{AppError, ErrorCode};

/// Standardized error information for the frontend.
/// This is a simplified, serializable version of AppError for IPC.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandError {
    /// Error code enum value (e.g., "GPU_NOT_FOUND")
    pub code: String,
    /// Numeric error code for programmatic handling
    pub code_value: i32,
    /// Human-readable error message
    pub message: String,
    /// User-friendly error description
    pub user_message: String,
    /// Suggested recovery actions
    pub recovery_suggestions: Vec<String>,
    /// The operation that was being performed
    pub operation: String,
    /// Timestamp when the error occurred (Unix milliseconds)
    pub timestamp: u64,
    /// Additional context details
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<HashMap<String, String>>,
}

impl From<&AppError> for CommandError {
    fn from(err: &AppError) -> Self {
        Self {
            code: format!("{:?}", err.code).to_uppercase(),
            code_value: err.code as i32,
            message: err.message.clone(),
            user_message: err.code.description().to_string(),
            recovery_suggestions: err.code.recovery_suggestions().iter().map(|s| s.to_string()).collect(),
            operation: err.context.operation.clone(),
            timestamp: err.context.timestamp,
            details: err.context.details.clone(),
        }
    }
}

impl From<AppError> for CommandError {
    fn from(err: AppError) -> Self {
        CommandError::from(&err)
    }
}

/// Standardized command response wrapper.
///
/// All Tauri commands should return this type to ensure consistent
/// frontend-backend communication.
///
/// ## JSON Structure
///
/// Success:
/// ```json
/// {
///   "success": true,
///   "data": { ... },
///   "error": null
/// }
/// ```
///
/// Error:
/// ```json
/// {
///   "success": false,
///   "data": null,
///   "error": {
///     "code": "MODEL_NOT_FOUND",
///     "codeValue": 2001,
///     "message": "Model 'xyz' not found",
///     "userMessage": "Model file not found",
///     "recoverySuggestions": ["Ensure the model has been downloaded", ...],
///     "operation": "download_model",
///     "timestamp": 1234567890123
///   }
/// }
/// ```
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandResponse<T: Serialize + Clone> {
    /// Whether the operation succeeded
    pub success: bool,
    /// The response data (present on success)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<T>,
    /// Error information (present on failure)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<CommandError>,
}

impl<T: Serialize + Clone> CommandResponse<T> {
    /// Create a successful response with data
    pub fn success(data: T) -> Self {
        Self {
            success: true,
            data: Some(data),
            error: None,
        }
    }

    /// Create a successful response with no data (for void returns)
    pub fn success_empty() -> CommandResponse<()> {
        CommandResponse {
            success: true,
            data: Some(()),
            error: None,
        }
    }

    /// Create an error response from an AppError
    pub fn error(err: AppError) -> Self {
        Self {
            success: false,
            data: None,
            error: Some(CommandError::from(err)),
        }
    }

    /// Create an error response from an error code and message
    pub fn error_from_code(code: ErrorCode, message: impl Into<String>, operation: impl Into<String>) -> Self {
        Self::error(AppError::new(code, message, operation))
    }

    /// Create an error response from a string (for backwards compatibility)
    pub fn error_from_string(message: impl Into<String>, operation: impl Into<String>) -> Self {
        Self::error(AppError::new(ErrorCode::Unknown, message, operation))
    }
}

/// Trait to convert Results into CommandResponse
pub trait IntoResponse<T: Serialize + Clone> {
    fn into_response(self) -> CommandResponse<T>;
}

impl<T: Serialize + Clone> IntoResponse<T> for Result<T, AppError> {
    fn into_response(self) -> CommandResponse<T> {
        match self {
            Ok(data) => CommandResponse::success(data),
            Err(err) => CommandResponse::error(err),
        }
    }
}

impl<T: Serialize + Clone> IntoResponse<T> for Result<T, String> {
    fn into_response(self) -> CommandResponse<T> {
        match self {
            Ok(data) => CommandResponse::success(data),
            Err(msg) => {
                // Try to parse as JSON AppError first
                if let Ok(err) = serde_json::from_str::<serde_json::Value>(&msg) {
                    if let (Some(code), Some(message)) = (
                        err.get("code").and_then(|c| c.as_str()),
                        err.get("message").and_then(|m| m.as_str()),
                    ) {
                        // Parse error code from string
                        let error_code = parse_error_code(code);
                        return CommandResponse::error_from_code(
                            error_code,
                            message.to_string(),
                            err.get("context")
                                .and_then(|c| c.get("operation"))
                                .and_then(|o| o.as_str())
                                .unwrap_or("unknown")
                                .to_string(),
                        );
                    }
                }
                CommandResponse::error_from_string(msg, "unknown")
            }
        }
    }
}

impl<T: Serialize + Clone> IntoResponse<T> for AppError {
    fn into_response(self) -> CommandResponse<T> {
        CommandResponse::error(self)
    }
}

/// Parse error code string back to ErrorCode enum
fn parse_error_code(code_str: &str) -> ErrorCode {
    match code_str {
        "GPU_NOT_DETECTED" => ErrorCode::GpuNotDetected,
        "GPU_NOT_FOUND" => ErrorCode::GpuNotFound,
        "GPU_INCOMPATIBLE" => ErrorCode::GpuIncompatible,
        "GPU_DRIVER_ERROR" => ErrorCode::GpuDriverError,
        "GPU_MEMORY_INSUFFICIENT" => ErrorCode::GpuMemoryInsufficient,
        "GPU_NVML_INIT_FAILED" => ErrorCode::GpuNvmlInitFailed,
        "MODEL_NOT_FOUND" => ErrorCode::ModelNotFound,
        "MODEL_DOWNLOAD_FAILED" => ErrorCode::ModelDownloadFailed,
        "MODEL_DOWNLOAD_CANCELLED" => ErrorCode::ModelDownloadCancelled,
        "MODEL_CORRUPTED" => ErrorCode::ModelCorrupted,
        "MODEL_INCOMPATIBLE" => ErrorCode::ModelIncompatible,
        "MODEL_DELETE_FAILED" => ErrorCode::ModelDeleteFailed,
        "INFERENCE_TIMEOUT" => ErrorCode::InferenceTimeout,
        "INFERENCE_FAILED" => ErrorCode::InferenceFailed,
        "INFERENCE_BINARY_NOT_FOUND" => ErrorCode::InferenceBinaryNotFound,
        "INFERENCE_PROCESS_FAILED" => ErrorCode::InferenceProcessFailed,
        "INFERENCE_OUTPUT_MISSING" => ErrorCode::InferenceOutputMissing,
        "INFERENCE_DECRYPTION_FAILED" => ErrorCode::InferenceDecryptionFailed,
        "INFERENCE_ENCRYPTION_FAILED" => ErrorCode::InferenceEncryptionFailed,
        "NETWORK_DISCONNECTED" => ErrorCode::NetworkDisconnected,
        "NETWORK_TIMEOUT" => ErrorCode::NetworkTimeout,
        "NETWORK_COORDINATOR_UNREACHABLE" => ErrorCode::NetworkCoordinatorUnreachable,
        "NETWORK_REGISTRATION_FAILED" => ErrorCode::NetworkRegistrationFailed,
        "NETWORK_AUTHENTICATION_FAILED" => ErrorCode::NetworkAuthenticationFailed,
        "NETWORK_WEB_SOCKET_ERROR" => ErrorCode::NetworkWebSocketError,
        "NETWORK_PAYLOAD_FETCH_FAILED" => ErrorCode::NetworkPayloadFetchFailed,
        "NETWORK_RESULT_UPLOAD_FAILED" => ErrorCode::NetworkResultUploadFailed,
        "ENGINE_NOT_INSTALLED" => ErrorCode::EngineNotInstalled,
        "ENGINE_DOWNLOAD_FAILED" => ErrorCode::EngineDownloadFailed,
        "ENGINE_EXTRACTION_FAILED" => ErrorCode::EngineExtractionFailed,
        "ENGINE_UNSUPPORTED_BACKEND" => ErrorCode::EngineUnsupportedBackend,
        "ENGINE_REMOVAL_FAILED" => ErrorCode::EngineRemovalFailed,
        "ENGINE_CHECKSUM_MISMATCH" => ErrorCode::EngineChecksumMismatch,
        "FILE_SYSTEM_DIRECTORY_CREATE_FAILED" => ErrorCode::FileSystemDirectoryCreateFailed,
        "FILE_SYSTEM_FILE_NOT_FOUND" => ErrorCode::FileSystemFileNotFound,
        "FILE_SYSTEM_READ_FAILED" => ErrorCode::FileSystemReadFailed,
        "FILE_SYSTEM_WRITE_FAILED" => ErrorCode::FileSystemWriteFailed,
        "FILE_SYSTEM_DELETE_FAILED" => ErrorCode::FileSystemDeleteFailed,
        "FILE_SYSTEM_PERMISSION_DENIED" => ErrorCode::FileSystemPermissionDenied,
        "CONFIG_NOT_FOUND" => ErrorCode::ConfigNotFound,
        "CONFIG_INVALID" => ErrorCode::ConfigInvalid,
        "CONFIG_SAVE_FAILED" => ErrorCode::ConfigSaveFailed,
        "CONFIG_LOAD_FAILED" => ErrorCode::ConfigLoadFailed,
        "JOB_VALIDATION_FAILED" => ErrorCode::JobValidationFailed,
        "JOB_STALE" => ErrorCode::JobStale,
        "JOB_CANCELLED" => ErrorCode::JobCancelled,
        "JOB_TIMEOUT" => ErrorCode::JobTimeout,
        "JOB_KEY_EXCHANGE_FAILED" => ErrorCode::JobKeyExchangeFailed,
        "INTERNAL_ERROR" => ErrorCode::InternalError,
        "NOT_IMPLEMENTED" => ErrorCode::NotImplemented,
        "INVALID_INPUT" => ErrorCode::InvalidInput,
        _ => ErrorCode::Unknown,
    }
}

/// Unit type response for commands that don't return data
pub type EmptyResponse = CommandResponse<()>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_success_response() {
        let response: CommandResponse<String> = CommandResponse::success("hello".to_string());
        assert!(response.success);
        assert_eq!(response.data, Some("hello".to_string()));
        assert!(response.error.is_none());
    }

    #[test]
    fn test_error_response() {
        let response: CommandResponse<String> = CommandResponse::error(
            AppError::model_not_found("test-model", "test_op")
        );
        assert!(!response.success);
        assert!(response.data.is_none());
        assert!(response.error.is_some());

        let err = response.error.unwrap();
        assert_eq!(err.code, "MODEL_NOT_FOUND");
        assert_eq!(err.code_value, 2001);
    }

    #[test]
    fn test_into_response_ok() {
        let result: Result<i32, AppError> = Ok(42);
        let response = result.into_response();
        assert!(response.success);
        assert_eq!(response.data, Some(42));
    }

    #[test]
    fn test_into_response_err() {
        let result: Result<i32, AppError> = Err(AppError::gpu_not_detected("test"));
        let response = result.into_response();
        assert!(!response.success);
        assert!(response.error.is_some());
    }

    #[test]
    fn test_command_error_serialization() {
        let err = AppError::model_not_found("model-123", "test_operation");
        let cmd_err = CommandError::from(&err);
        let json = serde_json::to_string_pretty(&cmd_err).unwrap();

        assert!(json.contains("MODEL_NOT_FOUND"));
        assert!(json.contains("2001"));
        assert!(json.contains("model-123"));
    }
}
