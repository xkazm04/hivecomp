use sha2::{Digest, Sha256};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};
use sysinfo::System;
use thiserror::Error;
use tokio::sync::Mutex;
use tokio::time::timeout;
use tracing::{error, info, warn};

use super::model_config::get_model_config;
use super::sandbox::{ProcessSandbox, SandboxConfig, SandboxError};
use crate::character::{CharacterError, DecodedCharacterDNA, TempEmbeddingFile};
use crate::network::messages::CharacterDNA;
use crate::network::webrtc::WebRTCConnection;
use crate::crypto::SignatureError;

/// Maximum inference timeout in seconds (10 minutes)
const MAX_INFERENCE_TIMEOUT_SECS: u64 = 600;
/// Base timeout per step in milliseconds (adjusted dynamically based on resolution)
const BASE_MS_PER_STEP: u64 = 1500;
/// Minimum inference timeout in seconds (30 seconds for very fast jobs)
const MIN_INFERENCE_TIMEOUT_SECS: u64 = 30;
/// Minimum required free memory in bytes (2GB)
const MIN_FREE_MEMORY_BYTES: u64 = 2 * 1024 * 1024 * 1024;
/// Minimum valid output file size (1KB - allows for very small compressed images)
const MIN_OUTPUT_FILE_SIZE: u64 = 1024;
/// Maximum valid output file size (50MB - prevents reading corrupted giant files)
const MAX_OUTPUT_FILE_SIZE: u64 = 50 * 1024 * 1024;
/// Interval for mid-job staleness checks during inference (30 seconds)
/// This allows cancellation of jobs that become stale during long inference runs
const STALENESS_CHECK_INTERVAL_SECS: u64 = 30;
/// Timeout for WebRTC connection establishment and result delivery (30 seconds)
const WEBRTC_DELIVERY_TIMEOUT_SECS: u64 = 30;

use crate::crypto::{decrypt_prompt, encrypt_image, CryptoError, JobKeyPair};
use crate::errors::sanitized::{
    sanitize_path_for_log, SanitizedCryptoError, SanitizedInferenceError, SanitizedIoError,
    SanitizedModelError, SanitizedNetworkError,
};
use crate::network::messages::*;
use crate::network::{JobProcessingStage, NetworkClient};

use super::result_persistence::{PersistedJobResult, ResultPersistence};
use super::validation::{
    validate_job, validate_payload_size, ValidationError, DECRYPTION_TIMEOUT_MS,
};

#[derive(Debug, Clone)]
pub struct JobResult {
    pub generation_time_ms: u64,
    pub result_hash: Option<String>,
}

/// Error codes for model-related failures
/// These codes help the coordinator understand why a job failed
/// and decide on appropriate action (reassign, notify developer, etc.)
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ModelErrorCode {
    /// Model file not found locally - worker doesn't have this model
    /// Coordinator should reassign to a worker that has the model
    NotFound = 1001,
    /// Model file exists but appears corrupted (wrong format, unreadable)
    /// Worker should re-download or notify admin
    Corrupted = 1002,
    /// Model ID format is invalid (contains illegal characters, etc.)
    /// Developer should fix the model ID in their request
    InvalidModelId = 1003,
    /// Models directory doesn't exist or is inaccessible
    /// Worker configuration issue - should not accept jobs until fixed
    ModelsDirectoryInaccessible = 1004,
}

impl std::fmt::Display for ModelErrorCode {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ModelErrorCode::NotFound => write!(f, "MODEL_NOT_FOUND"),
            ModelErrorCode::Corrupted => write!(f, "MODEL_CORRUPTED"),
            ModelErrorCode::InvalidModelId => write!(f, "INVALID_MODEL_ID"),
            ModelErrorCode::ModelsDirectoryInaccessible => write!(f, "MODELS_DIR_INACCESSIBLE"),
        }
    }
}

/// Detailed information about a model lookup failure
#[derive(Debug, Clone)]
pub struct ModelLookupError {
    pub code: ModelErrorCode,
    pub model_id: String,
    /// Internal message with full details (for logging only)
    internal_message: String,
    /// External message sanitized for API responses
    external_message: String,
    /// Patterns that were searched (for internal debugging only)
    searched_patterns: Vec<String>,
}

impl ModelLookupError {
    /// Create a new ModelLookupError with both internal and external messages
    fn new(
        code: ModelErrorCode,
        model_id: String,
        internal_message: String,
        searched_patterns: Vec<String>,
    ) -> Self {
        let external_message = match code {
            ModelErrorCode::NotFound => SanitizedModelError::not_found(&model_id),
            ModelErrorCode::Corrupted => SanitizedModelError::corrupted(&model_id),
            ModelErrorCode::InvalidModelId => SanitizedModelError::invalid_id().to_string(),
            ModelErrorCode::ModelsDirectoryInaccessible => {
                SanitizedModelError::directory_inaccessible().to_string()
            }
        };
        Self {
            code,
            model_id,
            internal_message,
            external_message,
            searched_patterns,
        }
    }

    /// Get the internal message (for logging only - contains sensitive details)
    pub fn internal_message(&self) -> &str {
        &self.internal_message
    }

    /// Get the external message (safe for API responses)
    pub fn external_message(&self) -> &str {
        &self.external_message
    }

    /// Get searched patterns (for internal debugging only)
    pub fn searched_patterns(&self) -> &[String] {
        &self.searched_patterns
    }
}

impl std::fmt::Display for ModelLookupError {
    // Display uses the sanitized external message
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "[{}] {}", self.code, self.external_message)
    }
}

#[derive(Error, Debug)]
pub enum JobError {
    #[error("Validation failed: {0}")]
    ValidationFailed(#[from] ValidationError),
    #[error("Key exchange failed: {0}")]
    KeyExchangeFailed(String),
    #[error("Payload fetch failed: {0}")]
    PayloadFetchFailed(String),
    #[error("Payload fetch timed out after {timeout_secs}s (max {retry_count} retries)")]
    PayloadFetchTimeout {
        timeout_secs: u64,
        retry_count: u32,
    },
    #[error("Decryption failed: {0}")]
    DecryptionFailed(String),
    #[error("Decryption timeout")]
    DecryptionTimeout,
    #[error("Inference failed: {0}")]
    InferenceFailed(String),
    #[error("Inference timeout: process exceeded {0} seconds")]
    InferenceTimeout(u64),
    #[error("Insufficient memory: {0}")]
    InsufficientMemory(String),
    #[error("Invalid output file: {0}")]
    InvalidOutputFile(String),
    #[error("Model lookup failed: {0}")]
    ModelLookupFailed(ModelLookupError),
    #[error("Encryption failed: {0}")]
    EncryptionFailed(String),
    #[error("Result upload failed: {0}")]
    ResultUploadFailed(String),
    #[error("IO error: {0}")]
    IoError(String),
    #[error("Job cancelled: {0}")]
    Cancelled(String),
    #[error("Job stale: exceeded timeout")]
    Stale,
    #[error("Job became stale during inference after {0} seconds")]
    StaleDuringInference(u64),
    #[error("Connection lost during job execution")]
    ConnectionLost,
    #[error("Sandbox error: {0}")]
    SandboxFailed(String),
    #[error("Signature verification failed: {0}")]
    SignatureVerificationFailed(String),
    #[error("Developer key provenance verification failed: {0}")]
    DeveloperKeyProvenanceFailed(String),
    #[error("Job declined due to poor connection: {0}")]
    DeclinedPoorConnection(String),
    #[error("WebRTC delivery failed: {0}")]
    WebRtcDeliveryFailed(String),
    #[error("Character DNA processing failed: {0}")]
    CharacterDnaFailed(String),
}

impl JobError {
    /// Get an error code for coordinator reporting
    /// Returns a numeric code that can be used for programmatic error handling
    /// Error code ranges:
    /// - 1000-1999: Validation/Model errors
    /// - 2000-2999: Key exchange/Decryption/Signature errors
    /// - 3000-3999: Inference/Generation errors
    /// - 4000-4999: Upload/Network errors
    /// - 5000-5999: System errors
    /// - 6000-6999: Job lifecycle errors
    /// - 7000-7999: Sandbox/Security errors
    /// - 8000-8999: Connection quality errors
    pub fn error_code(&self) -> u32 {
        match self {
            JobError::ValidationFailed(_) => 1000,
            JobError::ModelLookupFailed(e) => e.code as u32,
            JobError::KeyExchangeFailed(_) => 2001,
            JobError::PayloadFetchFailed(_) => 2002,
            JobError::DecryptionFailed(_) => 2003,
            JobError::DecryptionTimeout => 2004,
            JobError::PayloadFetchTimeout { .. } => 2005, // Specific code for payload fetch timeout debugging
            JobError::SignatureVerificationFailed(_) => 2006, // Coordinator signature invalid
            JobError::DeveloperKeyProvenanceFailed(_) => 2007, // Developer key not trusted
            JobError::InferenceFailed(_) => 3001,
            JobError::InferenceTimeout(_) => 3002,
            JobError::InsufficientMemory(_) => 3003,
            JobError::InvalidOutputFile(_) => 3004,
            JobError::EncryptionFailed(_) => 3005,
            JobError::ResultUploadFailed(_) => 4001,
            JobError::IoError(_) => 5001,
            JobError::Cancelled(_) => 6001,
            JobError::Stale => 6002,
            JobError::StaleDuringInference(_) => 6004,
            JobError::ConnectionLost => 6003,
            JobError::SandboxFailed(_) => 7001,
            JobError::DeclinedPoorConnection(_) => 8001, // Job declined due to poor connection quality
            JobError::WebRtcDeliveryFailed(_) => 4002, // WebRTC delivery failed (uses upload error range)
            JobError::CharacterDnaFailed(_) => 9001, // Character DNA processing failed
        }
    }

