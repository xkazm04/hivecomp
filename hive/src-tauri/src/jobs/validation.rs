use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use thiserror::Error;

use crate::errors::sanitized::SanitizedValidationError;
use crate::network::messages::{CoordinatorJobAssignment, EncryptedPayload};

/// Maximum allowed payload size in bytes (10KB for prompts)
pub const MAX_PAYLOAD_SIZE_BYTES: usize = 10 * 1024;

/// Maximum allowed encrypted prompt length (base64 adds ~33% overhead)
pub const MAX_ENCRYPTED_PROMPT_LEN: usize = MAX_PAYLOAD_SIZE_BYTES * 4 / 3 + 4;

/// X25519 public key size in bytes
pub const X25519_PUBKEY_SIZE: usize = 32;

/// XChaCha20-Poly1305 nonce size in bytes
pub const XCHACHA_NONCE_SIZE: usize = 24;

/// Minimum image dimension
pub const MIN_IMAGE_DIMENSION: u32 = 64;

/// Maximum image dimension (prevents OOM)
pub const MAX_IMAGE_DIMENSION: u32 = 4096;

/// Maximum allowed steps
pub const MAX_STEPS: u32 = 150;

/// Minimum allowed steps
pub const MIN_STEPS: u32 = 1;

/// Maximum cfg_scale value
pub const MAX_CFG_SCALE: f32 = 30.0;

/// Minimum cfg_scale value
pub const MIN_CFG_SCALE: f32 = 1.0;

/// Timeout for decryption operations in milliseconds
pub const DECRYPTION_TIMEOUT_MS: u64 = 5000;

/// Valid sampler methods
pub const VALID_SAMPLERS: &[&str] = &[
    "euler",
    "euler_a",
    "heun",
    "dpm2",
    "dpm++2s_a",
    "dpm++2m",
    "dpm++2mv2",
    "lcm",
];

#[derive(Error, Debug)]
pub enum ValidationError {
    #[error("Invalid developer public key: {0}")]
    InvalidDeveloperPubkey(String),
    #[error("Invalid payload: {0}")]
    InvalidPayload(String),
    #[error("Invalid job parameters: {0}")]
    InvalidJobParameters(String),
    #[error("Decryption timeout")]
    DecryptionTimeout,
}

impl ValidationError {
    /// Get a sanitized external error message safe for API responses
    /// This message does not contain sensitive information like sizes, lengths, or internal details
    pub fn external_message(&self) -> String {
        match self {
            ValidationError::InvalidDeveloperPubkey(_) => {
                SanitizedValidationError::invalid_pubkey().to_string()
            }
            ValidationError::InvalidPayload(msg) => {
                // Check if it's a size-related error
                if msg.contains("too large") {
                    SanitizedValidationError::payload_too_large().to_string()
                } else if msg.contains("nonce") {
                    SanitizedValidationError::invalid_nonce().to_string()
                } else {
                    SanitizedValidationError::invalid_payload().to_string()
                }
            }
            ValidationError::InvalidJobParameters(msg) => {
                // Parse out the parameter name if present, but hide the value
                if msg.contains("width") {
                    SanitizedValidationError::parameter_out_of_range("width")
                } else if msg.contains("height") {
                    SanitizedValidationError::parameter_out_of_range("height")
                } else if msg.contains("steps") {
                    SanitizedValidationError::parameter_out_of_range("steps")
                } else if msg.contains("cfg_scale") {
                    SanitizedValidationError::parameter_out_of_range("cfg_scale")
                } else if msg.contains("sampler") {
                    "Invalid sampler option".to_string()
                } else if msg.contains("model") {
                    "Invalid model specification".to_string()
                } else {
                    SanitizedValidationError::invalid_parameters().to_string()
                }
            }
            ValidationError::DecryptionTimeout => "Decryption operation timed out".to_string(),
        }
    }

    /// Get the full internal error message for logging
    /// This message may contain sensitive information and should NOT be exposed externally
    pub fn internal_message(&self) -> String {
        format!("{}", self)
    }
}

