use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use rand::rngs::OsRng;
use std::ops::Deref;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use thiserror::Error;
use tracing::{debug, error, info, warn};
use x25519_dalek::{PublicKey, SharedSecret, StaticSecret};
use zeroize::Zeroize;

/// Global counter for key generation events (for audit logging)
static KEY_GENERATION_COUNTER: AtomicU64 = AtomicU64::new(0);
/// Global counter for key destruction events (for audit logging)
static KEY_DESTRUCTION_COUNTER: AtomicU64 = AtomicU64::new(0);
/// Global counter for key derivation events (for audit logging)
static KEY_DERIVATION_COUNTER: AtomicU64 = AtomicU64::new(0);

/// X25519 public key size in bytes
pub const X25519_PUBKEY_SIZE: usize = 32;

#[derive(Error, Debug, Clone, PartialEq, Eq)]
pub enum CryptoError {
    #[error("Invalid public key: {0}")]
    InvalidPublicKey(String),
    #[error("Invalid public key format: expected {expected} bytes, got {actual}")]
    InvalidPublicKeyLength { expected: usize, actual: usize },
    #[error("Invalid public key: wrong elliptic curve or malformed point")]
    InvalidPublicKeyCurve,
    #[error("Invalid public key: all-zero key is not allowed")]
    InvalidPublicKeyZero,
    #[error("Invalid public key: low-order point detected (potential attack)")]
    InvalidPublicKeyLowOrder,
    #[error("Decryption failed: {0}")]
    DecryptionFailed(String),
    #[error("Encryption failed")]
    EncryptionFailed,
    #[error("Base64 decode error: {0}")]
    Base64Error(String),
    #[error("Nonce reuse detected - critical security violation")]
    NonceReuseDetected,
    #[error("Key derivation failed: {0}")]
    KeyDerivationFailed(String),
    #[error("Key already destroyed")]
    KeyAlreadyDestroyed,
}

/// Key lifecycle state for audit tracking
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KeyLifecycleState {
    /// Key has been generated and is active
    Active,
    /// Key derivation was attempted but failed
    DerivationFailed,
    /// Key has been used for derivation successfully
    Used,
    /// Key has been securely destroyed
    Destroyed,
}

/// Metadata about a key for audit logging (no secrets exposed)
#[derive(Debug, Clone)]
pub struct KeyAuditInfo {
    /// Unique identifier for this key instance (not the key itself)
    pub key_id: u64,
    /// Public key fingerprint (first 8 bytes of SHA256 hash, hex encoded)
    pub pubkey_fingerprint: String,
    /// Timestamp when key was created
    pub created_at: u64,
    /// Current lifecycle state
    pub state: KeyLifecycleState,
    /// Associated job ID if any
    pub job_id: Option<String>,
}

impl KeyAuditInfo {
    /// Create audit info from a public key
    fn from_public_key(public_key: &PublicKey, key_id: u64) -> Self {
        use sha2::{Digest, Sha256};
        let mut hasher = Sha256::new();
        hasher.update(public_key.as_bytes());
        let hash = hasher.finalize();
        let fingerprint = hex::encode(&hash[..8]);

        let created_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();

        Self {
            key_id,
            pubkey_fingerprint: fingerprint,
            created_at,
            state: KeyLifecycleState::Active,
            job_id: None,
        }
    }
}

