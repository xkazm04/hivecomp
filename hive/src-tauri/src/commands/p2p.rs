//! P2P WebRTC Tauri commands for direct Developer communication.
//!
//! These commands provide the frontend with control over P2P connections,
//! allowing real-time progress updates and direct image transfer.

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};
use tracing::{error, info, warn};

use crate::state::AppState;

/// P2P connection state for frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum P2PConnectionState {
    Disconnected,
    Connecting,
    IceNegotiating,
    Connected,
    Failed,
    Closed,
}

/// P2P connection type.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum P2PConnectionType {
    Host,
    Srflx,
    Prflx,
    Relay,
    Unknown,
}

/// P2P connection status for frontend.
#[derive(Debug, Clone, Serialize)]
pub struct P2PConnectionStatus {
    pub state: P2PConnectionState,
    pub connection_type: P2PConnectionType,
    pub rtt_ms: Option<u32>,
    pub bytes_sent: u64,
    pub bytes_received: u64,
}

/// P2P progress event payload.
#[derive(Debug, Clone, Serialize)]
pub struct P2PProgressEvent {
    pub stage: String,
    pub current_step: Option<u32>,
    pub total_steps: Option<u32>,
    pub eta_seconds: Option<u32>,
    pub message: Option<String>,
}

/// P2P image chunk event payload.
#[derive(Debug, Clone, Serialize)]
pub struct P2PImageChunkEvent {
    pub index: u32,
    pub data: Vec<u8>,
    pub total_chunks: u32,
}

/// P2P image complete event payload.
#[derive(Debug, Clone, Serialize)]
pub struct P2PImageCompleteEvent {
    pub total_size: u64,
    pub total_chunks: u32,
    pub hash: String,
    pub generation_time_ms: u64,
}

/// P2P error event payload.
#[derive(Debug, Clone, Serialize)]
pub struct P2PErrorEvent {
    pub code: u16,
    pub message: String,
    pub recoverable: bool,
}

/// Get current P2P connection status for a job.
#[tauri::command]
pub async fn p2p_get_status(
    job_id: String,
    state: State<'_, AppState>,
) -> Result<P2PConnectionStatus, String> {
    let webrtc_manager = state.webrtc_manager.read().await;

    if let Some(manager) = webrtc_manager.as_ref() {
        if let Some(webrtc_state) = manager.get_state(&job_id).await {
            let connection_state = match webrtc_state {
                crate::network::WebRTCState::Disconnected => P2PConnectionState::Disconnected,
                crate::network::WebRTCState::Connecting => P2PConnectionState::Connecting,
                crate::network::WebRTCState::IceNegotiating => {
                    P2PConnectionState::IceNegotiating
                }
                crate::network::WebRTCState::Connected => P2PConnectionState::Connected,
                crate::network::WebRTCState::Failed => P2PConnectionState::Failed,
                crate::network::WebRTCState::Closed => P2PConnectionState::Closed,
            };

            return Ok(P2PConnectionStatus {
                state: connection_state,
                connection_type: P2PConnectionType::Unknown, // Would need to query stats
                rtt_ms: None,
                bytes_sent: 0,
                bytes_received: 0,
            });
        }
    }

    Ok(P2PConnectionStatus {
        state: P2PConnectionState::Disconnected,
        connection_type: P2PConnectionType::Unknown,
        rtt_ms: None,
        bytes_sent: 0,
        bytes_received: 0,
    })
}

/// Check if P2P is available for a job.
#[tauri::command]
pub async fn p2p_is_available(job_id: String, state: State<'_, AppState>) -> Result<bool, String> {
    let webrtc_manager = state.webrtc_manager.read().await;

    if let Some(manager) = webrtc_manager.as_ref() {
        return Ok(manager.is_ready(&job_id).await);
    }

    Ok(false)
}

