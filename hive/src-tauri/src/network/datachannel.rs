//! WebRTC Data Channel message types for direct Worker <-> Developer communication.
//!
//! These messages are sent over the WebRTC data channel after P2P connection
//! is established, bypassing the coordinator for real-time updates and results.

use serde::{Deserialize, Serialize};

/// Messages sent from Worker to Developer over the data channel.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum DataChannelOutgoing {
    /// Real-time progress update during image generation.
    Progress {
        job_id: String,
        /// Progress percentage (0-100)
        percent: u8,
        /// Current step number
        step: u32,
        /// Total number of steps
        total_steps: u32,
        /// Current stage: "loading", "generating", "encoding"
        stage: String,
    },

    /// Preview frame during generation (low-res intermediate result).
    Preview {
        job_id: String,
        /// Current step number
        step: u32,
        /// Base64-encoded JPEG image data
        image_data: String,
        /// Preview image width
        width: u32,
        /// Preview image height
        height: u32,
    },

    /// Final result delivery.
    Result {
        job_id: String,
        /// Whether generation succeeded
        success: bool,
        /// Base64-encoded PNG image data (encrypted with shared secret)
        #[serde(skip_serializing_if = "Option::is_none")]
        encrypted_image: Option<String>,
        /// Nonce used for encryption
        #[serde(skip_serializing_if = "Option::is_none")]
        nonce: Option<String>,
        /// Worker's public key for shared secret derivation
        worker_pubkey: String,
        /// Error message if success is false
        #[serde(skip_serializing_if = "Option::is_none")]
        error: Option<String>,
        /// Time taken for generation in milliseconds
        generation_time_ms: u64,
        /// SHA-256 hash of the unencrypted image for billing verification
        result_hash: String,
    },

    /// Worker acknowledges data channel is ready.
    Ready { job_id: String },
}

/// Messages sent from Developer to Worker over the data channel.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum DataChannelIncoming {
    /// Developer requests job cancellation.
    Cancel {
        job_id: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        reason: Option<String>,
    },

    /// Developer acknowledges receipt of result with hash verification.
    Ack {
        job_id: String,
        /// Hash of the received image (should match result_hash from Result message)
        result_hash: String,
    },

    /// Developer requests a preview frame at current step.
    RequestPreview { job_id: String },
}

/// Unified data channel message for serialization.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum DataChannelMessage {
    Outgoing(DataChannelOutgoing),
    Incoming(DataChannelIncoming),
}

impl From<DataChannelOutgoing> for DataChannelMessage {
    fn from(msg: DataChannelOutgoing) -> Self {
        DataChannelMessage::Outgoing(msg)
    }
}

impl From<DataChannelIncoming> for DataChannelMessage {
    fn from(msg: DataChannelIncoming) -> Self {
        DataChannelMessage::Incoming(msg)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_progress_message_serialization() {
        let msg = DataChannelOutgoing::Progress {
            job_id: "test-job-123".to_string(),
            percent: 50,
            step: 10,
            total_steps: 20,
            stage: "generating".to_string(),
        };

        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"progress\""));
        assert!(json.contains("\"percent\":50"));

        let parsed: DataChannelOutgoing = serde_json::from_str(&json).unwrap();
        match parsed {
            DataChannelOutgoing::Progress { percent, .. } => {
                assert_eq!(percent, 50);
            }
            _ => panic!("Expected Progress message"),
        }
    }

    #[test]
    fn test_result_message_serialization() {
        let msg = DataChannelOutgoing::Result {
            job_id: "test-job-123".to_string(),
            success: true,
            encrypted_image: Some("base64data...".to_string()),
            nonce: Some("nonce123".to_string()),
            worker_pubkey: "pubkey123".to_string(),
            error: None,
            generation_time_ms: 5000,
            result_hash: "sha256:abc123".to_string(),
        };

        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"result\""));
        assert!(json.contains("\"success\":true"));
        assert!(!json.contains("\"error\"")); // None fields should be skipped

        let parsed: DataChannelOutgoing = serde_json::from_str(&json).unwrap();
        match parsed {
            DataChannelOutgoing::Result { success, .. } => {
                assert!(success);
            }
            _ => panic!("Expected Result message"),
        }
    }

    #[test]
    fn test_cancel_message_serialization() {
        let msg = DataChannelIncoming::Cancel {
            job_id: "test-job-123".to_string(),
            reason: Some("User requested".to_string()),
        };

        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"cancel\""));
        assert!(json.contains("\"reason\":\"User requested\""));
    }

    #[test]
    fn test_ack_message_serialization() {
        let msg = DataChannelIncoming::Ack {
            job_id: "test-job-123".to_string(),
            result_hash: "sha256:abc123".to_string(),
        };

        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"ack\""));
        assert!(json.contains("\"result_hash\":\"sha256:abc123\""));
    }
}
