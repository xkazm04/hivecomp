use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use chacha20poly1305::{
    aead::{Aead, KeyInit, OsRng},
    XChaCha20Poly1305, XNonce,
};
use rand::RngCore;
use sha2::{Digest, Sha256};
use std::collections::{HashSet, VecDeque};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use super::keys::{CryptoError, ZeroizingSharedSecret};

/// Global atomic counter for nonce generation - never resets, always increments
static NONCE_COUNTER: AtomicU64 = AtomicU64::new(0);

/// Process-unique identifier generated at startup (random bytes)
static PROCESS_ID: std::sync::LazyLock<[u8; 8]> = std::sync::LazyLock::new(|| {
    let mut id = [0u8; 8];
    OsRng.fill_bytes(&mut id);
    id
});

/// Recent nonces cache for detecting accidental reuse (defense in depth)
/// Stores full 24-byte nonces to provide cryptographically secure collision detection
static RECENT_NONCES: std::sync::LazyLock<Mutex<NonceHistory>> =
    std::sync::LazyLock::new(|| Mutex::new(NonceHistory::new(10000)));

/// Tracks recent nonces to detect any reuse using full nonce storage
///
/// Security note: Previous implementation used 64-bit hashes which only provided
/// ~32 bits of effective collision resistance due to the birthday paradox.
/// This implementation stores full 24-byte nonces to ensure cryptographically
/// secure collision detection. Memory usage: ~240KB for 10,000 nonces.
struct NonceHistory {
    /// Set of full nonces for O(1) lookup
    seen: HashSet<[u8; 24]>,
    /// FIFO queue to track insertion order for eviction
    order: VecDeque<[u8; 24]>,
    /// Maximum entries before we start evicting oldest entries
    max_entries: usize,
}

impl NonceHistory {
    fn new(max_entries: usize) -> Self {
        Self {
            seen: HashSet::with_capacity(max_entries),
            order: VecDeque::with_capacity(max_entries),
            max_entries,
        }
    }

    /// Check if nonce was seen before and record it
    /// Returns true if this is a NEW unique nonce, false if it was seen before (collision!)
    ///
    /// Uses FIFO eviction to maintain a sliding window of recent nonces rather than
    /// clearing all history at once, which would create a gap in collision detection.
    fn record_and_check(&mut self, nonce: &[u8; 24]) -> bool {
        // First check if we've seen this exact nonce before
        if self.seen.contains(nonce) {
            return false;
        }

        // Evict oldest entries if at capacity (FIFO strategy)
        while self.seen.len() >= self.max_entries {
            if let Some(oldest) = self.order.pop_front() {
                self.seen.remove(&oldest);
            } else {
                // Should never happen, but handle gracefully
                break;
            }
        }

        // Record the new nonce
        self.seen.insert(*nonce);
        self.order.push_back(*nonce);
        true
    }
}

/// Generate a unique nonce using counter + random hybrid approach
///
/// Nonce structure (24 bytes total for XChaCha20):
/// - Bytes 0-7: Atomic counter (monotonically increasing, never repeats)
/// - Bytes 8-15: Process-unique ID (random bytes generated at process start)
/// - Bytes 16-23: Fresh random bytes from OsRng
///
/// This guarantees uniqueness because:
/// 1. Counter alone guarantees uniqueness within a process lifetime
/// 2. Process ID adds uniqueness across process restarts
/// 3. Random bytes add entropy and protect against counter wrap-around (virtually impossible with u64)
fn generate_unique_nonce() -> Result<[u8; 24], CryptoError> {
    let mut nonce = [0u8; 24];

    // Part 1: Atomic counter (bytes 0-7)
    // This alone guarantees uniqueness for 2^64 encryptions
    let counter = NONCE_COUNTER.fetch_add(1, Ordering::SeqCst);
    nonce[0..8].copy_from_slice(&counter.to_le_bytes());

    // Part 2: Process-unique ID (bytes 8-15)
    nonce[8..16].copy_from_slice(&*PROCESS_ID);

    // Part 3: Fresh random bytes (bytes 16-23)
    let mut random_part = [0u8; 8];
    OsRng.fill_bytes(&mut random_part);

    // Detect potential OsRng failure: check if random bytes are all zeros
    // This is an extremely unlikely scenario but we defend against it
    if random_part == [0u8; 8] {
        // Try again - if OsRng returns zeros twice, something is very wrong
        OsRng.fill_bytes(&mut random_part);
        if random_part == [0u8; 8] {
            tracing::error!("OsRng appears to be failing - returned all zeros twice");
            // We can still continue because counter guarantees uniqueness,
            // but log this critical issue
        }
    }
    nonce[16..24].copy_from_slice(&random_part);

    // Defense in depth: verify this nonce hasn't been seen before
    // This should NEVER fail due to our counter-based approach, but we check anyway
    let is_unique = RECENT_NONCES
        .lock()
        .map_err(|_| CryptoError::EncryptionFailed)?
        .record_and_check(&nonce);

    if !is_unique {
        // This should be cryptographically impossible with our counter approach
        // If this happens, something is catastrophically wrong
        tracing::error!("CRITICAL: Nonce collision detected! This should never happen.");
        return Err(CryptoError::NonceReuseDetected);
    }

    Ok(nonce)
}