/// Validate a base64-encoded X25519 public key
pub fn validate_pubkey(pubkey_base64: &str) -> Result<(), ValidationError> {
    // Check for empty string
    if pubkey_base64.is_empty() {
        return Err(ValidationError::InvalidDeveloperPubkey(
            "public key cannot be empty".to_string(),
        ));
    }

    // Check base64 length (32 bytes = 44 chars in base64 with padding, 43 without)
    if pubkey_base64.len() > 44 {
        return Err(ValidationError::InvalidDeveloperPubkey(
            "public key base64 too long".to_string(),
        ));
    }

    // Validate base64 encoding and length
    let decoded = BASE64.decode(pubkey_base64).map_err(|e| {
        ValidationError::InvalidDeveloperPubkey(format!("invalid base64 encoding: {}", e))
    })?;

    if decoded.len() != X25519_PUBKEY_SIZE {
        return Err(ValidationError::InvalidDeveloperPubkey(format!(
            "invalid key length: expected {} bytes, got {}",
            X25519_PUBKEY_SIZE,
            decoded.len()
        )));
    }

    Ok(())
}

/// Validate a base64-encoded nonce
pub fn validate_nonce(nonce_base64: &str) -> Result<(), ValidationError> {
    if nonce_base64.is_empty() {
        return Err(ValidationError::InvalidPayload(
            "nonce cannot be empty".to_string(),
        ));
    }

    let decoded = BASE64.decode(nonce_base64).map_err(|e| {
        ValidationError::InvalidPayload(format!("invalid nonce base64 encoding: {}", e))
    })?;

    if decoded.len() != XCHACHA_NONCE_SIZE {
        return Err(ValidationError::InvalidPayload(format!(
            "invalid nonce length: expected {} bytes, got {}",
            XCHACHA_NONCE_SIZE,
            decoded.len()
        )));
    }

    Ok(())
}

/// Validate encrypted payload size limits
pub fn validate_payload_size(payload: &EncryptedPayload) -> Result<(), ValidationError> {
    // Check encrypted prompt size
    if payload.encrypted_prompt.len() > MAX_ENCRYPTED_PROMPT_LEN {
        return Err(ValidationError::InvalidPayload(format!(
            "encrypted prompt too large: {} bytes exceeds limit of {} bytes",
            payload.encrypted_prompt.len(),
            MAX_ENCRYPTED_PROMPT_LEN
        )));
    }

    // Check encrypted negative prompt size if present
    if let Some(ref neg) = payload.encrypted_negative {
        if neg.len() > MAX_ENCRYPTED_PROMPT_LEN {
            return Err(ValidationError::InvalidPayload(format!(
                "encrypted negative prompt too large: {} bytes exceeds limit of {} bytes",
                neg.len(),
                MAX_ENCRYPTED_PROMPT_LEN
            )));
        }
    }

    // Validate nonce
    validate_nonce(&payload.nonce)?;

    Ok(())
}

