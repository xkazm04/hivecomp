use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::time::timeout;
use tracing::instrument;

use crate::errors::AppError;
use crate::jobs::model_config::get_model_config;

/// Maximum test generation timeout in seconds (10 minutes)
/// Flux Dev and other large models can take a long time
const MAX_TEST_GENERATION_TIMEOUT_SECS: u64 = 600;
/// Base timeout per step in seconds (flux models are slower)
const BASE_TIMEOUT_PER_STEP_SECS: u64 = 15;

/// Test generation result
#[derive(Debug, Clone, serde::Serialize)]
pub struct TestGenerationResult {
    pub model_id: String,
    pub image_path: String,
    pub image_base64: String,
    pub generation_time_ms: u64,
    pub success: bool,
    pub error: Option<String>,
}

/// Generation progress event
#[derive(Debug, Clone, serde::Serialize)]
pub struct GenerationProgressEvent {
    pub model_id: String,
    pub stage: String, // "loading", "generating", "decoding", "complete", "error"
    pub current_step: u32,
    pub total_steps: u32,
    pub message: String,
}

/// Get the app data directory
fn get_app_data_dir() -> Result<PathBuf, String> {
    if let Some(proj_dirs) = directories::ProjectDirs::from("io", "gpuhive", "GPU Hive") {
        let data_dir = proj_dirs.data_dir().to_path_buf();
        if !data_dir.exists() {
            std::fs::create_dir_all(&data_dir)
                .map_err(|e| AppError::directory_create_failed(
                    &data_dir.to_string_lossy(),
                    &e.to_string(),
                    "get_app_data_dir"
                ).to_error_string())?;
        }
        Ok(data_dir)
    } else {
        Err(AppError::app_data_dir_not_found().to_error_string())
    }
}

/// Get the models directory
fn get_models_directory() -> Result<PathBuf, String> {
    let data_dir = get_app_data_dir()?;
    let models_dir = data_dir.join("models");
    if !models_dir.exists() {
        std::fs::create_dir_all(&models_dir)
            .map_err(|e| AppError::directory_create_failed(
                &models_dir.to_string_lossy(),
                &e.to_string(),
                "get_models_directory"
            ).to_error_string())?;
    }
    Ok(models_dir)
}

/// Get the outputs directory
fn get_outputs_directory() -> Result<PathBuf, String> {
    let data_dir = get_app_data_dir()?;
    let outputs_dir = data_dir.join("outputs").join("test");
    if !outputs_dir.exists() {
        std::fs::create_dir_all(&outputs_dir)
            .map_err(|e| AppError::directory_create_failed(
                &outputs_dir.to_string_lossy(),
                &e.to_string(),
                "get_outputs_directory"
            ).to_error_string())?;
    }
    Ok(outputs_dir)
}

/// Get the bin directory where sd.cpp binaries are stored
fn get_bin_directory() -> Result<PathBuf, String> {
    let data_dir = get_app_data_dir()?;
    let bin_dir = data_dir.join("bin");
    if !bin_dir.exists() {
        std::fs::create_dir_all(&bin_dir)
            .map_err(|e| AppError::directory_create_failed(
                &bin_dir.to_string_lossy(),
                &e.to_string(),
                "get_bin_directory"
            ).to_error_string())?;
    }
    Ok(bin_dir)
}

/// Find the sd.cpp binary
fn find_sd_binary() -> Result<PathBuf, String> {
    let bin_dir = get_bin_directory()?;

    // Try CUDA version first (for NVIDIA GPUs)
    let cuda_binary = bin_dir.join("sd.exe");
    if cuda_binary.exists() {
        return Ok(cuda_binary);
    }

    // Try sd-cuda.exe
    let cuda_named = bin_dir.join("sd-cuda.exe");
    if cuda_named.exists() {
        return Ok(cuda_named);
    }

    // Try Vulkan version (for AMD/Intel)
    let vulkan_binary = bin_dir.join("sd-vulkan.exe");
    if vulkan_binary.exists() {
        return Ok(vulkan_binary);
    }

    Err(AppError::inference_binary_not_found(&bin_dir.to_string_lossy(), "find_sd_binary")
        .with_detail("hint", "Download from https://github.com/leejet/stable-diffusion.cpp/releases")
        .to_error_string())
}