/// Derive an encryption key from shared secret using HKDF-like derivation
fn derive_encryption_key(shared_secret: &ZeroizingSharedSecret) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(shared_secret.as_bytes());
    hasher.update(b"gpu-hive-encryption-v1"); // Domain separation
    let result = hasher.finalize();

    let mut key = [0u8; 32];
    key.copy_from_slice(&result);
    key
}

/// Decrypt data using XChaCha20-Poly1305
pub fn decrypt_payload(
    encrypted_base64: &str,
    nonce_base64: &str,
    shared_secret: &ZeroizingSharedSecret,
) -> Result<Vec<u8>, CryptoError> {
    let key = derive_encryption_key(shared_secret);
    let cipher = XChaCha20Poly1305::new_from_slice(&key)
        .map_err(|_| CryptoError::DecryptionFailed("failed to initialize cipher".to_string()))?;

    let ciphertext = BASE64
        .decode(encrypted_base64)
        .map_err(|e| CryptoError::Base64Error(format!("invalid ciphertext base64: {}", e)))?;

    let nonce_bytes = BASE64
        .decode(nonce_base64)
        .map_err(|e| CryptoError::Base64Error(format!("invalid nonce base64: {}", e)))?;

    if nonce_bytes.len() != 24 {
        return Err(CryptoError::DecryptionFailed(format!(
            "invalid nonce length: expected 24 bytes, got {}",
            nonce_bytes.len()
        )));
    }

    let nonce = XNonce::from_slice(&nonce_bytes);

    cipher
        .decrypt(nonce, ciphertext.as_ref())
        .map_err(|_| CryptoError::DecryptionFailed("decryption failed (authentication tag mismatch or corrupted data)".to_string()))
}

/// Encrypt data using XChaCha20-Poly1305 with guaranteed unique nonce
pub fn encrypt_payload(
    plaintext: &[u8],
    shared_secret: &ZeroizingSharedSecret,
) -> Result<(String, String), CryptoError> {
    let key = derive_encryption_key(shared_secret);
    let cipher =
        XChaCha20Poly1305::new_from_slice(&key).map_err(|_| CryptoError::EncryptionFailed)?;

    // Use our counter-based unique nonce generation instead of pure random
    let nonce_bytes = generate_unique_nonce()?;
    let nonce = XNonce::from_slice(&nonce_bytes);

    let ciphertext = cipher
        .encrypt(nonce, plaintext)
        .map_err(|_| CryptoError::EncryptionFailed)?;

    Ok((BASE64.encode(&ciphertext), BASE64.encode(&nonce_bytes)))
}

/// Decrypt a prompt string
pub fn decrypt_prompt(
    encrypted_base64: &str,
    nonce_base64: &str,
    shared_secret: &ZeroizingSharedSecret,
) -> Result<String, CryptoError> {
    let plaintext = decrypt_payload(encrypted_base64, nonce_base64, shared_secret)?;
    String::from_utf8(plaintext)
        .map_err(|_| CryptoError::DecryptionFailed("decrypted data is not valid UTF-8".to_string()))
}

