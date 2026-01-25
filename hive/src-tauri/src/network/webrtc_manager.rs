//! WebRTC connection manager for integrating with the coordinator WebSocket.
//!
//! This module bridges the WebRTC connection with the existing coordinator communication,
//! routing signaling messages through the WebSocket and managing per-job connections.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use tokio::sync::{mpsc, RwLock};
use tracing::{debug, info, warn};

use super::messages::{IceServerInfo, OutgoingMessage};
use super::webrtc::{
    default_ice_servers, IceServerConfig, SignalingOutgoing, WebRTCConnection, WebRTCError,
    WebRTCState,
};

/// Default timeout for WebRTC connection establishment (30 seconds).
const WEBRTC_CONNECTION_TIMEOUT_SECS: u64 = 30;

/// Manages WebRTC connections for multiple jobs.
///
/// Integrates with the existing coordinator WebSocket for signaling relay.
pub struct WebRTCManager {
    /// Active connections by job_id
    connections: Arc<RwLock<HashMap<String, Arc<WebRTCConnection>>>>,
    /// Sender for outgoing WebSocket messages (signaling relay)
    ws_outgoing_tx: mpsc::Sender<OutgoingMessage>,
    /// ICE servers from coordinator (cached for reuse)
    ice_servers: Arc<RwLock<Vec<IceServerConfig>>>,
}

impl WebRTCManager {
    /// Create a new WebRTC manager.
    ///
    /// # Arguments
    /// * `ws_outgoing_tx` - Sender for outgoing WebSocket messages
    pub fn new(ws_outgoing_tx: mpsc::Sender<OutgoingMessage>) -> Self {
        Self {
            connections: Arc::new(RwLock::new(HashMap::new())),
            ws_outgoing_tx,
            ice_servers: Arc::new(RwLock::new(default_ice_servers())),
        }
    }

    /// Update ICE servers from coordinator configuration.
    pub async fn set_ice_servers(&self, servers: Vec<IceServerInfo>) {
        let configs: Vec<IceServerConfig> = servers
            .into_iter()
            .map(|s| IceServerConfig {
                urls: s.urls,
                username: s.username,
                credential: s.credential,
            })
            .collect();

        info!("Updated ICE servers: {} server(s) configured", configs.len());
        *self.ice_servers.write().await = configs;
    }

    /// Create a new WebRTC connection for a job.
    ///
    /// This creates the connection and signals readiness to the coordinator,
    /// but doesn't wait for the connection to be established.
    ///
    /// # Arguments
    /// * `job_id` - The job ID this connection is for
    /// * `ice_servers` - Optional ICE servers override (uses cached if None)
    pub async fn create_connection(
        &self,
        job_id: String,
        ice_servers: Option<Vec<IceServerInfo>>,
    ) -> Result<Arc<WebRTCConnection>, WebRTCError> {
        info!("Creating WebRTC connection for job {}", job_id);

        // Use provided ICE servers or fall back to cached
        let servers = if let Some(servers) = ice_servers {
            servers
                .into_iter()
                .map(|s| IceServerConfig {
                    urls: s.urls,
                    username: s.username,
                    credential: s.credential,
                })
                .collect()
        } else {
            self.ice_servers.read().await.clone()
        };

        // Create signaling channel that forwards to WebSocket
        let (signaling_tx, mut signaling_rx) = mpsc::channel::<SignalingOutgoing>(100);

        // Create the connection
        let connection = Arc::new(
            WebRTCConnection::new(job_id.clone(), servers, signaling_tx).await?,
        );

        // Store the connection
        {
            let mut connections = self.connections.write().await;
            connections.insert(job_id.clone(), connection.clone());
        }

        // Spawn task to forward signaling messages to WebSocket
        let ws_tx = self.ws_outgoing_tx.clone();
        let job_id_clone = job_id.clone();
        tokio::spawn(async move {
            while let Some(msg) = signaling_rx.recv().await {
                let ws_msg = match msg {
                    SignalingOutgoing::Ready { job_id } => OutgoingMessage::WebRtcReady { job_id },
                    SignalingOutgoing::Answer { job_id, sdp } => {
                        OutgoingMessage::WebRtcAnswer { job_id, sdp }
                    }
                    SignalingOutgoing::IceCandidate {
                        job_id,
                        candidate,
                        sdp_mid,
                        sdp_mline_index,
                    } => OutgoingMessage::WebRtcIceCandidate {
                        job_id,
                        candidate,
                        sdp_mid,
                        sdp_mline_index,
                    },
                };

                if let Err(e) = ws_tx.send(ws_msg).await {
                    warn!(
                        "Failed to send signaling message for job {}: {}",
                        job_id_clone, e
                    );
                    break;
                }
            }
            debug!("Signaling forwarder for job {} stopped", job_id_clone);
        });

        // Signal ready to coordinator
        connection.signal_ready().await?;

        Ok(connection)
    }

    /// Get an existing connection by job ID.
    pub async fn get_connection(&self, job_id: &str) -> Option<Arc<WebRTCConnection>> {
        self.connections.read().await.get(job_id).cloned()
    }