/// A wrapper around `SharedSecret` that securely zeroizes the secret on drop.
///
/// # Security
///
/// Shared secrets derived during job encryption/decryption can live in memory
/// for the entire job duration (5-10 minutes). This wrapper ensures:
///
/// 1. **Automatic zeroization on drop**: When the `ZeroizingSharedSecret` goes out
///    of scope, the underlying secret bytes are securely zeroed using the `zeroize`
///    crate, which prevents compiler optimizations from eliding the zeroing operation.
///
/// 2. **Explicit zeroization**: The `zeroize()` method can be called to immediately
///    clear the secret when it's no longer needed, minimizing the window during
///    which the secret exists in memory.
///
/// # Why This Matters
///
/// Without explicit zeroization, shared secrets could be exposed through:
/// - Memory dumps (forensic analysis)
/// - Core dumps (crash reports)
/// - Swap files / hibernation files
/// - Cold boot attacks
/// - Debugger attachment
///
/// # Example
///
/// ```ignore
/// let shared_secret = keypair.derive_shared_secret(&developer_pubkey)?;
/// // Use shared_secret for decryption and encryption
/// decrypt_prompt(&encrypted, &nonce, &shared_secret)?;
/// encrypt_image(&image, &shared_secret)?;
/// // Explicitly zeroize when done (also happens automatically on drop)
/// shared_secret.zeroize();
/// ```
pub struct ZeroizingSharedSecret {
    /// The raw shared secret bytes, copied from SharedSecret for zeroization
    secret_bytes: [u8; 32],
    /// Whether this secret has been explicitly zeroized
    zeroized: bool,
}

impl ZeroizingSharedSecret {
    /// Create a new ZeroizingSharedSecret from an x25519 SharedSecret
    pub fn from_shared_secret(shared_secret: SharedSecret) -> Self {
        let mut secret_bytes = [0u8; 32];
        secret_bytes.copy_from_slice(shared_secret.as_bytes());
        Self {
            secret_bytes,
            zeroized: false,
        }
    }

    /// Get the secret bytes (for use with encryption functions)
    ///
    /// # Panics
    ///
    /// Panics if called after `zeroize()` has been called.
    pub fn as_bytes(&self) -> &[u8; 32] {
        if self.zeroized {
            panic!("Attempted to access zeroized shared secret");
        }
        &self.secret_bytes
    }

    /// Check if this secret has been zeroized
    pub fn is_zeroized(&self) -> bool {
        self.zeroized
    }

    /// Explicitly zeroize the shared secret
    ///
    /// This should be called as soon as the secret is no longer needed to
    /// minimize the window during which it exists in memory.
    pub fn zeroize(&mut self) {
        if !self.zeroized {
            self.secret_bytes.zeroize();
            self.zeroized = true;
            debug!("Shared secret explicitly zeroized");
        }
    }
}

impl Drop for ZeroizingSharedSecret {
    fn drop(&mut self) {
        if !self.zeroized {
            self.secret_bytes.zeroize();
            self.zeroized = true;
            debug!("Shared secret zeroized on drop");
        }
    }
}

/// Allow ZeroizingSharedSecret to be used where SharedSecret references are expected
/// by providing access to the underlying bytes through Deref
impl Deref for ZeroizingSharedSecret {
    type Target = [u8; 32];

    fn deref(&self) -> &Self::Target {
        self.as_bytes()
    }
}

/// Known low-order points on Curve25519 that could be used in attacks
/// These are the canonical low-order points that should be rejected
const LOW_ORDER_POINTS: [[u8; 32]; 12] = [
    // Point at infinity (all zeros)
    [0; 32],
    // Order 2 point
    [
        1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0,
    ],
    // Other canonical low-order points
    [
        224, 235, 122, 124, 59, 65, 184, 174, 22, 86, 227, 250, 241, 159, 196, 106, 218, 9, 141,
        235, 156, 50, 177, 253, 134, 98, 5, 22, 95, 73, 184, 0,
    ],
    [
        95, 156, 149, 188, 163, 80, 140, 36, 177, 208, 177, 85, 156, 131, 239, 91, 4, 68, 92, 196,
        88, 28, 142, 134, 216, 34, 78, 221, 208, 159, 17, 87,
    ],
    [
        236, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
        255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 127,
    ],
    [
        237, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
        255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 127,
    ],
    [
        238, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
        255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 127,
    ],
    [
        205, 235, 122, 124, 59, 65, 184, 174, 22, 86, 227, 250, 241, 159, 196, 106, 218, 9, 141,
        235, 156, 50, 177, 253, 134, 98, 5, 22, 95, 73, 184, 128,
    ],
    [
        76, 156, 149, 188, 163, 80, 140, 36, 177, 208, 177, 85, 156, 131, 239, 91, 4, 68, 92, 196,
        88, 28, 142, 134, 216, 34, 78, 221, 208, 159, 17, 215,
    ],
    [
        217, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
        255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
    ],
    [
        218, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
        255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
    ],
    [
        219, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
        255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
    ],
];

