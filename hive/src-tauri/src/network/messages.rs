use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::crypto::SignedJobAssignment;

// === Outgoing messages (Worker -> Coordinator) ===

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum OutgoingMessage {
    Heartbeat {
        is_available: bool,
        current_load: f32,
        supported_models: Vec<String>,
    },
    StatusUpdate {
        is_available: bool,
        supported_models: Vec<String>,
    },
    /// Acknowledge receipt of a job assignment.
    /// Worker sends this to confirm they received and can process the job,
    /// or to reject it (e.g., model no longer available, insufficient resources).
    JobAcknowledged {
        data: JobAcknowledgmentData,
    },
    JobProgress {
        job_id: Uuid,
        progress: u8, // 0-100
        stage: String, // loading, generating, decoding
    },
    JobStarted {
        job_id: Uuid,
    },
    /// Report job completion to coordinator via WebSocket
    JobCompleted {
        data: JobCompletedData,
    },
    /// Report job failure to coordinator via WebSocket
    JobFailed {
        data: JobFailedData,
    },
    /// Signal that worker is ready for WebRTC connection
    WebRtcReady {
        job_id: String,
    },
    /// Send SDP answer to developer via coordinator relay
    WebRtcAnswer {
        job_id: String,
        sdp: String,
    },
    /// Send ICE candidate to developer via coordinator relay
    WebRtcIceCandidate {
        job_id: String,
        candidate: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        sdp_mid: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        sdp_mline_index: Option<u16>,
    },
}

/// Data for job acknowledgment message
#[derive(Debug, Clone, Serialize)]
pub struct JobAcknowledgmentData {
    pub job_id: String,
    pub accepted: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rejection_reason: Option<String>,
}

/// Data for job completion message
#[derive(Debug, Clone, Serialize)]
pub struct JobCompletedData {
    pub job_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result_hash: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub generation_time_ms: Option<u64>,
}

/// Data for job failure message
#[derive(Debug, Clone, Serialize)]
pub struct JobFailedData {
    pub job_id: String,
    pub error_message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error_code: Option<u32>,
}

// === Incoming messages (Coordinator -> Worker) ===

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum IncomingMessage {
    Connected {
        /// Worker ID (may not be sent by all coordinator versions)
        #[serde(default)]
        worker_id: Option<String>,
        /// Coordinator's Ed25519 public key for signature verification (base64-encoded)
        #[serde(default)]
        coordinator_pubkey: Option<String>,
        /// Dispatcher ID for this connection
        #[serde(default)]
        dispatcher_id: Option<String>,
        /// Session TTL in seconds (worker should send heartbeat before this expires)
        #[serde(default)]
        session_ttl: Option<u32>,
    },
    HeartbeatAck {
        timestamp: String,
    },
    /// Job assignment with optional signature envelope
    /// For signed assignments, use `signed_job` field
    /// For legacy unsigned assignments, use `job` field
    JobAssigned {
        /// Legacy unsigned job assignment (deprecated, for backward compatibility)
        #[serde(default)]
        job: Option<CoordinatorJobAssignment>,
        /// Signed job assignment with coordinator signature (preferred)
        #[serde(default)]
        signed_job: Option<SignedJobAssignment>,
    },
    /// New job assignment format from dispatcher (v2 architecture)
    /// Contains the job data and ACK timeout
    JobAssignment {
        data: JobAssignmentData,
    },
    JobCancelled {
        job_id: String,
        reason: String,
    },
    StatusAck {
        status: String,
        #[serde(default)]
        success: Option<bool>,
    },
    /// Acknowledgment that job completion was received
    JobCompleteAck {
        job_id: String,
    },
    /// Acknowledgment that job failure was received
    JobFailAck {
        job_id: String,
    },
    Error {
        message: String,
    },
    /// ICE server configuration for WebRTC
    IceServers {
        servers: Vec<IceServerInfo>,
    },
    /// Developer connected to signaling endpoint for a job
    DeveloperConnected {
        job_id: String,
    },
    /// Worker is ready for WebRTC connection (ack from coordinator)
    WebRtcReadyAck {
        job_id: String,
    },
    /// SDP offer from developer via coordinator relay
    WebRtcOffer {
        job_id: String,
        sdp: String,
    },
    /// ICE candidate from developer via coordinator relay
    WebRtcIceCandidate {
        job_id: String,
        candidate: String,
        #[serde(default)]
        sdp_mid: Option<String>,
        #[serde(default)]
        sdp_mline_index: Option<u16>,
    },
}

