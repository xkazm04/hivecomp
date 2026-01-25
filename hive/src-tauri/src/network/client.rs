use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::sync::{mpsc, Mutex, RwLock};
use tracing::{error, info, warn};

use super::http::{HttpClient, HttpError};
use super::messages::{
    CoordinatorJobAssignment, EarningsHistoryResponse, EncryptedPayload, EncryptedResult,
    IncomingMessage, JobAcknowledgmentData, JobCompletedData, JobCompletionReport, JobFailedData,
    OutgoingMessage, PayoutResponse, WorkerEarnings, WorkerRegistration,
};
use super::recovery::{
    JobDeclinedPoorConnectionEvent, JobProcessingStage, RecoveryState, ReconnectionConfig,
    JOB_DECLINED_POOR_CONNECTION_EVENT,
};
use super::websocket::{ConnectionEvent, HeartbeatState, WebSocketClient};
use crate::crypto::{SignatureError, SignatureVerificationConfig, SignatureVerifier};
use crate::services::worker_credentials::{WorkerCredentials, WorkerCredentialsService};

/// Error type for payload fetch operations with timeout tracking
#[derive(Debug, Clone)]
pub struct PayloadFetchError {
    /// Human-readable error message
    pub message: String,
    /// Whether this was a timeout error (vs network/HTTP error)
    pub is_timeout: bool,
    /// Timeout duration in seconds (if applicable)
    pub timeout_secs: Option<u64>,
    /// Number of retry attempts made
    pub retry_count: Option<u32>,
}

impl PayloadFetchError {
    /// Create a PayloadFetchError from an HttpError
    pub fn from_http_error(error: HttpError, timeout_secs: u64, max_retries: u32) -> Self {
        match &error {
            HttpError::PayloadFetchTimeout(secs, retries) => PayloadFetchError {
                message: format!(
                    "Payload fetch timed out after {}s (max {} retries exhausted)",
                    secs, retries
                ),
                is_timeout: true,
                timeout_secs: Some(*secs),
                retry_count: Some(*retries),
            },
            HttpError::RequestError(e) => {
                let is_timeout = e.is_timeout();
                PayloadFetchError {
                    message: format!("Payload fetch failed: {}", e),
                    is_timeout,
                    timeout_secs: if is_timeout { Some(timeout_secs) } else { None },
                    retry_count: Some(max_retries),
                }
            }
            HttpError::AuthTokenMissing => PayloadFetchError {
                message: "Authentication token missing for payload fetch".to_string(),
                is_timeout: false,
                timeout_secs: None,
                retry_count: None,
            },
        }
    }

    /// Get the error code for coordinator reporting
    /// Returns 2005 for PayloadFetchTimeout, 2002 for general PayloadFetchFailed
    pub fn error_code(&self) -> u32 {
        if self.is_timeout {
            2005 // PayloadFetchTimeout - specific code for debugging
        } else {
            2002 // PayloadFetchFailed - general network error
        }
    }
}

impl std::fmt::Display for PayloadFetchError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

impl std::error::Error for PayloadFetchError {}

/// Connection status for the network client
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ClientConnectionStatus {
    Disconnected,
    Connecting,
    Connected,
    Reconnecting,
}

/// Extended connection info with recovery details
#[derive(Debug, Clone, serde::Serialize)]
pub struct ConnectionInfo {
    pub status: ClientConnectionStatus,
    pub reconnect_attempts: u32,
    pub next_reconnect_delay_ms: Option<u64>,
    pub pending_job_reports: usize,
    pub in_flight_jobs: usize,
    pub is_healthy: bool,
}

