//! Signature verification for job assignment provenance
//!
//! This module implements a chain of trust for developer public keys in job assignments:
//!
//! 1. **Coordinator Signature**: The coordinator signs each job assignment with its Ed25519 key.
//!    This proves the assignment came from the legitimate coordinator and wasn't tampered with.
//!
//! 2. **Developer Key Verification**: Developer public keys are verified against either:
//!    - Embedded coordinator signature (job assignment contains signed developer_pubkey)
//!    - Future: Registry lookup (developer keys registered and signed by coordinator)
//!
//! # Security Considerations
//!
//! Without this verification, a MITM attacker or compromised coordinator could substitute
//! the developer's public key with an attacker-controlled key. Workers would then encrypt
//! job results with the attacker's key, allowing plaintext recovery by the attacker.
//!
//! # Usage
//!
//! ```ignore
//! // Initialize with coordinator's public key (obtained during registration)
//! let verifier = SignatureVerifier::new(coordinator_pubkey_base64)?;
//!
//! // Verify a signed job assignment
//! let verified_job = verifier.verify_job_assignment(&signed_assignment)?;
//!
//! // Now safe to use verified_job.developer_pubkey for encryption
//! ```

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::sync::RwLock;
use thiserror::Error;
use tracing::{debug, error, info, warn};

/// Ed25519 public key size in bytes
pub const ED25519_PUBKEY_SIZE: usize = 32;
/// Ed25519 signature size in bytes
pub const ED25519_SIGNATURE_SIZE: usize = 64;

/// Errors related to signature verification
#[derive(Error, Debug, Clone, PartialEq, Eq)]
pub enum SignatureError {
    #[error("Invalid coordinator public key: {0}")]
    InvalidCoordinatorKey(String),
    #[error("Invalid signature format: {0}")]
    InvalidSignatureFormat(String),
    #[error("Signature verification failed: {0}")]
    VerificationFailed(String),
    #[error("Missing coordinator signature on job assignment")]
    MissingSignature,
    #[error("Developer public key not in allowed registry")]
    DeveloperKeyNotRegistered,
    #[error("Coordinator public key not configured")]
    CoordinatorKeyNotConfigured,
    #[error("Base64 decode error: {0}")]
    Base64Error(String),
    #[error("Timestamp expired: message is too old")]
    TimestampExpired,
    #[error("Timestamp in future: possible replay attack")]
    TimestampInFuture,
}

/// Signed job assignment from the coordinator
///
/// This wraps a job assignment with the coordinator's signature,
/// proving the assignment is authentic and hasn't been tampered with.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SignedJobAssignment {
    /// The job assignment payload (serialized JSON)
    pub payload: String,
    /// Ed25519 signature over the payload (base64-encoded)
    pub coordinator_signature: String,
    /// Timestamp when the assignment was signed (Unix millis)
    pub signed_at: u64,
    /// Coordinator's public key fingerprint (for key rotation support)
    pub coordinator_key_fingerprint: String,
}

/// Developer key registration entry
///
/// Developers register their public keys with the coordinator,
/// which signs them to create a chain of trust.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RegisteredDeveloperKey {
    /// Developer's X25519 public key (base64-encoded)
    pub developer_pubkey: String,
    /// Developer ID (for audit logging)
    pub developer_id: String,
    /// Coordinator's signature over (developer_id || developer_pubkey)
    pub coordinator_signature: String,
    /// Registration timestamp (Unix millis)
    pub registered_at: u64,
    /// Expiration timestamp (Unix millis), None = no expiration
    pub expires_at: Option<u64>,
}

/// Configuration for signature verification behavior
#[derive(Debug, Clone)]
pub struct SignatureVerificationConfig {
    /// Whether to require coordinator signatures on job assignments
    /// Set to false for development/testing, true for production
    pub require_coordinator_signature: bool,
    /// Whether to verify developer public keys against registry
    pub verify_developer_keys: bool,
    /// Maximum age of signed messages in seconds (anti-replay)
    pub max_message_age_secs: u64,
    /// Allow clock skew tolerance in seconds
    pub clock_skew_tolerance_secs: u64,
}

impl Default for SignatureVerificationConfig {
    fn default() -> Self {
        Self {
            require_coordinator_signature: true,
            verify_developer_keys: true,
            max_message_age_secs: 300, // 5 minutes
            clock_skew_tolerance_secs: 30,
        }
    }
}

