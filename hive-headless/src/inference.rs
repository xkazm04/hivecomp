//! sd.cpp inference runner for the headless worker.
//!
//! Executes stable diffusion inference using the sd.cpp binary,
//! with timeout management and output validation.

use std::path::{Path, PathBuf};
use std::time::Duration;

use hive_core::jobs::model_config::get_model_config;
use tokio::process::Command;
use tokio::time::timeout;
use tracing::{error, info, warn};

/// Maximum inference timeout (10 minutes)
const MAX_INFERENCE_TIMEOUT_SECS: u64 = 600;
/// Base timeout per step in milliseconds
const BASE_MS_PER_STEP: u64 = 1500;
/// Minimum inference timeout (30 seconds)
const MIN_INFERENCE_TIMEOUT_SECS: u64 = 30;
/// Minimum valid output file size (1KB)
const MIN_OUTPUT_FILE_SIZE: u64 = 1024;
/// Maximum valid output file size (50MB)
const MAX_OUTPUT_FILE_SIZE: u64 = 50 * 1024 * 1024;

/// Inference parameters for a job.
pub struct InferenceParams {
    pub model: String,
    pub prompt: String,
    pub negative_prompt: Option<String>,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub cfg_scale: f64,
    pub sampler: String,
    pub seed: i64,
}

/// Run sd.cpp inference and return the generated image bytes.
pub async fn run_inference(
    bin_dir: &Path,
    models_dir: &Path,
    outputs_dir: &Path,
    job_id: &str,
    params: &InferenceParams,
) -> Result<Vec<u8>, String> {
    let binary_path = bin_dir.join("sd");
    if !binary_path.exists() {
        return Err("sd.cpp binary not found".to_string());
    }

    // Find model file
    let model_path = find_model_path(models_dir, &params.model)?;

    let output_path = outputs_dir.join(format!("job_{}.png", job_id));

    // Build command arguments
    let model_cfg = get_model_config(&params.model);
    let use_diffusion_flag = model_cfg.map_or(false, |c| c.use_diffusion_model_flag);

    let mut args = vec![];

    // Use --diffusion-model for GGUF/split-architecture models, -m for single-file safetensors
    if use_diffusion_flag {
        args.push("--diffusion-model".to_string());
    } else {
        args.push("-m".to_string());
    }
    args.push(model_path.to_string_lossy().to_string());

    args.extend_from_slice(&[
        "-p".to_string(),
        params.prompt.clone(),
        "-W".to_string(),
        params.width.to_string(),
        "-H".to_string(),
        params.height.to_string(),
        "--steps".to_string(),
        params.steps.to_string(),
        "--cfg-scale".to_string(),
        params.cfg_scale.to_string(),
        "--sampling-method".to_string(),
        params.sampler.clone(),
        "-s".to_string(),
        params.seed.to_string(),
        "-o".to_string(),
        output_path.to_string_lossy().to_string(),
        "-v".to_string(),
    ]);

    if let Some(ref neg) = params.negative_prompt {
        args.push("-n".to_string());
        args.push(neg.clone());
    }

    // Add shared dependency flags (text encoders, VAE) - only if files exist on disk
    let shared_dir = models_dir.join("shared");
    if let Some(cfg) = model_cfg {
        let clip_l_path = shared_dir.join("clip_l.safetensors");
        if cfg.needs_clip_l && clip_l_path.exists() {
            args.push("--clip_l".to_string());
            args.push(clip_l_path.to_string_lossy().to_string());
        }
        let clip_g_path = shared_dir.join("clip_g.safetensors");
        if cfg.needs_clip_g && clip_g_path.exists() {
            args.push("--clip_g".to_string());
            args.push(clip_g_path.to_string_lossy().to_string());
        }
        let t5xxl_path = shared_dir.join("t5xxl_fp8_e4m3fn.safetensors");
        if cfg.needs_t5xxl && t5xxl_path.exists() {
            args.push("--t5xxl".to_string());
            args.push(t5xxl_path.to_string_lossy().to_string());
        }
        let vae_path = shared_dir.join("ae.sft");
        if cfg.needs_vae && vae_path.exists() {
            args.push("--vae".to_string());
            args.push(vae_path.to_string_lossy().to_string());
        }
        if cfg.clip_on_cpu && (clip_l_path.exists() || clip_g_path.exists()) {
            args.push("--clip-on-cpu".to_string());
        }
    }

    // Calculate timeout
    let inference_timeout = calculate_timeout(params.steps, params.width, params.height);

    info!(
        job_id = job_id,
        model = params.model,
        timeout_secs = inference_timeout.as_secs(),
        "Running sd.cpp inference"
    );

    // Spawn sd.cpp process
    let result = timeout(inference_timeout, async {
        let output = Command::new(&binary_path)
            .args(&args)
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()
            .map_err(|e| format!("Failed to spawn sd.cpp: {}", e))?
            .wait_with_output()
            .await
            .map_err(|e| format!("Failed to wait for sd.cpp: {}", e))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            error!(job_id = job_id, stderr = %stderr, "sd.cpp failed");
            return Err(format!(
                "sd.cpp exited with code {:?}: {}",
                output.status.code(),
                stderr.chars().take(500).collect::<String>()
            ));
        }

        Ok(())
    })
    .await;

    match result {
        Ok(Ok(())) => {}
        Ok(Err(e)) => return Err(e),
        Err(_) => {
            warn!(job_id = job_id, "Inference timed out");
            return Err(format!(
                "Inference timed out after {}s",
                inference_timeout.as_secs()
            ));
        }
    }

    // Validate output file
    validate_output_file(&output_path)?;

    // Read generated image
    let image_bytes = tokio::fs::read(&output_path)
        .await
        .map_err(|e| format!("Failed to read output image: {}", e))?;

    // Cleanup temp file
    let _ = tokio::fs::remove_file(&output_path).await;

    info!(
        job_id = job_id,
        size_bytes = image_bytes.len(),
        "Inference completed"
    );

    Ok(image_bytes)
}