/// Initiate P2P connection for a job (Developer-side).
///
/// This command is called by the Developer to start a P2P connection.
/// The Worker side uses the existing WebRTC infrastructure through the WebSocket.
#[tauri::command]
pub async fn p2p_connect(
    job_id: String,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    info!("P2P connect requested for job {}", job_id);

    // Emit connecting state
    emit_p2p_state(&app, &job_id, P2PConnectionState::Connecting, None);

    let webrtc_manager = state.webrtc_manager.read().await;

    if let Some(manager) = webrtc_manager.as_ref() {
        // Create connection if not exists
        match manager.create_connection(job_id.clone(), None).await {
            Ok(_connection) => {
                info!("P2P connection created for job {}", job_id);
                emit_p2p_state(
                    &app,
                    &job_id,
                    P2PConnectionState::IceNegotiating,
                    None,
                );
                return Ok(());
            }
            Err(e) => {
                error!("Failed to create P2P connection for job {}: {}", job_id, e);
                emit_p2p_state(&app, &job_id, P2PConnectionState::Failed, None);
                emit_p2p_error(
                    &app,
                    &job_id,
                    3003,
                    format!("Connection failed: {}", e),
                    false,
                );
                return Err(e.to_string());
            }
        }
    }

    Err("WebRTC manager not available".into())
}

/// Disconnect P2P connection for a job.
#[tauri::command]
pub async fn p2p_disconnect(job_id: String, state: State<'_, AppState>) -> Result<(), String> {
    info!("P2P disconnect requested for job {}", job_id);

    let webrtc_manager = state.webrtc_manager.read().await;

    if let Some(manager) = webrtc_manager.as_ref() {
        manager.close_connection(&job_id).await;
    }

    Ok(())
}

/// Send encrypted prompt to worker via P2P.
#[tauri::command]
pub async fn p2p_send_prompt(
    job_id: String,
    encrypted_prompt: Vec<u8>,
    nonce: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    info!(
        "P2P send prompt for job {}: {} bytes",
        job_id,
        encrypted_prompt.len()
    );

    let webrtc_manager = state.webrtc_manager.read().await;
    let manager = webrtc_manager
        .as_ref()
        .ok_or_else(|| "WebRTC manager not available".to_string())?;

    let connection = manager
        .get_connection(&job_id)
        .await
        .ok_or_else(|| format!("No P2P connection for job {}", job_id))?;

    if !connection.is_ready().await {
        return Err(format!("P2P connection not ready for job {}", job_id));
    }

    // Chunk the prompt using the binary protocol
    use crate::network::binary_protocol::{
        ChunkIterator, MessageEnvelope, MessageType, PromptEndPayload,
        MAX_CHUNK_SIZE, compute_hash, encode_json_message,
    };

    let prompt_hash = compute_hash(&encrypted_prompt);
    let chunks = ChunkIterator::new(&encrypted_prompt, MAX_CHUNK_SIZE);
    let total_chunks = chunks.total_chunks();

    // Send each chunk as a PROMPT_CHUNK binary message
    let send_timeout = std::time::Duration::from_secs(15);
    let send_result = tokio::time::timeout(send_timeout, async {
        let mut sequence: u32 = 0;
        for chunk in ChunkIterator::new(&encrypted_prompt, MAX_CHUNK_SIZE) {
            let envelope = MessageEnvelope::new(
                MessageType::PromptChunk,
                sequence,
                chunk.data.to_vec(),
            );
            connection
                .send_binary(&envelope.encode())
                .await
                .map_err(|e| format!("Failed to send prompt chunk {}: {}", sequence, e))?;
            sequence += 1;
        }

        // Send PROMPT_END with metadata
        let end_payload = PromptEndPayload {
            total_chunks,
            nonce,
            hash: prompt_hash,
        };
        let end_msg = encode_json_message(MessageType::PromptEnd, sequence, &end_payload)
            .map_err(|e| format!("Failed to encode prompt end: {}", e))?;
        connection
            .send_binary(&end_msg)
            .await
            .map_err(|e| format!("Failed to send prompt end: {}", e))?;

        Ok::<(), String>(())
    })
    .await;

    match send_result {
        Ok(Ok(())) => {
            info!("Prompt sent via P2P for job {} ({} chunks)", job_id, total_chunks);
            Ok(())
        }
        Ok(Err(e)) => {
            error!("P2P prompt send failed for job {}: {}", job_id, e);
            Err(e)
        }
        Err(_) => {
            error!("P2P prompt send timed out for job {} after 15s", job_id);
            Err(format!("P2P prompt send timed out for job {}", job_id))
        }
    }
}

/// Abort P2P operation for a job.
#[tauri::command]
pub async fn p2p_abort(
    job_id: String,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    warn!("P2P abort requested for job {}", job_id);

    // Close the connection
    p2p_disconnect(job_id.clone(), state).await?;

    // Emit closed state
    emit_p2p_state(&app, &job_id, P2PConnectionState::Closed, None);

    Ok(())
}