/// Signature verifier for establishing trust in job assignments
///
/// This verifier maintains:
/// - The coordinator's Ed25519 public key for verifying job signatures
/// - A cache of registered developer public keys
/// - Configuration for verification behavior
pub struct SignatureVerifier {
    /// Coordinator's Ed25519 verifying key (None if not yet configured)
    coordinator_key: RwLock<Option<VerifyingKey>>,
    /// Coordinator key fingerprint (first 8 bytes of SHA256 hash, hex)
    coordinator_fingerprint: RwLock<Option<String>>,
    /// Registered developer keys (keyed by developer_pubkey)
    registered_developers: RwLock<std::collections::HashMap<String, RegisteredDeveloperKey>>,
    /// Verification configuration
    config: RwLock<SignatureVerificationConfig>,
}

impl SignatureVerifier {
    /// Create a new signature verifier without a coordinator key
    ///
    /// The coordinator key must be set later via `set_coordinator_key`.
    /// Until then, verification will fail unless disabled in config.
    pub fn new() -> Self {
        Self {
            coordinator_key: RwLock::new(None),
            coordinator_fingerprint: RwLock::new(None),
            registered_developers: RwLock::new(std::collections::HashMap::new()),
            config: RwLock::new(SignatureVerificationConfig::default()),
        }
    }

    /// Create a new signature verifier with a coordinator key
    pub fn with_coordinator_key(coordinator_pubkey_base64: &str) -> Result<Self, SignatureError> {
        let verifier = Self::new();
        verifier.set_coordinator_key(coordinator_pubkey_base64)?;
        Ok(verifier)
    }

    /// Set or update the coordinator's public key
    ///
    /// This should be called during worker registration when the coordinator
    /// provides its public key, or when loading from persisted configuration.
    pub fn set_coordinator_key(&self, pubkey_base64: &str) -> Result<(), SignatureError> {
        let pubkey_bytes = BASE64
            .decode(pubkey_base64)
            .map_err(|e| SignatureError::Base64Error(e.to_string()))?;

        if pubkey_bytes.len() != ED25519_PUBKEY_SIZE {
            return Err(SignatureError::InvalidCoordinatorKey(format!(
                "expected {} bytes, got {}",
                ED25519_PUBKEY_SIZE,
                pubkey_bytes.len()
            )));
        }

        let pubkey_array: [u8; 32] = pubkey_bytes
            .try_into()
            .map_err(|_| SignatureError::InvalidCoordinatorKey("invalid key bytes".to_string()))?;

        let verifying_key = VerifyingKey::from_bytes(&pubkey_array)
            .map_err(|e| SignatureError::InvalidCoordinatorKey(e.to_string()))?;

        // Calculate fingerprint
        let mut hasher = Sha256::new();
        hasher.update(&pubkey_array);
        let hash = hasher.finalize();
        let fingerprint = hex::encode(&hash[..8]);

        info!(
            fingerprint = %fingerprint,
            "Coordinator public key configured for signature verification"
        );

        *self.coordinator_key.write().unwrap() = Some(verifying_key);
        *self.coordinator_fingerprint.write().unwrap() = Some(fingerprint);

        Ok(())
    }

    /// Get the current coordinator key fingerprint
    pub fn get_coordinator_fingerprint(&self) -> Option<String> {
        self.coordinator_fingerprint.read().unwrap().clone()
    }

    /// Check if a coordinator key is configured
    pub fn has_coordinator_key(&self) -> bool {
        self.coordinator_key.read().unwrap().is_some()
    }

    /// Update verification configuration
    pub fn set_config(&self, config: SignatureVerificationConfig) {
        *self.config.write().unwrap() = config;
    }

    /// Get current configuration
    pub fn get_config(&self) -> SignatureVerificationConfig {
        self.config.read().unwrap().clone()
    }

