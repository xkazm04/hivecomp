//! Hive Headless GPU Worker
//!
//! A headless binary that runs on cloud GPU instances (e.g. DO RTX 4000 Ada)
//! with full E2E encrypted inference pipeline. No GUI required.
//!
//! Pipeline: register → connect WS → receive job → generate keypair →
//!           derive shared secret → fetch+decrypt prompt → run sd.cpp →
//!           encrypt result → upload → report completion

mod config;
mod health;
mod inference;
mod ws_client;

use std::net::SocketAddr;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use hive_core::crypto::{
    decrypt_prompt, encrypt_image, JobKeyPair,
};
use reqwest::Client;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tokio::sync::watch;
use tracing::{error, info, warn};

use config::Config;
use health::{health_router, HealthState};
use inference::{run_inference, InferenceParams};
use ws_client::{JobAssignment, WsClient, WsOutMessage};

/// Response from coordinator worker registration.
#[derive(Debug, Deserialize)]
struct RegisterResponse {
    id: String,
    node_id: String,
    token: String,
}

/// Encrypted payload fetched from payload_url (E2E mode).
#[derive(Debug, Deserialize)]
struct EncryptedPayload {
    encrypted_prompt: String,
    nonce: String,
    #[serde(default)]
    encrypted_negative: Option<String>,
    #[serde(default)]
    seed: Option<i64>,
}

