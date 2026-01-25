use futures_util::{SinkExt, StreamExt};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::sync::{mpsc, RwLock};
use tokio_tungstenite::{connect_async, tungstenite::protocol::Message};
use tracing::{error, info, warn};

use super::messages::{IncomingMessage, OutgoingMessage};
use super::recovery::{
    ConnectionQuality, ConnectionQualityChangedEvent, RecoveryState, ReconnectionConfig,
    CONNECTION_QUALITY_CHANGED_EVENT,
};
use crate::events::{event_names, WorkerAvailabilityMismatchPayload};

/// Heartbeat state shared with WebSocket for accurate reporting
#[derive(Debug, Clone)]
pub struct HeartbeatState {
    /// Whether worker is available to accept jobs
    pub is_available: bool,
    /// Current GPU load percentage (0.0 - 100.0)
    pub current_load: f32,
    /// List of supported/installed model IDs
    pub supported_models: Vec<String>,
    /// Reason for unavailability (if not available)
    pub unavailable_reason: Option<String>,
}

impl Default for HeartbeatState {
    fn default() -> Self {
        Self {
            is_available: false, // Default to unavailable until state is set
            current_load: 0.0,
            supported_models: Vec::new(),
            unavailable_reason: Some("Worker state not initialized".to_string()),
        }
    }
}

impl HeartbeatState {
    /// Create a new heartbeat state
    pub fn new(is_available: bool, current_load: f32, supported_models: Vec<String>) -> Self {
        Self {
            is_available,
            current_load,
            supported_models,
            unavailable_reason: None,
        }
    }

    /// Create an unavailable state with a reason
    pub fn unavailable(reason: &str) -> Self {
        Self {
            is_available: false,
            current_load: 0.0,
            supported_models: Vec::new(),
            unavailable_reason: Some(reason.to_string()),
        }
    }

    /// Validate that the heartbeat state is consistent
    pub fn validate(&self) -> Result<(), String> {
        // If available, must have at least one supported model
        if self.is_available && self.supported_models.is_empty() {
            return Err("Worker marked as available but has no supported models".to_string());
        }

        // Load should be within valid range
        if self.current_load < 0.0 || self.current_load > 100.0 {
            return Err(format!(
                "Invalid load value: {} (must be 0.0-100.0)",
                self.current_load
            ));
        }

        Ok(())
    }
}

/// WebSocket connection status events
#[derive(Debug, Clone)]
pub enum ConnectionEvent {
    /// Connected successfully
    Connected,
    /// Disconnected (with reason)
    Disconnected(String),
    /// Reconnecting (attempt number, delay in ms)
    Reconnecting(u32, u64),
    /// Connection failed permanently
    Failed(String),
}

pub struct WebSocketClient {
    coordinator_url: String,
    auth_token: String,
    recovery_state: Arc<RecoveryState>,
    /// Shared heartbeat state for accurate reporting to coordinator
    heartbeat_state: Arc<RwLock<HeartbeatState>>,
    /// Optional app handle for emitting frontend events
    app_handle: Arc<RwLock<Option<AppHandle>>>,
    /// Counter for availability mismatch occurrences in this session
    mismatch_count: Arc<AtomicU32>,
}

impl WebSocketClient {
    pub fn new(coordinator_url: String, auth_token: String) -> Self {
        let recovery_config = ReconnectionConfig {
            initial_delay_ms: 1000,      // 1 second
            max_delay_ms: 60000,         // 60 seconds max
            backoff_multiplier: 2.0,     // Double each time
            max_attempts: 0,             // Unlimited attempts
            jitter_factor: 0.2,          // 20% jitter
        };

        Self {
            coordinator_url,
            auth_token,
            recovery_state: Arc::new(RecoveryState::new(recovery_config, 300)),
            heartbeat_state: Arc::new(RwLock::new(HeartbeatState::default())),
            app_handle: Arc::new(RwLock::new(None)),
            mismatch_count: Arc::new(AtomicU32::new(0)),
        }
    }

    pub fn with_recovery_state(
        coordinator_url: String,
        auth_token: String,
        recovery_state: Arc<RecoveryState>,
    ) -> Self {
        Self {
            coordinator_url,
            auth_token,
            recovery_state,
            heartbeat_state: Arc::new(RwLock::new(HeartbeatState::default())),
            app_handle: Arc::new(RwLock::new(None)),
            mismatch_count: Arc::new(AtomicU32::new(0)),
        }
    }

    /// Create with both recovery state and heartbeat state
    pub fn with_states(
        coordinator_url: String,
        auth_token: String,
        recovery_state: Arc<RecoveryState>,
        heartbeat_state: Arc<RwLock<HeartbeatState>>,
    ) -> Self {
        Self {
            coordinator_url,
            auth_token,
            recovery_state,
            heartbeat_state,
            app_handle: Arc::new(RwLock::new(None)),
            mismatch_count: Arc::new(AtomicU32::new(0)),
        }
    }

