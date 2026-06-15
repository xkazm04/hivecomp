//! WebSocket client for connecting to the dispatcher service.
//!
//! Handles the worker WebSocket protocol: heartbeats, job assignments,
//! acknowledgments, and completion reporting.

use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::{mpsc, watch};
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;
use tracing::{debug, error, info, warn};

/// Messages sent over the WebSocket to the dispatcher.
#[derive(Debug, Serialize)]
#[serde(tag = "type")]
pub enum WsOutMessage {
    #[serde(rename = "heartbeat")]
    Heartbeat {
        is_available: bool,
        supported_models: Vec<String>,
    },
    #[serde(rename = "job_acknowledged")]
    JobAcknowledged {
        job_id: String,
        accepted: bool,
    },
    #[serde(rename = "job_started")]
    JobStarted {
        job_id: String,
    },
    #[serde(rename = "job_completed")]
    JobCompleted {
        job_id: String,
        success: bool,
        result_hash: Option<String>,
        generation_time_ms: Option<u64>,
        error_message: Option<String>,
    },
}

/// A job assignment received from the dispatcher.
#[derive(Debug, Clone, Deserialize)]
#[allow(dead_code)]
pub struct JobAssignment {
    pub job_id: String,
    pub model: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub cfg_scale: f64,
    pub sampler: String,
    pub developer_pubkey: Option<String>,
    pub payload_url: String,
    pub result_url: String,
    pub timeout_seconds: u32,
    #[serde(default = "default_encryption_mode")]
    pub encryption_mode: String,
}

fn default_encryption_mode() -> String {
    "e2e".to_string()
}

/// WebSocket client that maintains connection to the dispatcher.
pub struct WsClient {
    /// Channel to send outgoing messages
    pub tx: mpsc::Sender<WsOutMessage>,
    /// Channel to receive job assignments
    pub job_rx: mpsc::Receiver<JobAssignment>,
}

impl WsClient {
    /// Connect to the dispatcher WebSocket and return a WsClient handle.
    ///
    /// Spawns background tasks for:
    /// - Reading incoming messages and routing job assignments
    /// - Writing outgoing messages (heartbeats, completions)
    pub async fn connect(
        dispatcher_url: &str,
        auth_token: &str,
        supported_models: Vec<String>,
        shutdown: watch::Receiver<bool>,
    ) -> Result<Self, Box<dyn std::error::Error + Send + Sync>> {
        let ws_url = format!("{}/v1/ws?token={}", dispatcher_url, auth_token);
        info!(url = ws_url, "Connecting to dispatcher WebSocket");

        let (ws_stream, _) = connect_async(&ws_url).await?;
        let (mut ws_write, mut ws_read) = ws_stream.split();

        // Outgoing message channel
        let (out_tx, mut out_rx) = mpsc::channel::<WsOutMessage>(64);
        // Job assignment channel
        let (job_tx, job_rx) = mpsc::channel::<JobAssignment>(16);

        // Writer task: sends outgoing messages to WebSocket
        let mut shutdown_w = shutdown.clone();
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    msg = out_rx.recv() => {
                        match msg {
                            Some(out_msg) => {
                                let json = serde_json::to_string(&out_msg).unwrap();
                                debug!(msg = json, "Sending WS message");
                                if let Err(e) = ws_write.send(Message::Text(json.into())).await {
                                    error!(error = %e, "Failed to send WS message");
                                    break;
                                }
                            }
                            None => break,
                        }
                    }
                    _ = shutdown_w.changed() => {
                        info!("WS writer shutting down");
                        let _ = ws_write.close().await;
                        break;
                    }
                }
            }
        });

        // Reader task: receives messages from WebSocket, routes job assignments
        let mut shutdown_r = shutdown.clone();
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    msg = ws_read.next() => {
                        match msg {
                            Some(Ok(Message::Text(text))) => {
                                Self::handle_incoming(&text, &job_tx).await;
                            }
                            Some(Ok(Message::Ping(data))) => {
                                debug!("Received WS ping");
                                // Pong is handled by tungstenite automatically
                                let _ = data;
                            }
                            Some(Ok(Message::Close(_))) => {
                                info!("WebSocket closed by server");
                                break;
                            }
                            Some(Err(e)) => {
                                error!(error = %e, "WebSocket read error");
                                break;
                            }
                            None => {
                                info!("WebSocket stream ended");
                                break;
                            }
                            _ => {}
                        }
                    }
                    _ = shutdown_r.changed() => {
                        info!("WS reader shutting down");
                        break;
                    }
                }
            }
        });

        // Start heartbeat loop
        let heartbeat_tx = out_tx.clone();
        let models = supported_models.clone();
        let is_available = Arc::new(std::sync::atomic::AtomicBool::new(true));
        let avail = is_available.clone();
        let mut shutdown_h = shutdown.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_secs(30));
            loop {
                tokio::select! {
                    _ = interval.tick() => {
                        let msg = WsOutMessage::Heartbeat {
                            is_available: avail.load(std::sync::atomic::Ordering::Relaxed),
                            supported_models: models.clone(),
                        };
                        if heartbeat_tx.send(msg).await.is_err() {
                            break;
                        }
                    }
                    _ = shutdown_h.changed() => break,
                }
            }
        });

        Ok(Self {
            tx: out_tx,
            job_rx,
        })
    }

    /// Handle an incoming WebSocket text message.
    async fn handle_incoming(text: &str, job_tx: &mpsc::Sender<JobAssignment>) {
        let msg: Value = match serde_json::from_str(text) {
            Ok(v) => v,
            Err(e) => {
                warn!(error = %e, text = text, "Failed to parse incoming WS message");
                return;
            }
        };

        let msg_type = msg.get("type").and_then(|v| v.as_str()).unwrap_or("");

        match msg_type {
            "connected" => {
                info!("Connected to dispatcher: {:?}", msg.get("dispatcher_id"));
            }
            "job_assignment" => {
                if let Some(data) = msg.get("data") {
                    match serde_json::from_value::<JobAssignment>(data.clone()) {
                        Ok(job) => {
                            info!(job_id = job.job_id, model = job.model, "Received job assignment");
                            if job_tx.send(job).await.is_err() {
                                error!("Job channel closed, dropping assignment");
                            }
                        }
                        Err(e) => {
                            error!(error = %e, "Failed to parse job assignment");
                        }
                    }
                }
            }
            "heartbeat_ack" => {
                debug!("Heartbeat acknowledged");
            }
            _ => {
                debug!(msg_type = msg_type, "Unhandled WS message type");
            }
        }
    }
}