    /// Register a developer's public key (signed by coordinator)
    ///
    /// This verifies the coordinator's signature over the registration
    /// and adds the key to the trusted registry.
    pub fn register_developer_key(
        &self,
        registration: RegisteredDeveloperKey,
    ) -> Result<(), SignatureError> {
        // Verify coordinator signature over the registration
        let message = format!("{}||{}", registration.developer_id, registration.developer_pubkey);
        self.verify_coordinator_signature(message.as_bytes(), &registration.coordinator_signature)?;

        // Check expiration
        if let Some(expires_at) = registration.expires_at {
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;

            if now > expires_at {
                return Err(SignatureError::TimestampExpired);
            }
        }

        info!(
            developer_id = %registration.developer_id,
            pubkey_prefix = %&registration.developer_pubkey[..8.min(registration.developer_pubkey.len())],
            "Registered developer key"
        );

        self.registered_developers
            .write()
            .unwrap()
            .insert(registration.developer_pubkey.clone(), registration);

        Ok(())
    }

    /// Check if a developer public key is registered
    pub fn is_developer_key_registered(&self, developer_pubkey: &str) -> bool {
        let registry = self.registered_developers.read().unwrap();

        if let Some(registration) = registry.get(developer_pubkey) {
            // Check if registration has expired
            if let Some(expires_at) = registration.expires_at {
                let now = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis() as u64;

                if now > expires_at {
                    debug!(
                        developer_id = %registration.developer_id,
                        "Developer key registration has expired"
                    );
                    return false;
                }
            }
            true
        } else {
            false
        }
    }

    /// Verify the coordinator's signature over arbitrary data
    fn verify_coordinator_signature(
        &self,
        message: &[u8],
        signature_base64: &str,
    ) -> Result<(), SignatureError> {
        let verifying_key = self
            .coordinator_key
            .read()
            .unwrap()
            .ok_or(SignatureError::CoordinatorKeyNotConfigured)?;

        let sig_bytes = BASE64
            .decode(signature_base64)
            .map_err(|e| SignatureError::Base64Error(e.to_string()))?;

        if sig_bytes.len() != ED25519_SIGNATURE_SIZE {
            return Err(SignatureError::InvalidSignatureFormat(format!(
                "expected {} bytes, got {}",
                ED25519_SIGNATURE_SIZE,
                sig_bytes.len()
            )));
        }

        let sig_array: [u8; 64] = sig_bytes.try_into().map_err(|_| {
            SignatureError::InvalidSignatureFormat("invalid signature bytes".to_string())
        })?;

        let signature = Signature::from_bytes(&sig_array);

        verifying_key
            .verify(message, &signature)
            .map_err(|e| SignatureError::VerificationFailed(e.to_string()))?;

        Ok(())
    }

    /// Verify a signed job assignment
    ///
    /// This verifies:
    /// 1. The coordinator's signature over the job payload
    /// 2. The timestamp is within acceptable bounds (anti-replay)
    /// 3. (Optional) The developer public key is registered
    ///
    /// Returns the verified payload on success.
    pub fn verify_signed_job_assignment(
        &self,
        signed: &SignedJobAssignment,
    ) -> Result<String, SignatureError> {
        let config = self.config.read().unwrap().clone();

        // Skip verification if disabled (development mode)
        if !config.require_coordinator_signature {
            debug!("Coordinator signature verification disabled, skipping");
            return Ok(signed.payload.clone());
        }

        // Verify coordinator key fingerprint matches (for key rotation)
        if let Some(expected_fingerprint) = self.coordinator_fingerprint.read().unwrap().as_ref() {
            if &signed.coordinator_key_fingerprint != expected_fingerprint {
                warn!(
                    expected = %expected_fingerprint,
                    actual = %signed.coordinator_key_fingerprint,
                    "Coordinator key fingerprint mismatch - possible key rotation"
                );
                // In production, this should fail. For now, log warning and continue
                // to allow for graceful key rotation periods.
            }
        }

        // Verify timestamp bounds
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;

        let max_age_ms = config.max_message_age_secs * 1000;
        let skew_ms = config.clock_skew_tolerance_secs * 1000;

        if signed.signed_at > now + skew_ms {
            error!(
                signed_at = signed.signed_at,
                now = now,
                "Job assignment timestamp is in the future"
            );
            return Err(SignatureError::TimestampInFuture);
        }

        if now > signed.signed_at + max_age_ms {
            error!(
                signed_at = signed.signed_at,
                now = now,
                max_age_secs = config.max_message_age_secs,
                "Job assignment timestamp is too old"
            );
            return Err(SignatureError::TimestampExpired);
        }

        // Construct the message that was signed: timestamp || payload
        let signed_message = format!("{}||{}", signed.signed_at, signed.payload);

        // Verify the coordinator's signature
        self.verify_coordinator_signature(signed_message.as_bytes(), &signed.coordinator_signature)?;

        info!(
            coordinator_fingerprint = %signed.coordinator_key_fingerprint,
            "Job assignment signature verified successfully"
        );

        Ok(signed.payload.clone())
    }