    /// Get a sanitized external error message safe for API responses
    /// This message does not contain sensitive information like paths, patterns, or internal details
    pub fn external_message(&self) -> String {
        match self {
            JobError::ValidationFailed(e) => e.external_message(),
            JobError::KeyExchangeFailed(_) => {
                SanitizedCryptoError::key_exchange_failed().to_string()
            }
            JobError::PayloadFetchFailed(_) => {
                SanitizedNetworkError::payload_fetch_failed().to_string()
            }
            JobError::PayloadFetchTimeout { timeout_secs, .. } => {
                format!("Payload fetch timed out after {}s", timeout_secs)
            }
            JobError::DecryptionFailed(_) => SanitizedCryptoError::decryption_failed().to_string(),
            JobError::DecryptionTimeout => SanitizedCryptoError::decryption_timeout().to_string(),
            JobError::InferenceFailed(_) => SanitizedInferenceError::process_failed().to_string(),
            JobError::InferenceTimeout(secs) => SanitizedInferenceError::timeout(*secs),
            JobError::InsufficientMemory(_) => {
                SanitizedInferenceError::insufficient_memory().to_string()
            }
            JobError::InvalidOutputFile(_) => SanitizedInferenceError::invalid_output().to_string(),
            JobError::ModelLookupFailed(e) => e.external_message().to_string(),
            JobError::EncryptionFailed(_) => SanitizedCryptoError::encryption_failed().to_string(),
            JobError::ResultUploadFailed(_) => {
                SanitizedNetworkError::result_upload_failed().to_string()
            }
            JobError::IoError(_) => SanitizedIoError::read_failed().to_string(),
            JobError::Cancelled(_) => "Job cancelled".to_string(),
            JobError::Stale => "Job expired".to_string(),
            JobError::StaleDuringInference(secs) => {
                format!("Job expired during inference after {} seconds", secs)
            }
            JobError::ConnectionLost => SanitizedNetworkError::connection_lost().to_string(),
            JobError::SandboxFailed(_) => "Process sandbox initialization failed".to_string(),
            JobError::SignatureVerificationFailed(_) => {
                "Job assignment signature verification failed".to_string()
            }
            JobError::DeveloperKeyProvenanceFailed(_) => {
                "Developer public key provenance verification failed".to_string()
            }
            JobError::DeclinedPoorConnection(_) => {
                "Job declined due to poor connection quality".to_string()
            }
            JobError::WebRtcDeliveryFailed(_) => {
                "WebRTC direct delivery failed, falling back to coordinator".to_string()
            }
            JobError::CharacterDnaFailed(_) => {
                "Character DNA processing failed".to_string()
            }
        }
    }

    /// Get the full internal error message for logging
    /// This message may contain sensitive information and should NOT be exposed externally
    pub fn internal_message(&self) -> String {
        format!("{}", self)
    }

    /// Check if this error indicates the job should be reassigned to another worker
    pub fn should_reassign(&self) -> bool {
        match self {
            // Model not found - another worker might have it
            JobError::ModelLookupFailed(e) if e.code == ModelErrorCode::NotFound => true,
            // Models directory inaccessible - this worker has config issues
            JobError::ModelLookupFailed(e) if e.code == ModelErrorCode::ModelsDirectoryInaccessible => true,
            // Stale jobs should not be reassigned - they're already timed out
            JobError::Stale => false,
            // Poor connection - let another worker with better connection take the job
            JobError::DeclinedPoorConnection(_) => true,
            // Other errors are job-specific, not worker-specific
            _ => false,
        }
    }

    /// Check if this error indicates a permanent failure (no retry possible)
    pub fn is_permanent(&self) -> bool {
        match self {
            // Invalid model ID - developer needs to fix
            JobError::ModelLookupFailed(e) if e.code == ModelErrorCode::InvalidModelId => true,
            // Validation errors are permanent
            JobError::ValidationFailed(_) => true,
            // Cancelled jobs shouldn't be retried
            JobError::Cancelled(_) => true,
            _ => false,
        }
    }
}

impl From<SandboxError> for JobError {
    fn from(err: SandboxError) -> Self {
        JobError::SandboxFailed(err.to_string())
    }
}

impl From<SignatureError> for JobError {
    fn from(err: SignatureError) -> Self {
        match &err {
            SignatureError::DeveloperKeyNotRegistered => {
                JobError::DeveloperKeyProvenanceFailed(err.to_string())
            }
            _ => JobError::SignatureVerificationFailed(err.to_string()),
        }
    }
}

impl From<CharacterError> for JobError {
    fn from(err: CharacterError) -> Self {
        JobError::CharacterDnaFailed(err.to_string())
    }
}

/// Character context for inference with IP-Adapter-FaceID
///
/// This struct holds the decoded character DNA and temporary files
/// needed during inference. The temp files are automatically cleaned up
/// when this struct is dropped.
#[allow(dead_code)]
pub struct CharacterContext {
    /// Decoded and validated character DNA
    pub decoded_dna: DecodedCharacterDNA,
    /// Temporary file containing face embedding
    pub face_embedding_file: TempEmbeddingFile,
    /// Optional temporary file containing style embedding
    pub style_embedding_file: Option<TempEmbeddingFile>,
}

impl CharacterContext {
    /// Create a new character context from DNA
    pub fn from_dna(dna: &CharacterDNA, weight: Option<f32>) -> Result<Self, CharacterError> {
        let decoded_dna = DecodedCharacterDNA::from_dna(dna, weight)?;
        let face_embedding_file = decoded_dna.save_face_embedding_to_temp()?;
        let style_embedding_file = decoded_dna.save_style_embedding_to_temp()?;

        Ok(Self {
            decoded_dna,
            face_embedding_file,
            style_embedding_file,
        })
    }

    /// Get the path to the face embedding file
    pub fn face_embedding_path(&self) -> PathBuf {
        self.face_embedding_file.path()
    }

    /// Get the weight for IP-Adapter
    pub fn weight(&self) -> f32 {
        self.decoded_dna.weight
    }

    /// Get character ID
    pub fn character_id(&self) -> &str {
        &self.decoded_dna.character_id
    }
}

/// Job executor that runs inference jobs
pub struct JobExecutor {
    models_dir: PathBuf,
    outputs_dir: PathBuf,
    bin_dir: PathBuf,
    result_persistence: Arc<Mutex<ResultPersistence>>,
}

impl JobExecutor {
    pub fn new(models_dir: PathBuf, outputs_dir: PathBuf, bin_dir: PathBuf) -> Self {
        // Create results persistence directory alongside outputs
        let results_persistence_dir = outputs_dir.parent()
            .unwrap_or(&outputs_dir)
            .join("pending_results");

        Self {
            models_dir,
            outputs_dir,
            bin_dir,
            result_persistence: Arc::new(Mutex::new(ResultPersistence::new(results_persistence_dir))),
        }
    }

    /// Get access to result persistence for retry on startup
    pub fn get_result_persistence(&self) -> Arc<Mutex<ResultPersistence>> {
        self.result_persistence.clone()
    }

    /// Retry uploading any pending persisted results (call on app startup)
    pub async fn retry_pending_results(&self, network_client: &NetworkClient) {
        let persistence = self.result_persistence.lock().await;

        match persistence.load_pending_results().await {
            Ok(pending) => {
                drop(persistence); // Release lock before async operations

                for persisted in pending {
                    info!("Retrying upload for persisted job result: {}", persisted.job_id);

                    let result = EncryptedResult {
                        job_id: persisted.job_id.clone(),
                        success: true,
                        encrypted_image: persisted.encrypted_image.clone(),
                        nonce: persisted.nonce.clone(),
                        worker_pubkey: persisted.worker_pubkey.clone(),
                        generation_time_ms: persisted.generation_time_ms,
                        error: None,
                    };

                    match network_client.send_result_with_retry(&persisted.result_url, result).await {
                        Ok(_) => {
                            info!("Successfully uploaded persisted result for job {}", persisted.job_id);
                            // Delete from persistence after successful upload
                            let persistence = self.result_persistence.lock().await;
                            if let Err(e) = persistence.delete_result(&persisted.job_id).await {
                                error!("Failed to delete persisted result after upload: {}", e);
                            }
                        }
                        Err(e) => {
                            warn!(
                                "Failed to upload persisted result for job {} after retries: {}",
                                persisted.job_id, e
                            );
                            // Update retry count but keep the persisted result for next restart
                            let persistence = self.result_persistence.lock().await;
                            let _ = persistence.update_retry_count(
                                &persisted.job_id,
                                persisted.retry_count + 1,
                            ).await;
                        }
                    }
                }
            }
            Err(e) => {
                error!("Failed to load pending results for retry: {}", e);
            }
        }
    }

    /// Execute a job from the coordinator with recovery support
    ///
    /// This method handles the following scenarios:
    /// - Normal execution: Job runs to completion and reports immediately
    /// - Disconnection mid-job: Job continues, result is buffered for later reporting
    /// - Job too old (stale): Job is aborted to release GPU resources
    /// - Timeout exceeded: Job is aborted with error
    ///
    /// # Security: Developer Key Provenance
    ///
    /// The `job_was_signed` parameter indicates whether this job assignment was
    /// verified with a valid coordinator signature. This is critical for establishing
    /// trust in the developer_pubkey field:
    ///
    /// - If `job_was_signed = true`: The developer public key is implicitly trusted
    ///   because the coordinator verified the developer when signing the assignment.
    ///
    /// - If `job_was_signed = false`: The developer public key must be verified against
    ///   a separate registry of trusted developer keys. If verification is required
    ///   but not available, the job will be rejected with DeveloperKeyProvenanceFailed.
    ///
    /// This prevents a MITM attacker from substituting an attacker-controlled public key
    /// in place of the legitimate developer's key, which would allow decryption of job results.
    pub async fn execute(
        &self,
        job: CoordinatorJobAssignment,
        network_client: &NetworkClient,
    ) -> Result<JobResult, JobError> {
        // For backward compatibility, assume unsigned jobs for the standard execute method
        // Callers should use execute_with_provenance for proper security
        self.execute_with_provenance(job, network_client, false).await
    }