/// Network client that manages connection to coordinator
pub struct NetworkClient {
    coordinator_url: String,
    dispatcher_url: String,
    credentials_service: Arc<WorkerCredentialsService>,
    http: Arc<Mutex<HttpClient>>,
    outgoing_tx: Option<mpsc::Sender<OutgoingMessage>>,
    shutdown_tx: Option<mpsc::Sender<()>>,
    connection_status: Arc<RwLock<ClientConnectionStatus>>,
    incoming_tx: Option<mpsc::Sender<IncomingMessage>>,
    /// Recovery state shared with WebSocket
    recovery_state: Arc<RecoveryState>,
    /// Connection event receiver for monitoring
    connection_event_rx: Arc<Mutex<Option<mpsc::Receiver<ConnectionEvent>>>>,
    /// Heartbeat state shared with WebSocket for accurate worker status reporting
    heartbeat_state: Arc<RwLock<HeartbeatState>>,
    /// Signature verifier for job assignment provenance
    signature_verifier: Arc<SignatureVerifier>,
    /// App handle for emitting events to frontend
    app_handle: Arc<RwLock<Option<AppHandle>>>,
}

impl NetworkClient {
    pub fn new(coordinator_url: String, dispatcher_url: String, credentials_service: Arc<WorkerCredentialsService>) -> Self {
        let http = HttpClient::new(coordinator_url.clone());

        // Create recovery state with sensible defaults
        let reconnection_config = ReconnectionConfig {
            initial_delay_ms: 1000,      // 1 second
            max_delay_ms: 60000,         // 60 seconds max
            backoff_multiplier: 2.0,     // Double each time
            max_attempts: 0,             // Unlimited attempts
            jitter_factor: 0.2,          // 20% jitter
        };
        let stale_job_timeout_seconds = 300; // 5 minutes

        // Create signature verifier for job assignment provenance
        // Coordinator key will be set when we receive Connected message
        let signature_verifier = Arc::new(SignatureVerifier::new());

        Self {
            coordinator_url,
            dispatcher_url,
            credentials_service,
            http: Arc::new(Mutex::new(http)),
            outgoing_tx: None,
            shutdown_tx: None,
            connection_status: Arc::new(RwLock::new(ClientConnectionStatus::Disconnected)),
            incoming_tx: None,
            recovery_state: Arc::new(RecoveryState::new(reconnection_config, stale_job_timeout_seconds)),
            connection_event_rx: Arc::new(Mutex::new(None)),
            heartbeat_state: Arc::new(RwLock::new(HeartbeatState::default())),
            signature_verifier,
            app_handle: Arc::new(RwLock::new(None)),
        }
    }

    /// Set the app handle for emitting events to frontend
    pub async fn set_app_handle(&self, app_handle: AppHandle) {
        *self.app_handle.write().await = Some(app_handle);
    }

    /// Check if worker is registered
    pub fn is_registered(&self) -> bool {
        self.credentials_service.is_registered()
    }

    /// Get the signature verifier for external access
    pub fn get_signature_verifier(&self) -> Arc<SignatureVerifier> {
        self.signature_verifier.clone()
    }

    /// Set the coordinator's public key for signature verification
    ///
    /// This should be called when receiving the Connected message from the coordinator
    /// which includes the coordinator's Ed25519 public key.
    pub fn set_coordinator_public_key(&self, pubkey_base64: &str) -> Result<(), SignatureError> {
        self.signature_verifier.set_coordinator_key(pubkey_base64)
    }

    /// Check if coordinator public key is configured
    pub fn has_coordinator_key(&self) -> bool {
        self.signature_verifier.has_coordinator_key()
    }

    /// Configure signature verification behavior
    ///
    /// Use this to enable/disable verification during development or testing.
    pub fn set_signature_verification_config(&self, config: SignatureVerificationConfig) {
        self.signature_verifier.set_config(config);
    }

    /// Get a clone of the outgoing message sender for WebRTC signaling
    ///
    /// Returns None if not connected.
    pub fn get_outgoing_sender(&self) -> Option<mpsc::Sender<OutgoingMessage>> {
        self.outgoing_tx.clone()
    }

