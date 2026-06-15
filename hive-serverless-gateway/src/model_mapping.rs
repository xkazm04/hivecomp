//! Maps Hive model names and parameters to fal-ai API models.

use serde::{Deserialize, Serialize};

/// fal-ai model configuration for a Hive model.
#[allow(dead_code)]
pub struct FalModelConfig {
    /// fal-ai model identifier (e.g. "fal-ai/fast-sdxl")
    pub fal_model_id: &'static str,
    /// Default inference steps if not specified
    pub default_steps: u32,
    /// Default CFG scale
    pub default_cfg: f64,
    /// Maximum resolution (single dimension)
    pub max_resolution: u32,
}

/// Get the fal-ai model config for a Hive model name.
///
/// Returns `None` if the model is not supported for serverless inference.
pub fn get_fal_config(hive_model: &str) -> Option<FalModelConfig> {
    match hive_model {
        "sdxl-turbo" => Some(FalModelConfig {
            fal_model_id: "fal-ai/fast-sdxl",
            default_steps: 4,
            default_cfg: 1.0,
            max_resolution: 1024,
        }),
        "flux-schnell" => Some(FalModelConfig {
            fal_model_id: "fal-ai/flux/schnell",
            default_steps: 4,
            default_cfg: 1.0,
            max_resolution: 2048,
        }),
        _ => None,
    }
}

/// Parameters sent to fal-ai API.
#[derive(Debug, Serialize)]
pub struct FalRequestParams {
    pub prompt: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub negative_prompt: Option<String>,
    pub image_size: FalImageSize,
    pub num_inference_steps: u32,
    pub guidance_scale: f64,
}

#[derive(Debug, Serialize)]
pub struct FalImageSize {
    pub width: u32,
    pub height: u32,
}

/// Response from fal-ai API.
#[derive(Debug, Deserialize)]
pub struct FalResponse {
    pub images: Vec<FalImage>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct FalImage {
    pub url: String,
    #[serde(default)]
    pub content_type: Option<String>,
}

/// fal-ai queue response when submitting a request.
#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct FalQueueResponse {
    pub request_id: String,
    pub status_url: String,
}

/// fal-ai queue status response.
#[derive(Debug, Deserialize)]
pub struct FalQueueStatus {
    pub status: String, // "IN_QUEUE", "IN_PROGRESS", "COMPLETED"
    #[serde(default)]
    pub response_url: Option<String>,
}

/// Build fal-ai request params from a job assignment.
pub fn build_fal_params(
    prompt: &str,
    negative_prompt: Option<&str>,
    width: u32,
    height: u32,
    steps: u32,
    cfg_scale: f64,
    hive_model: &str,
) -> Option<(String, FalRequestParams)> {
    let config = get_fal_config(hive_model)?;

    let params = FalRequestParams {
        prompt: prompt.to_string(),
        negative_prompt: negative_prompt.map(|s| s.to_string()),
        image_size: FalImageSize { width, height },
        num_inference_steps: if steps > 0 { steps } else { config.default_steps },
        guidance_scale: if cfg_scale > 0.0 { cfg_scale } else { config.default_cfg },
    };

    Some((config.fal_model_id.to_string(), params))
}