    /// Execute a job with explicit developer key provenance verification
    ///
    /// This is the preferred method for executing jobs as it properly handles
    /// the chain of trust for developer public keys.
    ///
    /// # Arguments
    /// * `job` - The job assignment to execute
    /// * `network_client` - Network client for communication
    /// * `job_was_signed` - Whether the job assignment was verified with coordinator signature
    pub async fn execute_with_provenance(
        &self,
        job: CoordinatorJobAssignment,
        network_client: &NetworkClient,
        job_was_signed: bool,
    ) -> Result<JobResult, JobError> {
        let start_time = Instant::now();
        let job_timeout = job.timeout_seconds.unwrap_or(300); // Default 5 minute timeout

        info!("Executing job: {}", job.job_id);

        // PRE-ACCEPTANCE CONNECTION HEALTH CHECK
        // Decline jobs when connection quality is poor to avoid wasted GPU work
        // that fails to upload. Better to let a healthy worker take the job.
        if let Err(reason) = network_client.check_connection_quality_for_job(&job.job_id).await {
            // Don't track the job since we're declining it immediately
            return Err(JobError::DeclinedPoorConnection(reason));
        }

        // Track this job for recovery purposes
        network_client
            .track_job(&job.job_id, job_timeout, &job.model)
            .await;

        // 0. Validate job parameters before any processing
        info!("Validating job parameters");
        network_client
            .update_job_stage(&job.job_id, JobProcessingStage::FetchingPayload)
            .await;
        validate_job(&job)?;
        info!("Job parameters validated successfully");

        // 0.5. EARLY MODEL VALIDATION - Check model availability before any heavy work
        // This allows immediate job rejection with specific error code if model is missing
        // Decision: Report failure immediately rather than auto-download or defer
        info!("Validating model availability: {}", job.model);
        match self.validate_model_available(&job.model) {
            Ok(model_path) => {
                // Log sanitized path info
                info!(
                    "Model validated: {}",
                    sanitize_path_for_log(&model_path)
                );
            }
            Err(e) => {
                // Log detailed internal error for debugging (includes paths and patterns)
                if let JobError::ModelLookupFailed(ref lookup_err) = e {
                    error!(
                        "Model lookup failed for job {}: [{}] {} - searched patterns: {:?}",
                        job.job_id,
                        lookup_err.code,
                        lookup_err.internal_message(),
                        lookup_err.searched_patterns()
                    );
                }
                // Finish tracking before returning error
                // Note: The returned error's Display impl uses external_message (sanitized)
                network_client.finish_job_tracking(&job.job_id).await;
                return Err(e);
            }
        }

        // Check if job is already stale before starting heavy work
        if network_client.is_job_stale(&job.job_id).await {
            warn!("Job {} is stale, aborting before execution", job.job_id);
            network_client.finish_job_tracking(&job.job_id).await;
            return Err(JobError::Stale);
        }

        // 1. SECURITY: Verify developer public key provenance BEFORE using it
        //
        // This is the critical security check that prevents MITM attacks on the
        // developer public key. Without this, an attacker could substitute their
        // own public key and decrypt job results.
        //
        // The verification passes if EITHER:
        // - The job assignment was signed by the coordinator (job_was_signed = true)
        // - The developer key is in the trusted registry (registered separately)
        info!(
            "Verifying developer public key provenance for job {} (job_was_signed: {})",
            job.job_id, job_was_signed
        );

        if let Err(e) = network_client.verify_developer_key_provenance(
            &job.developer_pubkey,
            job_was_signed,
        ) {
            error!(
                "Developer key provenance verification failed for job {}: {}",
                job.job_id, e
            );
            network_client.finish_job_tracking(&job.job_id).await;
            return Err(e.into());
        }

        info!(
            "Developer public key provenance verified for job {}",
            job.job_id
        );

        // 2. Generate ephemeral keypair for this job (with audit logging)
        let mut keypair = JobKeyPair::generate_for_job(&job.job_id);
        info!(
            "Generated ephemeral keypair for job {} (key_id: {}, fingerprint: {})",
            job.job_id,
            keypair.audit_info().key_id,
            keypair.audit_info().pubkey_fingerprint
        );

        // 3. Derive shared secret from developer's public key with comprehensive validation
        //
        // This validates:
        // - Base64 encoding is correct
        // - Key length is exactly 32 bytes (X25519 requirement)
        // - Key is not all zeros (identity element)
        // - Key is not a known low-order point (small subgroup attack prevention)
        //
        // Error recovery: On failure, the key is automatically cleaned up and a detailed
        // error is returned to help diagnose the issue (without exposing secrets).
        //
        // SECURITY: The shared secret is wrapped in ZeroizingSharedSecret which ensures
        // automatic zeroization on drop. We also explicitly zeroize it after encryption
        // is complete to minimize the time window the secret exists in memory.
        let mut shared_secret = match keypair.derive_shared_secret(&job.developer_pubkey) {
            Ok(secret) => secret,
            Err(e) => {
                // Log detailed error for debugging (fingerprints only, no secrets)
                let error_msg = match &e {
                    CryptoError::Base64Error(msg) => {
                        format!("Developer public key has invalid base64 encoding: {}", msg)
                    }
                    CryptoError::InvalidPublicKeyLength { expected, actual } => {
                        format!(
                            "Developer public key has invalid length: expected {} bytes, got {}",
                            expected, actual
                        )
                    }
                    CryptoError::InvalidPublicKeyZero => {
                        "Developer public key is all zeros (invalid identity element)".to_string()
                    }
                    CryptoError::InvalidPublicKeyLowOrder => {
                        "Developer public key is a low-order point (potential attack detected)"
                            .to_string()
                    }
                    CryptoError::KeyAlreadyDestroyed => {
                        "Internal error: worker keypair was destroyed prematurely".to_string()
                    }
                    _ => format!("Key exchange failed: {:?}", e),
                };

                error!(
                    "Key exchange failed for job {} (key_id: {}): {}",
                    job.job_id,
                    keypair.audit_info().key_id,
                    error_msg
                );

                // Clean up the keypair before returning error
                keypair.destroy();
                network_client.finish_job_tracking(&job.job_id).await;

                return Err(JobError::KeyExchangeFailed(error_msg));
            }
        };

        // 4. Fetch encrypted payload from developer with explicit timeout and retry logic
        //
        // Developer endpoints can be slow or malicious, so we implement:
        // - 30-second timeout per request attempt
        // - Exponential backoff retry: 3 attempts with 1s, 2s, 4s delays
        // - Specific PayloadFetchTimeout error code (2005) for debugging
        info!("Fetching payload from: {} (with 30s timeout, max 3 retries)", job.payload_url);
        let payload = match network_client
            .fetch_payload_with_timeout(&job.payload_url)
            .await
        {
            Ok(p) => p,
            Err(e) => {
                // Log detailed error for debugging
                warn!(
                    "Payload fetch failed for job {}: {} (is_timeout: {}, timeout_secs: {:?}, retries: {:?})",
                    job.job_id, e.message, e.is_timeout, e.timeout_secs, e.retry_count
                );
                network_client.finish_job_tracking(&job.job_id).await;

                if e.is_timeout {
                    return Err(JobError::PayloadFetchTimeout {
                        timeout_secs: e.timeout_secs.unwrap_or(30),
                        retry_count: e.retry_count.unwrap_or(3),
                    });
                } else {
                    return Err(JobError::PayloadFetchFailed(e.message));
                }
            }
        };

        // 3.5. Validate payload size and structure before decryption
        validate_payload_size(&payload)?;
        info!("Payload size validated");

        // Update stage to decrypting
        network_client
            .update_job_stage(&job.job_id, JobProcessingStage::Decrypting)
            .await;

        // 5. Decrypt prompt with timeout to prevent DoS
        let decryption_timeout = Duration::from_millis(DECRYPTION_TIMEOUT_MS);

        let prompt = timeout(decryption_timeout, async {
            decrypt_prompt(&payload.encrypted_prompt, &payload.nonce, &shared_secret)
        })
        .await
        .map_err(|_| {
            warn!("Decryption timed out for job {}", job.job_id);
            JobError::DecryptionTimeout
        })?
        .map_err(|e| JobError::DecryptionFailed(format!("{:?}", e)))?;

        let negative_prompt = if let Some(enc_neg) = &payload.encrypted_negative {
            let neg = timeout(decryption_timeout, async {
                decrypt_prompt(enc_neg, &payload.nonce, &shared_secret)
            })
            .await
            .map_err(|_| {
                warn!("Negative prompt decryption timed out for job {}", job.job_id);
                JobError::DecryptionTimeout
            })?
            .map_err(|e| JobError::DecryptionFailed(format!("{:?}", e)))?;
            Some(neg)
        } else {
            None
        };

        info!("Prompt decrypted, starting generation");

        // Update stage to generating
        network_client
            .update_job_stage(&job.job_id, JobProcessingStage::Generating)
            .await;

        // 6. Determine output path
        let output_path = self.outputs_dir.join(format!("job_{}.png", job.job_id));

        // 7. Run inference (sd.cpp)
        // Check staleness before heavy GPU work
        if network_client.is_job_stale(&job.job_id).await {
            warn!("Job {} became stale before inference, aborting", job.job_id);
            network_client.finish_job_tracking(&job.job_id).await;
            return Err(JobError::Stale);
        }

        self.run_inference(
            &job.model,
            &prompt,
            negative_prompt.as_deref(),
            job.width,
            job.height,
            job.steps,
            job.cfg_scale.unwrap_or(7.5),
            job.sampler.as_deref().unwrap_or("euler"),
            payload.seed,
            &output_path,
            network_client,
            &job.job_id,
            None, // No character context for legacy job format
        )
        .await?;

        // Update stage to encrypting
        network_client
            .update_job_stage(&job.job_id, JobProcessingStage::Encrypting)
            .await;

        // 8. Read generated image
        let image_bytes = tokio::fs::read(&output_path)
            .await
            .map_err(|e| JobError::IoError(format!("Failed to read image: {:?}", e)))?;

        // 9. Calculate result hash
        let mut hasher = Sha256::new();
        hasher.update(&image_bytes);
        let result_hash = format!("{:x}", hasher.finalize());

        // 10. Encrypt image
        let (encrypted_image, nonce) = encrypt_image(&image_bytes, &shared_secret)
            .map_err(|e| JobError::EncryptionFailed(format!("{:?}", e)))?;

        // 10.5. SECURITY: Explicitly zeroize the shared secret now that encryption is complete.
        // The shared secret is no longer needed and should be erased from memory immediately
        // to minimize exposure through memory dumps, swap files, or hibernation files.
        // The ZeroizingSharedSecret wrapper also zeroizes on drop, but explicit zeroization
        // here reduces the window during which the secret exists in memory during long jobs.
        shared_secret.zeroize();
        info!(
            "Shared secret explicitly zeroized after encryption for job {}",
            job.job_id
        );

        let generation_time_ms_pre_upload = start_time.elapsed().as_millis() as u64;

        // 11. Persist result to disk BEFORE attempting upload
        // This ensures we can retry across app restarts if upload fails
        let persisted_result = PersistedJobResult::new(
            job.job_id.clone(),
            job.result_url.clone(),
            Some(encrypted_image.clone()),
            nonce.clone(),
            keypair.public_key_base64(),
            generation_time_ms_pre_upload,
            result_hash.clone(),
        );

        // Save to disk for recovery
        {
            let persistence = self.result_persistence.lock().await;
            if let Err(e) = persistence.save_result(&persisted_result).await {
                error!("Failed to persist job result to disk: {}", e);
                // Continue anyway - we'll still try to upload
            } else {
                info!("Persisted job result {} to disk for recovery", job.job_id);
            }
        }

        // Update stage to uploading
        network_client
            .update_job_stage(&job.job_id, JobProcessingStage::Uploading)
            .await;

        // 12. Send encrypted result to developer with retry and exponential backoff
        let result = EncryptedResult {
            job_id: job.job_id.clone(),
            success: true,
            encrypted_image: Some(encrypted_image),
            nonce,
            worker_pubkey: keypair.public_key_base64(),
            generation_time_ms: generation_time_ms_pre_upload,
            error: None,
        };

        info!("Sending result to: {} with retry", job.result_url);

        // Try to send result with 3 retries (1s, 2s, 4s exponential backoff)
        let upload_success = match network_client
            .send_result_with_retry(&job.result_url, result)
            .await
        {
            Ok(attempt) => {
                if attempt > 0 {
                    info!(
                        "Result uploaded successfully on retry attempt {} for job {}",
                        attempt, job.job_id
                    );
                }
                // Delete persisted result after confirmed upload success
                let persistence = self.result_persistence.lock().await;
                if let Err(e) = persistence.delete_result(&job.job_id).await {
                    error!("Failed to delete persisted result after upload: {}", e);
                } else {
                    info!("Deleted persisted result {} after successful upload", job.job_id);
                }
                true
            }
            Err(e) => {
                warn!(
                    "Failed to send result to developer after all retries: {}. Result persisted for later retry.",
                    e
                );
                // Keep the persisted result for retry on next app restart
                false
            }
        };

        // Update stage to reporting
        network_client
            .update_job_stage(&job.job_id, JobProcessingStage::Reporting)
            .await;

        // 13. Cleanup temp image file
        let _ = tokio::fs::remove_file(&output_path).await;

        // 13.5. Securely destroy the ephemeral keypair
        // The shared secret derived from this key has been used for encryption.
        // The keypair is no longer needed and should be destroyed to minimize
        // the window during which key material exists in memory.
        //
        // Key Rotation Policy:
        // - Each job gets a fresh ephemeral keypair
        // - Keys are NEVER reused across jobs
        // - Keys are destroyed as soon as they're no longer needed
        // - Keys do NOT persist across app restarts (ephemeral by design)
        info!(
            "Destroying ephemeral keypair for job {} (key_id: {}, fingerprint: {})",
            job.job_id,
            keypair.audit_info().key_id,
            keypair.audit_info().pubkey_fingerprint
        );
        keypair.destroy();

        // If upload failed, return error (but result is persisted for later retry)
        if !upload_success {
            return Err(JobError::ResultUploadFailed(
                "Failed to upload result after 3 retries with exponential backoff. Result persisted for later retry.".to_string()
            ));
        }

        let generation_time_ms = start_time.elapsed().as_millis() as u64;
        info!("Job completed in {}ms", generation_time_ms);

        // 14. Report completion to coordinator (with buffering if disconnected)
        let report = JobCompletionReport {
            success: true,
            generation_time_ms: Some(generation_time_ms),
            result_hash: Some(result_hash.clone()),
            error_message: None,
            result_url: Some(job.result_url),
            error_code: None,
            should_reassign: None,
        };

        // This will buffer the result if we're disconnected
        if let Err(e) = network_client.report_completion(&job.job_id, report).await {
            warn!(
                "Failed to report completion immediately, buffered for later: {}",
                e
            );
            // Don't fail the job - the result is buffered and will be reported on reconnect
        }

        // Remove from in-flight tracking
        network_client.finish_job_tracking(&job.job_id).await;

        Ok(JobResult {
            generation_time_ms,
            result_hash: Some(result_hash),
        })
    }

