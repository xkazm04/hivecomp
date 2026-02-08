//! WebRTC peer connection management for direct Developer communication.
//!
//! Enables real-time progress streaming and direct result delivery to developers,
//! bypassing the coordinator for lower latency and reduced bandwidth costs.
//!
//! # Architecture
//!
//! The worker acts as the WebRTC "answerer":
//! 1. Worker receives job assignment with signaling info
//! 2. Worker signals "ready" via dispatcher WebSocket
//! 3. Developer sends SDP offer via signaling
//! 4. Worker creates answer and exchanges ICE candidates
//! 5. Data channel established for bidirectional communication
//!
//! # Security
//!
//! - All image data is encrypted with the job's shared secret before transmission
//! - Result hash is computed on unencrypted data for billing verification
//! - Connection is tied to specific job_id for session isolation

use std::sync::Arc;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use sha2::{Digest, Sha256};
use tokio::sync::{mpsc, Mutex, RwLock};
use tracing::{debug, error, info, warn};
use webrtc::api::interceptor_registry::register_default_interceptors;
use webrtc::api::media_engine::MediaEngine;
use webrtc::api::APIBuilder;
use webrtc::data_channel::RTCDataChannel;
use webrtc::ice_transport::ice_candidate::RTCIceCandidateInit;
use webrtc::ice_transport::ice_server::RTCIceServer;
use webrtc::interceptor::registry::Registry;
use webrtc::peer_connection::configuration::RTCConfiguration;
use webrtc::peer_connection::peer_connection_state::RTCPeerConnectionState;
use webrtc::peer_connection::sdp::session_description::RTCSessionDescription;
use webrtc::peer_connection::RTCPeerConnection;

use super::datachannel::{DataChannelIncoming, DataChannelOutgoing};

/// WebRTC connection state.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WebRTCState {
    /// Connection not yet established
    Disconnected,
    /// Signaling in progress (offer/answer exchange)
    Connecting,
    /// ICE gathering/checking in progress
    IceNegotiating,
    /// Data channel open and ready
    Connected,
    /// Connection failed
    Failed,
    /// Connection closed gracefully
    Closed,
}

/// Signaling messages to send back to coordinator for relay to developer.
#[derive(Debug, Clone)]
pub enum SignalingOutgoing {
    /// Worker is ready for WebRTC connection
    Ready { job_id: String },
    /// SDP answer for developer's offer
    Answer { job_id: String, sdp: String },
    /// ICE candidate for developer
    IceCandidate {
        job_id: String,
        candidate: String,
        sdp_mid: Option<String>,
        sdp_mline_index: Option<u16>,
    },
}

/// Signaling messages received from coordinator (relayed from developer).
#[derive(Debug, Clone)]
pub enum SignalingIncoming {
    /// ICE server configuration from coordinator
    IceServers { servers: Vec<IceServerConfig> },
    /// Developer is connected to signaling
    DeveloperConnected,
    /// SDP offer from developer
    Offer { job_id: String, sdp: String },
    /// ICE candidate from developer
    IceCandidate {
        job_id: String,
        candidate: String,
        sdp_mid: Option<String>,
        sdp_mline_index: Option<u16>,
    },
}

/// ICE server configuration.
#[derive(Debug, Clone)]
pub struct IceServerConfig {
    pub urls: Vec<String>,
    pub username: Option<String>,
    pub credential: Option<String>,
}

impl From<IceServerConfig> for RTCIceServer {
    fn from(config: IceServerConfig) -> Self {
        RTCIceServer {
            urls: config.urls,
            username: config.username.unwrap_or_default(),
            credential: config.credential.unwrap_or_default(),
            ..Default::default()
        }
    }
}