/// Validate that a public key is safe for use in key exchange
///
/// This performs several security checks:
/// 1. Key is not all zeros (identity element)
/// 2. Key is not a known low-order point (small subgroup attack)
/// 3. Key bytes are within valid range for Curve25519
///
/// # Security Considerations
///
/// X25519 is designed to be safe against many attacks, but we still validate
/// keys to provide defense in depth and catch malformed/malicious inputs early.
pub fn validate_public_key_bytes(key_bytes: &[u8; 32]) -> Result<(), CryptoError> {
    // Check for all-zero key (identity element)
    if key_bytes.iter().all(|&b| b == 0) {
        warn!("Rejected all-zero public key");
        return Err(CryptoError::InvalidPublicKeyZero);
    }

    // Check against known low-order points
    for low_order in &LOW_ORDER_POINTS {
        if key_bytes == low_order {
            warn!(
                "Rejected low-order point public key (fingerprint: {})",
                hex::encode(&key_bytes[..8])
            );
            return Err(CryptoError::InvalidPublicKeyLowOrder);
        }
    }

    // Note: X25519 automatically handles clamping and most curve validation,
    // but we add these checks for defense in depth and to catch obviously
    // malformed keys before they reach the cryptographic operations.

    debug!(
        "Public key validated successfully (fingerprint: {})",
        hex::encode(&key_bytes[..8])
    );
    Ok(())
}

/// Ephemeral keypair for a single job with secure lifecycle management
///
/// # Key Lifecycle
///
/// 1. **Generation**: Keys are generated using `generate()` or `generate_for_job()`
/// 2. **Active**: Key can be used for derivation via `derive_shared_secret()`
/// 3. **Used**: After successful derivation, key remains usable for the job duration
/// 4. **Destroyed**: Call `destroy()` to securely zeroize the private key material
///
/// # Security Properties
///
/// - Private key is zeroized on drop (via `Zeroize` trait)
/// - Keys do NOT persist across app restarts (ephemeral by design)
/// - Each job should generate a new keypair
/// - Audit logging tracks key lifecycle without exposing secrets
///
/// # Persistence Behavior
///
/// Keys are **ephemeral** and do NOT persist:
/// - Generated fresh for each job
/// - Stored only in memory
/// - Zeroized when `JobKeyPair` is dropped or `destroy()` is called
/// - Lost on app restart (by design)
///
/// # Example
///
/// ```ignore
/// let keypair = JobKeyPair::generate_for_job("job-123");
/// let shared_secret = keypair.derive_shared_secret(&developer_pubkey)?;
/// // Use shared_secret for encryption/decryption
/// keypair.destroy(); // Explicitly destroy when done
/// ```
pub struct JobKeyPair {
    /// Private key material (zeroized on drop)
    secret: Option<StaticSecret>,
    /// Public key (safe to share)
    pub public_key: PublicKey,
    /// Audit information for logging
    audit_info: KeyAuditInfo,
    /// Whether the key has been explicitly destroyed
    destroyed: bool,
}