/// Validate image generation parameters
pub fn validate_generation_params(job: &CoordinatorJobAssignment) -> Result<(), ValidationError> {
    // Validate width
    if job.width < MIN_IMAGE_DIMENSION || job.width > MAX_IMAGE_DIMENSION {
        return Err(ValidationError::InvalidJobParameters(format!(
            "width {} out of range [{}, {}]",
            job.width, MIN_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION
        )));
    }

    // Validate height
    if job.height < MIN_IMAGE_DIMENSION || job.height > MAX_IMAGE_DIMENSION {
        return Err(ValidationError::InvalidJobParameters(format!(
            "height {} out of range [{}, {}]",
            job.height, MIN_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION
        )));
    }

    // Validate dimensions are multiples of 8 (required for most SD models)
    if job.width % 8 != 0 {
        return Err(ValidationError::InvalidJobParameters(format!(
            "width {} must be a multiple of 8",
            job.width
        )));
    }

    if job.height % 8 != 0 {
        return Err(ValidationError::InvalidJobParameters(format!(
            "height {} must be a multiple of 8",
            job.height
        )));
    }

    // Validate total pixel count to prevent memory exhaustion
    let total_pixels = job.width as u64 * job.height as u64;
    let max_pixels = (MAX_IMAGE_DIMENSION as u64) * (MAX_IMAGE_DIMENSION as u64);
    if total_pixels > max_pixels {
        return Err(ValidationError::InvalidJobParameters(format!(
            "total pixels {} exceeds maximum {}",
            total_pixels, max_pixels
        )));
    }

    // Validate steps
    if job.steps < MIN_STEPS || job.steps > MAX_STEPS {
        return Err(ValidationError::InvalidJobParameters(format!(
            "steps {} out of range [{}, {}]",
            job.steps, MIN_STEPS, MAX_STEPS
        )));
    }

    // Validate cfg_scale if provided
    if let Some(cfg) = job.cfg_scale {
        if cfg < MIN_CFG_SCALE || cfg > MAX_CFG_SCALE {
            return Err(ValidationError::InvalidJobParameters(format!(
                "cfg_scale {} out of range [{}, {}]",
                cfg, MIN_CFG_SCALE, MAX_CFG_SCALE
            )));
        }
    }

    // Validate sampler if provided
    if let Some(ref sampler) = job.sampler {
        if !VALID_SAMPLERS.contains(&sampler.as_str()) {
            return Err(ValidationError::InvalidJobParameters(format!(
                "invalid sampler '{}', valid options: {:?}",
                sampler, VALID_SAMPLERS
            )));
        }
    }

    // Validate model name (basic sanitization)
    if job.model.is_empty() {
        return Err(ValidationError::InvalidJobParameters(
            "model name cannot be empty".to_string(),
        ));
    }

    if job.model.len() > 256 {
        return Err(ValidationError::InvalidJobParameters(
            "model name too long".to_string(),
        ));
    }

    // Prevent path traversal in model name
    if job.model.contains("..") || job.model.contains('/') || job.model.contains('\\') {
        return Err(ValidationError::InvalidJobParameters(
            "model name contains invalid characters".to_string(),
        ));
    }

    Ok(())
}