/// Default public STUN servers (used if coordinator doesn't provide ICE config).
///
/// Also reads TURN server configuration from environment variables:
/// - `COMQUTE_TURN_URL`: TURN server URL (e.g., "turn:turn.example.com:3478")
/// - `COMQUTE_TURN_USERNAME`: TURN username
/// - `COMQUTE_TURN_CREDENTIAL`: TURN credential
pub fn default_ice_servers() -> Vec<IceServerConfig> {
    let mut servers = vec![
        IceServerConfig {
            urls: vec!["stun:stun.l.google.com:19302".to_string()],
            username: None,
            credential: None,
        },
        IceServerConfig {
            urls: vec!["stun:stun1.l.google.com:19302".to_string()],
            username: None,
            credential: None,
        },
        IceServerConfig {
            urls: vec!["stun:stun.cloudflare.com:3478".to_string()],
            username: None,
            credential: None,
        },
    ];

    // Add TURN server from environment if configured
    if let Ok(turn_url) = std::env::var("COMQUTE_TURN_URL") {
        let username = std::env::var("COMQUTE_TURN_USERNAME").ok();
        let credential = std::env::var("COMQUTE_TURN_CREDENTIAL").ok();
        info!(
            "Adding TURN server from environment: {} (auth: {})",
            turn_url,
            username.is_some()
        );
        servers.push(IceServerConfig {
            urls: vec![turn_url],
            username,
            credential,
        });
    }

    servers
}

/// WebRTC connection manager for a single job.
pub struct WebRTCConnection {
    job_id: String,
    peer_connection: Arc<RTCPeerConnection>,
    data_channel: Arc<RwLock<Option<Arc<RTCDataChannel>>>>,
    state: Arc<RwLock<WebRTCState>>,
    signaling_tx: mpsc::Sender<SignalingOutgoing>,
    incoming_rx: Arc<Mutex<mpsc::Receiver<DataChannelIncoming>>>,
    incoming_tx: mpsc::Sender<DataChannelIncoming>,
}

impl WebRTCConnection {
    /// Create a new WebRTC connection for a job.
    ///
    /// # Arguments
    /// * `job_id` - The job ID this connection is for
    /// * `ice_servers` - ICE server configuration (STUN/TURN servers)
    /// * `signaling_tx` - Channel to send signaling messages to coordinator
    pub async fn new(
        job_id: String,
        ice_servers: Vec<IceServerConfig>,
        signaling_tx: mpsc::Sender<SignalingOutgoing>,
    ) -> Result<Self, WebRTCError> {
        info!("Creating WebRTC connection for job {}", job_id);

        // Create media engine (required even for data-only connections)
        let mut media_engine = MediaEngine::default();
        media_engine.register_default_codecs().map_err(|e| {
            WebRTCError::InitializationFailed(format!("Failed to register codecs: {}", e))
        })?;

        // Create interceptor registry
        let mut registry = Registry::new();
        registry = register_default_interceptors(registry, &mut media_engine).map_err(|e| {
            WebRTCError::InitializationFailed(format!("Failed to register interceptors: {}", e))
        })?;

        // Build API
        let api = APIBuilder::new()
            .with_media_engine(media_engine)
            .with_interceptor_registry(registry)
            .build();

        // Configure ICE servers
        let rtc_ice_servers: Vec<RTCIceServer> =
            ice_servers.into_iter().map(|s| s.into()).collect();

        let config = RTCConfiguration {
            ice_servers: rtc_ice_servers,
            ..Default::default()
        };

        // Create peer connection
        let peer_connection = Arc::new(api.new_peer_connection(config).await.map_err(|e| {
            WebRTCError::InitializationFailed(format!("Failed to create peer connection: {}", e))
        })?);

        let data_channel = Arc::new(RwLock::new(None));
        let state = Arc::new(RwLock::new(WebRTCState::Disconnected));

        // Channel for incoming data channel messages
        let (incoming_tx, incoming_rx) = mpsc::channel(100);

        let connection = Self {
            job_id,
            peer_connection,
            data_channel,
            state,
            signaling_tx,
            incoming_rx: Arc::new(Mutex::new(incoming_rx)),
            incoming_tx,
        };

        connection.setup_handlers().await;

        Ok(connection)
    }