/// Run a test image generation using sd.cpp
#[tauri::command]
#[instrument(skip(app), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn run_test_generation(
    app: AppHandle,
    model_id: String,
    model_filename: String,
    model_type: String,
    prompt: String,
    width: u32,
    height: u32,
    steps: u32,
) -> Result<TestGenerationResult, String> {
    tracing::info!("Starting test generation for model: {} ({}) at {}x{} with {} steps", model_id, model_type, width, height, steps);

    let start_time = std::time::Instant::now();

    // Find the sd.cpp binary
    let sd_binary = find_sd_binary()?;

    // Get model path
    let models_dir = get_models_directory()?;
    let model_path = models_dir.join(&model_filename);

    if !model_path.exists() {
        return Err(AppError::model_not_found(&model_id, "run_test_generation")
            .with_detail("path", model_path.to_string_lossy().to_string())
            .to_error_string());
    }

    // Get output path
    let outputs_dir = get_outputs_directory()?;
    let output_filename = format!("test_{}_{}.png", model_id, chrono::Utc::now().timestamp());
    let output_path = outputs_dir.join(&output_filename);

    // Get model config for proper generation parameters
    let model_cfg = get_model_config(&model_type);
    let cfg_scale = model_cfg.map_or(7.0, |c| c.cfg_scale);
    let supports_negative = model_cfg.map_or(false, |c| c.supports_negative_prompt);
    let sampler = model_cfg.map_or("euler", |c| c.sampler);
    let scheduler = model_cfg.map_or("normal", |c| c.scheduler);

    // Emit loading progress
    let _ = app.emit("generation-progress", GenerationProgressEvent {
        model_id: model_id.clone(),
        stage: "loading".to_string(),
        current_step: 0,
        total_steps: steps,
        message: "Loading model...".to_string(),
    });

    // Build command arguments
    let seed: u32 = rand::random();
    let mut args = vec![
        "-m".to_string(), model_path.to_string_lossy().to_string(),
        "-p".to_string(), prompt,
        "-o".to_string(), output_path.to_string_lossy().to_string(),
        "--steps".to_string(), steps.to_string(),
        "--cfg-scale".to_string(), cfg_scale.to_string(),
        "--sampling-method".to_string(), sampler.to_string(),
        "-W".to_string(), width.to_string(),
        "-H".to_string(), height.to_string(),
        "--seed".to_string(), seed.to_string(),
        "-v".to_string(), // Verbose output for progress parsing
    ];

    // Only add negative prompt for models that support it (e.g., SD 1.5)
    if supports_negative {
        args.push("-n".to_string());
        args.push("blurry, low quality, distorted".to_string());
    }

    // Add scheduler if not the default "normal"
    if scheduler != "normal" {
        args.push("--schedule".to_string());
        args.push(scheduler.to_string());
    }

    // Add type-specific flags
    if model_type == "flux-schnell" || model_type == "flux-dev" {
        // Flux models may need different handling
        args.push("--diffusion-model".to_string());
        args.push(model_path.to_string_lossy().to_string());
    }

    tracing::info!("Running: {} {:?}", sd_binary.display(), args);

    // Spawn the process
    let mut child = Command::new(&sd_binary)
        .args(&args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| AppError::inference_failed(&format!("Failed to start sd.cpp: {}", e), "run_test_generation").to_error_string())?;

    // Read stderr for progress updates
    let stderr = child.stderr.take()
        .ok_or_else(|| AppError::inference_failed("Failed to capture stderr", "run_test_generation").to_error_string())?;

    let mut stderr_reader = BufReader::new(stderr).lines();
    let model_id_clone = model_id.clone();
    let app_clone = app.clone();

    // Parse stderr for progress
    tokio::spawn(async move {
        while let Ok(Some(line)) = stderr_reader.next_line().await {
            tracing::debug!("sd.cpp: {}", line);

            // Parse step progress (format varies by sd.cpp version)
            if line.contains("step") || line.contains("Step") {
                // Try to parse step number
                if let Some(current_step) = parse_step_from_line(&line) {
                    let _ = app_clone.emit("generation-progress", GenerationProgressEvent {
                        model_id: model_id_clone.clone(),
                        stage: "generating".to_string(),
                        current_step,
                        total_steps: steps,
                        message: format!("Step {}/{}", current_step, steps),
                    });
                }
            } else if line.contains("decoding") || line.contains("Decoding") {
                let _ = app_clone.emit("generation-progress", GenerationProgressEvent {
                    model_id: model_id_clone.clone(),
                    stage: "decoding".to_string(),
                    current_step: steps,
                    total_steps: steps,
                    message: "Decoding image...".to_string(),
                });
            }
        }
    });

    // Calculate timeout based on steps and model type
    // Flux models are significantly slower, especially flux-dev
    let timeout_multiplier = match model_type.as_str() {
        "flux-dev" => 3.0,  // Flux Dev is ~3x slower
        "flux-schnell" => 2.0,  // Flux Schnell is ~2x slower
        "sdxl-base" => 1.5,  // SDXL Base is moderately slow
        _ => 1.0,
    };
    let calculated_timeout = (steps as f64 * BASE_TIMEOUT_PER_STEP_SECS as f64 * timeout_multiplier) as u64;
    let timeout_secs = calculated_timeout.max(60).min(MAX_TEST_GENERATION_TIMEOUT_SECS);

    tracing::info!("Waiting for generation with timeout: {}s (model: {}, steps: {})", timeout_secs, model_type, steps);

    // Wait for completion with timeout
    let wait_result = timeout(
        Duration::from_secs(timeout_secs),
        child.wait()
    ).await;

    let status = match wait_result {
        Ok(Ok(status)) => status,
        Ok(Err(e)) => {
            return Err(AppError::inference_failed(&format!("Process wait failed: {}", e), "run_test_generation").to_error_string());
        }
        Err(_) => {
            // Timeout - try to kill the process
            tracing::warn!("Test generation timed out after {}s, killing process", timeout_secs);
            let _ = child.kill().await;

            let _ = app.emit("generation-progress", GenerationProgressEvent {
                model_id: model_id.clone(),
                stage: "error".to_string(),
                current_step: 0,
                total_steps: steps,
                message: format!("Generation timed out after {}s. The model may require more GPU memory or steps.", timeout_secs),
            });

            return Err(AppError::inference_failed(
                &format!("Test generation timed out after {}s. Try reducing steps or resolution, or ensure sufficient GPU memory.", timeout_secs),
                "run_test_generation"
            ).to_error_string());
        }
    };

    let generation_time_ms = start_time.elapsed().as_millis() as u64;

    if !status.success() {
        let _ = app.emit("generation-progress", GenerationProgressEvent {
            model_id: model_id.clone(),
            stage: "error".to_string(),
            current_step: 0,
            total_steps: steps,
            message: format!("Generation failed with exit code: {:?}", status.code()),
        });

        return Err(AppError::inference_failed(
            &format!("sd.cpp failed with exit code: {:?}", status.code()),
            "run_test_generation"
        ).to_error_string());
    }

    // Check if output file was created
    if !output_path.exists() {
        return Err(AppError::inference_output_missing(&output_path.to_string_lossy(), "run_test_generation").to_error_string());
    }

    // Read the image and convert to base64
    let image_data = tokio::fs::read(&output_path)
        .await
        .map_err(|e| AppError::file_read_failed(&output_path.to_string_lossy(), &e.to_string(), "run_test_generation").to_error_string())?;

    let image_base64 = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, &image_data);

    // Emit completion
    let _ = app.emit("generation-progress", GenerationProgressEvent {
        model_id: model_id.clone(),
        stage: "complete".to_string(),
        current_step: steps,
        total_steps: steps,
        message: format!("Generated in {:.1}s", generation_time_ms as f64 / 1000.0),
    });

    tracing::info!("Test generation complete for {}: {}ms", model_id, generation_time_ms);

    Ok(TestGenerationResult {
        model_id,
        image_path: output_path.to_string_lossy().to_string(),
        image_base64,
        generation_time_ms,
        success: true,
        error: None,
    })
}