/// New job assignment data from dispatcher (v2 architecture)
#[derive(Debug, Clone, Deserialize)]
pub struct JobAssignmentData {
    pub job_id: String,
    pub model: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    #[serde(default)]
    pub cfg_scale: Option<f32>,
    #[serde(default)]
    pub sampler: Option<String>,
    pub developer_pubkey: String,
    pub payload_url: String,
    /// Result URL where worker sends encrypted result (sent by coordinator as "result_url")
    #[serde(default)]
    pub result_url: Option<String>,
    /// Alternative name for result_url (used by some clients)
    #[serde(default)]
    pub callback_url: Option<String>,
    /// Estimated credits for this job
    #[serde(default)]
    pub estimated_credits: i32,
    /// Worker ID (sent by coordinator, used for logging)
    #[serde(default)]
    pub worker_id: Option<String>,
    /// Timeout in seconds for the job (coordinator sends as "timeout_seconds")
    #[serde(default)]
    pub timeout_seconds: Option<u32>,
    /// Timeout in seconds for the worker to acknowledge receipt
    #[serde(default)]
    pub ack_timeout_seconds: Option<u32>,
    /// When the job was assigned (coordinator sends as ISO timestamp)
    #[serde(default)]
    pub assigned_at: Option<String>,
    /// Whether WebRTC direct communication is enabled for this job
    #[serde(default)]
    pub webrtc_enabled: bool,
    /// ICE servers for WebRTC connection (provided if webrtc_enabled)
    #[serde(default)]
    pub ice_servers: Option<Vec<IceServerInfo>>,
    /// Character DNA for consistent identity generation (IP-Adapter-FaceID)
    #[serde(default)]
    pub character_dna: Option<CharacterDNA>,
    /// Character consistency weight (0.5-1.0)
    #[serde(default)]
    pub character_weight: Option<f32>,
}