    /// Set up event handlers for the peer connection.
    async fn setup_handlers(&self) {
        let pc = self.peer_connection.clone();
        let state = self.state.clone();
        let dc_holder = self.data_channel.clone();
        let job_id = self.job_id.clone();
        let signaling_tx = self.signaling_tx.clone();
        let incoming_tx = self.incoming_tx.clone();

        // Handle ICE candidates
        let signaling_tx_ice = signaling_tx.clone();
        let job_id_ice = job_id.clone();
        pc.on_ice_candidate(Box::new(move |candidate| {
            let tx = signaling_tx_ice.clone();
            let jid = job_id_ice.clone();
            Box::pin(async move {
                if let Some(c) = candidate {
                    match c.to_json() {
                        Ok(json) => {
                            let msg = SignalingOutgoing::IceCandidate {
                                job_id: jid,
                                candidate: json.candidate,
                                sdp_mid: json.sdp_mid,
                                sdp_mline_index: json.sdp_mline_index,
                            };
                            if let Err(e) = tx.send(msg).await {
                                warn!("Failed to send ICE candidate: {}", e);
                            }
                        }
                        Err(e) => {
                            warn!("Failed to serialize ICE candidate: {}", e);
                        }
                    }
                }
            })
        }));

        // Handle connection state changes
        let state_clone = state.clone();
        let job_id_state = job_id.clone();
        pc.on_peer_connection_state_change(Box::new(move |s| {
            let state = state_clone.clone();
            let jid = job_id_state.clone();
            Box::pin(async move {
                info!("WebRTC connection state changed for job {}: {:?}", jid, s);
                let mut state_guard = state.write().await;
                *state_guard = match s {
                    RTCPeerConnectionState::New | RTCPeerConnectionState::Connecting => {
                        WebRTCState::Connecting
                    }
                    RTCPeerConnectionState::Connected => WebRTCState::Connected,
                    RTCPeerConnectionState::Disconnected => WebRTCState::Disconnected,
                    RTCPeerConnectionState::Failed => WebRTCState::Failed,
                    RTCPeerConnectionState::Closed => WebRTCState::Closed,
                    _ => WebRTCState::Disconnected,
                };
            })
        }));

        // Handle data channel created by remote peer (developer)
        let dc_holder_clone = dc_holder.clone();
        let incoming_tx_clone = incoming_tx.clone();
        let job_id_dc = job_id.clone();
        pc.on_data_channel(Box::new(move |dc| {
            let holder = dc_holder_clone.clone();
            let tx = incoming_tx_clone.clone();
            let jid = job_id_dc.clone();
            Box::pin(async move {
                info!(
                    "Data channel '{}' opened for job {}",
                    dc.label(),
                    jid
                );

                // Store the data channel
                {
                    let mut guard = holder.write().await;
                    *guard = Some(dc.clone());
                }

                // Set up message handler
                let tx_msg = tx.clone();
                dc.on_message(Box::new(move |msg| {
                    let tx = tx_msg.clone();
                    Box::pin(async move {
                        if let Ok(text) = String::from_utf8(msg.data.to_vec()) {
                            match serde_json::from_str::<DataChannelIncoming>(&text) {
                                Ok(parsed) => {
                                    if let Err(e) = tx.send(parsed).await {
                                        warn!("Failed to forward data channel message: {}", e);
                                    }
                                }
                                Err(e) => {
                                    warn!("Failed to parse data channel message: {}", e);
                                }
                            }
                        }
                    })
                }));

                // Handle data channel close
                dc.on_close(Box::new(move || {
                    info!("Data channel closed");
                    Box::pin(async {})
                }));
            })
        }));
    }

    /// Signal that worker is ready for WebRTC connection.
    pub async fn signal_ready(&self) -> Result<(), WebRTCError> {
        info!("Signaling WebRTC ready for job {}", self.job_id);

        *self.state.write().await = WebRTCState::Connecting;

        self.signaling_tx
            .send(SignalingOutgoing::Ready {
                job_id: self.job_id.clone(),
            })
            .await
            .map_err(|e| WebRTCError::SignalingFailed(format!("Failed to send ready: {}", e)))
    }

    /// Handle SDP offer from developer.
    ///
    /// Creates an answer and sends it back via signaling.
    pub async fn handle_offer(&self, sdp: String) -> Result<(), WebRTCError> {
        info!("Handling SDP offer for job {}", self.job_id);

        // Parse and set remote description
        let offer = RTCSessionDescription::offer(sdp)
            .map_err(|e| WebRTCError::SdpError(format!("Invalid offer SDP: {}", e)))?;

        self.peer_connection
            .set_remote_description(offer)
            .await
            .map_err(|e| WebRTCError::SdpError(format!("Failed to set remote description: {}", e)))?;

        // Create answer
        let answer = self
            .peer_connection
            .create_answer(None)
            .await
            .map_err(|e| WebRTCError::SdpError(format!("Failed to create answer: {}", e)))?;

        // Set local description
        self.peer_connection
            .set_local_description(answer.clone())
            .await
            .map_err(|e| WebRTCError::SdpError(format!("Failed to set local description: {}", e)))?;

        // Send answer via signaling
        self.signaling_tx
            .send(SignalingOutgoing::Answer {
                job_id: self.job_id.clone(),
                sdp: answer.sdp,
            })
            .await
            .map_err(|e| WebRTCError::SignalingFailed(format!("Failed to send answer: {}", e)))?;

        info!("SDP answer sent for job {}", self.job_id);
        Ok(())
    }