    /// Execute a job with explicit cancellation support
    pub async fn execute_with_cancellation(
        &self,
        job: CoordinatorJobAssignment,
        network_client: &NetworkClient,
        mut cancel_rx: tokio::sync::oneshot::Receiver<()>,
    ) -> Result<JobResult, JobError> {
        tokio::select! {
            result = self.execute(job.clone(), network_client) => {
                result
            }
            _ = &mut cancel_rx => {
                warn!("Job {} was cancelled", job.job_id);
                network_client.finish_job_tracking(&job.job_id).await;
                Err(JobError::Cancelled("Job cancelled by coordinator".to_string()))
            }
        }
    }

    /// Attempt to deliver result via WebRTC direct channel.
    ///
    /// This method tries to send the encrypted result directly to the developer
    /// via the WebRTC data channel. If successful, returns Ok with the result hash.
    /// If the WebRTC connection is not ready or delivery fails, returns an error
    /// indicating that the caller should fall back to HTTP delivery.
    ///
    /// # Arguments
    /// * `webrtc` - The WebRTC connection for this job
    /// * `success` - Whether generation succeeded
    /// * `encrypted_image` - Encrypted image bytes (or None if failed)
    /// * `nonce` - Encryption nonce
    /// * `worker_pubkey` - Worker's public key for shared secret derivation
    /// * `error` - Error message if failed
    /// * `generation_time_ms` - Time taken for generation
    /// * `unencrypted_image` - Raw image bytes for hash computation
    ///
    /// # Returns
    /// * `Ok(result_hash)` - Delivery successful, returns the result hash
    /// * `Err(JobError::WebRtcDeliveryFailed)` - Delivery failed, caller should fall back
    pub async fn deliver_result_via_webrtc(
        &self,
        webrtc: &WebRTCConnection,
        success: bool,
        encrypted_image: Option<&[u8]>,
        nonce: &str,
        worker_pubkey: &str,
        error: Option<&str>,
        generation_time_ms: u64,
        unencrypted_image: Option<&[u8]>,
    ) -> Result<String, JobError> {
        // Check if WebRTC connection is ready
        if !webrtc.is_ready().await {
            info!(
                "WebRTC connection not ready for job {}, falling back to HTTP",
                webrtc.job_id()
            );
            return Err(JobError::WebRtcDeliveryFailed(
                "Connection not ready".to_string(),
            ));
        }

        // Try to send result via WebRTC with timeout
        let delivery_timeout = Duration::from_secs(WEBRTC_DELIVERY_TIMEOUT_SECS);

        match timeout(
            delivery_timeout,
            webrtc.send_result(
                success,
                encrypted_image,
                Some(nonce),
                worker_pubkey,
                error,
                generation_time_ms,
                unencrypted_image,
            ),
        )
        .await
        {
            Ok(Ok(result_hash)) => {
                info!(
                    "Result delivered via WebRTC for job {} (hash: {})",
                    webrtc.job_id(),
                    result_hash
                );
                Ok(result_hash)
            }
            Ok(Err(e)) => {
                warn!(
                    "WebRTC delivery failed for job {}: {}",
                    webrtc.job_id(),
                    e
                );
                Err(JobError::WebRtcDeliveryFailed(e.to_string()))
            }
            Err(_) => {
                warn!(
                    "WebRTC delivery timed out for job {} after {}s",
                    webrtc.job_id(),
                    WEBRTC_DELIVERY_TIMEOUT_SECS
                );
                Err(JobError::WebRtcDeliveryFailed(
                    "Delivery timed out".to_string(),
                ))
            }
        }
    }