    /// Handle incoming WebRTC offer from developer (via coordinator).
    pub async fn handle_offer(&self, job_id: &str, sdp: String) -> Result<(), WebRTCError> {
        let connection = self
            .get_connection(job_id)
            .await
            .ok_or_else(|| WebRTCError::NotConnected(format!("No connection for job {}", job_id)))?;

        connection.handle_offer(sdp).await
    }

    /// Handle incoming ICE candidate from developer (via coordinator).
    pub async fn handle_ice_candidate(
        &self,
        job_id: &str,
        candidate: String,
        sdp_mid: Option<String>,
        sdp_mline_index: Option<u16>,
    ) -> Result<(), WebRTCError> {
        let connection = self
            .get_connection(job_id)
            .await
            .ok_or_else(|| WebRTCError::NotConnected(format!("No connection for job {}", job_id)))?;

        connection
            .add_ice_candidate(candidate, sdp_mid, sdp_mline_index)
            .await
    }

    /// Wait for a connection to be ready for sending data.
    ///
    /// # Arguments
    /// * `job_id` - The job ID
    /// * `timeout` - Optional timeout (defaults to 30 seconds)
    pub async fn wait_for_ready(
        &self,
        job_id: &str,
        timeout: Option<Duration>,
    ) -> Result<Arc<WebRTCConnection>, WebRTCError> {
        let connection = self
            .get_connection(job_id)
            .await
            .ok_or_else(|| WebRTCError::NotConnected(format!("No connection for job {}", job_id)))?;

        let timeout = timeout.unwrap_or(Duration::from_secs(WEBRTC_CONNECTION_TIMEOUT_SECS));
        connection.wait_for_ready(timeout).await?;

        Ok(connection)
    }

    /// Close and remove a connection.
    pub async fn close_connection(&self, job_id: &str) {
        if let Some(connection) = self.connections.write().await.remove(job_id) {
            connection.close().await;
            info!("Closed WebRTC connection for job {}", job_id);
        }
    }

    /// Get the number of active connections.
    pub async fn connection_count(&self) -> usize {
        self.connections.read().await.len()
    }

    /// Get connection state for a job.
    pub async fn get_state(&self, job_id: &str) -> Option<WebRTCState> {
        if let Some(connection) = self.get_connection(job_id).await {
            Some(connection.state().await)
        } else {
            None
        }
    }

    /// Check if a connection is ready for a job.
    pub async fn is_ready(&self, job_id: &str) -> bool {
        if let Some(connection) = self.get_connection(job_id).await {
            connection.is_ready().await
        } else {
            false
        }
    }

    /// Close all connections.
    pub async fn close_all(&self) {
        let mut connections = self.connections.write().await;
        for (job_id, connection) in connections.drain() {
            connection.close().await;
            info!("Closed WebRTC connection for job {}", job_id);
        }
    }
}

/// Helper to create WebRTC connection for a job if enabled.
///
/// Returns None if WebRTC is not enabled for the job.
pub async fn maybe_create_webrtc(
    manager: Option<&WebRTCManager>,
    job_id: &str,
    webrtc_enabled: bool,
    ice_servers: Option<Vec<IceServerInfo>>,
) -> Option<Arc<WebRTCConnection>> {
    if !webrtc_enabled {
        return None;
    }

    let manager = manager?;

    match manager.create_connection(job_id.to_string(), ice_servers).await {
        Ok(connection) => {
            info!("WebRTC connection created for job {}", job_id);
            Some(connection)
        }
        Err(e) => {
            warn!(
                "Failed to create WebRTC connection for job {}: {}. Falling back to coordinator delivery.",
                job_id, e
            );
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_ice_server_conversion() {
        let (tx, _rx) = mpsc::channel(10);
        let manager = WebRTCManager::new(tx);

        let servers = vec![
            IceServerInfo {
                urls: vec!["stun:stun.example.com:3478".to_string()],
                username: None,
                credential: None,
            },
            IceServerInfo {
                urls: vec!["turn:turn.example.com:3478".to_string()],
                username: Some("user".to_string()),
                credential: Some("pass".to_string()),
            },
        ];

        manager.set_ice_servers(servers).await;

        let stored = manager.ice_servers.read().await;
        assert_eq!(stored.len(), 2);
        assert_eq!(stored[0].urls[0], "stun:stun.example.com:3478");
        assert_eq!(stored[1].username, Some("user".to_string()));
    }

    #[tokio::test]
    async fn test_connection_not_found() {
        let (tx, _rx) = mpsc::channel(10);
        let manager = WebRTCManager::new(tx);

        let result = manager.get_connection("nonexistent").await;
        assert!(result.is_none());

        let state = manager.get_state("nonexistent").await;
        assert!(state.is_none());

        assert!(!manager.is_ready("nonexistent").await);
    }

    #[tokio::test]
    async fn test_maybe_create_disabled() {
        let (tx, _rx) = mpsc::channel(10);
        let manager = WebRTCManager::new(tx);

        // Should return None when disabled
        let result = maybe_create_webrtc(Some(&manager), "job1", false, None).await;
        assert!(result.is_none());

        // Should return None when manager is None
        let result = maybe_create_webrtc(None, "job1", true, None).await;
        assert!(result.is_none());
    }
}