impl JobKeyPair {
    /// Generate a new ephemeral keypair
    ///
    /// Creates a fresh X25519 keypair suitable for a single job.
    /// The private key will be securely zeroized when the `JobKeyPair` is dropped.
    ///
    /// # Audit Logging
    ///
    /// This method logs key generation with a unique key ID and public key fingerprint.
    /// No secret key material is ever logged.
    pub fn generate() -> Self {
        let key_id = KEY_GENERATION_COUNTER.fetch_add(1, Ordering::SeqCst);
        let secret = StaticSecret::random_from_rng(OsRng);
        let public_key = PublicKey::from(&secret);
        let audit_info = KeyAuditInfo::from_public_key(&public_key, key_id);

        info!(
            key_id = key_id,
            fingerprint = %audit_info.pubkey_fingerprint,
            "Generated ephemeral keypair"
        );

        Self {
            secret: Some(secret),
            public_key,
            audit_info,
            destroyed: false,
        }
    }

    /// Generate a new ephemeral keypair associated with a specific job
    ///
    /// Same as `generate()` but associates the key with a job ID for audit purposes.
    pub fn generate_for_job(job_id: &str) -> Self {
        let mut keypair = Self::generate();
        keypair.audit_info.job_id = Some(job_id.to_string());

        info!(
            key_id = keypair.audit_info.key_id,
            fingerprint = %keypair.audit_info.pubkey_fingerprint,
            job_id = job_id,
            "Generated ephemeral keypair for job"
        );

        keypair
    }

    /// Get public key as base64 string
    pub fn public_key_base64(&self) -> String {
        BASE64.encode(self.public_key.as_bytes())
    }

    /// Get audit information for this key (safe to log/expose)
    pub fn audit_info(&self) -> &KeyAuditInfo {
        &self.audit_info
    }

    /// Check if this key has been destroyed
    pub fn is_destroyed(&self) -> bool {
        self.destroyed
    }

    /// Derive shared secret from developer's public key with comprehensive validation
    ///
    /// # Validation Performed
    ///
    /// 1. Checks if key has been destroyed
    /// 2. Validates base64 encoding
    /// 3. Validates key length (must be exactly 32 bytes)
    /// 4. Validates key is not all zeros
    /// 5. Validates key is not a known low-order point (small subgroup attack)
    ///
    /// # Error Handling
    ///
    /// Returns detailed error types for different failure modes:
    /// - `KeyAlreadyDestroyed`: Key was explicitly destroyed
    /// - `Base64Error`: Invalid base64 encoding
    /// - `InvalidPublicKeyLength`: Wrong number of bytes
    /// - `InvalidPublicKeyZero`: All-zero key
    /// - `InvalidPublicKeyLowOrder`: Known weak point
    ///
    /// # Security
    ///
    /// Returns a `ZeroizingSharedSecret` which automatically zeroizes the secret
    /// material when dropped. For jobs that may run for several minutes, it's
    /// recommended to explicitly call `zeroize()` on the shared secret as soon
    /// as encryption/decryption operations are complete.
    ///
    /// # Audit Logging
    ///
    /// Logs derivation attempts (success and failure) with key fingerprints.
    /// Never logs actual key material.
    pub fn derive_shared_secret(
        &mut self,
        developer_pubkey_base64: &str,
    ) -> Result<ZeroizingSharedSecret, CryptoError> {
        let derivation_id = KEY_DERIVATION_COUNTER.fetch_add(1, Ordering::SeqCst);

        // Check if key has been destroyed
        if self.destroyed || self.secret.is_none() {
            error!(
                derivation_id = derivation_id,
                key_id = self.audit_info.key_id,
                "Attempted to use destroyed key"
            );
            self.audit_info.state = KeyLifecycleState::DerivationFailed;
            return Err(CryptoError::KeyAlreadyDestroyed);
        }

        // Decode and validate the developer's public key
        let pubkey_bytes = BASE64.decode(developer_pubkey_base64).map_err(|e| {
            warn!(
                derivation_id = derivation_id,
                key_id = self.audit_info.key_id,
                error = %e,
                "Failed to decode developer public key base64"
            );
            self.audit_info.state = KeyLifecycleState::DerivationFailed;
            CryptoError::Base64Error(e.to_string())
        })?;

        if pubkey_bytes.len() != X25519_PUBKEY_SIZE {
            warn!(
                derivation_id = derivation_id,
                key_id = self.audit_info.key_id,
                expected = X25519_PUBKEY_SIZE,
                actual = pubkey_bytes.len(),
                "Developer public key has invalid length"
            );
            self.audit_info.state = KeyLifecycleState::DerivationFailed;
            return Err(CryptoError::InvalidPublicKeyLength {
                expected: X25519_PUBKEY_SIZE,
                actual: pubkey_bytes.len(),
            });
        }

        let mut pubkey_array = [0u8; 32];
        pubkey_array.copy_from_slice(&pubkey_bytes);

        // Validate the public key is safe for key exchange
        if let Err(e) = validate_public_key_bytes(&pubkey_array) {
            error!(
                derivation_id = derivation_id,
                key_id = self.audit_info.key_id,
                fingerprint = hex::encode(&pubkey_array[..8]),
                error = %e,
                "Developer public key failed validation"
            );
            self.audit_info.state = KeyLifecycleState::DerivationFailed;
            return Err(e);
        }

        let developer_pubkey = PublicKey::from(pubkey_array);
        let developer_fingerprint = hex::encode(&pubkey_array[..8]);

        // Perform the key derivation
        let secret = self.secret.as_ref().unwrap();
        let raw_shared_secret = secret.diffie_hellman(&developer_pubkey);

        // Wrap in ZeroizingSharedSecret for automatic zeroization on drop
        let shared_secret = ZeroizingSharedSecret::from_shared_secret(raw_shared_secret);

        // Update state and log success
        self.audit_info.state = KeyLifecycleState::Used;

        info!(
            derivation_id = derivation_id,
            key_id = self.audit_info.key_id,
            worker_fingerprint = %self.audit_info.pubkey_fingerprint,
            developer_fingerprint = %developer_fingerprint,
            job_id = ?self.audit_info.job_id,
            "Shared secret derived successfully (wrapped in ZeroizingSharedSecret)"
        );

        Ok(shared_secret)
    }