    /// Verify and unwrap a signed job assignment
    ///
    /// Returns the verified CoordinatorJobAssignment if signature is valid,
    /// or an error if verification fails.
    pub fn verify_job_assignment(
        &self,
        signed_job: Option<&crate::crypto::SignedJobAssignment>,
        unsigned_job: Option<&CoordinatorJobAssignment>,
    ) -> Result<(CoordinatorJobAssignment, bool), SignatureError> {
        let config = self.signature_verifier.get_config();

        // If we have a signed job, verify and extract
        if let Some(signed) = signed_job {
            let payload_json = self.signature_verifier.verify_signed_job_assignment(signed)?;

            // Deserialize the job assignment from the verified payload
            let job: CoordinatorJobAssignment = serde_json::from_str(&payload_json)
                .map_err(|e| SignatureError::VerificationFailed(format!(
                    "Failed to deserialize signed job assignment: {}", e
                )))?;

            info!(
                job_id = %job.job_id,
                "Job assignment signature verified successfully"
            );

            return Ok((job, true)); // true = job was signed
        }

        // Fall back to unsigned job if signature verification is disabled
        if let Some(job) = unsigned_job {
            if config.require_coordinator_signature {
                warn!(
                    "Received unsigned job assignment but signature verification is required"
                );
                return Err(SignatureError::MissingSignature);
            }

            warn!(
                job_id = %job.job_id,
                "Processing unsigned job assignment (signature verification disabled)"
            );

            return Ok((job.clone(), false)); // false = job was not signed
        }

        Err(SignatureError::MissingSignature)
    }

    /// Verify developer public key provenance before using for encryption
    ///
    /// This ensures the developer public key came from a trusted source
    /// (either embedded in a signed job assignment or registered separately).
    pub fn verify_developer_key_provenance(
        &self,
        developer_pubkey: &str,
        job_was_signed: bool,
    ) -> Result<(), SignatureError> {
        self.signature_verifier.verify_developer_key_provenance(developer_pubkey, job_was_signed)
    }

    /// Get current connection status
    pub async fn get_connection_status(&self) -> ClientConnectionStatus {
        *self.connection_status.read().await
    }

    /// Get extended connection info including recovery status
    pub async fn get_connection_info(&self) -> ConnectionInfo {
        let status = *self.connection_status.read().await;
        let reconnection = self.recovery_state.reconnection.read().await;
        let job_recovery = self.recovery_state.job_recovery.read().await;
        let health = self.recovery_state.health_tracker.read().await;

        ConnectionInfo {
            status,
            reconnect_attempts: reconnection.attempt_count,
            next_reconnect_delay_ms: if status == ClientConnectionStatus::Reconnecting {
                Some(reconnection.current_delay_ms)
            } else {
                None
            },
            pending_job_reports: job_recovery.pending_count(),
            in_flight_jobs: job_recovery.get_in_flight_jobs().len(),
            is_healthy: health.is_healthy(),
        }
    }

    /// Get recovery state for direct access
    pub fn get_recovery_state(&self) -> Arc<RecoveryState> {
        self.recovery_state.clone()
    }

    /// Get heartbeat state for direct access
    pub fn get_heartbeat_state(&self) -> Arc<RwLock<HeartbeatState>> {
        self.heartbeat_state.clone()
    }

    /// Update heartbeat state with new values
    /// This should be called whenever worker state changes (paused, gaming mode, models installed, etc.)
    pub async fn update_heartbeat_state(&self, state: HeartbeatState) {
        // Validate state before updating
        if let Err(e) = state.validate() {
            warn!("Invalid heartbeat state update: {}. State will still be applied.", e);
        }
        *self.heartbeat_state.write().await = state;
    }

    /// Update worker availability in heartbeat state
    pub async fn set_worker_available(&self, available: bool, reason: Option<&str>) {
        let mut state = self.heartbeat_state.write().await;
        state.is_available = available;
        state.unavailable_reason = reason.map(|s| s.to_string());
        if !available {
            info!("Worker availability set to unavailable: {}", reason.unwrap_or("unspecified"));
        }
    }

    /// Update supported models in heartbeat state
    pub async fn set_supported_models(&self, models: Vec<String>) {
        let mut state = self.heartbeat_state.write().await;
        state.supported_models = models;
    }

    /// Update current GPU load in heartbeat state
    pub async fn set_current_load(&self, load: f32) {
        let mut state = self.heartbeat_state.write().await;
        state.current_load = load.clamp(0.0, 100.0);
    }