/// Encrypt an image (PNG bytes)
pub fn encrypt_image(
    image_bytes: &[u8],
    shared_secret: &ZeroizingSharedSecret,
) -> Result<(String, String), CryptoError> {
    encrypt_payload(image_bytes, shared_secret)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::crypto::keys::JobKeyPair;
    use std::collections::HashSet;

    #[test]
    fn test_encrypt_decrypt_roundtrip() {
        let mut worker_keypair = JobKeyPair::generate();
        let mut developer_keypair = JobKeyPair::generate();

        // Derive shared secrets
        let worker_secret = worker_keypair
            .derive_shared_secret(&developer_keypair.public_key_base64())
            .unwrap();
        let developer_secret = developer_keypair
            .derive_shared_secret(&worker_keypair.public_key_base64())
            .unwrap();

        // Developer encrypts a message
        let original_message = "Hello, worker! Generate this image.";
        let (encrypted, nonce) =
            encrypt_payload(original_message.as_bytes(), &developer_secret).unwrap();

        // Worker decrypts with their derived secret
        let decrypted = decrypt_prompt(&encrypted, &nonce, &worker_secret).unwrap();

        assert_eq!(original_message, decrypted);
    }

    #[test]
    fn test_image_encryption() {
        let mut worker_keypair = JobKeyPair::generate();
        let mut developer_keypair = JobKeyPair::generate();

        let worker_secret = worker_keypair
            .derive_shared_secret(&developer_keypair.public_key_base64())
            .unwrap();
        let developer_secret = developer_keypair
            .derive_shared_secret(&worker_keypair.public_key_base64())
            .unwrap();

        // Simulate image data
        let fake_image = vec![0u8; 1000];

        // Worker encrypts the image
        let (encrypted, nonce) = encrypt_image(&fake_image, &worker_secret).unwrap();

        // Developer decrypts
        let decrypted = decrypt_payload(&encrypted, &nonce, &developer_secret).unwrap();

        assert_eq!(fake_image, decrypted);
    }

    #[test]
    fn test_nonce_uniqueness_single_key() {
        // Test that multiple encryptions with the same key produce unique nonces
        let mut worker_keypair = JobKeyPair::generate();
        let developer_keypair = JobKeyPair::generate();

        let secret = worker_keypair
            .derive_shared_secret(&developer_keypair.public_key_base64())
            .unwrap();

        let mut nonces = HashSet::new();
        let num_encryptions = 1000;

        for i in 0..num_encryptions {
            let message = format!("Message {}", i);
            let (_, nonce) = encrypt_payload(message.as_bytes(), &secret).unwrap();

            // Verify this nonce hasn't been seen before
            assert!(
                nonces.insert(nonce.clone()),
                "Nonce collision detected at iteration {}! Nonce: {}",
                i,
                nonce
            );
        }

        assert_eq!(
            nonces.len(),
            num_encryptions,
            "Should have {} unique nonces",
            num_encryptions
        );
    }

    #[test]
    fn test_nonce_uniqueness_multiple_keys() {
        // Test that nonces are unique even across different key pairs
        let mut nonces = HashSet::new();
        let num_keypairs = 10;
        let encryptions_per_key = 100;

        for _ in 0..num_keypairs {
            let mut worker_keypair = JobKeyPair::generate();
            let developer_keypair = JobKeyPair::generate();

            let secret = worker_keypair
                .derive_shared_secret(&developer_keypair.public_key_base64())
                .unwrap();

            for j in 0..encryptions_per_key {
                let message = format!("Message {}", j);
                let (_, nonce) = encrypt_payload(message.as_bytes(), &secret).unwrap();

                assert!(
                    nonces.insert(nonce.clone()),
                    "Nonce collision detected across different keys!"
                );
            }
        }

        let expected_total = num_keypairs * encryptions_per_key;
        assert_eq!(
            nonces.len(),
            expected_total,
            "Should have {} unique nonces",
            expected_total
        );
    }

    #[test]
    fn test_nonce_counter_increments() {
        // Verify the counter portion of nonces is always incrementing
        let mut worker_keypair = JobKeyPair::generate();
        let developer_keypair = JobKeyPair::generate();

        let secret = worker_keypair
            .derive_shared_secret(&developer_keypair.public_key_base64())
            .unwrap();

        let mut last_counter: Option<u64> = None;

        for i in 0..100 {
            let message = format!("Message {}", i);
            let (_, nonce_b64) = encrypt_payload(message.as_bytes(), &secret).unwrap();

            let nonce_bytes = BASE64.decode(&nonce_b64).unwrap();

            // Extract counter from first 8 bytes
            let counter = u64::from_le_bytes(nonce_bytes[0..8].try_into().unwrap());

            if let Some(prev) = last_counter {
                assert!(
                    counter > prev,
                    "Counter should always increase: prev={}, current={}",
                    prev,
                    counter
                );
            }
            last_counter = Some(counter);
        }
    }

    #[test]
    fn test_nonce_has_expected_structure() {
        let mut worker_keypair = JobKeyPair::generate();
        let developer_keypair = JobKeyPair::generate();

        let secret = worker_keypair
            .derive_shared_secret(&developer_keypair.public_key_base64())
            .unwrap();

        let (_, nonce_b64) = encrypt_payload(b"test", &secret).unwrap();
        let nonce_bytes = BASE64.decode(&nonce_b64).unwrap();

        // Verify nonce is 24 bytes (XChaCha20 requirement)
        assert_eq!(nonce_bytes.len(), 24, "Nonce must be 24 bytes for XChaCha20");

        // Verify process ID is consistent across calls
        let (_, nonce_b64_2) = encrypt_payload(b"test2", &secret).unwrap();
        let nonce_bytes_2 = BASE64.decode(&nonce_b64_2).unwrap();

        // Process ID (bytes 8-15) should be the same
        assert_eq!(
            &nonce_bytes[8..16],
            &nonce_bytes_2[8..16],
            "Process ID portion should be consistent within same process"
        );

        // Counter (bytes 0-7) should be different
        assert_ne!(
            &nonce_bytes[0..8],
            &nonce_bytes_2[0..8],
            "Counter portion should be different for each nonce"
        );
    }

    #[test]
    fn test_high_volume_nonce_uniqueness() {
        // Stress test: verify uniqueness under high volume
        let mut worker_keypair = JobKeyPair::generate();
        let developer_keypair = JobKeyPair::generate();

        let secret = worker_keypair
            .derive_shared_secret(&developer_keypair.public_key_base64())
            .unwrap();

        let mut nonces = HashSet::new();
        let num_encryptions = 5000;

        for i in 0..num_encryptions {
            let (_, nonce) = encrypt_payload(&[i as u8], &secret).unwrap();
            assert!(nonces.insert(nonce), "Nonce collision at iteration {}", i);
        }

        assert_eq!(nonces.len(), num_encryptions);
    }
}