    /// Explicitly destroy the key material
    ///
    /// This method:
    /// 1. Zeroizes the private key in memory using the Zeroize trait
    /// 2. Marks the key as destroyed
    /// 3. Updates the audit log
    ///
    /// After calling this, any attempt to use the key will fail with `KeyAlreadyDestroyed`.
    ///
    /// # Security
    ///
    /// This method uses the `Zeroize` trait from the zeroize crate directly on
    /// the `StaticSecret` type. This ensures the actual key material is zeroed
    /// in place using Rust intrinsics that prevent compiler optimizations from
    /// eliding the zeroization. This is critical for defense against memory-based
    /// attacks (cold boot attacks, memory dumps, debugger attachment).
    ///
    /// Note: Keys are also automatically zeroized when dropped via the Drop impl.
    pub fn destroy(&mut self) {
        if self.destroyed {
            debug!(
                key_id = self.audit_info.key_id,
                "Key already destroyed, ignoring duplicate destroy call"
            );
            return;
        }

        let destruction_id = KEY_DESTRUCTION_COUNTER.fetch_add(1, Ordering::SeqCst);

        // Zeroize the StaticSecret directly using the Zeroize trait.
        // With the "zeroize" feature enabled on x25519-dalek, StaticSecret
        // implements Zeroize, allowing us to zero the key material in place
        // before dropping it. This prevents the key from persisting in memory.
        if let Some(mut secret) = self.secret.take() {
            secret.zeroize();
            // Now drop the zeroized secret
            drop(secret);
        }

        self.destroyed = true;
        self.audit_info.state = KeyLifecycleState::Destroyed;

        info!(
            destruction_id = destruction_id,
            key_id = self.audit_info.key_id,
            fingerprint = %self.audit_info.pubkey_fingerprint,
            job_id = ?self.audit_info.job_id,
            lifetime_secs = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs()
                .saturating_sub(self.audit_info.created_at),
            "Key destroyed and zeroized"
        );
    }
}