    /// Add ICE candidate from developer.
    pub async fn add_ice_candidate(
        &self,
        candidate: String,
        sdp_mid: Option<String>,
        sdp_mline_index: Option<u16>,
    ) -> Result<(), WebRTCError> {
        debug!(
            "Adding ICE candidate for job {}: {}",
            self.job_id, candidate
        );

        let candidate_init = RTCIceCandidateInit {
            candidate,
            sdp_mid,
            sdp_mline_index,
            ..Default::default()
        };

        self.peer_connection
            .add_ice_candidate(candidate_init)
            .await
            .map_err(|e| WebRTCError::IceError(format!("Failed to add ICE candidate: {}", e)))
    }

    /// Get current connection state.
    pub async fn state(&self) -> WebRTCState {
        *self.state.read().await
    }

    /// Check if the data channel is open and ready for messages.
    pub async fn is_ready(&self) -> bool {
        let state = *self.state.read().await;
        if state != WebRTCState::Connected {
            return false;
        }

        let dc_guard = self.data_channel.read().await;
        dc_guard.is_some()
    }

    /// Wait for the data channel to become ready.
    ///
    /// # Arguments
    /// * `timeout` - Maximum time to wait
    ///
    /// # Returns
    /// `Ok(())` if ready, `Err` if timeout or connection failed
    pub async fn wait_for_ready(
        &self,
        timeout: std::time::Duration,
    ) -> Result<(), WebRTCError> {
        let start = std::time::Instant::now();
        let check_interval = std::time::Duration::from_millis(100);

        while start.elapsed() < timeout {
            if self.is_ready().await {
                return Ok(());
            }

            let state = self.state().await;
            if state == WebRTCState::Failed || state == WebRTCState::Closed {
                return Err(WebRTCError::ConnectionFailed(format!(
                    "Connection entered {:?} state",
                    state
                )));
            }

            tokio::time::sleep(check_interval).await;
        }

        Err(WebRTCError::Timeout)
    }

    /// Send a progress update to the developer.
    pub async fn send_progress(
        &self,
        percent: u8,
        step: u32,
        total_steps: u32,
        stage: &str,
    ) -> Result<(), WebRTCError> {
        let msg = DataChannelOutgoing::Progress {
            job_id: self.job_id.clone(),
            percent,
            step,
            total_steps,
            stage: stage.to_string(),
        };
        self.send_message(msg).await
    }

    /// Send a preview frame to the developer.
    ///
    /// # Arguments
    /// * `step` - Current step number
    /// * `image_data` - Raw JPEG image bytes
    /// * `width` - Image width
    /// * `height` - Image height
    pub async fn send_preview(
        &self,
        step: u32,
        image_data: &[u8],
        width: u32,
        height: u32,
    ) -> Result<(), WebRTCError> {
        let msg = DataChannelOutgoing::Preview {
            job_id: self.job_id.clone(),
            step,
            image_data: BASE64.encode(image_data),
            width,
            height,
        };
        self.send_message(msg).await
    }

    /// Send the final result to the developer.
    ///
    /// # Arguments
    /// * `success` - Whether generation succeeded
    /// * `encrypted_image` - Encrypted PNG image bytes (or None if failed)
    /// * `nonce` - Encryption nonce
    /// * `worker_pubkey` - Worker's public key for shared secret derivation
    /// * `error` - Error message if failed
    /// * `generation_time_ms` - Time taken for generation
    /// * `unencrypted_image` - Raw image bytes for hash computation (not sent)
    ///
    /// # Returns
    /// The result hash (SHA-256 of unencrypted image) for billing verification
    pub async fn send_result(
        &self,
        success: bool,
        encrypted_image: Option<&[u8]>,
        nonce: Option<&str>,
        worker_pubkey: &str,
        error: Option<&str>,
        generation_time_ms: u64,
        unencrypted_image: Option<&[u8]>,
    ) -> Result<String, WebRTCError> {
        // Compute hash of unencrypted image for billing verification
        let result_hash = if let Some(data) = unencrypted_image {
            let mut hasher = Sha256::new();
            hasher.update(data);
            format!("sha256:{:x}", hasher.finalize())
        } else {
            "sha256:none".to_string()
        };

        let msg = DataChannelOutgoing::Result {
            job_id: self.job_id.clone(),
            success,
            encrypted_image: encrypted_image.map(|d| BASE64.encode(d)),
            nonce: nonce.map(|s| s.to_string()),
            worker_pubkey: worker_pubkey.to_string(),
            error: error.map(|s| s.to_string()),
            generation_time_ms,
            result_hash: result_hash.clone(),
        };

        self.send_message(msg).await?;
        Ok(result_hash)
    }

