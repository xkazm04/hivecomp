/// Recommended generation parameters for supported models.
///
/// These are best-practice settings derived from model documentation
/// and community guidelines for optimal image quality.

/// Model-specific generation configuration
#[derive(Debug, Clone)]
pub struct ModelConfig {
    pub model_id: &'static str,
    pub display_name: &'static str,
    pub default_width: u32,
    pub default_height: u32,
    pub recommended_steps: u32,
    pub cfg_scale: f32,
    pub sampler: &'static str,
    pub scheduler: &'static str,
    pub max_resolution: u32,
    pub supports_negative_prompt: bool,
    pub notes: &'static str,
}

/// Flux Schnell - Optimized for speed (1-4 steps, distilled, no CFG needed)
pub const FLUX_SCHNELL: ModelConfig = ModelConfig {
    model_id: "flux-schnell",
    display_name: "FLUX.1 Schnell",
    default_width: 1024,
    default_height: 1024,
    recommended_steps: 4,
    cfg_scale: 1.0,
    sampler: "euler",
    scheduler: "discrete",
    max_resolution: 2048,
    supports_negative_prompt: false,
    notes: "Timestep-distilled model. Use 1-4 steps. CFG=1 (guidance-free). Detailed prompts work best.",
};

/// Flux Dev - High quality, more steps needed (20-28 steps, distilled CFG 3.5)
pub const FLUX_DEV: ModelConfig = ModelConfig {
    model_id: "flux-dev",
    display_name: "FLUX.1 Dev",
    default_width: 1024,
    default_height: 1024,
    recommended_steps: 28,
    cfg_scale: 3.5, // Distilled CFG guidance scale
    sampler: "euler",
    scheduler: "simple",
    max_resolution: 2048,
    supports_negative_prompt: false,
    notes: "Use distilled CFG 3.5. Lower values (<=3.5) for photorealism, higher (3.5-6) for art.",
};

/// SDXL Turbo - Fast SDXL variant (1-4 steps, distilled)
pub const SDXL_TURBO: ModelConfig = ModelConfig {
    model_id: "sdxl-turbo",
    display_name: "SDXL Turbo",
    default_width: 512,
    default_height: 512,
    recommended_steps: 4,
    cfg_scale: 1.0,
    sampler: "euler",
    scheduler: "discrete",
    max_resolution: 1024,
    supports_negative_prompt: false,
    notes: "Distilled SDXL. Use 1-4 steps. CFG=0-1. Designed for 512x512.",
};

/// Stable Diffusion 1.5 - Classic model (20-30 steps, CFG 7-8)
pub const SD_15: ModelConfig = ModelConfig {
    model_id: "sd-1.5",
    display_name: "Stable Diffusion 1.5",
    default_width: 512,
    default_height: 512,
    recommended_steps: 25,
    cfg_scale: 7.5,
    sampler: "euler_a",
    scheduler: "normal",
    max_resolution: 768,
    supports_negative_prompt: true,
    notes: "Classic SD. Use 20-30 steps, CFG 7-8. Supports negative prompts. Best at 512x512.",
};

/// All supported model configurations
pub const ALL_MODELS: &[&ModelConfig] = &[
    &FLUX_SCHNELL,
    &FLUX_DEV,
    &SDXL_TURBO,
    &SD_15,
];

/// Look up model configuration by model ID
pub fn get_model_config(model_id: &str) -> Option<&'static ModelConfig> {
    ALL_MODELS.iter().find(|m| m.model_id == model_id).copied()
}

/// Get default generation parameters for a model.
/// Returns (width, height, steps, cfg_scale, sampler) with recommended values.
pub fn get_defaults(model_id: &str) -> (u32, u32, u32, f32, &'static str) {
    match get_model_config(model_id) {
        Some(cfg) => (
            cfg.default_width,
            cfg.default_height,
            cfg.recommended_steps,
            cfg.cfg_scale,
            cfg.sampler,
        ),
        None => (512, 512, 20, 7.5, "euler"), // Fallback defaults
    }
}