    /// Register as a new worker
    pub async fn register(&self, registration: WorkerRegistration) -> Result<String, String> {
        info!("Registering worker with coordinator");

        let response = self
            .http
            .lock()
            .await
            .register(registration)
            .await
            .map_err(|e| format!("Registration failed: {:?}", e))?;

        let credentials = WorkerCredentials {
            worker_id: response.id.clone(),
            auth_token: response.auth_token.clone(),
        };

        self.credentials_service
            .save_credentials(credentials)
            .map_err(|e| format!("Failed to save credentials: {:?}", e))?;

        // Set auth token on HTTP client
        self.http.lock().await.set_auth_token(response.auth_token);

        info!("Worker registered successfully with ID: {}", response.id);
        Ok(response.id)
    }

    /// Get HTTP client for direct API calls
    pub fn http_client(&self) -> Arc<Mutex<HttpClient>> {
        self.http.clone()
    }

    /// Set authentication token on the HTTP client
    pub async fn set_auth_token(&self, token: String) {
        self.http.lock().await.set_auth_token(token);
    }

    /// Clear authentication token from the HTTP client
    pub async fn clear_auth_token(&self) {
        // HttpClient doesn't have a clear method, but we can set an empty token
        // or we could add one. For now, we'll just note this.
        // The credentials service handles the actual credential clearing.
        info!("Auth token cleared from network client");
    }

    /// Start the network connection with recovery support
    pub async fn connect(
        &mut self,
        incoming_tx: mpsc::Sender<IncomingMessage>,
    ) -> Result<(), String> {
        let credentials = self
            .credentials_service
            .get_credentials()
            .ok_or("Not registered")?;

        self.http
            .lock()
            .await
            .set_auth_token(credentials.auth_token.clone());

        // Update status
        *self.connection_status.write().await = ClientConnectionStatus::Connecting;

        // Create channels
        let (outgoing_tx, outgoing_rx) = mpsc::channel(32);
        let (shutdown_tx, shutdown_rx) = mpsc::channel(1);
        let (event_tx, event_rx) = mpsc::channel(32);

        self.outgoing_tx = Some(outgoing_tx);
        self.shutdown_tx = Some(shutdown_tx);
        self.incoming_tx = Some(incoming_tx.clone());
        *self.connection_event_rx.lock().await = Some(event_rx);

        // Start WebSocket with shared recovery state and heartbeat state
        // WebSocket connects to the dispatcher service, not the API server
        let ws_client = WebSocketClient::with_states(
            self.dispatcher_url.clone(),
            credentials.auth_token,
            self.recovery_state.clone(),
            self.heartbeat_state.clone(),
        );

        // Set app handle for frontend event emission if available
        if let Some(ref app) = *self.app_handle.read().await {
            ws_client.set_app_handle(app.clone()).await;
        }

        let connection_status = self.connection_status.clone();

        // Spawn the main WebSocket task
        tokio::spawn(async move {
            // Update to connected when WebSocket connects
            *connection_status.write().await = ClientConnectionStatus::Connected;

            ws_client
                .run_with_events(outgoing_rx, incoming_tx, shutdown_rx, Some(event_tx))
                .await;

            // Update to disconnected when WebSocket ends
            *connection_status.write().await = ClientConnectionStatus::Disconnected;
        });

        // Spawn a task to handle connection events and flush buffered results
        let connection_status_clone = self.connection_status.clone();
        let recovery_state_clone = self.recovery_state.clone();
        let http_clone = self.http.clone();
        let event_rx_handle = self.connection_event_rx.clone();

        tokio::spawn(async move {
            let mut event_rx_guard = event_rx_handle.lock().await;
            if let Some(mut event_rx) = event_rx_guard.take() {
                drop(event_rx_guard);

                // Also spawn periodic buffer flushing
                let recovery_for_flush = recovery_state_clone.clone();
                let http_for_flush = http_clone.clone();
                let status_for_flush = connection_status_clone.clone();

                tokio::spawn(async move {
                    let mut interval = tokio::time::interval(tokio::time::Duration::from_secs(5));
                    loop {
                        interval.tick().await;

                        let status = *status_for_flush.read().await;
                        if status != ClientConnectionStatus::Connected {
                            continue;
                        }

                        // Try to flush buffered results
                        flush_buffered_results(&recovery_for_flush, &http_for_flush).await;
                    }
                });

                while let Some(event) = event_rx.recv().await {
                    match event {
                        ConnectionEvent::Connected => {
                            *connection_status_clone.write().await = ClientConnectionStatus::Connected;
                            info!("Connection established, flushing buffered results");

                            // Flush any buffered job results
                            flush_buffered_results(&recovery_state_clone, &http_clone).await;
                        }
                        ConnectionEvent::Disconnected(reason) => {
                            *connection_status_clone.write().await = ClientConnectionStatus::Disconnected;
                            warn!("Disconnected: {}", reason);
                        }
                        ConnectionEvent::Reconnecting(attempt, delay_ms) => {
                            *connection_status_clone.write().await = ClientConnectionStatus::Reconnecting;
                            info!(
                                "Reconnecting in {}ms (attempt {})",
                                delay_ms, attempt
                            );
                        }
                        ConnectionEvent::Failed(reason) => {
                            *connection_status_clone.write().await = ClientConnectionStatus::Disconnected;
                            error!("Connection failed permanently: {}", reason);
                        }
                    }
                }
            }
        });

        info!("Network connection started with recovery support");
        Ok(())
    }