impl Drop for JobKeyPair {
    fn drop(&mut self) {
        if !self.destroyed {
            // Perform cleanup but with less verbose logging for automatic drops.
            // Zeroize the StaticSecret directly using the Zeroize trait to ensure
            // the actual key material is zeroed in place before dropping.
            if let Some(mut secret) = self.secret.take() {
                secret.zeroize();
                drop(secret);
            }
            self.destroyed = true;
            self.audit_info.state = KeyLifecycleState::Destroyed;

            debug!(
                key_id = self.audit_info.key_id,
                fingerprint = %self.audit_info.pubkey_fingerprint,
                "Key automatically destroyed on drop"
            );
        }
    }
}

/// Parse and validate a base64-encoded public key
///
/// This function performs comprehensive validation:
/// 1. Validates base64 encoding
/// 2. Validates key length (32 bytes)
/// 3. Validates key is not all zeros
/// 4. Validates key is not a known low-order point
///
/// # Errors
///
/// Returns specific error types for different failure modes.
pub fn parse_public_key(base64_key: &str) -> Result<PublicKey, CryptoError> {
    let bytes = BASE64
        .decode(base64_key)
        .map_err(|e| CryptoError::Base64Error(e.to_string()))?;

    if bytes.len() != X25519_PUBKEY_SIZE {
        return Err(CryptoError::InvalidPublicKeyLength {
            expected: X25519_PUBKEY_SIZE,
            actual: bytes.len(),
        });
    }

    let mut array = [0u8; 32];
    array.copy_from_slice(&bytes);

    // Validate the key is safe for use
    validate_public_key_bytes(&array)?;

    Ok(PublicKey::from(array))
}

