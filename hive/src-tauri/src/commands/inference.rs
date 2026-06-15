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

    // Get model path. `model_filename` is client-supplied; validate it cannot
    // escape the models directory before joining (path-traversal hardening).
    let models_dir = get_models_directory()?;
    let model_path = crate::path_safety::safe_join_filename(
        "run_test_generation",
        &models_dir,
        &model_filename,
    )
    .map_err(|e| e.to_error_string())?;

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
        "-p".to_string(), prompt,
        "-o".to_string(), output_path.to_string_lossy().to_string(),
        "--steps".to_string(), steps.to_string(),
        "--cfg-scale".to_string(), cfg_scale.to_string(),
        "--sampling-method".to_string(), sampler.to_string(),
        "-W".to_string(), width.to_string(),
        "-H".to_string(), height.to_string(),
        "--seed".to_string(), seed.to_string(),
        "-v".to_string(), // Verbose output for progress parsing
    ]);

    // Only add negative prompt for models that support it
    if supports_negative {
        args.push("-n".to_string());
        args.push("blurry, low quality, distorted".to_string());
    }

    // Add scheduler if not the default "normal"
    if scheduler != "normal" {
        args.push("--scheduler".to_string());
        args.push(scheduler.to_string());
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

    tracing::info!("Running: {} {:?}", sd_binary.display(), args);

    // Spawn the process.
    //
    // stdout is piped-but-never-read in older revisions of this code, which
    // deadlocks sd.cpp once it writes enough verbose output to fill the OS
    // pipe buffer (~8KB on Linux, ~64KB on Windows). Once that happens the
    // child blocks on write() and only the full timeout (up to 600s) recovers,
    // surfacing as a "hang then time out" with no useful diagnostics. Progress
    // parsing already runs on stderr, so discard stdout outright.
    let mut child = Command::new(&sd_binary)
        .args(&args)
        .stdout(Stdio::null())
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
    let requested_steps = steps;
    tokio::spawn(async move {
        while let Ok(Some(line)) = stderr_reader.next_line().await {
            tracing::debug!("sd.cpp: {}", line);

            // Only emit progress when the parsed pair has a /total that
            // matches the requested step count — this is the third gate
            // (alongside strict N/M format and current <= total) that keeps
            // unrelated digit pairs (timing, it/s, dates in paths, "step_count: 0")
            // from making the progress bar jump.
            if let Some((current_step, parsed_total)) = parse_step_from_line(&line) {
                if parsed_total == requested_steps {
                    let _ = app_clone.emit("generation-progress", GenerationProgressEvent {
                        model_id: model_id_clone.clone(),
                        stage: "generating".to_string(),
                        current_step,
                        total_steps: requested_steps,
                        message: format!("Step {}/{}", current_step, requested_steps),
                    });
                    continue;
                }
            }

            if line.contains("decoding") || line.contains("Decoding") {
                let _ = app_clone.emit("generation-progress", GenerationProgressEvent {
                    model_id: model_id_clone.clone(),
                    stage: "decoding".to_string(),
                    current_step: requested_steps,
                    total_steps: requested_steps,
                    message: "Decoding image...".to_string(),
                });
            }
        }
    });

    // Calculate timeout based on steps and model type
    // Flux models are significantly slower, especially flux-dev
    let timeout_multiplier = match model_type.as_str() {
        "flux-dev" => 3.0,
        "flux-schnell" => 2.0,
        "sd35-large" | "sd35-large-turbo" => 2.0,
        "sd35-medium" => 1.5,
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
            // Timeout — kill and *reap* the child before returning.
            //
            // Tokio's Child does not enable kill_on_drop by default, so simply
            // dropping the handle leaves a zombie on Linux/macOS (and a leaked
            // process handle on Windows). Worse, sd.cpp can hold the GPU
            // context (VRAM not freed) for tens of seconds after SIGKILL —
            // if we return early, the next queued test starts loading the
            // same model into VRAM that has not yet been released, cascading
            // OOM into every subsequent test. Waiting on the child here gives
            // the OS a chance to fully tear down the process and release the
            // GPU context before we surface the timeout to the caller.
            tracing::warn!("Test generation timed out after {}s, killing process", timeout_secs);
            let _ = child.kill().await;
            // Bound the reap with a small timeout so a wedged child can't
            // turn the timeout error itself into a hang.
            const REAP_TIMEOUT_SECS: u64 = 10;
            match timeout(Duration::from_secs(REAP_TIMEOUT_SECS), child.wait()).await {
                Ok(Ok(status)) => {
                    tracing::info!("sd.cpp reaped after timeout kill (status: {:?})", status);
                }
                Ok(Err(e)) => {
                    tracing::warn!("Failed to wait on sd.cpp after kill: {}", e);
                }
                Err(_) => {
                    tracing::warn!(
                        "sd.cpp did not exit within {}s after kill; process may still hold GPU memory",
                        REAP_TIMEOUT_SECS
                    );
                }
            }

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

/// Parse a `(current_step, total_steps)` pair from an sd.cpp output line.
///
/// sd.cpp's progress lines carry a `<current>/<total>` pair (e.g. `step 5/20`,
/// `[5/20]`). Earlier versions of this function returned the first integer
/// after the substring "step", which mis-parsed verbose lines like
/// `took 1234ms for step 5/20` or `step 5, 1.2 it/s` — the first number is a
/// timing or it-rate, not the step index, so the progress UI jumped wildly.
///
/// We anchor strictly on the `N/M` pair: locate a digit run immediately
/// followed by `/` and another digit run, with sanity bounds (M > 0,
/// N ≤ M, M ≤ MAX_PLAUSIBLE_TOTAL). The total is returned so the call site
/// can apply the final gate — `total == requested_steps` — and filter out
/// unrelated digit pairs (e.g. `step_count: 0`, a stray `2025/01` in a log path,
/// or non-generation lines like `sampling 50 steps total`).
fn parse_step_from_line(line: &str) -> Option<(u32, u32)> {
    const MAX_PLAUSIBLE_TOTAL: u32 = 10_000;

    let bytes = line.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        // Advance to the next ASCII digit.
        while i < bytes.len() && !bytes[i].is_ascii_digit() {
            i += 1;
        }
        if i >= bytes.len() {
            break;
        }
        let n_start = i;
        while i < bytes.len() && bytes[i].is_ascii_digit() {
            i += 1;
        }
        let n_end = i;

        // Require `/` immediately after the digit run — sd.cpp prints the
        // pair adjacent (no whitespace), which avoids matching unrelated
        // sequences like `1.2 it/s` or timestamps.
        if i < bytes.len() && bytes[i] == b'/' {
            i += 1;
            let m_start = i;
            while i < bytes.len() && bytes[i].is_ascii_digit() {
                i += 1;
            }
            if i > m_start {
                let current: u32 = std::str::from_utf8(&bytes[n_start..n_end])
                    .ok()
                    .and_then(|s| s.parse().ok())?;
                let total: u32 = std::str::from_utf8(&bytes[m_start..i])
                    .ok()
                    .and_then(|s| s.parse().ok())?;
                if total > 0 && total <= MAX_PLAUSIBLE_TOTAL && current <= total {
                    return Some((current, total));
                }
                // Plausibility check failed — keep scanning the rest of the line.
                continue;
            }
        }
        // No `/<digits>` partner here — try the next digit run.
    }

    None
}

#[cfg(test)]
mod parse_step_tests {
    use super::parse_step_from_line;

    #[test]
    fn parses_basic_step_slash_total() {
        assert_eq!(parse_step_from_line("step 5/20"), Some((5, 20)));
        assert_eq!(parse_step_from_line("Step 0/20"), Some((0, 20)));
        assert_eq!(parse_step_from_line("STEP 20/20"), Some((20, 20)));
    }

    #[test]
    fn parses_bracketed_form() {
        assert_eq!(parse_step_from_line("[5/20] sampling"), Some((5, 20)));
        assert_eq!(parse_step_from_line("[ 5 / 20 ]"), None); // whitespace breaks adjacency
    }

    #[test]
    fn ignores_leading_timing_value() {
        // Regression: previously returned 1234 (the timing) instead of 5.
        assert_eq!(
            parse_step_from_line("took 1234ms for step 5/20"),
            Some((5, 20))
        );
        assert_eq!(
            parse_step_from_line("step time was 50ms for 5/20"),
            Some((5, 20))
        );
    }

    #[test]
    fn refuses_when_no_slash_total_partner() {
        // No `/total` — refuse rather than emit a bogus current_step.
        assert_eq!(parse_step_from_line("step 5, 1.2 it/s"), None);
        assert_eq!(parse_step_from_line("Step 5 of 20"), None);
        assert_eq!(parse_step_from_line("no step info at all"), None);
        assert_eq!(parse_step_from_line(""), None);
    }

    #[test]
    fn does_not_misparse_it_per_second() {
        // "it/s" has no digit before the slash, so it must not be picked up.
        assert_eq!(parse_step_from_line("speed 1.2 it/s"), None);
    }

    #[test]
    fn rejects_implausible_totals() {
        // Guard against runaway parses (e.g. a date 2025/1/15 in a path).
        assert_eq!(parse_step_from_line("date 2025/01"), None);
        // current > total → reject.
        assert_eq!(parse_step_from_line("20/5"), None);
    }

    #[test]
    fn returns_total_so_caller_can_match_requested_steps() {
        // Lines from non-generation phases that happen to carry an N/M pair
        // (e.g. `sampling 20 steps total` is rejected by N/M; but a logger
        // line `cached 4/4 weights` would slip through length checks). The
        // caller must verify total matches its `requested_steps` — this test
        // documents that the parser surfaces the total to enable that check.
        assert_eq!(parse_step_from_line("cached 4/4 weights"), Some((4, 4)));
        assert_eq!(parse_step_from_line("step 5/20"), Some((5, 20)));
    }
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
