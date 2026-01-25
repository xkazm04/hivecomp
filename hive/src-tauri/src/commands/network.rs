use serde::Serialize;
use tauri::{Emitter, State, Window};
use tracing::{debug, error, info, instrument, warn};

use crate::crypto::SignatureVerificationConfig;
use crate::network::client::ClientConnectionStatus;
use crate::network::messages::{IncomingMessage, OutgoingMessage, WorkerRegistration};
use crate::network::WebRTCManager;
use crate::state::AppState;

// Note: AppError from crate::errors is available for future typed error handling

/// Network status response
#[derive(Debug, Clone, Serialize)]
pub struct NetworkStatus {
    pub is_registered: bool,
    pub connection_status: ClientConnectionStatus,
    pub worker_id: Option<String>,
}

/// Register worker with the coordinator
///
/// # Arguments
/// * `gpu_id` - ID of the GPU to register with
/// * `supported_models` - List of model IDs this worker supports
/// * `region` - Optional region identifier (e.g., "us-east", "eu-west")
///
/// # Returns
/// * `Ok(worker_id)` - The unique worker ID assigned by the coordinator
/// * `Err(message)` - Error message if registration fails
#[tauri::command]
#[instrument(skip(state, supported_models), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn register_worker(
    gpu_id: String,
    supported_models: Vec<String>,
    region: Option<String>,
    state: State<'_, AppState>,
) -> Result<String, String> {
    info!("Registering worker with GPU: {}", gpu_id);

    // Check if already registered
    if state.credentials_service.is_registered() {
        let worker_id = state
            .credentials_service
            .get_worker_id()
            .unwrap_or_default();
        info!("Worker already registered with ID: {}", worker_id);
        return Ok(worker_id);
    }

    // Get GPU details
    let gpus = state.get_gpus().await;
    let gpu = gpus
        .iter()
        .find(|g| g.id == gpu_id)
        .ok_or_else(|| "GPU not found".to_string())?;

    // Determine GPU vendor from name
    let gpu_vendor = if gpu.name.to_lowercase().contains("nvidia") {
        "nvidia"
    } else if gpu.name.to_lowercase().contains("amd")
        || gpu.name.to_lowercase().contains("radeon")
    {
        "amd"
    } else if gpu.name.to_lowercase().contains("intel") {
        "intel"
    } else {
        "unknown"
    };

    // Use GPU ID as node_id - unique identifier for this worker
    let registration = WorkerRegistration {
        node_id: gpu_id.clone(),
        gpu_name: gpu.name.clone(),
        gpu_vram_mb: gpu.vram_mb,
        gpu_vendor: gpu_vendor.to_string(),
        supported_models,
        max_resolution: Some(1024),
        region,
        accepts_nsfw: Some(false),
    };

    let network = state.network_client.lock().await;
    network.register(registration).await
}

/// Connect to the coordinator network
#[tauri::command]
#[instrument(skip(state, window), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn connect_to_network(state: State<'_, AppState>, window: Window) -> Result<(), String> {
    info!("Connecting to network");

    // Create channel for incoming messages
    let (incoming_tx, mut incoming_rx) = tokio::sync::mpsc::channel::<IncomingMessage>(32);

    // Start message handler in background
    let window_clone = window.clone();
    let state_clone = state.inner().clone();

    tokio::spawn(async move {
        while let Some(msg) = incoming_rx.recv().await {
            handle_incoming_message(msg, &window_clone, &state_clone).await;
        }
    });

    // Connect to network
    {
        let mut network = state.network_client.lock().await;
        network.connect(incoming_tx).await?;

        // Initialize WebRTC manager with the outgoing message sender
        if let Some(outgoing_tx) = network.get_outgoing_sender() {
            let webrtc_manager = WebRTCManager::new(outgoing_tx);
            state.set_webrtc_manager(webrtc_manager).await;
            info!("WebRTC manager initialized");
        } else {
            warn!("Could not initialize WebRTC manager - no outgoing sender available");
        }
    }

    // Emit connection status
    window
        .emit("network:status", ClientConnectionStatus::Connected)
        .ok();

    Ok(())
}