/// Character DNA for consistent identity generation
/// Contains pre-extracted face and style embeddings for IP-Adapter-FaceID
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct CharacterDNA {
    /// Character ID for tracking
    pub character_id: String,
    /// DNA format version
    pub version: String,
    /// Face embedding (base64-encoded float32 array, 512 floats = 2048 bytes)
    pub face_embedding: String,
    /// Style embedding (base64-encoded float32 array, 768 floats = 3072 bytes)
    #[serde(default)]
    pub style_embedding: Option<String>,
    /// Pose data for optional pose guidance
    #[serde(default)]
    pub pose_data: Option<serde_json::Value>,
    /// Extra metadata
    #[serde(default)]
    pub extra_data: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CoordinatorJobAssignment {
    pub job_id: String,
    pub model: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub cfg_scale: Option<f32>,
    pub sampler: Option<String>,
    pub developer_pubkey: String, // Base64-encoded X25519 public key
    pub payload_url: String,      // Where to fetch encrypted prompt
    pub result_url: String,       // Where to send encrypted result
    pub timeout_seconds: Option<u32>,
    /// Whether WebRTC direct communication is enabled for this job
    #[serde(default)]
    pub webrtc_enabled: bool,
    /// ICE servers for WebRTC connection (provided if webrtc_enabled)
    #[serde(default)]
    pub ice_servers: Option<Vec<IceServerInfo>>,
}

// === Direct channel messages (Worker <-> Developer) ===

#[derive(Debug, Clone, Deserialize)]
pub struct EncryptedPayload {
    pub worker_pubkey: Option<String>, // Worker's ephemeral public key
    pub encrypted_prompt: String,      // Base64 XChaCha20-Poly1305
    pub encrypted_negative: Option<String>,
    pub seed: i64,
    pub nonce: String, // Base64 nonce
}

#[derive(Debug, Clone, Serialize)]
pub struct EncryptedResult {
    pub job_id: String,
    pub success: bool,
    pub encrypted_image: Option<String>, // Base64 encrypted PNG
    pub nonce: String,
    pub worker_pubkey: String, // Worker's public key for developer to derive shared secret
    pub generation_time_ms: u64,
    pub error: Option<String>,
}

// === WebRTC types ===

/// ICE server configuration from coordinator
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IceServerInfo {
    /// STUN/TURN server URLs
    pub urls: Vec<String>,
    /// Username for TURN authentication (optional for STUN)
    #[serde(default)]
    pub username: Option<String>,
    /// Credential for TURN authentication (optional for STUN)
    #[serde(default)]
    pub credential: Option<String>,
}

// === API types ===

/// Worker registration request matching backend API
#[derive(Debug, Clone, Serialize)]
pub struct WorkerRegistration {
    /// Unique node identifier (required by coordinator)
    pub node_id: String,
    pub gpu_name: String,
    pub gpu_vram_mb: u32,
    pub gpu_vendor: String,
    pub supported_models: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_resolution: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub region: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub accepts_nsfw: Option<bool>,
}

/// Response from worker registration
#[derive(Debug, Clone, Deserialize)]
pub struct RegistrationResponse {
    pub id: String,
    pub node_id: String,
    /// Auth token - coordinator returns this as "token"
    #[serde(rename = "token")]
    pub auth_token: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct JobCompletionReport {
    pub success: bool,
    pub generation_time_ms: Option<u64>,
    pub result_hash: Option<String>,
    pub error_message: Option<String>,
    pub result_url: Option<String>,
    /// Numeric error code for programmatic error handling
    /// Error code ranges:
    /// - 1000-1999: Validation/Model errors
    ///   - 1000: Generic validation failure
    ///   - 1001: Model not found (MODEL_NOT_FOUND)
    ///   - 1002: Model corrupted (MODEL_CORRUPTED)
    ///   - 1003: Invalid model ID (INVALID_MODEL_ID)
    ///   - 1004: Models directory inaccessible (MODELS_DIR_INACCESSIBLE)
    /// - 2000-2999: Key exchange/Decryption errors
    ///   - 2001: Key exchange failed
    ///   - 2002: Payload fetch failed
    ///   - 2003: Decryption failed
    ///   - 2004: Decryption timeout
    /// - 3000-3999: Inference/Generation errors
    ///   - 3001: Inference failed
    ///   - 3002: Encryption failed
    /// - 4000-4999: Upload/Network errors
    ///   - 4001: Result upload failed
    /// - 5000-5999: System errors
    ///   - 5001: IO error
    /// - 6000-6999: Job lifecycle errors
    ///   - 6001: Job cancelled
    ///   - 6002: Job stale
    ///   - 6003: Connection lost
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error_code: Option<u32>,
    /// Whether this error suggests the job should be reassigned to another worker
    #[serde(skip_serializing_if = "Option::is_none")]
    pub should_reassign: Option<bool>,
}

/// Worker earnings response from coordinator API
/// Matches backend schema: app/schemas/worker.py::WorkerEarnings
#[derive(Debug, Clone, Deserialize)]
pub struct WorkerEarnings {
    pub credits_earned: i64,
    pub credits_pending: i64,
    pub credits_available: i64,
    pub credits_withdrawn: i64,
    pub total_jobs: i64,
    pub avg_job_value: f64,
}

// === Payout types ===

/// Request for payout of available earnings
#[derive(Debug, Clone, Serialize)]
pub struct PayoutRequest {
    /// Amount in credits to payout
    pub amount: u64,
    /// Wallet address to receive the payout
    pub wallet_address: String,
}

/// Response from payout request
#[derive(Debug, Clone, Deserialize)]
pub struct PayoutResponse {
    /// Transaction ID for tracking
    pub transaction_id: String,
    /// Status of the payout request
    pub status: PayoutStatus,
    /// Estimated completion time (Unix timestamp)
    pub estimated_completion: Option<u64>,
    /// Message from the coordinator
    pub message: Option<String>,
}

/// Status of a payout request
#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PayoutStatus {
    /// Payout is pending processing
    Pending,
    /// Payout is being processed
    Processing,
    /// Payout completed successfully
    Completed,
    /// Payout failed
    Failed,
    /// Payout was cancelled
    Cancelled,
}

// === Earnings history types ===

/// A single earnings entry in the history
#[derive(Debug, Clone, Deserialize, serde::Serialize)]
pub struct EarningsHistoryEntry {
    /// Timestamp of the entry (Unix millis)
    pub timestamp: u64,
    /// Credits earned
    pub credits: u64,
    /// Job ID that generated the earnings
    pub job_id: String,
    /// Model used for the job
    pub model: String,
    /// Type of entry
    pub entry_type: EarningsEntryType,
}

/// Type of earnings entry
#[derive(Debug, Clone, Deserialize, serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EarningsEntryType {
    /// Credits earned from job completion
    JobCompletion,
    /// Credits from bonus or reward
    Bonus,
    /// Credits deducted (e.g., payout)
    Payout,
    /// Credits from referral
    Referral,
}

/// Response containing earnings history
#[derive(Debug, Clone, Deserialize)]
pub struct EarningsHistoryResponse {
    /// List of earnings entries
    pub entries: Vec<EarningsHistoryEntry>,
    /// Total count (for pagination)
    pub total_count: u64,
    /// Whether there are more entries
    pub has_more: bool,
}

// === Queue API types ===

/// Available job from coordinator queue endpoint
#[derive(Debug, Clone, Deserialize)]
pub struct ApiAvailableJob {
    pub id: String,
    pub model: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub cfg_scale: f32,
    pub sampler: String,
    pub is_nsfw: bool,
    pub estimated_credits: i32,
    pub created_at: String,
    #[serde(default)]
    pub character_id: Option<String>,
}