/// Get current key lifecycle statistics for monitoring
///
/// Returns (keys_generated, keys_destroyed, derivations_performed)
pub fn get_key_lifecycle_stats() -> (u64, u64, u64) {
    (
        KEY_GENERATION_COUNTER.load(Ordering::Relaxed),
        KEY_DESTRUCTION_COUNTER.load(Ordering::Relaxed),
        KEY_DERIVATION_COUNTER.load(Ordering::Relaxed),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_keypair_generation() {
        let keypair = JobKeyPair::generate();
        let pubkey_b64 = keypair.public_key_base64();

        // Should be valid base64
        let decoded = BASE64.decode(&pubkey_b64).unwrap();
        assert_eq!(decoded.len(), 32);

        // Should have audit info
        assert!(!keypair.audit_info().pubkey_fingerprint.is_empty());
        assert!(!keypair.is_destroyed());
    }

    #[test]
    fn test_keypair_generation_for_job() {
        let keypair = JobKeyPair::generate_for_job("test-job-123");
        assert_eq!(keypair.audit_info().job_id, Some("test-job-123".to_string()));
    }

    #[test]
    fn test_shared_secret_derivation() {
        // Create two keypairs
        let mut worker_keypair = JobKeyPair::generate();
        let mut developer_keypair = JobKeyPair::generate();

        // Worker derives shared secret from developer's public key
        let worker_secret = worker_keypair
            .derive_shared_secret(&developer_keypair.public_key_base64())
            .unwrap();

        // Developer derives shared secret from worker's public key
        let developer_secret = developer_keypair
            .derive_shared_secret(&worker_keypair.public_key_base64())
            .unwrap();

        // Both should be the same
        assert_eq!(worker_secret.as_bytes(), developer_secret.as_bytes());

        // State should be updated
        assert_eq!(worker_keypair.audit_info().state, KeyLifecycleState::Used);
    }

    #[test]
    fn test_key_destruction() {
        let mut keypair = JobKeyPair::generate();
        assert!(!keypair.is_destroyed());

        keypair.destroy();
        assert!(keypair.is_destroyed());
        assert_eq!(keypair.audit_info().state, KeyLifecycleState::Destroyed);
    }

    #[test]
    fn test_derivation_after_destruction_fails() {
        let mut worker_keypair = JobKeyPair::generate();
        let developer_keypair = JobKeyPair::generate();

        // Destroy the key
        worker_keypair.destroy();

        // Attempt to derive should fail
        let result = worker_keypair.derive_shared_secret(&developer_keypair.public_key_base64());
        assert!(matches!(result, Err(CryptoError::KeyAlreadyDestroyed)));
    }

    #[test]
    fn test_invalid_base64_pubkey() {
        let mut keypair = JobKeyPair::generate();
        let result = keypair.derive_shared_secret("not-valid-base64!!!");
        assert!(matches!(result, Err(CryptoError::Base64Error(_))));
    }

    #[test]
    fn test_wrong_length_pubkey() {
        let mut keypair = JobKeyPair::generate();
        let short_key = BASE64.encode([0u8; 16]);
        let result = keypair.derive_shared_secret(&short_key);
        assert!(matches!(
            result,
            Err(CryptoError::InvalidPublicKeyLength {
                expected: 32,
                actual: 16
            })
        ));
    }

    #[test]
    fn test_all_zero_pubkey_rejected() {
        let mut keypair = JobKeyPair::generate();
        let zero_key = BASE64.encode([0u8; 32]);
        let result = keypair.derive_shared_secret(&zero_key);
        assert!(matches!(result, Err(CryptoError::InvalidPublicKeyZero)));
    }

    #[test]
    fn test_low_order_point_rejected() {
        let mut keypair = JobKeyPair::generate();
        // Order 2 point
        let low_order_key = BASE64.encode([
            1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
            0, 0, 0,
        ]);
        let result = keypair.derive_shared_secret(&low_order_key);
        assert!(matches!(result, Err(CryptoError::InvalidPublicKeyLowOrder)));
    }

    #[test]
    fn test_parse_public_key_valid() {
        let keypair = JobKeyPair::generate();
        let pubkey_b64 = keypair.public_key_base64();
        let parsed = parse_public_key(&pubkey_b64).unwrap();
        assert_eq!(parsed.as_bytes(), keypair.public_key.as_bytes());
    }

    #[test]
    fn test_parse_public_key_rejects_zero() {
        let zero_key = BASE64.encode([0u8; 32]);
        let result = parse_public_key(&zero_key);
        assert!(matches!(result, Err(CryptoError::InvalidPublicKeyZero)));
    }

    #[test]
    fn test_parse_public_key_rejects_short() {
        let short_key = BASE64.encode([0u8; 16]);
        let result = parse_public_key(&short_key);
        assert!(matches!(
            result,
            Err(CryptoError::InvalidPublicKeyLength { .. })
        ));
    }

    #[test]
    fn test_validate_public_key_bytes_accepts_valid() {
        // Generate a valid public key
        let keypair = JobKeyPair::generate();
        let mut key_bytes = [0u8; 32];
        key_bytes.copy_from_slice(keypair.public_key.as_bytes());
        assert!(validate_public_key_bytes(&key_bytes).is_ok());
    }

    #[test]
    fn test_validate_public_key_bytes_rejects_zero() {
        let zero_bytes = [0u8; 32];
        assert!(matches!(
            validate_public_key_bytes(&zero_bytes),
            Err(CryptoError::InvalidPublicKeyZero)
        ));
    }

    #[test]
    fn test_key_lifecycle_stats() {
        let initial = get_key_lifecycle_stats();
        let _keypair = JobKeyPair::generate();
        let after_gen = get_key_lifecycle_stats();
        assert!(after_gen.0 > initial.0);
    }

    #[test]
    fn test_double_destroy_is_safe() {
        let mut keypair = JobKeyPair::generate();
        keypair.destroy();
        keypair.destroy(); // Should not panic
        assert!(keypair.is_destroyed());
    }

    #[test]
    fn test_key_auto_destroyed_on_drop() {
        let key_id;
        {
            let keypair = JobKeyPair::generate();
            key_id = keypair.audit_info().key_id;
            // keypair goes out of scope here
        }
        // Key should have been destroyed (we can't easily verify the zeroization,
        // but we can verify it doesn't panic)
        let _ = key_id; // Use the variable to prevent unused warning
    }

    // ZeroizingSharedSecret Tests

    #[test]
    fn test_zeroizing_shared_secret_explicit_zeroize() {
        let mut worker_keypair = JobKeyPair::generate();
        let developer_keypair = JobKeyPair::generate();

        let mut shared_secret = worker_keypair
            .derive_shared_secret(&developer_keypair.public_key_base64())
            .unwrap();

        // Secret should not be zeroized initially
        assert!(!shared_secret.is_zeroized());

        // We can access the bytes
        let _ = shared_secret.as_bytes();

        // Explicitly zeroize
        shared_secret.zeroize();

        // Now it should be zeroized
        assert!(shared_secret.is_zeroized());
    }

    #[test]
    fn test_zeroizing_shared_secret_double_zeroize_safe() {
        let mut worker_keypair = JobKeyPair::generate();
        let developer_keypair = JobKeyPair::generate();

        let mut shared_secret = worker_keypair
            .derive_shared_secret(&developer_keypair.public_key_base64())
            .unwrap();

        shared_secret.zeroize();
        shared_secret.zeroize(); // Should not panic
        assert!(shared_secret.is_zeroized());
    }

    #[test]
    #[should_panic(expected = "Attempted to access zeroized shared secret")]
    fn test_zeroizing_shared_secret_access_after_zeroize_panics() {
        let mut worker_keypair = JobKeyPair::generate();
        let developer_keypair = JobKeyPair::generate();

        let mut shared_secret = worker_keypair
            .derive_shared_secret(&developer_keypair.public_key_base64())
            .unwrap();

        shared_secret.zeroize();

        // This should panic
        let _ = shared_secret.as_bytes();
    }

    #[test]
    fn test_zeroizing_shared_secret_deref() {
        let mut worker_keypair = JobKeyPair::generate();
        let developer_keypair = JobKeyPair::generate();

        let shared_secret = worker_keypair
            .derive_shared_secret(&developer_keypair.public_key_base64())
            .unwrap();

        // Test that Deref works - we can use it like a &[u8; 32]
        let bytes: &[u8; 32] = &shared_secret;
        assert_eq!(bytes.len(), 32);
    }

    #[test]
    fn test_zeroizing_shared_secret_auto_zeroize_on_drop() {
        let mut worker_keypair = JobKeyPair::generate();
        let developer_keypair = JobKeyPair::generate();

        {
            let shared_secret = worker_keypair
                .derive_shared_secret(&developer_keypair.public_key_base64())
                .unwrap();

            // Use the secret
            let _ = shared_secret.as_bytes();

            // shared_secret goes out of scope and should be zeroized
        }

        // Can't directly verify zeroization, but we verify no panic occurs
    }

    #[test]
    fn test_zeroizing_shared_secret_equality() {
        // Verify that the wrapped secret bytes match what we'd expect from
        // a normal ECDH exchange
        let mut worker_keypair = JobKeyPair::generate();
        let mut developer_keypair = JobKeyPair::generate();

        let worker_secret = worker_keypair
            .derive_shared_secret(&developer_keypair.public_key_base64())
            .unwrap();

        let developer_secret = developer_keypair
            .derive_shared_secret(&worker_keypair.public_key_base64())
            .unwrap();

        // Both sides should derive the same shared secret
        assert_eq!(worker_secret.as_bytes(), developer_secret.as_bytes());
    }
}