/// Get P2P feature flags/configuration.
#[tauri::command]
pub async fn p2p_get_config(_state: State<'_, AppState>) -> Result<P2PConfig, String> {
    let has_turn = std::env::var("COMQUTE_TURN_URL").is_ok();
    Ok(P2PConfig {
        enabled: true,
        prefer_p2p: true,
        fallback_to_relay: true,
        has_turn_server: has_turn,
        ice_gathering_timeout_ms: 5000,
        connection_timeout_ms: 15000,
        max_retries: 3,
    })
}

/// P2P configuration.
#[derive(Debug, Clone, Serialize)]
pub struct P2PConfig {
    /// Whether P2P is enabled
    pub enabled: bool,
    /// Whether to prefer P2P over relay
    pub prefer_p2p: bool,
    /// Whether to fallback to relay if P2P fails
    pub fallback_to_relay: bool,
    /// Whether a TURN server is configured (improves NAT traversal)
    pub has_turn_server: bool,
    /// ICE gathering timeout in milliseconds
    pub ice_gathering_timeout_ms: u32,
    /// Connection timeout in milliseconds
    pub connection_timeout_ms: u32,
    /// Maximum connection retries
    pub max_retries: u32,
}

// === Helper functions for emitting events ===

/// Emit P2P state change event.
fn emit_p2p_state(
    app: &AppHandle,
    job_id: &str,
    state: P2PConnectionState,
    connection_type: Option<P2PConnectionType>,
) {
    let event_name = format!("p2p:state:{}", job_id);
    let payload = serde_json::json!({
        "state": state,
        "connection_type": connection_type.unwrap_or(P2PConnectionType::Unknown),
    });

    if let Err(e) = app.emit(&event_name, payload) {
        warn!("Failed to emit P2P state event: {}", e);
    }
}

/// Emit P2P progress event.
pub fn emit_p2p_progress(app: &AppHandle, job_id: &str, progress: P2PProgressEvent) {
    let event_name = format!("p2p:progress:{}", job_id);

    if let Err(e) = app.emit(&event_name, progress) {
        warn!("Failed to emit P2P progress event: {}", e);
    }
}

/// Emit P2P image chunk event.
pub fn emit_p2p_image_chunk(app: &AppHandle, job_id: &str, chunk: P2PImageChunkEvent) {
    let event_name = format!("p2p:image_chunk:{}", job_id);

    if let Err(e) = app.emit(&event_name, chunk) {
        warn!("Failed to emit P2P image chunk event: {}", e);
    }
}

/// Emit P2P image complete event.
pub fn emit_p2p_image_complete(app: &AppHandle, job_id: &str, complete: P2PImageCompleteEvent) {
    let event_name = format!("p2p:image_complete:{}", job_id);

    if let Err(e) = app.emit(&event_name, complete) {
        warn!("Failed to emit P2P image complete event: {}", e);
    }
}

/// Emit P2P stats update event.
pub fn emit_p2p_stats(app: &AppHandle, job_id: &str, stats: P2PConnectionStatus) {
    let event_name = format!("p2p:stats:{}", job_id);

    if let Err(e) = app.emit(&event_name, stats) {
        warn!("Failed to emit P2P stats event: {}", e);
    }
}

/// Emit P2P error event.
pub fn emit_p2p_error(app: &AppHandle, job_id: &str, code: u16, message: String, recoverable: bool) {
    let event_name = format!("p2p:error:{}", job_id);
    let error = P2PErrorEvent {
        code,
        message,
        recoverable,
    };

    if let Err(e) = app.emit(&event_name, error) {
        warn!("Failed to emit P2P error event: {}", e);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_p2p_connection_state_serialization() {
        let state = P2PConnectionState::Connected;
        let json = serde_json::to_string(&state).unwrap();
        assert_eq!(json, "\"connected\"");
    }

    #[test]
    fn test_p2p_connection_type_serialization() {
        let conn_type = P2PConnectionType::Relay;
        let json = serde_json::to_string(&conn_type).unwrap();
        assert_eq!(json, "\"relay\"");
    }

    #[test]
    fn test_p2p_config_defaults() {
        let config = P2PConfig {
            enabled: true,
            prefer_p2p: true,
            fallback_to_relay: true,
            has_turn_server: false,
            ice_gathering_timeout_ms: 5000,
            connection_timeout_ms: 15000,
            max_retries: 3,
        };

        assert!(config.enabled);
        assert!(config.prefer_p2p);
        assert_eq!(config.max_retries, 3);
    }
}