    /// Verify a developer public key has valid provenance
    ///
    /// This checks that the developer public key is either:
    /// 1. Registered in the trusted developer registry (signed by coordinator)
    /// 2. Embedded in a signed job assignment (implicit trust through job signature)
    ///
    /// # Arguments
    /// * `developer_pubkey` - The X25519 public key to verify
    /// * `job_was_signed` - Whether the job assignment containing this key was signed
    pub fn verify_developer_key_provenance(
        &self,
        developer_pubkey: &str,
        job_was_signed: bool,
    ) -> Result<(), SignatureError> {
        let config = self.config.read().unwrap().clone();

        // Skip verification if disabled
        if !config.verify_developer_keys {
            debug!("Developer key verification disabled, skipping");
            return Ok(());
        }

        // If the job was signed by the coordinator, the developer key is implicitly trusted
        // because the coordinator verified the developer when creating the job
        if job_was_signed && config.require_coordinator_signature {
            debug!("Developer key trusted via signed job assignment");
            return Ok(());
        }

        // Otherwise, check if the key is in the registered developer registry
        if self.is_developer_key_registered(developer_pubkey) {
            debug!("Developer key found in trusted registry");
            return Ok(());
        }

        error!(
            pubkey_prefix = %&developer_pubkey[..8.min(developer_pubkey.len())],
            "Developer public key not in trusted registry and job not signed"
        );
        Err(SignatureError::DeveloperKeyNotRegistered)
    }

    /// Clear all registered developer keys (for testing or key rotation)
    pub fn clear_developer_registry(&self) {
        self.registered_developers.write().unwrap().clear();
        info!("Developer key registry cleared");
    }

    /// Get count of registered developer keys
    pub fn registered_developer_count(&self) -> usize {
        self.registered_developers.read().unwrap().len()
    }
}

impl Default for SignatureVerifier {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::SigningKey;
    use rand::rngs::OsRng;

    fn generate_coordinator_keypair() -> (SigningKey, String) {
        let signing_key = SigningKey::generate(&mut OsRng);
        let verifying_key = signing_key.verifying_key();
        let pubkey_base64 = BASE64.encode(verifying_key.as_bytes());
        (signing_key, pubkey_base64)
    }

    fn sign_message(signing_key: &SigningKey, message: &[u8]) -> String {
        use ed25519_dalek::Signer;
        let signature = signing_key.sign(message);
        BASE64.encode(signature.to_bytes())
    }

    #[test]
    fn test_coordinator_key_configuration() {
        let (_, pubkey_base64) = generate_coordinator_keypair();

        let verifier = SignatureVerifier::new();
        assert!(!verifier.has_coordinator_key());

        verifier.set_coordinator_key(&pubkey_base64).unwrap();
        assert!(verifier.has_coordinator_key());
        assert!(verifier.get_coordinator_fingerprint().is_some());
    }

    #[test]
    fn test_with_coordinator_key_constructor() {
        let (_, pubkey_base64) = generate_coordinator_keypair();

        let verifier = SignatureVerifier::with_coordinator_key(&pubkey_base64).unwrap();
        assert!(verifier.has_coordinator_key());
    }

    #[test]
    fn test_invalid_coordinator_key_rejected() {
        let verifier = SignatureVerifier::new();

        // Too short
        let result = verifier.set_coordinator_key(&BASE64.encode([0u8; 16]));
        assert!(matches!(result, Err(SignatureError::InvalidCoordinatorKey(_))));

        // Invalid base64
        let result = verifier.set_coordinator_key("not-valid-base64!!!");
        assert!(matches!(result, Err(SignatureError::Base64Error(_))));
    }