/// Find the model file path by model identifier.
fn find_model_path(models_dir: &Path, model: &str) -> Result<PathBuf, String> {
    if !models_dir.exists() {
        return Err(format!(
            "Models directory does not exist: {}",
            models_dir.display()
        ));
    }

    // Try common file patterns for model names
    let patterns = vec![
        format!("{}.safetensors", model),
        format!("{}.ckpt", model),
        format!("{}.gguf", model),
        // Also try with hyphens/underscores swapped
        format!("{}.safetensors", model.replace('-', "_")),
        format!("{}.safetensors", model.replace('_', "-")),
    ];

    for pattern in &patterns {
        let path = models_dir.join(pattern);
        if path.exists() {
            return Ok(path);
        }
    }

    // Try searching subdirectories
    if let Ok(entries) = std::fs::read_dir(models_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if let Some(name) = path.file_stem().and_then(|s| s.to_str()) {
                if name.eq_ignore_ascii_case(model)
                    || name.eq_ignore_ascii_case(&model.replace('-', "_"))
                    || name.eq_ignore_ascii_case(&model.replace('_', "-"))
                {
                    return Ok(path);
                }
            }
        }
    }

    Err(format!(
        "Model '{}' not found in {}. Searched: {:?}",
        model,
        models_dir.display(),
        patterns
    ))
}

/// Calculate inference timeout based on steps and resolution.
fn calculate_timeout(steps: u32, width: u32, height: u32) -> Duration {
    let pixels = (width as u64) * (height as u64);
    let base_pixels: u64 = 512 * 512;
    let resolution_multiplier = (pixels as f64 / base_pixels as f64).sqrt().max(1.0);

    let timeout_ms = (BASE_MS_PER_STEP as f64 * steps as f64 * resolution_multiplier) as u64;
    let timeout_secs = (timeout_ms / 1000)
        .max(MIN_INFERENCE_TIMEOUT_SECS)
        .min(MAX_INFERENCE_TIMEOUT_SECS);

    Duration::from_secs(timeout_secs)
}

/// Validate that the output file exists and has a reasonable size.
fn validate_output_file(path: &Path) -> Result<(), String> {
    let metadata = std::fs::metadata(path)
        .map_err(|e| format!("Output file not found: {}", e))?;

    let size = metadata.len();
    if size < MIN_OUTPUT_FILE_SIZE {
        return Err(format!(
            "Output file too small ({} bytes), may be corrupted",
            size
        ));
    }
    if size > MAX_OUTPUT_FILE_SIZE {
        return Err(format!(
            "Output file too large ({} bytes), may be corrupted",
            size
        ));
    }

    Ok(())
}