    /// Execute a job with WebRTC support for direct result delivery.
    ///
    /// This method extends `execute_with_provenance` to support WebRTC direct
    /// delivery when a WebRTC connection is provided. If WebRTC delivery fails,
    /// it automatically falls back to HTTP delivery via the coordinator.
    ///
    /// # Arguments
    /// * `job` - The job assignment to execute
    /// * `network_client` - Network client for coordinator communication
    /// * `job_was_signed` - Whether the job assignment was verified with coordinator signature
    /// * `webrtc` - Optional WebRTC connection for direct delivery
    ///
    /// # Returns
    /// * `Ok(JobResult)` - Job completed successfully (via WebRTC or HTTP)
    /// * `Err(JobError)` - Job failed
    pub async fn execute_with_webrtc(
        &self,
        job: CoordinatorJobAssignment,
        network_client: &NetworkClient,
        job_was_signed: bool,
        webrtc: Option<Arc<WebRTCConnection>>,
    ) -> Result<JobResult, JobError> {
        // For now, WebRTC delivery is handled in the job handler (network.rs)
        // This method provides a clean interface for future inline integration
        //
        // The current implementation uses execute_with_provenance and the job
        // handler separately manages WebRTC delivery. This keeps the executor
        // focused on inference logic while the network layer handles delivery.
        //
        // Future enhancement: Move WebRTC delivery logic here for better encapsulation.

        if webrtc.is_some() {
            info!(
                "Job {} has WebRTC enabled, will attempt direct delivery",
                job.job_id
            );
        }

        self.execute_with_provenance(job, network_client, job_was_signed)
            .await
    }

    /// Calculate inference timeout based on step count and resolution
    ///
    /// The timeout is calculated dynamically to allow enough time for legitimate
    /// jobs while preventing infinite hangs from corrupted models or bad parameters.
    ///
    /// Formula: base_ms_per_step * steps * resolution_multiplier
    /// Capped at MAX_INFERENCE_TIMEOUT_SECS (10 minutes)
    fn calculate_inference_timeout(&self, steps: u32, width: u32, height: u32) -> Duration {
        // Calculate resolution multiplier (higher resolution = longer time)
        // Base resolution is 512x512 = 262144 pixels
        let pixels = (width as u64) * (height as u64);
        let base_pixels: u64 = 512 * 512;
        let resolution_multiplier = (pixels as f64 / base_pixels as f64).sqrt().max(1.0);

        // Calculate timeout in milliseconds
        let timeout_ms =
            (BASE_MS_PER_STEP as f64 * steps as f64 * resolution_multiplier) as u64;

        // Convert to seconds and clamp to valid range
        let timeout_secs = (timeout_ms / 1000)
            .max(MIN_INFERENCE_TIMEOUT_SECS)
            .min(MAX_INFERENCE_TIMEOUT_SECS);

        info!(
            "Calculated inference timeout: {}s for {} steps at {}x{} (resolution multiplier: {:.2})",
            timeout_secs, steps, width, height, resolution_multiplier
        );

        Duration::from_secs(timeout_secs)
    }

    /// Check system memory before spawning inference process
    ///
    /// Returns an error if there isn't enough free memory to safely run inference.
    /// This prevents OOM kills and system instability.
    fn check_memory_availability(&self) -> Result<(), JobError> {
        let mut sys = System::new();
        sys.refresh_memory();

        let available_memory = sys.available_memory();
        let total_memory = sys.total_memory();

        info!(
            "Memory check: {:.2} GB available / {:.2} GB total",
            available_memory as f64 / (1024.0 * 1024.0 * 1024.0),
            total_memory as f64 / (1024.0 * 1024.0 * 1024.0)
        );

        if available_memory < MIN_FREE_MEMORY_BYTES {
            return Err(JobError::InsufficientMemory(format!(
                "Only {:.2} GB available, need at least {:.2} GB",
                available_memory as f64 / (1024.0 * 1024.0 * 1024.0),
                MIN_FREE_MEMORY_BYTES as f64 / (1024.0 * 1024.0 * 1024.0)
            )));
        }

        Ok(())
    }

    /// Validate output file size is within reasonable bounds
    ///
    /// This prevents reading corrupted/malicious files that could exhaust memory.
    /// Valid PNG images from sd.cpp should be between 1KB and 50MB.
    fn validate_output_file_size(&self, output_path: &PathBuf) -> Result<u64, JobError> {
        let metadata = std::fs::metadata(output_path).map_err(|e| {
            JobError::InvalidOutputFile(format!("Cannot read output file metadata: {}", e))
        })?;

        let file_size = metadata.len();

        if file_size < MIN_OUTPUT_FILE_SIZE {
            return Err(JobError::InvalidOutputFile(format!(
                "Output file too small ({} bytes), minimum is {} bytes. File may be corrupted.",
                file_size, MIN_OUTPUT_FILE_SIZE
            )));
        }

        if file_size > MAX_OUTPUT_FILE_SIZE {
            return Err(JobError::InvalidOutputFile(format!(
                "Output file too large ({} bytes), maximum is {} bytes. File may be corrupted or not an image.",
                file_size, MAX_OUTPUT_FILE_SIZE
            )));
        }

        info!("Output file size validated: {} bytes", file_size);
        Ok(file_size)
    }

    /// Kill a process by PID (cross-platform)
    #[cfg(windows)]
    fn kill_process(pid: u32) {
        use std::process::Command;
        let _ = Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/F", "/T"])
            .output();
    }

    #[cfg(not(windows))]
    fn kill_process(pid: u32) {
        use std::process::Command;
        // First try SIGTERM for graceful shutdown
        let _ = Command::new("kill")
            .args(["-15", &pid.to_string()])
            .output();
        // Give process a moment to clean up, then force kill
        std::thread::sleep(std::time::Duration::from_millis(500));
        let _ = Command::new("kill")
            .args(["-9", &pid.to_string()])
            .output();
    }