    /// Set the app handle for emitting frontend events
    pub async fn set_app_handle(&self, app_handle: AppHandle) {
        *self.app_handle.write().await = Some(app_handle);
    }

    /// Get the app handle for external use
    pub fn get_app_handle(&self) -> Arc<RwLock<Option<AppHandle>>> {
        self.app_handle.clone()
    }

    /// Get the recovery state for external access
    pub fn get_recovery_state(&self) -> Arc<RecoveryState> {
        self.recovery_state.clone()
    }

    /// Get the heartbeat state for external access
    pub fn get_heartbeat_state(&self) -> Arc<RwLock<HeartbeatState>> {
        self.heartbeat_state.clone()
    }

    /// Connect and run the WebSocket loop with automatic reconnection
    pub async fn run(
        &self,
        outgoing_rx: mpsc::Receiver<OutgoingMessage>,
        incoming_tx: mpsc::Sender<IncomingMessage>,
        shutdown_rx: mpsc::Receiver<()>,
    ) {
        self.run_with_events(outgoing_rx, incoming_tx, shutdown_rx, None).await
    }

    /// Connect and run the WebSocket loop with automatic reconnection and event notifications
    pub async fn run_with_events(
        &self,
        mut outgoing_rx: mpsc::Receiver<OutgoingMessage>,
        incoming_tx: mpsc::Sender<IncomingMessage>,
        mut shutdown_rx: mpsc::Receiver<()>,
        event_tx: Option<mpsc::Sender<ConnectionEvent>>,
    ) {
        loop {
            tokio::select! {
                _ = shutdown_rx.recv() => {
                    info!("WebSocket shutdown requested");
                    if let Some(ref tx) = event_tx {
                        let _ = tx.send(ConnectionEvent::Disconnected("Shutdown requested".to_string())).await;
                    }
                    break;
                }
                result = self.connect_and_run(&mut outgoing_rx, &incoming_tx, &event_tx) => {
                    let disconnect_reason = match &result {
                        Ok(_) => "Connection closed normally".to_string(),
                        Err(e) => format!("WebSocket error: {:?}", e),
                    };

                    match result {
                        Ok(_) => {
                            info!("WebSocket connection closed normally");
                        }
                        Err(e) => {
                            error!("WebSocket error: {:?}", e);
                        }
                    }

                    // Record the disconnection
                    self.recovery_state.record_disconnect(disconnect_reason.clone()).await;

                    // Notify about disconnection
                    if let Some(ref tx) = event_tx {
                        let _ = tx.send(ConnectionEvent::Disconnected(disconnect_reason)).await;
                    }

                    // Check if we should attempt reconnection
                    if !self.recovery_state.should_reconnect().await {
                        error!("Reconnection disabled, stopping WebSocket client");
                        if let Some(ref tx) = event_tx {
                            let _ = tx.send(ConnectionEvent::Failed("Max reconnection attempts exceeded".to_string())).await;
                        }
                        break;
                    }

                    // Calculate reconnection delay with exponential backoff
                    let delay = self.recovery_state.get_next_delay().await;
                    let attempt_count = self.recovery_state.reconnection.read().await.attempt_count;

                    info!(
                        "Reconnecting in {:?} (attempt {})",
                        delay,
                        attempt_count
                    );

                    // Notify about reconnection attempt
                    if let Some(ref tx) = event_tx {
                        let _ = tx.send(ConnectionEvent::Reconnecting(
                            attempt_count,
                            delay.as_millis() as u64,
                        )).await;
                    }

                    // Wait before reconnecting
                    tokio::time::sleep(delay).await;
                }
            }
        }
    }

    async fn connect_and_run(
        &self,
        outgoing_rx: &mut mpsc::Receiver<OutgoingMessage>,
        incoming_tx: &mpsc::Sender<IncomingMessage>,
        event_tx: &Option<mpsc::Sender<ConnectionEvent>>,
    ) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        // Build WebSocket URL with token
        let ws_url = if self.coordinator_url.starts_with("http://") {
            format!(
                "ws://{}/v1/ws?token={}",
                &self.coordinator_url[7..],
                self.auth_token
            )
        } else if self.coordinator_url.starts_with("https://") {
            format!(
                "wss://{}/v1/ws?token={}",
                &self.coordinator_url[8..],
                self.auth_token
            )
        } else {
            format!("{}/v1/ws?token={}", self.coordinator_url, self.auth_token)
        };

        info!("Connecting to WebSocket: {}", self.coordinator_url);