/// Validate an entire job assignment before execution
pub fn validate_job(job: &CoordinatorJobAssignment) -> Result<(), ValidationError> {
    // Validate developer public key
    validate_pubkey(&job.developer_pubkey)?;

    // Validate generation parameters
    validate_generation_params(job)?;

    // Validate URLs are not empty (basic check)
    if job.payload_url.is_empty() {
        return Err(ValidationError::InvalidJobParameters(
            "payload_url cannot be empty".to_string(),
        ));
    }

    if job.result_url.is_empty() {
        return Err(ValidationError::InvalidJobParameters(
            "result_url cannot be empty".to_string(),
        ));
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn create_valid_job() -> CoordinatorJobAssignment {
        CoordinatorJobAssignment {
            job_id: "test-job-123".to_string(),
            model: "sdxl".to_string(),
            width: 1024,
            height: 1024,
            steps: 20,
            cfg_scale: Some(7.5),
            sampler: Some("euler".to_string()),
            developer_pubkey: BASE64.encode([0u8; 32]), // Valid 32-byte key
            payload_url: "https://example.com/payload".to_string(),
            result_url: "https://example.com/result".to_string(),
            timeout_seconds: Some(300),
        }
    }

    #[test]
    fn test_valid_pubkey() {
        let valid_key = BASE64.encode([0u8; 32]);
        assert!(validate_pubkey(&valid_key).is_ok());
    }

    #[test]
    fn test_invalid_pubkey_empty() {
        assert!(validate_pubkey("").is_err());
    }

    #[test]
    fn test_invalid_pubkey_wrong_length() {
        let short_key = BASE64.encode([0u8; 16]);
        assert!(validate_pubkey(&short_key).is_err());
    }

    #[test]
    fn test_invalid_pubkey_bad_base64() {
        assert!(validate_pubkey("not-valid-base64!!!").is_err());
    }

    #[test]
    fn test_valid_job() {
        let job = create_valid_job();
        assert!(validate_job(&job).is_ok());
    }

    #[test]
    fn test_invalid_width_too_large() {
        let mut job = create_valid_job();
        job.width = 999999;
        assert!(validate_generation_params(&job).is_err());
    }

    #[test]
    fn test_invalid_height_too_small() {
        let mut job = create_valid_job();
        job.height = 32;
        assert!(validate_generation_params(&job).is_err());
    }

    #[test]
    fn test_invalid_steps_too_many() {
        let mut job = create_valid_job();
        job.steps = 1000;
        assert!(validate_generation_params(&job).is_err());
    }

    #[test]
    fn test_invalid_cfg_scale() {
        let mut job = create_valid_job();
        job.cfg_scale = Some(100.0);
        assert!(validate_generation_params(&job).is_err());
    }

    #[test]
    fn test_invalid_sampler() {
        let mut job = create_valid_job();
        job.sampler = Some("invalid_sampler".to_string());
        assert!(validate_generation_params(&job).is_err());
    }

    #[test]
    fn test_model_path_traversal() {
        let mut job = create_valid_job();
        job.model = "../../../etc/passwd".to_string();
        assert!(validate_generation_params(&job).is_err());
    }

    #[test]
    fn test_valid_payload_size() {
        let payload = EncryptedPayload {
            worker_pubkey: None,
            encrypted_prompt: BASE64.encode(vec![0u8; 1000]),
            encrypted_negative: None,
            seed: 12345,
            nonce: BASE64.encode([0u8; 24]),
        };
        assert!(validate_payload_size(&payload).is_ok());
    }

    #[test]
    fn test_invalid_payload_too_large() {
        let payload = EncryptedPayload {
            worker_pubkey: None,
            encrypted_prompt: BASE64.encode(vec![0u8; MAX_PAYLOAD_SIZE_BYTES + 1000]),
            encrypted_negative: None,
            seed: 12345,
            nonce: BASE64.encode([0u8; 24]),
        };
        assert!(validate_payload_size(&payload).is_err());
    }

    #[test]
    fn test_invalid_nonce_length() {
        let payload = EncryptedPayload {
            worker_pubkey: None,
            encrypted_prompt: BASE64.encode(vec![0u8; 100]),
            encrypted_negative: None,
            seed: 12345,
            nonce: BASE64.encode([0u8; 12]), // Wrong size
        };
        assert!(validate_payload_size(&payload).is_err());
    }

    #[test]
    fn test_dimension_not_multiple_of_8() {
        let mut job = create_valid_job();
        job.width = 1023;
        assert!(validate_generation_params(&job).is_err());
    }

    // Sanitized Error Message Tests

    #[test]
    fn test_validation_error_external_message_pubkey() {
        let err = ValidationError::InvalidDeveloperPubkey(
            "invalid base64 encoding: invalid character".to_string(),
        );

        let external = err.external_message();
        // External message should not contain encoding details
        assert!(!external.contains("base64"));
        assert!(!external.contains("invalid character"));
        // Should contain generic message
        assert!(external.contains("public key"));
    }

    #[test]
    fn test_validation_error_external_message_payload_size() {
        let err = ValidationError::InvalidPayload(
            "encrypted prompt too large: 15000 bytes exceeds limit of 13336 bytes".to_string(),
        );

        let external = err.external_message();
        // External message should not contain byte sizes
        assert!(!external.contains("15000"));
        assert!(!external.contains("13336"));
        assert!(!external.contains("bytes"));
        // Should contain generic message
        assert!(external.contains("size limit"));
    }

    #[test]
    fn test_validation_error_external_message_parameters() {
        let err = ValidationError::InvalidJobParameters(
            "width 999999 out of range [64, 4096]".to_string(),
        );

        let external = err.external_message();
        // External message should not contain specific values
        assert!(!external.contains("999999"));
        assert!(!external.contains("[64, 4096]"));
        // Should mention the parameter name only
        assert!(external.contains("width"));
        assert!(external.contains("range"));
    }

    #[test]
    fn test_validation_error_internal_message_preserves_details() {
        let err = ValidationError::InvalidJobParameters(
            "width 999999 out of range [64, 4096]".to_string(),
        );

        let internal = err.internal_message();
        // Internal message should contain all details
        assert!(internal.contains("999999"));
        assert!(internal.contains("[64, 4096]"));
    }
}