/// Handle incoming messages from coordinator
async fn handle_incoming_message(msg: IncomingMessage, window: &Window, state: &AppState) {
    match msg {
        IncomingMessage::Connected {
            worker_id,
            coordinator_pubkey,
            ..
        } => {
            let worker_id_str = worker_id.unwrap_or_else(|| "unknown".to_string());
            info!("Connected to coordinator as worker: {}", worker_id_str);

            // If coordinator provides its public key, configure signature verification
            if let Some(pubkey) = coordinator_pubkey {
                let network = state.network_client.lock().await;
                match network.set_coordinator_public_key(&pubkey) {
                    Ok(_) => {
                        info!("Coordinator public key configured for signature verification");
                    }
                    Err(e) => {
                        error!("Failed to configure coordinator public key: {}", e);
                        // Continue without signature verification - it will be disabled
                    }
                }
            } else {
                // No coordinator pubkey provided - disable signature verification
                // This is for backward compatibility with older coordinators
                warn!(
                    "Coordinator did not provide public key - signature verification disabled"
                );
                let network = state.network_client.lock().await;
                network.set_signature_verification_config(SignatureVerificationConfig {
                    require_coordinator_signature: false,
                    verify_developer_keys: false,
                    ..Default::default()
                });
            }

            window.emit("network:connected", &worker_id_str).ok();

            // Sync heartbeat state immediately after connection so coordinator
            // knows our availability and supported models
            let worker_state = state.get_worker_state().await;
            let gpu_stats = state.get_gpu_stats().await;
            crate::services::WorkerService::sync_heartbeat_state(
                &worker_state,
                gpu_stats.as_ref(),
                &state.network_client,
            )
            .await;
            info!("Heartbeat state synced after connection");
        }
        IncomingMessage::HeartbeatAck { timestamp: _ } => {
            // Connection is healthy, nothing to do
        }
        IncomingMessage::JobAssigned { job, signed_job } => {
            // SECURITY: Verify job assignment signature and extract the job
            //
            // This is critical for establishing trust in the developer_pubkey field.
            // Without signature verification, a MITM attacker could substitute
            // an attacker-controlled public key and decrypt job results.
            let network = state.network_client.lock().await;

            let (verified_job, job_was_signed) =
                match network.verify_job_assignment(signed_job.as_ref(), job.as_ref()) {
                    Ok(result) => result,
                    Err(e) => {
                        error!("Job assignment verification failed: {}", e);
                        window
                            .emit(
                                "network:job_failed",
                                serde_json::json!({
                                    "job_id": job.as_ref().map(|j| &j.job_id)
                                        .or_else(|| signed_job.as_ref().map(|s| &s.payload)),
                                    "error": format!("Signature verification failed: {}", e),
                                    "error_code": 2006,
                                    "should_reassign": false,
                                }),
                            )
                            .ok();
                        return;
                    }
                };

            info!(
                "Job assigned: {} (signed: {}, webrtc_enabled: {})",
                verified_job.job_id, job_was_signed, verified_job.webrtc_enabled
            );
            window.emit("network:job_assigned", &verified_job).ok();

            // Create WebRTC connection if enabled for this job
            let webrtc_connection = if verified_job.webrtc_enabled {
                // Get the WebRTC manager
                if let Some(manager) = state.webrtc_manager.read().await.as_ref() {
                    // Convert IceServerInfo to the format expected by WebRTCManager
                    let ice_servers = verified_job.ice_servers.clone();

                    match manager
                        .create_connection(verified_job.job_id.clone(), ice_servers)
                        .await
                    {
                        Ok(connection) => {
                            info!(
                                "WebRTC connection created for job {}, waiting for developer",
                                verified_job.job_id
                            );
                            window
                                .emit(
                                    "network:webrtc_ready",
                                    serde_json::json!({
                                        "job_id": verified_job.job_id,
                                    }),
                                )
                                .ok();
                            Some(connection)
                        }
                        Err(e) => {
                            warn!(
                                "Failed to create WebRTC connection for job {}: {}. Will use coordinator fallback.",
                                verified_job.job_id, e
                            );
                            None
                        }
                    }
                } else {
                    warn!(
                        "WebRTC enabled for job {} but manager not available",
                        verified_job.job_id
                    );
                    None
                }
            } else {
                None
            };

            // Execute the job
            let executor = state.job_executor.lock().await;

            // Accept the job first
            if let Err(e) = network.accept_job(&verified_job.job_id).await {
                error!("Failed to accept job: {}", e);
                window.emit("network:job_error", &e).ok();
                // Clean up WebRTC connection if created
                if webrtc_connection.is_some() {
                    if let Some(manager) = state.webrtc_manager.read().await.as_ref() {
                        manager.close_connection(&verified_job.job_id).await;
                    }
                }
                return;
            }

            // Execute the job with provenance verification
            // Note: The executor currently uploads results via HTTP.
            // WebRTC is used for signaling and can be extended for direct result delivery.
            match executor
                .execute_with_provenance(verified_job.clone(), &network, job_was_signed)
                .await
            {
                Ok(result) => {
                    info!(
                        "Job completed: {} in {}ms (webrtc: {})",
                        verified_job.job_id,
                        result.generation_time_ms,
                        webrtc_connection.is_some()
                    );

                    // Report completion to coordinator
                    let report = crate::network::messages::JobCompletionReport {
                        success: true,
                        generation_time_ms: Some(result.generation_time_ms),
                        result_hash: result.result_hash,
                        error_message: None,
                        result_url: None,
                        error_code: None,
                        should_reassign: None,
                    };

                    if let Err(e) = network.report_completion(&verified_job.job_id, report).await {
                        error!("Failed to report completion: {}", e);
                    }

                    window
                        .emit(
                            "network:job_completed",
                            serde_json::json!({
                                "job_id": verified_job.job_id,
                                "generation_time_ms": result.generation_time_ms,
                                "webrtc_used": webrtc_connection.is_some(),
                            }),
                        )
                        .ok();
                }
                Err(e) => {
                    error!("Job execution failed: {}", e);

                    // Report failure with error code for proper coordinator handling
                    if let Err(report_err) = network
                        .report_failure_with_job_error(&verified_job.job_id, &e)
                        .await
                    {
                        error!("Failed to report failure: {}", report_err);
                    }

                    window
                        .emit(
                            "network:job_failed",
                            serde_json::json!({
                                "job_id": verified_job.job_id,
                                "error": e.to_string(),
                                "error_code": e.error_code(),
                                "should_reassign": e.should_reassign(),
                            }),
                        )
                        .ok();
                }
            }

            // Clean up WebRTC connection after job completes
            if webrtc_connection.is_some() {
                if let Some(manager) = state.webrtc_manager.read().await.as_ref() {
                    manager.close_connection(&verified_job.job_id).await;
                    info!("WebRTC connection closed for job {}", verified_job.job_id);
                }
            }
        }
        IncomingMessage::JobCancelled { job_id, reason } => {
            info!("Job cancelled: {} - {}", job_id, reason);
            window
                .emit(
                    "network:job_cancelled",
                    serde_json::json!({
                        "job_id": job_id,
                        "reason": reason,
                    }),
                )
                .ok();
        }
        IncomingMessage::StatusAck { status, .. } => {
            info!("Status acknowledged: {}", status);
        }
        IncomingMessage::Error { message } => {
            error!("Server error: {}", message);
            window.emit("network:error", message).ok();
        }
        IncomingMessage::JobAssignment { data } => {
            info!(
                "Received v2 job assignment: {} (model: {}, webrtc: {})",
                data.job_id, data.model, data.webrtc_enabled
            );

            // Convert v2 JobAssignmentData to CoordinatorJobAssignment
            let result_url = data.result_url.or(data.callback_url).unwrap_or_default();
            let assignment = crate::network::messages::CoordinatorJobAssignment {
                job_id: data.job_id.clone(),
                model: data.model.clone(),
                width: data.width,
                height: data.height,
                steps: data.steps,
                cfg_scale: data.cfg_scale,
                sampler: data.sampler,
                developer_pubkey: data.developer_pubkey.clone(),
                payload_url: data.payload_url,
                result_url: result_url.clone(),
                timeout_seconds: data.timeout_seconds.or(data.ack_timeout_seconds),
                webrtc_enabled: data.webrtc_enabled,
                ice_servers: data.ice_servers,
            };

            // Emit job to frontend UI
            window.emit("network:job_assigned", &assignment).ok();

            // Acknowledge the job via WebSocket (v2 architecture)
            {
                let network = state.network_client.lock().await;
                if let Err(e) = network.acknowledge_job(&assignment.job_id, true, None).await {
                    error!("Failed to acknowledge job {}: {}", assignment.job_id, e);
                    window.emit("network:job_error", &format!("Failed to acknowledge: {}", e)).ok();
                    return;
                }
                info!("Job {} acknowledged via WebSocket", assignment.job_id);
            }

            // Update worker status to busy
            {
                let mut worker_state = state.get_worker_state().await;
                worker_state.status = crate::models::WorkerStatus::Working;
                worker_state.current_job = Some(crate::models::CurrentJob {
                    id: assignment.job_id.clone(),
                    step: 0,
                    total_steps: assignment.steps,
                    job_type: format!("{} {}x{}", assignment.model, assignment.width, assignment.height),
                    started_at: chrono::Utc::now().timestamp_millis(),
                });
                state.set_worker_state(worker_state).await;
            }

            // Generate a test image
            let start = std::time::Instant::now();
            info!("Generating test image for job {} (model: {}, {}x{}, {} steps)",
                assignment.job_id, assignment.model, assignment.width, assignment.height, assignment.steps);

            let (png_bytes, file_path) = crate::jobs::test_image::generate_and_save(
                assignment.width,
                assignment.height,
                &assignment.model,
                assignment.steps,
                &assignment.job_id,
            );

            let generation_time_ms = start.elapsed().as_millis() as u64;

            // Compute SHA-256 hash of the image
            use sha2::{Sha256, Digest};
            let mut hasher = Sha256::new();
            hasher.update(&png_bytes);
            let hash_bytes = hasher.finalize();
            let result_hash = format!("sha256:{}", hex::encode(hash_bytes));

            info!("Image generated: {} bytes, saved to {:?}, hash: {}",
                png_bytes.len(), file_path, &result_hash[..30]);

            // Deliver image to result_url if provided
            if !result_url.is_empty() {
                info!("Delivering image to result_url: {}", result_url);
                let image_base64 = base64::Engine::encode(
                    &base64::engine::general_purpose::STANDARD,
                    &png_bytes,
                );
                let payload = serde_json::json!({
                    "job_id": assignment.job_id,
                    "success": true,
                    "image_base64": image_base64,
                    "generation_time_ms": generation_time_ms,
                    "result_hash": result_hash,
                    "width": assignment.width,
                    "height": assignment.height,
                    "model": assignment.model,
                });

                let client = reqwest::Client::new();
                match client
                    .post(&result_url)
                    .json(&payload)
                    .timeout(std::time::Duration::from_secs(10))
                    .send()
                    .await
                {
                    Ok(resp) => info!("Result delivered: status {}", resp.status()),
                    Err(e) => warn!("Failed to deliver result to {}: {}", result_url, e),
                }
            }

            // Report completion via WebSocket (v2 architecture)
            {
                let network = state.network_client.lock().await;
                if let Err(e) = network.send_job_completed_ws(
                    &assignment.job_id,
                    Some(result_hash.clone()),
                    Some(generation_time_ms),
                ).await {
                    error!("Failed to report job completion: {}", e);
                }
            }

            info!("Job {} completed in {}ms, image: {:?}", assignment.job_id, generation_time_ms, file_path);

            // Update worker status back to idle
            {
                let mut worker_state = state.get_worker_state().await;
                worker_state.status = crate::models::WorkerStatus::Idle;
                worker_state.current_job = None;
                state.set_worker_state(worker_state).await;

                // Sync heartbeat to report available again
                let updated_state = state.get_worker_state().await;
                let gpu_stats = state.get_gpu_stats().await;
                crate::services::WorkerService::sync_heartbeat_state(
                    &updated_state,
                    gpu_stats.as_ref(),
                    &state.network_client,
                ).await;
            }

            window
                .emit(
                    "network:job_completed",
                    serde_json::json!({
                        "job_id": assignment.job_id,
                        "generation_time_ms": generation_time_ms,
                        "result_hash": result_hash,
                        "file_path": file_path.to_string_lossy(),
                    }),
                )
                .ok();
        }
        IncomingMessage::JobCompleteAck { job_id } => {
            info!("Job completion acknowledged: {}", job_id);
        }
        IncomingMessage::JobFailAck { job_id } => {
            info!("Job failure acknowledged: {}", job_id);
        }
        // WebRTC signaling messages - handled by WebRTCManager
        IncomingMessage::IceServers { servers } => {
            info!("Received ICE servers configuration: {} server(s)", servers.len());

            // Update WebRTC manager with ICE servers
            if let Some(manager) = state.webrtc_manager.read().await.as_ref() {
                manager.set_ice_servers(servers.clone()).await;
            }

            window.emit("network:ice_servers", &servers).ok();
        }
        IncomingMessage::DeveloperConnected { job_id } => {
            info!("Developer connected for job: {}", job_id);
            window.emit("network:developer_connected", &job_id).ok();
        }
        IncomingMessage::WebRtcReadyAck { job_id } => {
            info!("WebRTC ready acknowledged for job: {}", job_id);
        }
        IncomingMessage::WebRtcOffer { job_id, sdp } => {
            info!("Received WebRTC offer for job: {}", job_id);

            // Forward offer to WebRTC manager
            if let Some(manager) = state.webrtc_manager.read().await.as_ref() {
                if let Err(e) = manager.handle_offer(&job_id, sdp.clone()).await {
                    error!("Failed to handle WebRTC offer for job {}: {}", job_id, e);
                    window
                        .emit(
                            "network:webrtc_error",
                            serde_json::json!({
                                "job_id": job_id,
                                "error": e.to_string(),
                            }),
                        )
                        .ok();
                }
            } else {
                warn!("WebRTC manager not available to handle offer for job {}", job_id);
            }

            window
                .emit(
                    "network:webrtc_offer",
                    serde_json::json!({
                        "job_id": job_id,
                        "sdp": sdp,
                    }),
                )
                .ok();
        }
        IncomingMessage::WebRtcIceCandidate {
            job_id,
            candidate,
            sdp_mid,
            sdp_mline_index,
        } => {
            debug!("Received ICE candidate for job: {}", job_id);

            // Forward ICE candidate to WebRTC manager
            if let Some(manager) = state.webrtc_manager.read().await.as_ref() {
                if let Err(e) = manager
                    .handle_ice_candidate(&job_id, candidate.clone(), sdp_mid.clone(), sdp_mline_index)
                    .await
                {
                    error!("Failed to handle ICE candidate for job {}: {}", job_id, e);
                }
            }

            window
                .emit(
                    "network:webrtc_ice_candidate",
                    serde_json::json!({
                        "job_id": job_id,
                        "candidate": candidate,
                        "sdp_mid": sdp_mid,
                        "sdp_mline_index": sdp_mline_index,
                    }),
                )
                .ok();
        }
    }
}