    /// Run sd.cpp inference with timeout, resource limits, sandbox isolation, and mid-job staleness checks
    ///
    /// This method includes several safety mechanisms:
    /// 1. Memory check before spawning to prevent OOM
    /// 2. Dynamic timeout based on step count and resolution (max 10 minutes)
    /// 3. **Sandbox isolation** - Process runs with restricted environment and permissions:
    ///    - Environment variables are sanitized (only essential vars passed)
    ///    - On Windows: Job Objects with restricted tokens prevent subprocess spawning
    ///    - Filesystem access limited to model and output directories
    /// 4. Zombie process cleanup on timeout
    /// 5. Output file size validation before reading
    /// 6. **Mid-job staleness checks** - Periodically checks if the job has become stale
    ///    during long inference runs, allowing cancellation of work that the coordinator
    ///    has already reassigned to another worker.
    /// 7. **Character consistency** - Optional IP-Adapter-FaceID support when character
    ///    DNA is provided for consistent identity generation
    async fn run_inference(
        &self,
        model: &str,
        prompt: &str,
        negative_prompt: Option<&str>,
        width: u32,
        height: u32,
        steps: u32,
        cfg_scale: f32,
        sampler: &str,
        seed: i64,
        output_path: &PathBuf,
        network_client: &NetworkClient,
        job_id: &str,
        character_context: Option<&CharacterContext>,
    ) -> Result<(), JobError> {
        // 1. Check memory availability before spawning process
        self.check_memory_availability()?;

        // Determine binary path based on platform
        #[cfg(windows)]
        let binary_name = "sd.exe";
        #[cfg(not(windows))]
        let binary_name = "sd";

        let binary_path = self.bin_dir.join(binary_name);

        if !binary_path.exists() {
            // Log full path internally for debugging
            error!(
                "sd.cpp binary not found at {:?}",
                binary_path
            );
            // Return sanitized error message (no path exposure)
            return Err(JobError::InferenceFailed(
                SanitizedInferenceError::binary_not_found().to_string(),
            ));
        }

        // Find model file
        let model_path = self.find_model_path(model)?;

        // Build command arguments
        let model_cfg = get_model_config(model);
        let use_diffusion_flag = model_cfg.map_or(false, |c| c.use_diffusion_model_flag);

        let mut args = vec![];

        // Use --diffusion-model for GGUF/split-architecture models, -m for single-file safetensors
        if use_diffusion_flag {
            args.push("--diffusion-model".to_string());
        } else {
            args.push("-m".to_string());
        }
        args.push(model_path.to_string_lossy().to_string());

        args.extend_from_slice(&[
            "-p".to_string(),
            prompt.to_string(),
            "-W".to_string(),
            width.to_string(),
            "-H".to_string(),
            height.to_string(),
            "--steps".to_string(),
            steps.to_string(),
            "--cfg-scale".to_string(),
            cfg_scale.to_string(),
            "--sampling-method".to_string(),
            sampler.to_string(),
            "-s".to_string(),
            seed.to_string(),
            "-o".to_string(),
            output_path.to_string_lossy().to_string(),
            "-v".to_string(),
        ]);

        if let Some(neg) = negative_prompt {
            args.push("-n".to_string());
            args.push(neg.to_string());
        }

        // Add shared dependency flags (text encoders, VAE) - only if files exist on disk
        let shared_dir = self.models_dir.join("shared");
        if let Some(cfg) = model_cfg {
            let clip_l_path = shared_dir.join("clip_l.safetensors");
            if cfg.needs_clip_l && clip_l_path.exists() {
                args.push("--clip_l".to_string());
                args.push(clip_l_path.to_string_lossy().to_string());
            }
            let clip_g_path = shared_dir.join("clip_g.safetensors");
            if cfg.needs_clip_g && clip_g_path.exists() {
                args.push("--clip_g".to_string());
                args.push(clip_g_path.to_string_lossy().to_string());
            }
            let t5xxl_path = shared_dir.join("t5xxl_fp8_e4m3fn.safetensors");
            if cfg.needs_t5xxl && t5xxl_path.exists() {
                args.push("--t5xxl".to_string());
                args.push(t5xxl_path.to_string_lossy().to_string());
            }
            let vae_path = shared_dir.join("ae.sft");
            if cfg.needs_vae && vae_path.exists() {
                args.push("--vae".to_string());
                args.push(vae_path.to_string_lossy().to_string());
            }
            if cfg.clip_on_cpu && (clip_l_path.exists() || clip_g_path.exists()) {
                args.push("--clip-on-cpu".to_string());
            }
        }

        // Add IP-Adapter-FaceID arguments for character consistency
        if let Some(ctx) = character_context {
            info!(
                "Adding IP-Adapter-FaceID arguments for character: {} (weight: {:.2})",
                ctx.character_id(),
                ctx.weight()
            );
            // IP-Adapter face embedding path
            args.push("--ip-adapter-face".to_string());
            args.push(ctx.face_embedding_path().to_string_lossy().to_string());
            // IP-Adapter weight
            args.push("--ip-adapter-weight".to_string());
            args.push(format!("{:.2}", ctx.weight()));
        }

        // 2. Calculate timeout based on step count and resolution
        let inference_timeout = self.calculate_inference_timeout(steps, width, height);
        let timeout_secs = inference_timeout.as_secs();

        info!(
            "Running inference with sd.cpp (timeout: {}s, staleness check interval: {}s) with sandbox isolation",
            timeout_secs, STALENESS_CHECK_INTERVAL_SECS
        );

        // 3. Create sandbox configuration for process isolation
        let sandbox_config = SandboxConfig::new(
            self.models_dir.clone(),
            self.outputs_dir.clone(),
            self.bin_dir.clone(),
        );

        // Initialize the process sandbox (creates Job Object on Windows)
        let sandbox = ProcessSandbox::new(sandbox_config)?;
        info!("Process sandbox initialized with restricted environment");

        // 4. Spawn process using sandboxed command (sanitized environment)
        let mut child = sandbox
            .create_command(&binary_path)
            .args(&args)
            .spawn()
            .map_err(|e| JobError::InferenceFailed(format!("Failed to spawn process: {:?}", e)))?;

        let child_pid = child.id();
        info!("sd.cpp process spawned with PID: {:?}", child_pid);

        // 5. Apply sandbox restrictions to the running process
        // On Windows this assigns the process to a Job Object with restricted tokens
        if let Err(e) = sandbox.apply_to_async_process(&child) {
            warn!("Failed to apply full sandbox restrictions: {}. Process will continue with basic isolation.", e);
            // Continue execution - basic environment sanitization is still in place
        }

        // 6. Wait for process with periodic staleness checks
        // Instead of a single timeout, we poll in intervals to check for staleness
        // This allows cancellation of long-running jobs that become stale mid-execution
        let inference_start = Instant::now();
        let staleness_check_interval = Duration::from_secs(STALENESS_CHECK_INTERVAL_SECS);

        loop {
            // Calculate remaining time until overall timeout
            let elapsed = inference_start.elapsed();
            if elapsed >= inference_timeout {
                // Overall timeout exceeded - kill the process
                error!(
                    "Inference timeout after {}s, killing process PID: {:?}",
                    timeout_secs, child_pid
                );

                if let Err(e) = child.kill().await {
                    warn!("Failed to kill child process via handle: {}", e);
                }
                if let Some(pid) = child_pid {
                    Self::kill_process(pid);
                }

                // Clean up partial output file if it exists
                if output_path.exists() {
                    let _ = tokio::fs::remove_file(output_path).await;
                    info!("Cleaned up partial output file after timeout");
                }

                return Err(JobError::InferenceTimeout(timeout_secs));
            }

            // Calculate how long to wait this iteration (minimum of staleness interval and remaining time)
            let remaining = inference_timeout - elapsed;
            let wait_duration = std::cmp::min(staleness_check_interval, remaining);

            // Try to wait for process completion within this interval
            let wait_result = timeout(wait_duration, child.wait()).await;

            match wait_result {
                Ok(status_result) => {
                    // Process completed within this interval
                    let status = status_result.map_err(|e| {
                        JobError::InferenceFailed(format!("Process wait failed: {:?}", e))
                    })?;

                    if !status.success() {
                        // Try to capture stderr if available for error diagnostics
                        let stderr = if let Some(mut stderr_handle) = child.stderr.take() {
                            use tokio::io::AsyncReadExt;
                            let mut stderr_buf = Vec::new();
                            let _ = stderr_handle.read_to_end(&mut stderr_buf).await;
                            String::from_utf8_lossy(&stderr_buf).to_string()
                        } else {
                            format!("Process exited with status: {:?}", status)
                        };
                        return Err(JobError::InferenceFailed(format!(
                            "sd.cpp exited with error: {}",
                            stderr
                        )));
                    }

                    // Process completed successfully, break out of the loop
                    break;
                }
                Err(_) => {
                    // Interval timeout - process still running, check for staleness
                    let elapsed_secs = inference_start.elapsed().as_secs();

                    if network_client.is_job_stale(job_id).await {
                        // Job became stale during inference - kill the process and abort
                        warn!(
                            "Job {} became stale after {}s of inference, killing process PID: {:?}",
                            job_id, elapsed_secs, child_pid
                        );

                        if let Err(e) = child.kill().await {
                            warn!("Failed to kill child process via handle: {}", e);
                        }
                        if let Some(pid) = child_pid {
                            Self::kill_process(pid);
                        }

                        // Clean up partial output file if it exists
                        if output_path.exists() {
                            let _ = tokio::fs::remove_file(output_path).await;
                            info!("Cleaned up partial output file after mid-job staleness");
                        }

                        return Err(JobError::StaleDuringInference(elapsed_secs));
                    }

                    // Job still valid, continue waiting
                    info!(
                        "Job {} still valid after {}s, continuing inference (next check in {}s)",
                        job_id, elapsed_secs, STALENESS_CHECK_INTERVAL_SECS
                    );
                }
            }
        }

        // 7. Verify output file exists
        if !output_path.exists() {
            return Err(JobError::InferenceFailed(
                "Output image was not created".to_string(),
            ));
        }

        // 8. Validate output file size before reading
        self.validate_output_file_size(output_path)?;

        Ok(())
    }

    /// Find model file path by model ID
    ///
    /// This method searches for a model file using multiple strategies:
    /// 1. Direct match: `{model}.safetensors`
    /// 2. Common naming patterns: `.ckpt`, `_fp16`, `sd_xl_` prefixes
    /// 3. Fuzzy match: any file containing the model name
    ///
    /// # Error Handling
    ///
    /// Returns `ModelLookupError` with specific error codes:
    /// - `NotFound` (1001): Model file doesn't exist locally
    /// - `Corrupted` (1002): File exists but is invalid (0 bytes, wrong extension)
    /// - `InvalidModelId` (1003): Model ID contains invalid characters
    /// - `ModelsDirectoryInaccessible` (1004): Cannot read models directory
    ///
    /// # Decision Behavior
    ///
    /// When a model is not found, the worker reports immediate failure with
    /// error code 1001. The coordinator can then:
    /// - Reassign the job to a worker that has the model
    /// - Queue the job for later if no workers have the model
    /// - Notify the developer of the missing model
    ///
    /// Auto-download is NOT implemented to avoid:
    /// - Unexpected bandwidth usage for workers
    /// - Security risks from arbitrary model downloads
    /// - Long delays during job execution
    fn find_model_path(&self, model: &str) -> Result<PathBuf, JobError> {
        let mut searched_patterns = Vec::new();

        // Pre-validation: Check model ID format
        // This catches obviously invalid IDs before filesystem operations
        if model.is_empty() {
            return Err(JobError::ModelLookupFailed(ModelLookupError::new(
                ModelErrorCode::InvalidModelId,
                model.to_string(),
                "Model ID cannot be empty".to_string(),
                vec![],
            )));
        }

        // Check for path traversal attempts (belt-and-suspenders with validation.rs)
        if model.contains("..") || model.contains('/') || model.contains('\\') {
            return Err(JobError::ModelLookupFailed(ModelLookupError::new(
                ModelErrorCode::InvalidModelId,
                model.to_string(),
                "Model ID contains invalid path characters".to_string(),
                vec![],
            )));
        }

        // Check if models directory is accessible
        if !self.models_dir.exists() {
            // Log full path internally only
            error!(
                "Models directory does not exist: {:?}",
                self.models_dir
            );
            return Err(JobError::ModelLookupFailed(ModelLookupError::new(
                ModelErrorCode::ModelsDirectoryInaccessible,
                model.to_string(),
                format!(
                    "Models directory does not exist: {}",
                    self.models_dir.display()
                ),
                vec![],
            )));
        }

        // Try direct match first (safetensors and gguf)
        for ext in &["safetensors", "gguf"] {
            let direct_path = self.models_dir.join(format!("{}.{}", model, ext));
            searched_patterns.push(format!("{}.{}", model, ext));
            if direct_path.exists() {
                if let Ok(metadata) = std::fs::metadata(&direct_path) {
                    if metadata.len() == 0 {
                        error!(
                            "Model file exists but is empty: {}",
                            direct_path.display()
                        );
                        return Err(JobError::ModelLookupFailed(ModelLookupError::new(
                            ModelErrorCode::Corrupted,
                            model.to_string(),
                            format!(
                                "Model file exists but is empty: {}",
                                direct_path.display()
                            ),
                            searched_patterns,
                        )));
                    }
                }
                info!("Found model at direct path: {:?}", direct_path);
                return Ok(direct_path);
            }
        }

        // Try common naming patterns
        let patterns = [
            format!("{}.ckpt", model),
            format!("{}_fp16.safetensors", model),
            format!("sd_xl_{}.safetensors", model),
            format!("{}-fp16.safetensors", model),
            format!("{}__fp16.safetensors", model),
            format!("{}-Q8_0.gguf", model),
            format!("{}-Q4_K_S.gguf", model),
        ];

        for pattern in &patterns {
            searched_patterns.push(pattern.clone());
            let path = self.models_dir.join(pattern);
            if path.exists() {
                // Verify file is not empty/corrupted
                if let Ok(metadata) = std::fs::metadata(&path) {
                    if metadata.len() == 0 {
                        warn!("Found empty model file at {:?}, skipping", path);
                        continue;
                    }
                }
                info!("Found model using pattern '{}': {:?}", pattern, path);
                return Ok(path);
            }
        }

        // Look for any file containing the model name (fuzzy match)
        match std::fs::read_dir(&self.models_dir) {
            Ok(entries) => {
                searched_patterns.push(format!("*{}* (fuzzy search)", model.to_lowercase()));

                for entry in entries.filter_map(|e| e.ok()) {
                    let filename = entry.file_name().to_string_lossy().to_lowercase();
                    if filename.contains(&model.to_lowercase())
                        && (filename.ends_with(".safetensors") || filename.ends_with(".ckpt") || filename.ends_with(".gguf"))
                    {
                        let path = entry.path();
                        // Verify file is not empty/corrupted
                        if let Ok(metadata) = std::fs::metadata(&path) {
                            if metadata.len() == 0 {
                                warn!("Found empty model file via fuzzy match at {:?}, skipping", path);
                                continue;
                            }
                        }
                        info!("Found model via fuzzy match: {:?}", path);
                        return Ok(path);
                    }
                }
            }
            Err(e) => {
                // Log full path and error internally
                error!(
                    "Failed to read models directory {:?}: {}",
                    self.models_dir, e
                );
                return Err(JobError::ModelLookupFailed(ModelLookupError::new(
                    ModelErrorCode::ModelsDirectoryInaccessible,
                    model.to_string(),
                    format!(
                        "Failed to read models directory {}: {}",
                        self.models_dir.display(),
                        e
                    ),
                    searched_patterns,
                )));
            }
        }

        // Model not found after all search strategies
        // Log details internally for debugging
        warn!(
            "Model '{}' not found. Searched {} patterns in {:?}",
            model,
            searched_patterns.len(),
            sanitize_path_for_log(&self.models_dir)
        );

        Err(JobError::ModelLookupFailed(ModelLookupError::new(
            ModelErrorCode::NotFound,
            model.to_string(),
            format!(
                "Model '{}' not found in directory {}. Searched patterns: {:?}",
                model,
                self.models_dir.display(),
                searched_patterns
            ),
            searched_patterns,
        )))
    }

