//! Hive Serverless Gateway Worker
//!
//! A lightweight service that registers as a worker with the Hive coordinator,
//! receives `transport_only` jobs via WebSocket, calls DO Gradient AI (fal-ai)
//! for inference, and delivers plaintext results back.
//!
//! No GPU, no sd.cpp, no E2E encryption required.

mod config;
mod do_client;
mod health;
mod model_mapping;
mod url_safety;
mod ws_client;

use std::net::SocketAddr;
use std::sync::atomic::Ordering;
use std::time::Instant;

use reqwest::Client;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tokio::sync::watch;
use tracing::{error, info, warn};

use config::Config;
use do_client::DoClient;
use health::{health_router, HealthState};
use model_mapping::build_fal_params;
use url_safety::UrlSafetyPolicy;
use ws_client::{JobAssignment, WsClient, WsOutMessage};

/// Response from coordinator worker registration.
#[derive(Debug, Deserialize)]
struct RegisterResponse {
    id: String,
    node_id: String,
    token: String,
}

/// Plaintext job payload fetched from payload_url (transport_only mode).
#[derive(Debug, Deserialize)]
struct PlaintextPayload {
    prompt: String,
    #[serde(default)]
    negative_prompt: Option<String>,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    // Initialize tracing
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "hive_serverless_gateway=info,warn".into()),
        )
        .json()
        .init();

    let cfg = Config::from_env();
    info!(node_id = cfg.node_id, region = cfg.region, "Starting serverless gateway");
    if cfg.url_safety.has_allow_list() {
        info!("Outbound URL safety: allow-list mode (GATEWAY_ALLOWED_UPSTREAM_HOSTS configured)");
    } else {
        info!("Outbound URL safety: deny-list mode (loopback/link-local/private ranges blocked)");
    }

    // SSRF policy for untrusted job-supplied URLs (payload_url / result_url).
    let url_safety = cfg.url_safety.clone();

    // Shutdown signal
    let (shutdown_tx, shutdown_rx) = watch::channel(false);

    // Health state
    let health_state = HealthState::new();

    // Start health server
    let health_addr: SocketAddr = ([0, 0, 0, 0], cfg.health_port).into();
    let health_app = health_router(health_state.clone());
    let health_listener = tokio::net::TcpListener::bind(health_addr).await?;
    info!(port = cfg.health_port, "Health server listening");
    let mut shutdown_health = shutdown_rx.clone();
    tokio::spawn(async move {
        axum::serve(health_listener, health_app)
            .with_graceful_shutdown(async move {
                let _ = shutdown_health.changed().await;
            })
            .await
            .ok();
    });

    // Register with coordinator
    let http = Client::new();
    let register_url = format!("{}/v1/workers/register", cfg.coordinator_url);
    let supported_models = vec!["sdxl-turbo".to_string(), "flux-schnell".to_string()];

    info!(url = register_url, "Registering with coordinator");
    let reg_resp = http
        .post(&register_url)
        .json(&serde_json::json!({
            "node_id": cfg.node_id,
            "gpu_name": "DO Gradient AI",
            "gpu_vram_mb": 0,
            "gpu_vendor": "cloud",
            "supported_models": supported_models,
            "max_resolution": 2048,
            "region": cfg.region,
            "worker_type": "serverless",
            "supports_encryption": false,
        }))
        .send()
        .await?;

    if !reg_resp.status().is_success() {
        let body = reg_resp.text().await?;
        error!(body = body, "Failed to register with coordinator");
        return Err(format!("Registration failed: {}", body).into());
    }

    let registration: RegisterResponse = reg_resp.json().await?;
    info!(
        worker_id = registration.id,
        node_id = registration.node_id,
        "Registered with coordinator"
    );

    // Create DO API client
    let do_client = DoClient::new(
        cfg.do_api_key.clone(),
        cfg.max_concurrent,
        cfg.rate_limit_rpm,
    );

    // Connect to dispatcher WebSocket
    let mut ws = WsClient::connect(
        &cfg.dispatcher_url,
        &registration.token,
        supported_models,
        shutdown_rx.clone(),
    )
    .await?;

    info!("Connected to dispatcher, entering job processing loop");

    // Job processing loop
    let mut shutdown_main = shutdown_rx.clone();
    loop {
        tokio::select! {
            job = ws.job_rx.recv() => {
                match job {
                    Some(assignment) => {
                        let job_id = assignment.job_id.clone();

                        // Acknowledge the job
                        let _ = ws.tx.send(WsOutMessage::JobAcknowledged {
                            job_id: job_id.clone(),
                            accepted: true,
                        }).await;

                        // Process in background
                        let tx = ws.tx.clone();
                        let hs = health_state.clone();
                        process_job(assignment, &do_client, &http, &url_safety, tx, hs).await;
                    }
                    None => {
                        warn!("Job channel closed, exiting");
                        break;
                    }
                }
            }
            _ = shutdown_main.changed() => {
                info!("Shutdown signal received");
                break;
            }
            _ = tokio::signal::ctrl_c() => {
                info!("Ctrl+C received, shutting down");
                let _ = shutdown_tx.send(true);
                break;
            }
        }
    }

    // Graceful shutdown: wait briefly for active jobs
    info!("Waiting for active jobs to complete (30s grace period)");
    tokio::time::sleep(std::time::Duration::from_secs(2)).await;

    info!("Serverless gateway stopped");
    Ok(())
}