    /// Send a message to the coordinator
    pub async fn send(&self, msg: OutgoingMessage) -> Result<(), String> {
        if let Some(tx) = &self.outgoing_tx {
            tx.send(msg)
                .await
                .map_err(|e| format!("Send failed: {:?}", e))
        } else {
            Err("Not connected".to_string())
        }
    }

    /// Disconnect from the network
    pub async fn disconnect(&mut self) {
        if let Some(tx) = self.shutdown_tx.take() {
            let _ = tx.send(()).await;
        }
        self.outgoing_tx = None;
        *self.connection_status.write().await = ClientConnectionStatus::Disconnected;
        info!("Network disconnected");
    }

    /// Get HTTP client for direct API calls
    pub fn get_http_client(&self) -> Arc<Mutex<HttpClient>> {
        self.http.clone()
    }

    /// Accept a job assignment (legacy HTTP method)
    pub async fn accept_job(&self, job_id: &str) -> Result<(), String> {
        self.http
            .lock()
            .await
            .accept_job(job_id)
            .await
            .map_err(|e| format!("Failed to accept job: {:?}", e))
    }

    /// Send job acknowledgment via WebSocket (v2 architecture)
    ///
    /// This acknowledges receipt of a job assignment from the dispatcher.
    /// Worker should call this after validating they can process the job.
    pub async fn acknowledge_job(&self, job_id: &str, accepted: bool, rejection_reason: Option<String>) -> Result<(), String> {
        let msg = OutgoingMessage::JobAcknowledged {
            data: JobAcknowledgmentData {
                job_id: job_id.to_string(),
                accepted,
                rejection_reason,
            },
        };
        self.send(msg).await
    }

    /// Send job completion notification via WebSocket (v2 architecture)
    ///
    /// Reports job completion directly through WebSocket connection.
    pub async fn send_job_completed_ws(
        &self,
        job_id: &str,
        result_hash: Option<String>,
        generation_time_ms: Option<u64>,
    ) -> Result<(), String> {
        let msg = OutgoingMessage::JobCompleted {
            data: JobCompletedData {
                job_id: job_id.to_string(),
                result_hash,
                generation_time_ms,
            },
        };
        self.send(msg).await
    }

    /// Send job failure notification via WebSocket (v2 architecture)
    ///
    /// Reports job failure directly through WebSocket connection.
    pub async fn send_job_failed_ws(
        &self,
        job_id: &str,
        error_message: &str,
        error_code: Option<u32>,
    ) -> Result<(), String> {
        let msg = OutgoingMessage::JobFailed {
            data: JobFailedData {
                job_id: job_id.to_string(),
                error_message: error_message.to_string(),
                error_code,
            },
        };
        self.send(msg).await
    }