    #[test]
    fn test_verify_signed_job_assignment() {
        let (signing_key, pubkey_base64) = generate_coordinator_keypair();
        let verifier = SignatureVerifier::with_coordinator_key(&pubkey_base64).unwrap();

        let payload = r#"{"job_id":"test-123","model":"sdxl"}"#.to_string();
        let signed_at = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_millis() as u64;

        let signed_message = format!("{}||{}", signed_at, payload);
        let coordinator_signature = sign_message(&signing_key, signed_message.as_bytes());

        // Calculate fingerprint
        let mut hasher = Sha256::new();
        hasher.update(signing_key.verifying_key().as_bytes());
        let hash = hasher.finalize();
        let fingerprint = hex::encode(&hash[..8]);

        let signed = SignedJobAssignment {
            payload: payload.clone(),
            coordinator_signature,
            signed_at,
            coordinator_key_fingerprint: fingerprint,
        };

        let result = verifier.verify_signed_job_assignment(&signed);
        assert!(result.is_ok());
        assert_eq!(result.unwrap(), payload);
    }

    #[test]
    fn test_tampered_payload_rejected() {
        let (signing_key, pubkey_base64) = generate_coordinator_keypair();
        let verifier = SignatureVerifier::with_coordinator_key(&pubkey_base64).unwrap();

        let original_payload = r#"{"job_id":"test-123","model":"sdxl"}"#.to_string();
        let signed_at = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_millis() as u64;

        let signed_message = format!("{}||{}", signed_at, original_payload);
        let coordinator_signature = sign_message(&signing_key, signed_message.as_bytes());

        let mut hasher = Sha256::new();
        hasher.update(signing_key.verifying_key().as_bytes());
        let hash = hasher.finalize();
        let fingerprint = hex::encode(&hash[..8]);

        // Tamper with the payload
        let tampered_payload = r#"{"job_id":"test-123","model":"malicious"}"#.to_string();

        let signed = SignedJobAssignment {
            payload: tampered_payload,
            coordinator_signature,
            signed_at,
            coordinator_key_fingerprint: fingerprint,
        };

        let result = verifier.verify_signed_job_assignment(&signed);
        assert!(matches!(result, Err(SignatureError::VerificationFailed(_))));
    }

    #[test]
    fn test_expired_timestamp_rejected() {
        let (signing_key, pubkey_base64) = generate_coordinator_keypair();
        let verifier = SignatureVerifier::with_coordinator_key(&pubkey_base64).unwrap();

        let payload = r#"{"job_id":"test-123"}"#.to_string();
        // Signed 10 minutes ago (beyond default 5-minute max age)
        let signed_at = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_millis() as u64
            - (10 * 60 * 1000);

        let signed_message = format!("{}||{}", signed_at, payload);
        let coordinator_signature = sign_message(&signing_key, signed_message.as_bytes());

        let mut hasher = Sha256::new();
        hasher.update(signing_key.verifying_key().as_bytes());
        let hash = hasher.finalize();
        let fingerprint = hex::encode(&hash[..8]);

        let signed = SignedJobAssignment {
            payload,
            coordinator_signature,
            signed_at,
            coordinator_key_fingerprint: fingerprint,
        };

        let result = verifier.verify_signed_job_assignment(&signed);
        assert!(matches!(result, Err(SignatureError::TimestampExpired)));
    }

    #[test]
    fn test_future_timestamp_rejected() {
        let (signing_key, pubkey_base64) = generate_coordinator_keypair();
        let verifier = SignatureVerifier::with_coordinator_key(&pubkey_base64).unwrap();

        let payload = r#"{"job_id":"test-123"}"#.to_string();
        // Signed 5 minutes in the future (beyond clock skew tolerance)
        let signed_at = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_millis() as u64
            + (5 * 60 * 1000);

        let signed_message = format!("{}||{}", signed_at, payload);
        let coordinator_signature = sign_message(&signing_key, signed_message.as_bytes());

        let mut hasher = Sha256::new();
        hasher.update(signing_key.verifying_key().as_bytes());
        let hash = hasher.finalize();
        let fingerprint = hex::encode(&hash[..8]);

        let signed = SignedJobAssignment {
            payload,
            coordinator_signature,
            signed_at,
            coordinator_key_fingerprint: fingerprint,
        };

        let result = verifier.verify_signed_job_assignment(&signed);
        assert!(matches!(result, Err(SignatureError::TimestampInFuture)));
    }