/// Process a single job assignment.
async fn process_job(
    assignment: JobAssignment,
    do_client: &DoClient,
    http: &Client,
    url_safety: &UrlSafetyPolicy,
    ws_tx: tokio::sync::mpsc::Sender<WsOutMessage>,
    health: HealthState,
) {
    let job_id = assignment.job_id.clone();
    let start = Instant::now();

    health.active_jobs.fetch_add(1, Ordering::Relaxed);

    // Notify job started
    let _ = ws_tx
        .send(WsOutMessage::JobStarted {
            job_id: job_id.clone(),
        })
        .await;

    // Step 1: Fetch plaintext payload
    let payload = match fetch_payload(http, url_safety, &assignment.payload_url).await {
        Ok(p) => p,
        Err(e) => {
            error!(job_id = job_id, error = %e, "Failed to fetch payload");
            report_failure(&ws_tx, &job_id, &format!("Payload fetch failed: {}", e), &health).await;
            return;
        }
    };

    // Step 2: Map to fal-ai parameters
    let (fal_model_id, fal_params) = match build_fal_params(
        &payload.prompt,
        payload.negative_prompt.as_deref(),
        assignment.width,
        assignment.height,
        assignment.steps,
        assignment.cfg_scale,
        &assignment.model,
    ) {
        Some(r) => r,
        None => {
            error!(job_id = job_id, model = assignment.model, "Unsupported model for serverless");
            report_failure(&ws_tx, &job_id, "Unsupported model for serverless", &health).await;
            return;
        }
    };

    // Step 3: Call DO Gradient API
    let image_bytes = match do_client.generate_image(&fal_model_id, &fal_params).await {
        Ok(bytes) => bytes,
        Err(e) => {
            error!(job_id = job_id, error = %e, "DO API inference failed");
            report_failure(&ws_tx, &job_id, &format!("Inference failed: {}", e), &health).await;
            return;
        }
    };

    // Step 4: Compute result hash
    let mut hasher = Sha256::new();
    hasher.update(&image_bytes);
    let result_hash = format!("sha256:{}", hex::encode(hasher.finalize()));

    // Step 5: Upload result to result_url
    if let Err(e) = upload_result(http, url_safety, &assignment.result_url, &image_bytes).await {
        error!(job_id = job_id, error = %e, "Failed to upload result");
        report_failure(&ws_tx, &job_id, &format!("Result upload failed: {}", e), &health).await;
        return;
    }

    let elapsed_ms = start.elapsed().as_millis() as u64;

    // Step 6: Report completion
    let _ = ws_tx
        .send(WsOutMessage::JobCompleted {
            job_id: job_id.clone(),
            success: true,
            result_hash: Some(result_hash),
            generation_time_ms: Some(elapsed_ms),
            error_message: None,
        })
        .await;

    health.active_jobs.fetch_sub(1, Ordering::Relaxed);
    health.jobs_processed.fetch_add(1, Ordering::Relaxed);

    info!(job_id = job_id, elapsed_ms = elapsed_ms, "Job completed successfully");
}

/// Fetch the plaintext JSON payload from the developer's payload URL.
///
/// `payload_url` is supplied by the dispatcher/developer and is UNTRUSTED, so
/// it is validated against the SSRF policy and fails closed before any request
/// is made.
async fn fetch_payload(
    http: &Client,
    url_safety: &UrlSafetyPolicy,
    payload_url: &str,
) -> Result<PlaintextPayload, Box<dyn std::error::Error + Send + Sync>> {
    let safe_url = url_safety.validate(payload_url)?;
    let resp = http.get(safe_url).send().await?;
    if !resp.status().is_success() {
        let body = resp.text().await?;
        return Err(format!("Payload fetch failed ({}): {}", payload_url, body).into());
    }
    let payload: PlaintextPayload = resp.json().await?;
    Ok(payload)
}

/// Upload result image bytes to the developer's result URL.
///
/// `result_url` is supplied by the dispatcher/developer and is UNTRUSTED, so it
/// is validated against the SSRF policy and fails closed before any request.
async fn upload_result(
    http: &Client,
    url_safety: &UrlSafetyPolicy,
    result_url: &str,
    image_bytes: &[u8],
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let safe_url = url_safety.validate(result_url)?;
    let resp = http
        .post(safe_url)
        .header("Content-Type", "image/png")
        .body(image_bytes.to_vec())
        .send()
        .await?;

    if !resp.status().is_success() {
        let body = resp.text().await?;
        return Err(format!("Result upload failed: {}", body).into());
    }
    Ok(())
}

/// Report a job failure over WebSocket and update health metrics.
async fn report_failure(
    ws_tx: &tokio::sync::mpsc::Sender<WsOutMessage>,
    job_id: &str,
    error_message: &str,
    health: &HealthState,
) {
    let _ = ws_tx
        .send(WsOutMessage::JobCompleted {
            job_id: job_id.to_string(),
            success: false,
            result_hash: None,
            generation_time_ms: None,
            error_message: Some(error_message.to_string()),
        })
        .await;

    health.active_jobs.fetch_sub(1, Ordering::Relaxed);
    health.jobs_failed.fetch_add(1, Ordering::Relaxed);
}