/// Disconnect from the coordinator network
#[tauri::command]
#[instrument(skip(state, window), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn disconnect_from_network(
    state: State<'_, AppState>,
    window: Window,
) -> Result<(), String> {
    info!("Disconnecting from network");

    // Clean up WebRTC manager first
    state.clear_webrtc_manager().await;

    let mut network = state.network_client.lock().await;
    network.disconnect().await;

    window
        .emit("network:status", ClientConnectionStatus::Disconnected)
        .ok();

    Ok(())
}

/// Get current network status
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_network_status(state: State<'_, AppState>) -> Result<NetworkStatus, String> {
    let network = state.network_client.lock().await;
    let credentials_service = &state.credentials_service;

    Ok(NetworkStatus {
        is_registered: network.is_registered(),
        connection_status: network.get_connection_status().await,
        worker_id: credentials_service.get_worker_id(),
    })
}

/// Check if worker is registered
#[tauri::command]
pub async fn is_worker_registered(state: State<'_, AppState>) -> Result<bool, String> {
    let network = state.network_client.lock().await;
    Ok(network.is_registered())
}

/// Get registered worker ID if available
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_worker_id(state: State<'_, AppState>) -> Result<Option<String>, String> {
    Ok(state.credentials_service.get_worker_id())
}

/// Clear worker registration (logout)
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn clear_worker_registration(state: State<'_, AppState>) -> Result<(), String> {
    info!("Clearing worker registration");

    state
        .credentials_service
        .clear_credentials()
        .map_err(|e| format!("Failed to clear credentials: {}", e))?;

    // Clear auth token from network client
    let network_client = state.network_client.lock().await;
    network_client.clear_auth_token().await;

    Ok(())
}

/// Send worker status update
#[tauri::command]
pub async fn update_worker_status(
    is_available: bool,
    supported_models: Vec<String>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let network = state.network_client.lock().await;

    network
        .send(OutgoingMessage::StatusUpdate {
            is_available,
            supported_models,
        })
        .await
}

/// Get worker's coordinator URL (from config)
#[tauri::command]
pub async fn get_coordinator_url(state: State<'_, AppState>) -> Result<String, String> {
    let config = state.config.read().await;
    Ok(config
        .coordinator_url
        .clone()
        .unwrap_or_else(|| "http://localhost:8000".to_string()))
}
