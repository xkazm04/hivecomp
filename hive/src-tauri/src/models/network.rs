use serde::{Deserialize, Serialize};
use specta::Type;

/// Network connection status
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum ConnectionStatus {
    /// Not connected
    Disconnected,
    /// Attempting to connect
    Connecting,
    /// Connected and ready
    Connected,
    /// Connection error
    Error,
}

impl Default for ConnectionStatus {
    fn default() -> Self {
        ConnectionStatus::Disconnected
    }
}

/// Network state
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct NetworkState {
    /// Connection status
    pub status: ConnectionStatus,
    /// Connected coordinator URL (if connected)
    pub coordinator_url: Option<String>,
    /// Last connection attempt timestamp
    pub last_attempt_at: Option<i64>,
    /// Last successful connection timestamp
    pub last_connected_at: Option<i64>,
    /// Connection error message (if any)
    pub error_message: Option<String>,
    /// Number of reconnection attempts
    pub reconnect_attempts: u32,
}

impl Default for NetworkState {
    fn default() -> Self {
        Self {
            status: ConnectionStatus::Disconnected,
            coordinator_url: None,
            last_attempt_at: None,
            last_connected_at: None,
            error_message: None,
            reconnect_attempts: 0,
        }
    }
}

/// Network statistics
#[derive(Debug, Clone, Serialize, Deserialize, Default, Type)]
pub struct NetworkStats {
    /// Number of GPUs currently online in the network
    pub gpus_online: u32,
    /// Total jobs in queue
    pub jobs_in_queue: u32,
    /// Average job wait time in seconds
    pub avg_wait_time_seconds: u32,
    /// Network utilization percentage
    pub utilization_percent: u32,
}

/// Job assignment from coordinator
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct JobAssignment {
    /// Unique job ID
    pub id: String,
    /// Job type
    pub job_type: JobType,
    /// Generation parameters
    pub params: GenerationParams,
    /// Maximum time allowed in seconds
    pub timeout_seconds: u32,
    /// Payment amount in cents for completion
    pub payment_cents: u32,
    /// Assignment timestamp
    pub assigned_at: i64,
}

/// Job type
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum JobType {
    TextToImage,
    ImageToImage,
    Inpainting,
    Upscale,
}

/// Generation parameters
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct GenerationParams {
    /// Model ID to use
    pub model_id: String,
    /// Text prompt
    pub prompt: String,
    /// Negative prompt
    pub negative_prompt: Option<String>,
    /// Output width
    pub width: u32,
    /// Output height
    pub height: u32,
    /// Number of inference steps
    pub steps: u32,
    /// Guidance scale (CFG)
    pub guidance_scale: f32,
    /// Random seed
    pub seed: Option<i64>,
    /// Input image (base64) for img2img/inpainting
    pub input_image: Option<String>,
    /// Mask image (base64) for inpainting
    pub mask_image: Option<String>,
    /// Denoising strength for img2img
    pub strength: Option<f32>,
}

/// Job result
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct JobResult {
    /// Job ID
    pub job_id: String,
    /// Whether job succeeded
    pub success: bool,
    /// Generated image (base64) if successful
    pub image: Option<String>,
    /// Error message if failed
    pub error: Option<String>,
    /// Generation time in milliseconds
    pub generation_time_ms: u32,
    /// Actual steps performed
    pub actual_steps: u32,
}

/// WebSocket message types
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(tag = "type", content = "data")]
#[serde(rename_all = "snake_case")]
pub enum WsMessage {
    /// Worker registration
    Register {
        gpu_id: String,
        gpu_name: String,
        capabilities: Vec<String>,
    },
    /// Registration accepted
    Registered { worker_id: String },
    /// Job assignment
    JobAssign(JobAssignment),
    /// Job progress update
    JobProgress {
        job_id: String,
        step: u32,
        total_steps: u32,
    },
    /// Job completion
    JobComplete(JobResult),
    /// Heartbeat
    Ping,
    /// Heartbeat response
    Pong,
    /// Network stats update
    Stats(NetworkStats),
    /// Error message
    Error { message: String },
}