/// Response from GET /v1/workers/jobs/available
#[derive(Debug, Clone, Deserialize)]
pub struct AvailableJobsResponse {
    pub jobs: Vec<ApiAvailableJob>,
    pub total: u32,
}

/// Model queue info from coordinator
#[derive(Debug, Clone, Deserialize)]
pub struct ApiModelQueueInfo {
    pub model: String,
    pub pending_jobs: u32,
    pub avg_credits: f64,
    pub estimated_wait_seconds: u32,
}

/// Response from GET /v1/workers/queue/stats
#[derive(Debug, Clone, Deserialize)]
pub struct QueueStatsResponse {
    pub total_pending: u32,
    pub total_processing: u32,
    pub models: Vec<ApiModelQueueInfo>,
    pub workers_online: u32,
    pub workers_available: u32,
}

// === Worker Job History API types ===

/// Job summary from worker job history endpoint
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct WorkerJobSummary {
    pub id: String,
    pub model: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub status: String,
    pub estimated_credits: i32,
    #[serde(default)]
    pub actual_credits: Option<i32>,
    pub created_at: String,
    #[serde(default)]
    pub assigned_at: Option<String>,
    #[serde(default)]
    pub started_at: Option<String>,
    #[serde(default)]
    pub completed_at: Option<String>,
    #[serde(default)]
    pub generation_time_ms: Option<i32>,
    #[serde(default)]
    pub error_message: Option<String>,
}

/// Response from GET /v1/workers/me/jobs
#[derive(Debug, Clone, Deserialize)]
pub struct WorkerJobHistoryResponse {
    pub jobs: Vec<WorkerJobSummary>,
    pub total: u32,
    pub limit: u32,
    pub offset: u32,
}

/// Response from GET /v1/workers/me/queue
#[derive(Debug, Clone, Deserialize)]
pub struct WorkerQueueResponse {
    pub active: Vec<WorkerJobSummary>,
    pub pending: Vec<WorkerJobSummary>,
    pub queue_size: u32,
}

// === Market API types ===

/// Response from GET /v1/marketplace/stats/detailed
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct DetailedMarketStats {
    pub total_workers: u32,
    pub online_workers: u32,
    pub available_workers: u32,
    pub average_price: f64,
    pub average_reputation: f64,
    pub demand_level: String,
    pub jobs_completed_24h: u32,
    pub total_earnings_24h: f64,
    pub active_jobs: u32,
    pub models_available: std::collections::HashMap<String, u32>,
}

/// Response from GET /v1/marketplace/pricing/suggestion
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PricingSuggestion {
    pub current_price: i32,
    pub suggested_price: i32,
    pub market_average: f64,
    pub demand_level: String,
    pub model: String,
    pub reasoning: String,
}

// === Pool API types ===

/// Pool response from coordinator
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PoolResponse {
    pub id: String,
    pub name: String,
    pub description: String,
    pub avatar_url: Option<String>,
    pub status: String,
    pub visibility: String,
    pub owner_id: Option<String>,
    pub is_verified: bool,
    pub tags: Vec<String>,
    pub config: serde_json::Value,
    pub total_jobs: i32,
    pub total_credits: i32,
    pub reputation_score: i32,
    pub member_count: i32,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub is_member: bool,
    #[serde(default)]
    pub member_role: Option<String>,
}

/// Pool list response
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PoolListResponse {
    pub pools: Vec<PoolResponse>,
    pub total: i32,
    pub limit: i32,
    pub offset: i32,
}

/// Pool member response
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PoolMemberResponse {
    pub id: String,
    pub worker_id: String,
    pub role: String,
    pub display_name: String,
    pub joined_at: String,
    pub total_jobs: i32,
    pub successful_jobs: i32,
    pub total_credits_earned: i32,
    #[serde(default)]
    pub worker_name: Option<String>,
    #[serde(default)]
    pub worker_is_online: bool,
}

/// Join request response
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct JoinRequestResponse {
    pub id: String,
    pub pool_id: String,
    pub worker_id: String,
    pub message: Option<String>,
    pub status: String,
    pub response_message: Option<String>,
    pub created_at: String,
    pub responded_at: Option<String>,
}

/// My pools response
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct MyPoolsResponse {
    pub owned: Vec<PoolResponse>,
    pub member_of: Vec<PoolResponse>,
    pub pending_requests: Vec<JoinRequestResponse>,
}

/// Create pool request
#[derive(Debug, Clone, Serialize)]
pub struct PoolCreateRequest {
    pub name: String,
    pub description: String,
    pub visibility: String,
    pub tags: Vec<String>,
    pub config: serde_json::Value,
}

/// Join pool request
#[derive(Debug, Clone, Serialize)]
pub struct JoinPoolRequest {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}