/// Parse step number from sd.cpp output line
fn parse_step_from_line(line: &str) -> Option<u32> {
    // Common formats: "step 5/20", "Step 5 of 20", "[5/20]"
    let line_lower = line.to_lowercase();

    // Try "step X/Y" or "step X of Y"
    if let Some(idx) = line_lower.find("step") {
        let after_step = &line[idx + 4..];
        let numbers: Vec<u32> = after_step
            .split(|c: char| !c.is_ascii_digit())
            .filter_map(|s| s.parse().ok())
            .collect();

        if !numbers.is_empty() {
            return Some(numbers[0]);
        }
    }

    // Try "[X/Y]" format
    if let Some(start) = line.find('[') {
        if let Some(end) = line.find(']') {
            let bracket_content = &line[start + 1..end];
            let numbers: Vec<u32> = bracket_content
                .split('/')
                .filter_map(|s| s.trim().parse().ok())
                .collect();

            if !numbers.is_empty() {
                return Some(numbers[0]);
            }
        }
    }

    None
}

/// Get the path where the sd.cpp binary should be placed
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_sd_binary_path() -> Result<String, String> {
    let bin_dir = get_bin_directory()?;
    Ok(bin_dir.join("sd.exe").to_string_lossy().to_string())
}

/// Check if sd.cpp binary is installed
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn check_sd_binary_installed() -> Result<bool, String> {
    match find_sd_binary() {
        Ok(_) => Ok(true),
        Err(_) => Ok(false),
    }
}