        let (ws_stream, _) = connect_async(&ws_url).await?;
        let (mut write, mut read) = ws_stream.split();

        info!("WebSocket connected");

        // Reset recovery state on successful connection
        self.recovery_state.reset_on_connect().await;

        // Notify about successful connection
        if let Some(ref tx) = event_tx {
            let _ = tx.send(ConnectionEvent::Connected).await;
        }

        // Heartbeat interval - send heartbeat every 15 seconds for faster failure detection
        let mut heartbeat_interval = tokio::time::interval(Duration::from_secs(15));
        let mut last_pong = Instant::now();
        // Reduced from 90s to 45s (3 missed heartbeats at 15s interval) for faster failure detection
        let pong_timeout = Duration::from_secs(45);

        // Track connection quality based on pong latency
        let mut last_connection_quality = ConnectionQuality::Good;

        // Buffered result flush interval
        let mut flush_interval = tokio::time::interval(Duration::from_secs(5));

        loop {
            tokio::select! {
                // Incoming messages from server
                msg = read.next() => {
                    match msg {
                        Some(Ok(Message::Text(text))) => {
                            // Record successful communication
                            self.recovery_state.health_tracker.write().await.record_success(0);

                            match serde_json::from_str::<IncomingMessage>(&text) {
                                Ok(incoming) => {
                                    if incoming_tx.send(incoming).await.is_err() {
                                        warn!("Message channel closed");
                                        break;
                                    }
                                }
                                Err(e) => {
                                    warn!("Failed to parse message: {:?}, raw: {}", e, text);
                                }
                            }
                        }
                        Some(Ok(Message::Close(frame))) => {
                            let reason = frame
                                .map(|f| format!("code: {}, reason: {}", f.code, f.reason))
                                .unwrap_or_else(|| "No close frame".to_string());
                            info!("Server closed connection: {}", reason);
                            break;
                        }
                        Some(Ok(Message::Ping(data))) => {
                            // Respond with pong
                            if let Err(e) = write.send(Message::Pong(data)).await {
                                error!("Failed to send pong: {:?}", e);
                                self.recovery_state.health_tracker.write().await.record_failure();
                                break;
                            }
                        }
                        Some(Ok(Message::Pong(_))) => {
                            // Server responded to our ping, update pong time and track latency
                            last_pong = Instant::now();
                            self.recovery_state.health_tracker.write().await.record_pong_received();

                            // Check if connection quality has changed
                            let health_tracker = self.recovery_state.health_tracker.read().await;
                            let current_quality = health_tracker.get_connection_quality();
                            drop(health_tracker);

                            if current_quality != last_connection_quality {
                                // Emit connection quality change event to frontend
                                if let Some(ref app) = *self.app_handle.read().await {
                                    let health_tracker = self.recovery_state.health_tracker.read().await;
                                    let avg_latency = health_tracker.pong_latency_moving_average().unwrap_or(0);
                                    let consecutive_failures = health_tracker.consecutive_failures();
                                    drop(health_tracker);

                                    let event = ConnectionQualityChangedEvent {
                                        previous_quality: last_connection_quality,
                                        new_quality: current_quality,
                                        avg_latency_ms: avg_latency,
                                        consecutive_failures,
                                        timestamp: SystemTime::now()
                                            .duration_since(UNIX_EPOCH)
                                            .unwrap_or_default()
                                            .as_secs() as i64,
                                        description: current_quality.description().to_string(),
                                    };

                                    if let Err(e) = app.emit(CONNECTION_QUALITY_CHANGED_EVENT, &event) {
                                        error!("Failed to emit connection quality change event: {}", e);
                                    } else {
                                        info!(
                                            "Connection quality changed: {:?} -> {:?} (avg latency: {}ms)",
                                            last_connection_quality, current_quality, avg_latency
                                        );
                                    }
                                }

                                last_connection_quality = current_quality;
                            }
                        }
                        Some(Err(e)) => {
                            error!("WebSocket receive error: {:?}", e);
                            self.recovery_state.health_tracker.write().await.record_failure();
                            break;
                        }
                        None => {
                            info!("WebSocket stream ended");
                            break;
                        }
                        _ => {} // Ignore other message types
                    }
                }

                // Outgoing messages to send
                outgoing = outgoing_rx.recv() => {
                    if let Some(msg) = outgoing {
                        let text = serde_json::to_string(&msg)?;
                        if let Err(e) = write.send(Message::Text(text)).await {
                            error!("Failed to send message: {:?}", e);
                            self.recovery_state.health_tracker.write().await.record_failure();
                            break;
                        }
                    }
                }

                // Heartbeat with timeout check
                _ = heartbeat_interval.tick() => {
                    // Check if we've missed too many pongs
                    if last_pong.elapsed() > pong_timeout {
                        warn!("Connection appears stale (no pong for {:?}), reconnecting", last_pong.elapsed());
                        break;
                    }

                    // Read heartbeat state from shared state
                    let state = self.heartbeat_state.read().await;

                    // Validate heartbeat state before sending
                    if let Err(e) = state.validate() {
                        warn!("Heartbeat state validation failed: {}. Reporting as unavailable.", e);

                        // Increment mismatch counter and emit UI event
                        let count = self.mismatch_count.fetch_add(1, Ordering::SeqCst) + 1;

                        // Emit frontend event to alert user about the mismatch
                        if let Some(ref app) = *self.app_handle.read().await {
                            let timestamp = SystemTime::now()
                                .duration_since(UNIX_EPOCH)
                                .unwrap_or_default()
                                .as_secs();

                            let ui_status = if state.is_available {
                                "available".to_string()
                            } else {
                                state.unavailable_reason.clone().unwrap_or_else(|| "unavailable".to_string())
                            };

                            let payload = WorkerAvailabilityMismatchPayload {
                                reason: e.clone(),
                                ui_status,
                                reported_status: "unavailable (validation failed)".to_string(),
                                timestamp,
                                occurrence_count: count,
                            };

                            if let Err(emit_err) = app.emit(event_names::WORKER_AVAILABILITY_MISMATCH, &payload) {
                                error!("Failed to emit worker availability mismatch event: {}", emit_err);
                            }
                        }

                        // Send as unavailable if validation fails
                        let heartbeat = OutgoingMessage::Heartbeat {
                            is_available: false,
                            current_load: 0.0,
                            supported_models: Vec::new(),
                        };
                        let text = serde_json::to_string(&heartbeat)?;
                        if let Err(e) = write.send(Message::Text(text)).await {
                            error!("Failed to send heartbeat: {:?}", e);
                            self.recovery_state.health_tracker.write().await.record_failure();
                            break;
                        }
                    } else {
                        // Send actual heartbeat state
                        let heartbeat = OutgoingMessage::Heartbeat {
                            is_available: state.is_available,
                            current_load: state.current_load,
                            supported_models: state.supported_models.clone(),
                        };

                        // Log heartbeat state for debugging
                        if !state.is_available {
                            if let Some(ref reason) = state.unavailable_reason {
                                info!("Sending heartbeat: unavailable ({})", reason);
                            }
                        }

                        let text = serde_json::to_string(&heartbeat)?;
                        if let Err(e) = write.send(Message::Text(text)).await {
                            error!("Failed to send heartbeat: {:?}", e);
                            self.recovery_state.health_tracker.write().await.record_failure();
                            break;
                        }
                    }

                    // Record ping sent time for latency tracking
                    self.recovery_state.health_tracker.write().await.record_ping_sent();

                    // Also send a ping to check connection health
                    if let Err(e) = write.send(Message::Ping(vec![])).await {
                        error!("Failed to send ping: {:?}", e);
                        self.recovery_state.health_tracker.write().await.record_failure();
                        break;
                    }
                }

                // Check buffered results and connection quality periodically
                _ = flush_interval.tick() => {
                    // This is handled by the client layer, but we check health here
                    let health = self.recovery_state.health_tracker.read().await;
                    let current_quality = health.get_connection_quality();
                    let consecutive_failures = health.consecutive_failures();
                    let avg_latency = health.pong_latency_moving_average().unwrap_or(0);
                    drop(health);

                    if !self.recovery_state.health_tracker.read().await.is_healthy() {
                        warn!(
                            "Connection health degraded: {} consecutive failures",
                            consecutive_failures
                        );
                    }

                    // Check if quality degraded due to failures (quality changes mid-interval)
                    if current_quality != last_connection_quality {
                        if let Some(ref app) = *self.app_handle.read().await {
                            let event = ConnectionQualityChangedEvent {
                                previous_quality: last_connection_quality,
                                new_quality: current_quality,
                                avg_latency_ms: avg_latency,
                                consecutive_failures,
                                timestamp: SystemTime::now()
                                    .duration_since(UNIX_EPOCH)
                                    .unwrap_or_default()
                                    .as_secs() as i64,
                                description: current_quality.description().to_string(),
                            };

                            if let Err(e) = app.emit(CONNECTION_QUALITY_CHANGED_EVENT, &event) {
                                error!("Failed to emit connection quality change event: {}", e);
                            } else {
                                warn!(
                                    "Connection quality degraded: {:?} -> {:?} (consecutive failures: {})",
                                    last_connection_quality, current_quality, consecutive_failures
                                );
                            }
                        }
                        last_connection_quality = current_quality;
                    }
                }
            }
        }

        Ok(())
    }
}
