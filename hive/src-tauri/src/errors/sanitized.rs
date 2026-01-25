//! Sanitized error messages for external API responses
//!
//! This module provides error sanitization to prevent information disclosure.
//! Internal errors contain full details for logging, while external errors
//! contain only safe, generic messages for API responses.
//!
//! ## Security Rationale
//!
//! Error messages can leak sensitive information:
//! - Directory paths reveal system structure
//! - Search patterns reveal file naming conventions
//! - Configuration values expose internal settings
//! - Stack traces reveal code structure
//!
//! This module follows CWE-209 (Information Exposure Through an Error Message)
//! best practices by separating internal diagnostic information from external
//! user-facing messages.

use tracing::{error, warn};

/// Trait for errors that can be sanitized for external consumption
pub trait SanitizedError {
    /// Get the full internal error message (for logging only)
    fn internal_message(&self) -> String;

    /// Get the sanitized external error message (safe for API responses)
    fn external_message(&self) -> String;

    /// Get an error code that can be safely exposed externally
    fn external_code(&self) -> u32;

    /// Log the internal error and return the external message
    fn log_and_sanitize(&self) -> String {
        error!("Internal error: {}", self.internal_message());
        self.external_message()
    }

    /// Log at warn level and return the external message
    fn warn_and_sanitize(&self) -> String {
        warn!("Warning: {}", self.internal_message());
        self.external_message()
    }
}

/// Sanitized error messages for model-related errors
pub struct SanitizedModelError;

impl SanitizedModelError {
    /// Model not found - hides directory paths and search patterns
    pub fn not_found(model_id: &str) -> String {
        format!("Model '{}' is not available on this worker", model_id)
    }

    /// Model directory inaccessible - hides actual path
    pub fn directory_inaccessible() -> &'static str {
        "Models directory is not accessible"
    }

    /// Model file corrupted - hides file path
    pub fn corrupted(model_id: &str) -> String {
        format!("Model '{}' appears to be corrupted", model_id)
    }

    /// Invalid model ID - hides validation details
    pub fn invalid_id() -> &'static str {
        "Invalid model identifier format"
    }
}

/// Sanitized error messages for validation errors
pub struct SanitizedValidationError;

impl SanitizedValidationError {
    /// Invalid public key - hides encoding details
    pub fn invalid_pubkey() -> &'static str {
        "Invalid developer public key"
    }

    /// Invalid payload - hides size limits and structure details
    pub fn invalid_payload() -> &'static str {
        "Invalid job payload"
    }

    /// Invalid job parameters - hides specific parameter values
    pub fn invalid_parameters() -> &'static str {
        "Invalid job parameters"
    }

    /// Parameter out of range - provides safe range info without exposing internals
    pub fn parameter_out_of_range(param_name: &str) -> String {
        format!("Parameter '{}' is out of valid range", param_name)
    }

    /// Invalid nonce - hides cryptographic details
    pub fn invalid_nonce() -> &'static str {
        "Invalid cryptographic nonce"
    }

    /// Payload too large - hides actual size limits
    pub fn payload_too_large() -> &'static str {
        "Payload exceeds size limit"
    }
}

/// Sanitized error messages for inference errors
pub struct SanitizedInferenceError;

impl SanitizedInferenceError {
    /// Inference binary not found - hides actual path
    pub fn binary_not_found() -> &'static str {
        "Inference engine not available"
    }

    /// Inference process failed - hides stderr output
    pub fn process_failed() -> &'static str {
        "Inference process failed"
    }

    /// Inference timeout - provides timeout value (safe to expose)
    pub fn timeout(seconds: u64) -> String {
        format!("Inference timed out after {} seconds", seconds)
    }

    /// Insufficient memory - provides safe memory info
    pub fn insufficient_memory() -> &'static str {
        "Insufficient system memory for inference"
    }

    /// Output file invalid - hides file path and size details
    pub fn invalid_output() -> &'static str {
        "Generated output is invalid"
    }
}

/// Sanitized error messages for cryptographic errors
pub struct SanitizedCryptoError;

impl SanitizedCryptoError {
    /// Key exchange failed - hides key details
    pub fn key_exchange_failed() -> &'static str {
        "Cryptographic key exchange failed"
    }

    /// Decryption failed - hides decryption details
    pub fn decryption_failed() -> &'static str {
        "Failed to decrypt payload"
    }

    /// Decryption timeout
    pub fn decryption_timeout() -> &'static str {
        "Decryption operation timed out"
    }

    /// Encryption failed - hides encryption details
    pub fn encryption_failed() -> &'static str {
        "Failed to encrypt result"
    }
}

/// Sanitized error messages for network errors
pub struct SanitizedNetworkError;

impl SanitizedNetworkError {
    /// Payload fetch failed - hides URL
    pub fn payload_fetch_failed() -> &'static str {
        "Failed to fetch job payload"
    }

    /// Result upload failed - hides URL and retry details
    pub fn result_upload_failed() -> &'static str {
        "Failed to upload job result"
    }

    /// Connection lost
    pub fn connection_lost() -> &'static str {
        "Connection to coordinator lost"
    }
}

/// Sanitized error messages for IO errors
pub struct SanitizedIoError;

impl SanitizedIoError {
    /// File read failed - hides path
    pub fn read_failed() -> &'static str {
        "Failed to read file"
    }

    /// File write failed - hides path
    pub fn write_failed() -> &'static str {
        "Failed to write file"
    }

    /// Directory access failed - hides path
    pub fn directory_access_failed() -> &'static str {
        "Directory access failed"
    }
}

/// Helper function to sanitize a path for logging
/// Replaces the full path with just the filename or a placeholder
pub fn sanitize_path_for_log(path: &std::path::Path) -> String {
    path.file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "<path>".to_string())
}

/// Helper function to create an internal error detail that includes
/// a reference ID for correlation between logs and user reports
pub fn create_error_reference() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    format!("ERR-{:X}", timestamp & 0xFFFFFFFF)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sanitized_model_error_not_found() {
        let msg = SanitizedModelError::not_found("my-model");
        assert!(msg.contains("my-model"));
        assert!(!msg.contains("directory"));
        assert!(!msg.contains("path"));
    }

    #[test]
    fn test_sanitized_validation_error() {
        let msg = SanitizedValidationError::invalid_parameters();
        assert!(!msg.contains("width"));
        assert!(!msg.contains("height"));
        assert!(!msg.contains("bytes"));
    }

    #[test]
    fn test_sanitized_inference_error_timeout() {
        let msg = SanitizedInferenceError::timeout(300);
        assert!(msg.contains("300"));
        assert!(msg.contains("seconds"));
    }

    #[test]
    fn test_sanitize_path_for_log() {
        let path = std::path::Path::new("/home/user/models/secret.safetensors");
        let sanitized = sanitize_path_for_log(path);
        assert_eq!(sanitized, "secret.safetensors");
        assert!(!sanitized.contains("/home"));
        assert!(!sanitized.contains("user"));
    }

    #[test]
    fn test_create_error_reference() {
        let ref1 = create_error_reference();
        assert!(ref1.starts_with("ERR-"));
        assert!(ref1.len() > 4);
    }
}