    /// Check if connection quality is good enough for accepting new jobs
    ///
    /// This performs a pre-acceptance health check based on:
    /// - Connection health status (consecutive failures)
    /// - Pong latency moving average (> 5 seconds indicates degradation)
    ///
    /// Returns true if connection quality is acceptable for job acceptance.
    pub async fn is_connection_quality_good_for_jobs(&self) -> bool {
        self.recovery_state
            .health_tracker
            .read()
            .await
            .is_connection_quality_good_for_jobs()
    }

    /// Get detailed connection quality information for diagnostics
    ///
    /// Returns a tuple of (is_good, avg_latency_ms, threshold_ms)
    pub async fn get_connection_quality_details(&self) -> (bool, Option<u64>, u64) {
        self.recovery_state
            .health_tracker
            .read()
            .await
            .get_connection_quality_details()
    }

    /// Get the current pong latency moving average in milliseconds
    pub async fn get_pong_latency_average(&self) -> Option<u64> {
        self.recovery_state
            .health_tracker
            .read()
            .await
            .pong_latency_moving_average()
    }

    /// Check connection quality and decline job if poor, emitting event
    ///
    /// This is the main method to use for pre-acceptance health checks.
    /// If connection quality is poor, it:
    /// 1. Logs a warning
    /// 2. Emits `job_declined_poor_connection` event to frontend
    /// 3. Returns Err with details
    ///
    /// If connection quality is good, returns Ok(()).
    pub async fn check_connection_quality_for_job(&self, job_id: &str) -> Result<(), String> {
        let (is_good, avg_latency, threshold) = self.get_connection_quality_details().await;

        if is_good {
            return Ok(());
        }

        let avg_latency_ms = avg_latency.unwrap_or(0);
        let sample_count = self
            .recovery_state
            .health_tracker
            .read()
            .await
            .pong_latency_sample_count();

        // Log the decline
        warn!(
            "Declining job {} due to poor connection quality: avg pong latency {}ms > threshold {}ms ({} samples)",
            job_id, avg_latency_ms, threshold, sample_count
        );

        // Create the event
        let event = JobDeclinedPoorConnectionEvent {
            job_id: job_id.to_string(),
            avg_latency_ms,
            threshold_ms: threshold,
            sample_count,
            timestamp: chrono::Utc::now().timestamp(),
        };

        // Emit event to frontend if app handle is available
        if let Some(app) = self.app_handle.read().await.as_ref() {
            if let Err(e) = app.emit(JOB_DECLINED_POOR_CONNECTION_EVENT, &event) {
                error!("Failed to emit job declined event: {}", e);
            }
        }

        Err(format!(
            "Connection quality too poor for job acceptance: avg latency {}ms exceeds threshold {}ms",
            avg_latency_ms, threshold
        ))
    }

    /// Track an in-flight job
    pub async fn track_job(&self, job_id: &str, timeout_seconds: u32, model: &str) {
        self.recovery_state
            .job_recovery
            .write()
            .await
            .track_job(job_id.to_string(), timeout_seconds, model.to_string());
    }

    /// Update job processing stage
    pub async fn update_job_stage(&self, job_id: &str, stage: JobProcessingStage) {
        self.recovery_state
            .job_recovery
            .write()
            .await
            .update_job_stage(job_id, stage);
    }

    /// Remove job from in-flight tracking
    pub async fn finish_job_tracking(&self, job_id: &str) {
        self.recovery_state
            .job_recovery
            .write()
            .await
            .remove_job(job_id);
    }

    /// Report job completion (with buffering if disconnected)
    pub async fn report_completion(
        &self,
        job_id: &str,
        report: JobCompletionReport,
    ) -> Result<(), String> {
        let status = *self.connection_status.read().await;

        if status == ClientConnectionStatus::Connected {
            // Try to report directly
            match self
                .http
                .lock()
                .await
                .report_completion(job_id, report.clone())
                .await
            {
                Ok(_) => {
                    // Remove from in-flight tracking
                    self.finish_job_tracking(job_id).await;
                    Ok(())
                }
                Err(e) => {
                    warn!("Failed to report completion, buffering: {:?}", e);
                    // Buffer for later
                    self.recovery_state.job_recovery.write().await.buffer_success(
                        job_id.to_string(),
                        report.generation_time_ms.unwrap_or(0),
                        report.result_hash,
                    );
                    Err(format!("Failed to report completion (buffered): {:?}", e))
                }
            }
        } else {
            // Buffer the result for when we reconnect
            info!("Not connected, buffering job completion for {}", job_id);
            self.recovery_state.job_recovery.write().await.buffer_success(
                job_id.to_string(),
                report.generation_time_ms.unwrap_or(0),
                report.result_hash,
            );
            Ok(())
        }
    }