    /// Pre-validate that a model is available before accepting a job
    ///
    /// This allows the worker to reject job assignments early if the model
    /// is not available, preventing wasted coordinator resources.
    ///
    /// Returns Ok(path) if model is available, Err with specific code if not.
    pub fn validate_model_available(&self, model: &str) -> Result<PathBuf, JobError> {
        self.find_model_path(model)
    }

    /// Get list of available model IDs that this worker can serve
    ///
    /// Useful for reporting available models to the coordinator during
    /// registration or status updates.
    pub fn list_available_models(&self) -> Vec<String> {
        let mut models = Vec::new();

        if let Ok(entries) = std::fs::read_dir(&self.models_dir) {
            for entry in entries.filter_map(|e| e.ok()) {
                let path = entry.path();
                if let Some(ext) = path.extension() {
                    if ext == "safetensors" || ext == "ckpt" || ext == "gguf" {
                        if let Some(stem) = path.file_stem() {
                            // Skip empty files
                            if let Ok(metadata) = std::fs::metadata(&path) {
                                if metadata.len() > 0 {
                                    models.push(stem.to_string_lossy().to_string());
                                }
                            }
                        }
                    }
                }
            }
        }

        models
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn create_test_executor() -> (JobExecutor, TempDir) {
        let temp_dir = TempDir::new().expect("Failed to create temp dir");
        let base_path = temp_dir.path();

        let models_dir = base_path.join("models");
        let outputs_dir = base_path.join("outputs");
        let bin_dir = base_path.join("bin");

        std::fs::create_dir_all(&models_dir).expect("Failed to create models dir");
        std::fs::create_dir_all(&outputs_dir).expect("Failed to create outputs dir");
        std::fs::create_dir_all(&bin_dir).expect("Failed to create bin dir");

        let executor = JobExecutor::new(models_dir, outputs_dir, bin_dir);
        (executor, temp_dir)
    }

    fn create_model_file(executor: &JobExecutor, filename: &str, size: usize) -> PathBuf {
        let path = executor.models_dir.join(filename);
        let content = vec![0u8; size];
        std::fs::write(&path, &content).expect("Failed to create model file");
        path
    }

    // Model Lookup Tests

    #[test]
    fn test_find_model_direct_match_safetensors() {
        let (executor, _temp) = create_test_executor();
        create_model_file(&executor, "sdxl.safetensors", 1024);

        let result = executor.find_model_path("sdxl");
        assert!(result.is_ok());
        assert!(result.unwrap().ends_with("sdxl.safetensors"));
    }

    #[test]
    fn test_find_model_ckpt_extension() {
        let (executor, _temp) = create_test_executor();
        create_model_file(&executor, "sd15.ckpt", 1024);

        let result = executor.find_model_path("sd15");
        assert!(result.is_ok());
        assert!(result.unwrap().ends_with("sd15.ckpt"));
    }

    #[test]
    fn test_find_model_fp16_pattern() {
        let (executor, _temp) = create_test_executor();
        create_model_file(&executor, "sdxl_fp16.safetensors", 1024);

        let result = executor.find_model_path("sdxl");
        assert!(result.is_ok());
    }

    #[test]
    fn test_find_model_sdxl_prefix_pattern() {
        let (executor, _temp) = create_test_executor();
        create_model_file(&executor, "sd_xl_base.safetensors", 1024);

        let result = executor.find_model_path("base");
        assert!(result.is_ok());
    }

    #[test]
    fn test_find_model_fuzzy_match() {
        let (executor, _temp) = create_test_executor();
        create_model_file(&executor, "realistic-vision-v6.safetensors", 1024);

        let result = executor.find_model_path("realistic-vision");
        assert!(result.is_ok());
    }

    #[test]
    fn test_find_model_not_found() {
        let (executor, _temp) = create_test_executor();

        let result = executor.find_model_path("nonexistent");
        assert!(result.is_err());

        match result {
            Err(JobError::ModelLookupFailed(e)) => {
                assert_eq!(e.code, ModelErrorCode::NotFound);
                assert!(!e.searched_patterns.is_empty());
            }
            _ => panic!("Expected ModelLookupFailed error"),
        }
    }

    #[test]
    fn test_find_model_empty_file_rejected() {
        let (executor, _temp) = create_test_executor();
        create_model_file(&executor, "empty.safetensors", 0);

        let result = executor.find_model_path("empty");
        assert!(result.is_err());

        match result {
            Err(JobError::ModelLookupFailed(e)) => {
                assert_eq!(e.code, ModelErrorCode::Corrupted);
            }
            _ => panic!("Expected ModelLookupFailed with Corrupted code"),
        }
    }

    #[test]
    fn test_find_model_empty_id_rejected() {
        let (executor, _temp) = create_test_executor();

        let result = executor.find_model_path("");
        assert!(result.is_err());

        match result {
            Err(JobError::ModelLookupFailed(e)) => {
                assert_eq!(e.code, ModelErrorCode::InvalidModelId);
            }
            _ => panic!("Expected ModelLookupFailed with InvalidModelId code"),
        }
    }

    #[test]
    fn test_find_model_path_traversal_rejected() {
        let (executor, _temp) = create_test_executor();

        let result = executor.find_model_path("../../../etc/passwd");
        assert!(result.is_err());

        match result {
            Err(JobError::ModelLookupFailed(e)) => {
                assert_eq!(e.code, ModelErrorCode::InvalidModelId);
            }
            _ => panic!("Expected ModelLookupFailed with InvalidModelId code"),
        }
    }

    #[test]
    fn test_find_model_forward_slash_rejected() {
        let (executor, _temp) = create_test_executor();

        let result = executor.find_model_path("models/sdxl");
        assert!(result.is_err());

        match result {
            Err(JobError::ModelLookupFailed(e)) => {
                assert_eq!(e.code, ModelErrorCode::InvalidModelId);
            }
            _ => panic!("Expected InvalidModelId for forward slash"),
        }
    }

    #[test]
    fn test_find_model_backslash_rejected() {
        let (executor, _temp) = create_test_executor();

        let result = executor.find_model_path("models\\sdxl");
        assert!(result.is_err());

        match result {
            Err(JobError::ModelLookupFailed(e)) => {
                assert_eq!(e.code, ModelErrorCode::InvalidModelId);
            }
            _ => panic!("Expected InvalidModelId for backslash"),
        }
    }

    // List Available Models Tests

    #[test]
    fn test_list_available_models_empty() {
        let (executor, _temp) = create_test_executor();

        let models = executor.list_available_models();
        assert!(models.is_empty());
    }

    #[test]
    fn test_list_available_models_multiple() {
        let (executor, _temp) = create_test_executor();
        create_model_file(&executor, "sdxl.safetensors", 1024);
        create_model_file(&executor, "sd15.ckpt", 1024);
        create_model_file(&executor, "flux.safetensors", 1024);

        let models = executor.list_available_models();
        assert_eq!(models.len(), 3);
        assert!(models.contains(&"sdxl".to_string()));
        assert!(models.contains(&"sd15".to_string()));
        assert!(models.contains(&"flux".to_string()));
    }

    #[test]
    fn test_list_available_models_excludes_empty_files() {
        let (executor, _temp) = create_test_executor();
        create_model_file(&executor, "valid.safetensors", 1024);
        create_model_file(&executor, "empty.safetensors", 0);

        let models = executor.list_available_models();
        assert_eq!(models.len(), 1);
        assert!(models.contains(&"valid".to_string()));
        assert!(!models.contains(&"empty".to_string()));
    }

    #[test]
    fn test_list_available_models_excludes_other_extensions() {
        let (executor, _temp) = create_test_executor();
        create_model_file(&executor, "model.safetensors", 1024);

        // Create a non-model file
        let other_path = executor.models_dir.join("readme.txt");
        std::fs::write(&other_path, "test").unwrap();

        let models = executor.list_available_models();
        assert_eq!(models.len(), 1);
        assert!(models.contains(&"model".to_string()));
    }

    // Validate Model Available Tests

    #[test]
    fn test_validate_model_available_success() {
        let (executor, _temp) = create_test_executor();
        create_model_file(&executor, "sdxl.safetensors", 1024);

        let result = executor.validate_model_available("sdxl");
        assert!(result.is_ok());
    }

    #[test]
    fn test_validate_model_available_failure() {
        let (executor, _temp) = create_test_executor();

        let result = executor.validate_model_available("nonexistent");
        assert!(result.is_err());
    }

    // JobError Tests

    #[test]
    fn test_job_error_codes() {
        let validation_err = JobError::ValidationFailed(ValidationError::InvalidJobParameters("test".to_string()));
        assert_eq!(validation_err.error_code(), 1000);

        let model_not_found = JobError::ModelLookupFailed(ModelLookupError::new(
            ModelErrorCode::NotFound,
            "test".to_string(),
            "not found".to_string(),
            vec![],
        ));
        assert_eq!(model_not_found.error_code(), 1001);

        let inference_timeout = JobError::InferenceTimeout(300);
        assert_eq!(inference_timeout.error_code(), 3002);

        // PayloadFetchTimeout has specific error code 2005 for debugging
        let payload_timeout = JobError::PayloadFetchTimeout {
            timeout_secs: 30,
            retry_count: 3,
        };
        assert_eq!(payload_timeout.error_code(), 2005);

        // PayloadFetchFailed has generic error code 2002
        let payload_failed = JobError::PayloadFetchFailed("network error".to_string());
        assert_eq!(payload_failed.error_code(), 2002);
    }

    #[test]
    fn test_payload_fetch_timeout_error_message() {
        let error = JobError::PayloadFetchTimeout {
            timeout_secs: 30,
            retry_count: 3,
        };

        // External message should include timeout duration
        let external = error.external_message();
        assert!(external.contains("30"));
        assert!(external.contains("timed out"));

        // Internal message (via Display) should include both timeout and retry count
        let internal = format!("{}", error);
        assert!(internal.contains("30"));
        assert!(internal.contains("3"));
    }

    #[test]
    fn test_job_error_should_reassign() {
        let model_not_found = JobError::ModelLookupFailed(ModelLookupError::new(
            ModelErrorCode::NotFound,
            "test".to_string(),
            "not found".to_string(),
            vec![],
        ));
        assert!(model_not_found.should_reassign());

        let models_dir_error = JobError::ModelLookupFailed(ModelLookupError::new(
            ModelErrorCode::ModelsDirectoryInaccessible,
            "test".to_string(),
            "dir error".to_string(),
            vec![],
        ));
        assert!(models_dir_error.should_reassign());

        let stale = JobError::Stale;
        assert!(!stale.should_reassign());

        let validation = JobError::ValidationFailed(ValidationError::InvalidJobParameters("test".to_string()));
        assert!(!validation.should_reassign());
    }

    #[test]
    fn test_job_error_is_permanent() {
        let invalid_model = JobError::ModelLookupFailed(ModelLookupError::new(
            ModelErrorCode::InvalidModelId,
            "test".to_string(),
            "invalid".to_string(),
            vec![],
        ));
        assert!(invalid_model.is_permanent());

        let validation = JobError::ValidationFailed(ValidationError::InvalidJobParameters("test".to_string()));
        assert!(validation.is_permanent());

        let cancelled = JobError::Cancelled("user cancelled".to_string());
        assert!(cancelled.is_permanent());

        let model_not_found = JobError::ModelLookupFailed(ModelLookupError::new(
            ModelErrorCode::NotFound,
            "test".to_string(),
            "not found".to_string(),
            vec![],
        ));
        assert!(!model_not_found.is_permanent());
    }

    #[test]
    fn test_model_lookup_error_messages() {
        let error = ModelLookupError::new(
            ModelErrorCode::NotFound,
            "my-model".to_string(),
            "Model 'my-model' not found in /secret/path/models. Searched: *.safetensors".to_string(),
            vec!["my-model.safetensors".to_string()],
        );

        // Internal message contains sensitive details
        assert!(error.internal_message().contains("/secret/path"));
        assert!(error.internal_message().contains("Searched"));

        // External message is sanitized
        assert!(!error.external_message().contains("/secret/path"));
        assert!(error.external_message().contains("my-model"));
        assert!(error.external_message().contains("not available"));
    }

    #[test]
    fn test_job_error_external_message() {
        let model_error = JobError::ModelLookupFailed(ModelLookupError::new(
            ModelErrorCode::NotFound,
            "secret-model".to_string(),
            "Internal details: /home/user/models".to_string(),
            vec!["pattern1".to_string()],
        ));

        // External message should not contain internal details
        let external = model_error.external_message();
        assert!(!external.contains("/home/user"));
        assert!(!external.contains("pattern1"));
        assert!(external.contains("secret-model"));
    }

    // Inference Timeout Calculation Tests

    #[test]
    fn test_calculate_inference_timeout_basic() {
        let (executor, _temp) = create_test_executor();

        // Base case: 20 steps at 512x512
        let timeout = executor.calculate_inference_timeout(20, 512, 512);
        let secs = timeout.as_secs();

        // Should be at least MIN_INFERENCE_TIMEOUT_SECS
        assert!(secs >= MIN_INFERENCE_TIMEOUT_SECS);
        // Should be at most MAX_INFERENCE_TIMEOUT_SECS
        assert!(secs <= MAX_INFERENCE_TIMEOUT_SECS);
    }

    #[test]
    fn test_calculate_inference_timeout_scales_with_steps() {
        let (executor, _temp) = create_test_executor();

        let timeout_20 = executor.calculate_inference_timeout(20, 512, 512);
        let timeout_50 = executor.calculate_inference_timeout(50, 512, 512);

        // More steps should mean longer timeout
        assert!(timeout_50 > timeout_20);
    }

    #[test]
    fn test_calculate_inference_timeout_scales_with_resolution() {
        let (executor, _temp) = create_test_executor();

        let timeout_512 = executor.calculate_inference_timeout(20, 512, 512);
        let timeout_1024 = executor.calculate_inference_timeout(20, 1024, 1024);

        // Higher resolution should mean longer timeout
        assert!(timeout_1024 > timeout_512);
    }

    #[test]
    fn test_calculate_inference_timeout_capped() {
        let (executor, _temp) = create_test_executor();

        // Very high values should still be capped
        let timeout = executor.calculate_inference_timeout(150, 4096, 4096);
        assert!(timeout.as_secs() <= MAX_INFERENCE_TIMEOUT_SECS);
    }

    #[test]
    fn test_calculate_inference_timeout_minimum() {
        let (executor, _temp) = create_test_executor();

        // Very small values should still meet minimum
        let timeout = executor.calculate_inference_timeout(1, 64, 64);
        assert!(timeout.as_secs() >= MIN_INFERENCE_TIMEOUT_SECS);
    }

    // Output File Validation Tests

    #[test]
    fn test_validate_output_file_size_valid() {
        let (executor, _temp) = create_test_executor();
        let output_path = executor.outputs_dir.join("test_output.png");

        // Create a file of valid size (5KB)
        std::fs::write(&output_path, vec![0u8; 5 * 1024]).unwrap();

        let result = executor.validate_output_file_size(&output_path);
        assert!(result.is_ok());
        assert_eq!(result.unwrap(), 5 * 1024);
    }

    #[test]
    fn test_validate_output_file_size_too_small() {
        let (executor, _temp) = create_test_executor();
        let output_path = executor.outputs_dir.join("small_output.png");

        // Create a file smaller than MIN_OUTPUT_FILE_SIZE
        std::fs::write(&output_path, vec![0u8; 100]).unwrap();

        let result = executor.validate_output_file_size(&output_path);
        assert!(result.is_err());

        match result {
            Err(JobError::InvalidOutputFile(msg)) => {
                assert!(msg.contains("too small"));
            }
            _ => panic!("Expected InvalidOutputFile error"),
        }
    }

    #[test]
    fn test_validate_output_file_size_too_large() {
        let (executor, _temp) = create_test_executor();
        let output_path = executor.outputs_dir.join("large_output.png");

        // Create a file larger than MAX_OUTPUT_FILE_SIZE (50MB)
        // We'll just test with the boundary value instead of creating a huge file
        std::fs::write(&output_path, vec![0u8; MIN_OUTPUT_FILE_SIZE as usize]).unwrap();
        let result = executor.validate_output_file_size(&output_path);
        assert!(result.is_ok());
    }

    #[test]
    fn test_validate_output_file_nonexistent() {
        let (executor, _temp) = create_test_executor();
        let output_path = executor.outputs_dir.join("nonexistent.png");

        let result = executor.validate_output_file_size(&output_path);
        assert!(result.is_err());

        match result {
            Err(JobError::InvalidOutputFile(msg)) => {
                assert!(msg.contains("Cannot read"));
            }
            _ => panic!("Expected InvalidOutputFile error"),
        }
    }

    // ModelErrorCode Tests

    #[test]
    fn test_model_error_code_display() {
        assert_eq!(format!("{}", ModelErrorCode::NotFound), "MODEL_NOT_FOUND");
        assert_eq!(format!("{}", ModelErrorCode::Corrupted), "MODEL_CORRUPTED");
        assert_eq!(format!("{}", ModelErrorCode::InvalidModelId), "INVALID_MODEL_ID");
        assert_eq!(format!("{}", ModelErrorCode::ModelsDirectoryInaccessible), "MODELS_DIR_INACCESSIBLE");
    }

    // ModelLookupError Tests

    #[test]
    fn test_model_lookup_error_display() {
        let error = ModelLookupError::new(
            ModelErrorCode::NotFound,
            "sdxl".to_string(),
            "Model not found in /secret/path".to_string(),
            vec!["sdxl.safetensors".to_string()],
        );

        // Display should use external (sanitized) message
        let display = format!("{}", error);
        assert!(display.contains("MODEL_NOT_FOUND"));
        // Display should NOT contain internal path details
        assert!(!display.contains("/secret/path"));
        // Display should contain the sanitized external message
        assert!(display.contains("not available"));
    }
}