/// Result payload uploaded to result_url.
#[derive(Debug, serde::Serialize)]
struct EncryptedResult {
    job_id: String,
    success: bool,
    encrypted_image: Option<String>,
    nonce: String,
    worker_pubkey: String,
    generation_time_ms: u64,
    error: Option<String>,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    // Initialize tracing
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "hive_headless=info,warn".into()),
        )
        .json()
        .init();

    let cfg = Config::from_env();
    info!(
        node_id = cfg.node_id,
        region = cfg.region,
        gpu = cfg.gpu_name,
        "Starting headless GPU worker"
    );

    // Ensure output directory exists
    tokio::fs::create_dir_all(&cfg.outputs_dir).await?;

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

    // Determine supported models by scanning models directory
    let supported_models = scan_supported_models(&cfg.models_dir);
    if supported_models.is_empty() {
        warn!(
            models_dir = %cfg.models_dir.display(),
            "No model files found — worker will register but cannot process jobs"
        );
    } else {
        info!(models = ?supported_models, "Detected models");
    }

    // Register with coordinator
    let http = Client::new();
    let register_url = format!("{}/v1/workers/register", cfg.coordinator_url);

    info!(url = register_url, "Registering with coordinator");
    let reg_resp = http
        .post(&register_url)
        .json(&serde_json::json!({
            "node_id": cfg.node_id,
            "gpu_name": cfg.gpu_name,
            "gpu_vram_mb": cfg.gpu_vram_mb,
            "gpu_vendor": "nvidia",
            "supported_models": supported_models,
            "max_resolution": 2048,
            "region": cfg.region,
            "worker_type": "cloud_gpu",
            "supports_encryption": true,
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

                        // Mark unavailable during processing
                        ws.is_available.store(false, Ordering::Relaxed);

                        process_job(assignment, &cfg, &http, ws.tx.clone(), health_state.clone()).await;

                        // Mark available again
                        ws.is_available.store(true, Ordering::Relaxed);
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

    // Graceful shutdown
    info!("Waiting for active jobs to complete (30s grace period)");
    let grace_start = Instant::now();
    while health_state.active_jobs.load(Ordering::Relaxed) > 0
        && grace_start.elapsed().as_secs() < 30
    {
        tokio::time::sleep(std::time::Duration::from_secs(1)).await;
    }

    info!("Headless GPU worker stopped");
    Ok(())
}

/// Process a single job with full E2E encryption pipeline.
async fn process_job(
    assignment: JobAssignment,
    cfg: &Config,
    http: &Client,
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

    let result = process_job_inner(&assignment, cfg, http, &job_id).await;

    match result {
        Ok((image_hash, gen_time_ms)) => {
            let _ = ws_tx
                .send(WsOutMessage::JobCompleted {
                    job_id: job_id.clone(),
                    success: true,
                    result_hash: Some(image_hash),
                    generation_time_ms: Some(gen_time_ms),
                    error_message: None,
                })
                .await;

            health.jobs_processed.fetch_add(1, Ordering::Relaxed);
            info!(
                job_id = job_id,
                elapsed_ms = start.elapsed().as_millis() as u64,
                "Job completed successfully"
            );
        }
        Err(e) => {
            error!(job_id = job_id, error = %e, "Job failed");
            let _ = ws_tx
                .send(WsOutMessage::JobCompleted {
                    job_id: job_id.clone(),
                    success: false,
                    result_hash: None,
                    generation_time_ms: None,
                    error_message: Some(e),
                })
                .await;

            health.jobs_failed.fetch_add(1, Ordering::Relaxed);
        }
    }

    health.active_jobs.fetch_sub(1, Ordering::Relaxed);
}

/// Inner job processing with E2E encryption.
/// Returns (result_hash, generation_time_ms) on success.
async fn process_job_inner(
    assignment: &JobAssignment,
    cfg: &Config,
    http: &Client,
    job_id: &str,
) -> Result<(String, u64), String> {
    let start = Instant::now();

    // Step 1: Generate ephemeral X25519 keypair for this job
    let mut keypair = JobKeyPair::generate_for_job(job_id);
    info!(
        job_id = job_id,
        key_id = keypair.audit_info().key_id,
        "Generated ephemeral keypair"
    );

    // Step 2: Derive shared secret from developer's public key
    let developer_pubkey = assignment
        .developer_pubkey
        .as_deref()
        .ok_or_else(|| "Missing developer_pubkey for E2E job".to_string())?;

    let shared_secret = keypair
        .derive_shared_secret(developer_pubkey)
        .map_err(|e| {
            keypair.destroy();
            format!("Key exchange failed: {:?}", e)
        })?;

    // Step 3: Fetch encrypted payload
    info!(job_id = job_id, "Fetching encrypted payload");
    let payload = fetch_encrypted_payload(http, &assignment.payload_url)
        .await
        .map_err(|e| {
            keypair.destroy();
            format!("Payload fetch failed: {}", e)
        })?;

    // Step 4: Decrypt prompt
    let prompt = decrypt_prompt(&payload.encrypted_prompt, &payload.nonce, &shared_secret)
        .map_err(|e| {
            keypair.destroy();
            format!("Prompt decryption failed: {:?}", e)
        })?;

    let negative_prompt = if let Some(ref enc_neg) = payload.encrypted_negative {
        Some(
            decrypt_prompt(enc_neg, &payload.nonce, &shared_secret)
                .map_err(|e| format!("Negative prompt decryption failed: {:?}", e))?,
        )
    } else {
        None
    };

    info!(job_id = job_id, "Prompt decrypted, starting inference");

    // Step 5: Run sd.cpp inference
    let inference_params = InferenceParams {
        model: assignment.model.clone(),
        prompt,
        negative_prompt,
        width: assignment.width,
        height: assignment.height,
        steps: assignment.steps,
        cfg_scale: assignment.cfg_scale,
        sampler: assignment.sampler.clone(),
        seed: payload.seed.or(assignment.seed).unwrap_or(42),
    };

    let image_bytes = run_inference(
        &cfg.bin_dir,
        &cfg.models_dir,
        &cfg.outputs_dir,
        job_id,
        &inference_params,
    )
    .await?;

    // Step 6: Compute result hash (on plaintext image)
    let mut hasher = Sha256::new();
    hasher.update(&image_bytes);
    let result_hash = format!("sha256:{}", hex::encode(hasher.finalize()));

    // Step 7: Encrypt image with shared secret
    let (encrypted_image_b64, nonce_b64) =
        encrypt_image(&image_bytes, &shared_secret)
            .map_err(|e| format!("Image encryption failed: {:?}", e))?;

    // Step 8: Zeroize shared secret (no longer needed)
    drop(shared_secret);

    let generation_time_ms = start.elapsed().as_millis() as u64;

    // Step 9: Upload encrypted result to result_url
    let result_payload = EncryptedResult {
        job_id: job_id.to_string(),
        success: true,
        encrypted_image: Some(encrypted_image_b64),
        nonce: nonce_b64,
        worker_pubkey: keypair.public_key_base64(),
        generation_time_ms,
        error: None,
    };

    upload_result(http, &assignment.result_url, &result_payload).await?;

    // Step 10: Destroy ephemeral keypair
    info!(
        job_id = job_id,
        key_id = keypair.audit_info().key_id,
        "Destroying ephemeral keypair"
    );
    keypair.destroy();

    Ok((result_hash, generation_time_ms))
}

/// Fetch the encrypted JSON payload from the payload URL.
async fn fetch_encrypted_payload(
    http: &Client,
    payload_url: &str,
) -> Result<EncryptedPayload, String> {
    let resp = http
        .get(payload_url)
        .timeout(std::time::Duration::from_secs(30))
        .send()
        .await
        .map_err(|e| format!("HTTP request failed: {}", e))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Payload fetch failed ({}): {}", status, body));
    }

    resp.json::<EncryptedPayload>()
        .await
        .map_err(|e| format!("Failed to parse payload JSON: {}", e))
}

/// Upload encrypted result to the result URL with retry.
async fn upload_result(
    http: &Client,
    result_url: &str,
    result: &EncryptedResult,
) -> Result<(), String> {
    let mut last_error = String::new();

    for attempt in 0..3 {
        if attempt > 0 {
            let delay = Duration::from_secs(1 << attempt);
            info!(
                job_id = result.job_id,
                attempt = attempt + 1,
                delay_secs = delay.as_secs(),
                "Retrying result upload"
            );
            tokio::time::sleep(delay).await;
        }

        match http
            .post(result_url)
            .json(result)
            .timeout(std::time::Duration::from_secs(30))
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                if attempt > 0 {
                    info!(
                        job_id = result.job_id,
                        attempt = attempt + 1,
                        "Result uploaded on retry"
                    );
                }
                return Ok(());
            }
            Ok(resp) => {
                let body = resp.text().await.unwrap_or_default();
                last_error = format!("Upload failed: {}", body);
                warn!(
                    job_id = result.job_id,
                    attempt = attempt + 1,
                    error = last_error,
                    "Result upload attempt failed"
                );
            }
            Err(e) => {
                last_error = format!("Upload request failed: {}", e);
                warn!(
                    job_id = result.job_id,
                    attempt = attempt + 1,
                    error = last_error,
                    "Result upload attempt failed"
                );
            }
        }
    }

    Err(format!(
        "Failed to upload result after 3 attempts: {}",
        last_error
    ))
}

/// Scan models directory for supported model files.
fn scan_supported_models(models_dir: &std::path::Path) -> Vec<String> {
    use hive_core::jobs::model_config;

    let known_models = ["flux-schnell", "flux-dev", "sdxl-turbo", "sd-1.5"];
    let mut found = Vec::new();

    if !models_dir.exists() {
        return found;
    }

    let entries: Vec<_> = std::fs::read_dir(models_dir)
        .ok()
        .map(|rd| rd.flatten().collect())
        .unwrap_or_default();

    for model_id in &known_models {
        // Check if any file matches this model name
        for entry in &entries {
            let name = entry
                .path()
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();

            let normalized = model_id.replace('-', "_");
            if name == *model_id
                || name == normalized
                || name == model_id.replace('-', "")
            {
                // Verify we have a config for this model
                if model_config::get_model_config(model_id).is_some() {
                    found.push(model_id.to_string());
                    break;
                }
            }
        }
    }

    found
}