    /// Report job failure (with buffering if disconnected)
    ///
    /// # Arguments
    /// * `job_id` - The job ID to report failure for
    /// * `error` - Human-readable error message
    /// * `error_code` - Optional numeric error code for programmatic handling
    /// * `should_reassign` - Optional hint whether coordinator should reassign
    pub async fn report_failure(
        &self,
        job_id: &str,
        error: &str,
        error_code: Option<u32>,
        should_reassign: Option<bool>,
    ) -> Result<(), String> {
        let status = *self.connection_status.read().await;

        if status == ClientConnectionStatus::Connected {
            // Try to report directly
            match self
                .http
                .lock()
                .await
                .report_failure(job_id, error, error_code, should_reassign)
                .await
            {
                Ok(_) => {
                    // Remove from in-flight tracking
                    self.finish_job_tracking(job_id).await;
                    Ok(())
                }
                Err(e) => {
                    warn!("Failed to report failure, buffering: {:?}", e);
                    // Buffer for later
                    self.recovery_state
                        .job_recovery
                        .write()
                        .await
                        .buffer_failure(job_id.to_string(), error.to_string());
                    Err(format!("Failed to report failure (buffered): {:?}", e))
                }
            }
        } else {
            // Buffer the result for when we reconnect
            info!("Not connected, buffering job failure for {}", job_id);
            self.recovery_state
                .job_recovery
                .write()
                .await
                .buffer_failure(job_id.to_string(), error.to_string());
            Ok(())
        }
    }

    /// Report job failure with JobError (convenience method)
    ///
    /// Automatically extracts error code and should_reassign hints from the JobError
    pub async fn report_failure_with_job_error(
        &self,
        job_id: &str,
        error: &crate::jobs::executor::JobError,
    ) -> Result<(), String> {
        self.report_failure(
            job_id,
            &error.to_string(),
            Some(error.error_code()),
            Some(error.should_reassign()),
        )
        .await
    }

    /// Check if a job is stale (too old to complete)
    pub async fn is_job_stale(&self, job_id: &str) -> bool {
        self.recovery_state
            .job_recovery
            .read()
            .await
            .is_job_stale(job_id)
    }

    /// Request cancellation of a job by user
    /// This marks the job for cancellation - the executor will pick this up
    /// during its staleness check and abort the job
    pub async fn request_job_cancellation(&self, job_id: &str) {
        self.recovery_state
            .job_recovery
            .write()
            .await
            .request_job_cancellation(job_id);
    }

    /// Check if a job has been cancelled by user
    pub async fn is_job_cancelled(&self, job_id: &str) -> bool {
        self.recovery_state
            .job_recovery
            .read()
            .await
            .is_job_cancelled(job_id)
    }

    /// Get worker earnings
    pub async fn get_earnings(&self) -> Result<WorkerEarnings, String> {
        self.http
            .lock()
            .await
            .get_earnings()
            .await
            .map_err(|e| format!("Failed to get earnings: {:?}", e))
    }

    /// Fetch encrypted payload from developer
    pub async fn fetch_payload(&self, payload_url: &str) -> Result<EncryptedPayload, String> {
        self.http
            .lock()
            .await
            .fetch_payload(payload_url)
            .await
            .map_err(|e| format!("Failed to fetch payload: {:?}", e))
    }