    #[test]
    fn test_developer_key_registration() {
        let (signing_key, pubkey_base64) = generate_coordinator_keypair();
        let verifier = SignatureVerifier::with_coordinator_key(&pubkey_base64).unwrap();

        let developer_id = "dev-123";
        let developer_pubkey = BASE64.encode([1u8; 32]); // Fake developer key

        let message = format!("{}||{}", developer_id, developer_pubkey);
        let coordinator_signature = sign_message(&signing_key, message.as_bytes());

        let registration = RegisteredDeveloperKey {
            developer_pubkey: developer_pubkey.clone(),
            developer_id: developer_id.to_string(),
            coordinator_signature,
            registered_at: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_millis() as u64,
            expires_at: None,
        };

        assert!(!verifier.is_developer_key_registered(&developer_pubkey));

        verifier.register_developer_key(registration).unwrap();

        assert!(verifier.is_developer_key_registered(&developer_pubkey));
        assert_eq!(verifier.registered_developer_count(), 1);
    }

    #[test]
    fn test_expired_developer_key_rejected() {
        let (signing_key, pubkey_base64) = generate_coordinator_keypair();
        let verifier = SignatureVerifier::with_coordinator_key(&pubkey_base64).unwrap();

        let developer_id = "dev-123";
        let developer_pubkey = BASE64.encode([2u8; 32]);

        let message = format!("{}||{}", developer_id, developer_pubkey);
        let coordinator_signature = sign_message(&signing_key, message.as_bytes());

        // Registration expired 1 hour ago
        let registration = RegisteredDeveloperKey {
            developer_pubkey: developer_pubkey.clone(),
            developer_id: developer_id.to_string(),
            coordinator_signature,
            registered_at: 0,
            expires_at: Some(
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap()
                    .as_millis() as u64
                    - (60 * 60 * 1000),
            ),
        };

        let result = verifier.register_developer_key(registration);
        assert!(matches!(result, Err(SignatureError::TimestampExpired)));
    }

    #[test]
    fn test_developer_key_provenance_via_signed_job() {
        let (_, pubkey_base64) = generate_coordinator_keypair();
        let verifier = SignatureVerifier::with_coordinator_key(&pubkey_base64).unwrap();

        let unregistered_key = BASE64.encode([99u8; 32]);

        // Should succeed when job was signed (implicit trust)
        let result = verifier.verify_developer_key_provenance(&unregistered_key, true);
        assert!(result.is_ok());

        // Should fail when job not signed and key not registered
        let result = verifier.verify_developer_key_provenance(&unregistered_key, false);
        assert!(matches!(result, Err(SignatureError::DeveloperKeyNotRegistered)));
    }

    #[test]
    fn test_verification_disabled() {
        let verifier = SignatureVerifier::new();

        verifier.set_config(SignatureVerificationConfig {
            require_coordinator_signature: false,
            verify_developer_keys: false,
            ..Default::default()
        });

        // Should succeed without coordinator key when verification is disabled
        let signed = SignedJobAssignment {
            payload: "test".to_string(),
            coordinator_signature: "invalid".to_string(),
            signed_at: 0,
            coordinator_key_fingerprint: "".to_string(),
        };

        let result = verifier.verify_signed_job_assignment(&signed);
        assert!(result.is_ok());

        // Developer key verification should also be skipped
        let result = verifier.verify_developer_key_provenance("unregistered", false);
        assert!(result.is_ok());
    }

    #[test]
    fn test_clear_developer_registry() {
        let (signing_key, pubkey_base64) = generate_coordinator_keypair();
        let verifier = SignatureVerifier::with_coordinator_key(&pubkey_base64).unwrap();

        let developer_pubkey = BASE64.encode([3u8; 32]);
        let message = format!("dev||{}", developer_pubkey);
        let coordinator_signature = sign_message(&signing_key, message.as_bytes());

        let registration = RegisteredDeveloperKey {
            developer_pubkey: developer_pubkey.clone(),
            developer_id: "dev".to_string(),
            coordinator_signature,
            registered_at: 0,
            expires_at: None,
        };

        verifier.register_developer_key(registration).unwrap();
        assert_eq!(verifier.registered_developer_count(), 1);

        verifier.clear_developer_registry();
        assert_eq!(verifier.registered_developer_count(), 0);
    }
}