    /// Send a message over the data channel.
    async fn send_message(&self, msg: DataChannelOutgoing) -> Result<(), WebRTCError> {
        let dc_guard = self.data_channel.read().await;
        let dc = dc_guard.as_ref().ok_or_else(|| {
            WebRTCError::NotConnected("Data channel not available".to_string())
        })?;

        let json = serde_json::to_string(&msg)
            .map_err(|e| WebRTCError::SerializationFailed(e.to_string()))?;

        dc.send_text(json)
            .await
            .map(|_| ())
            .map_err(|e| WebRTCError::SendFailed(e.to_string()))
    }

    /// Send raw binary data over the data channel.
    ///
    /// Used for binary protocol messages (prompt chunks, image chunks).
    pub async fn send_binary(&self, data: &[u8]) -> Result<(), WebRTCError> {
        let dc_guard = self.data_channel.read().await;
        let dc = dc_guard.as_ref().ok_or_else(|| {
            WebRTCError::NotConnected("Data channel not available".to_string())
        })?;

        dc.send(&bytes::Bytes::copy_from_slice(data))
            .await
            .map(|_| ())
            .map_err(|e| WebRTCError::SendFailed(e.to_string()))
    }

    /// Receive the next incoming message from the data channel.
    ///
    /// Returns `None` if the channel is closed.
    pub async fn receive_message(&self) -> Option<DataChannelIncoming> {
        let mut rx = self.incoming_rx.lock().await;
        rx.recv().await
    }

    /// Try to receive an incoming message without blocking.
    pub async fn try_receive_message(&self) -> Option<DataChannelIncoming> {
        let mut rx = self.incoming_rx.lock().await;
        rx.try_recv().ok()
    }

    /// Close the WebRTC connection.
    pub async fn close(&self) {
        info!("Closing WebRTC connection for job {}", self.job_id);

        if let Err(e) = self.peer_connection.close().await {
            warn!("Error closing peer connection: {}", e);
        }

        *self.state.write().await = WebRTCState::Closed;
    }

    /// Get the job ID this connection is for.
    pub fn job_id(&self) -> &str {
        &self.job_id
    }
}

/// WebRTC-related errors.
#[derive(Debug, thiserror::Error)]
pub enum WebRTCError {
    #[error("WebRTC initialization failed: {0}")]
    InitializationFailed(String),

    #[error("Signaling failed: {0}")]
    SignalingFailed(String),

    #[error("SDP error: {0}")]
    SdpError(String),

    #[error("ICE error: {0}")]
    IceError(String),

    #[error("Connection failed: {0}")]
    ConnectionFailed(String),

    #[error("Not connected: {0}")]
    NotConnected(String),

    #[error("Send failed: {0}")]
    SendFailed(String),

    #[error("Serialization failed: {0}")]
    SerializationFailed(String),

    #[error("Connection timeout")]
    Timeout,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_default_ice_servers() {
        let servers = default_ice_servers();
        assert!(!servers.is_empty());

        // Should include Google STUN server
        let has_google = servers.iter().any(|s| {
            s.urls.iter().any(|u| u.contains("google"))
        });
        assert!(has_google);
    }

    #[test]
    fn test_ice_server_config_conversion() {
        let config = IceServerConfig {
            urls: vec!["stun:stun.example.com:3478".to_string()],
            username: Some("user".to_string()),
            credential: Some("pass".to_string()),
        };

        let rtc_server: RTCIceServer = config.into();
        assert_eq!(rtc_server.urls.len(), 1);
        assert_eq!(rtc_server.username, "user");
        assert_eq!(rtc_server.credential, "pass");
    }

    #[test]
    fn test_webrtc_state_values() {
        assert_ne!(WebRTCState::Disconnected, WebRTCState::Connected);
        assert_ne!(WebRTCState::Failed, WebRTCState::Closed);
    }
}