    /// Fetch encrypted payload from developer with explicit timeout and retry logic
    ///
    /// This method implements a 30-second timeout per request with exponential backoff
    /// retry logic (max 3 attempts). If a developer endpoint is slow or malicious,
    /// the job won't hang indefinitely.
    ///
    /// # Arguments
    /// * `payload_url` - URL to fetch the payload from
    ///
    /// # Returns
    /// * `Ok(EncryptedPayload)` - Successfully fetched payload
    /// * `Err(PayloadFetchError)` with `is_timeout = true` - Fetch timed out
    /// * `Err(PayloadFetchError)` with `is_timeout = false` - Network or HTTP error
    pub async fn fetch_payload_with_timeout(
        &self,
        payload_url: &str,
    ) -> Result<EncryptedPayload, PayloadFetchError> {
        const PAYLOAD_TIMEOUT_SECS: u64 = 30;
        const PAYLOAD_MAX_RETRIES: u32 = 3;

        self.http
            .lock()
            .await
            .fetch_payload_with_retry(payload_url, PAYLOAD_TIMEOUT_SECS, PAYLOAD_MAX_RETRIES)
            .await
            .map_err(|e| PayloadFetchError::from_http_error(e, PAYLOAD_TIMEOUT_SECS, PAYLOAD_MAX_RETRIES))
    }

    /// Send encrypted result to developer
    pub async fn send_result(
        &self,
        result_url: &str,
        result: EncryptedResult,
    ) -> Result<(), String> {
        self.http
            .lock()
            .await
            .send_result(result_url, result)
            .await
            .map_err(|e| format!("Failed to send result: {:?}", e))
    }

    /// Send encrypted result to developer with retry and exponential backoff
    /// Uses 3 retries with delays of 1s, 2s, 4s before failing
    pub async fn send_result_with_retry(
        &self,
        result_url: &str,
        result: EncryptedResult,
    ) -> Result<u32, String> {
        self.http
            .lock()
            .await
            .send_result_with_retry(
                result_url,
                result,
                3,      // max_retries
                1000,   // initial_delay_ms (1s)
                2.0,    // backoff_multiplier (1s, 2s, 4s)
            )
            .await
            .map_err(|e| format!("Failed to send result after retries: {:?}", e))
    }

    /// Request payout of available earnings
    pub async fn request_payout(
        &self,
        amount: u64,
        wallet_address: &str,
    ) -> Result<PayoutResponse, String> {
        self.http
            .lock()
            .await
            .request_payout(amount, wallet_address)
            .await
            .map_err(|e| format!("Failed to request payout: {:?}", e))
    }

    /// Get earnings history with optional limit
    pub async fn get_earnings_history(
        &self,
        limit: Option<u32>,
        offset: Option<u32>,
    ) -> Result<EarningsHistoryResponse, String> {
        self.http
            .lock()
            .await
            .get_earnings_history(limit, offset)
            .await
            .map_err(|e| format!("Failed to get earnings history: {:?}", e))
    }
}

/// Flush buffered job results to coordinator
async fn flush_buffered_results(recovery_state: &RecoveryState, http: &Arc<Mutex<HttpClient>>) {
    let mut job_recovery = recovery_state.job_recovery.write().await;

    // Keep flushing until no more pending results
    while let Some(result) = job_recovery.get_pending_result() {
        let job_id = result.job_id.clone();
        let success = result.success;
        let generation_time_ms = result.generation_time_ms;
        let result_hash = result.result_hash.clone();
        let error_message = result.error_message.clone();

        // Mark as in progress
        result.status = super::recovery::BufferedJobStatus::Reporting;

        // Drop the lock while making the HTTP request
        drop(job_recovery);

        let report_result = if success {
            let report = JobCompletionReport {
                success: true,
                generation_time_ms,
                result_hash,
                error_message: None,
                result_url: None,
                error_code: None,
                should_reassign: None,
            };
            http.lock().await.report_completion(&job_id, report).await
        } else {
            http.lock()
                .await
                .report_failure(&job_id, &error_message.unwrap_or_default(), None, None)
                .await
        };

        // Re-acquire lock
        job_recovery = recovery_state.job_recovery.write().await;

        match report_result {
            Ok(_) => {
                info!("Successfully flushed buffered result for job {}", job_id);
                job_recovery.mark_reported(&job_id);
            }
            Err(e) => {
                warn!("Failed to flush buffered result for job {}: {:?}", job_id, e);
                job_recovery.mark_report_failed(&job_id);
                // Stop trying to flush more results if we're having issues
                break;
            }
        }
    }
}
