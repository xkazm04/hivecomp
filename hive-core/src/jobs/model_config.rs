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
    /// Use `--diffusion-model` instead of `-m` for sd.cpp (GGUF / split-architecture models)
    pub use_diffusion_model_flag: bool,
    /// Add `--clip-on-cpu` to reduce VRAM usage
    pub clip_on_cpu: bool,
    /// Requires `--clip_l <path>` (shared/clip_l.safetensors)
    pub needs_clip_l: bool,
    /// Requires `--clip_g <path>` (shared/clip_g.safetensors) - SD 3.5 only
    pub needs_clip_g: bool,
    /// Requires `--t5xxl <path>` (shared/t5xxl_fp8_e4m3fn.safetensors)
    pub needs_t5xxl: bool,
    /// Requires `--vae <path>` (shared/ae.sft) - Flux only
    pub needs_vae: bool,
}

/// SD 3.5 Medium - Balanced quality/speed (2.5B params, 28 steps, CFG 4.5)
pub const SD35_MEDIUM: ModelConfig = ModelConfig {
    model_id: "sd35-medium",
    display_name: "SD 3.5 Medium",
    default_width: 1024,
    default_height: 1024,
    recommended_steps: 28,
    cfg_scale: 4.5,
    sampler: "euler",
    scheduler: "normal",
    max_resolution: 2048,
    supports_negative_prompt: true,
    notes: "SD 3.5 with CLIP + T5 encoders. 28 steps, CFG 4.5. Good all-rounder.",
    use_diffusion_model_flag: false, // safetensors uses -m
    clip_on_cpu: true,
    needs_clip_l: true,
    needs_clip_g: true,
    needs_t5xxl: true,
    needs_vae: false,
};

/// SD 3.5 Large - High quality (8.1B params, GGUF Q8_0, 28 steps, CFG 4.5)
pub const SD35_LARGE: ModelConfig = ModelConfig {
    model_id: "sd35-large",
    display_name: "SD 3.5 Large",
    default_width: 1024,
    default_height: 1024,
    recommended_steps: 28,
    cfg_scale: 4.5,
    sampler: "euler",
    scheduler: "normal",
    max_resolution: 2048,
    supports_negative_prompt: true,
    notes: "SD 3.5 Large 8.1B. GGUF Q8_0 quantized. High quality, needs 16+ GB VRAM.",
    use_diffusion_model_flag: true, // GGUF uses --diffusion-model
    clip_on_cpu: true,
    needs_clip_l: true,
    needs_clip_g: true,
    needs_t5xxl: true,
    needs_vae: false,
};

/// SD 3.5 Large Turbo - Distilled 4-step (8.1B params, GGUF Q8_0)
pub const SD35_LARGE_TURBO: ModelConfig = ModelConfig {
    model_id: "sd35-large-turbo",
    display_name: "SD 3.5 Large Turbo",
    default_width: 1024,
    default_height: 1024,
    recommended_steps: 4,
    cfg_scale: 0.0,
    sampler: "euler",
    scheduler: "normal",
    max_resolution: 2048,
    supports_negative_prompt: false,
    notes: "Distilled SD 3.5 Large. 4 steps, CFG 0. Fast, high quality.",
    use_diffusion_model_flag: true,
    clip_on_cpu: true,
    needs_clip_l: true,
    needs_clip_g: true,
    needs_t5xxl: true,
    needs_vae: false,
};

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
    use_diffusion_model_flag: true,
    clip_on_cpu: true,
    needs_clip_l: true,
    needs_clip_g: false,
    needs_t5xxl: true,
    needs_vae: true,
};

/// Flux Dev - High quality, more steps needed (20-28 steps, distilled CFG 3.5)
pub const FLUX_DEV: ModelConfig = ModelConfig {
    model_id: "flux-dev",
    display_name: "FLUX.1 Dev",
    default_width: 1024,
    default_height: 1024,
    recommended_steps: 28,
    cfg_scale: 3.5,
    sampler: "euler",
    scheduler: "simple",
    max_resolution: 2048,
    supports_negative_prompt: false,
    notes: "Use distilled CFG 3.5. Lower values (<=3.5) for photorealism, higher (3.5-6) for art.",
    use_diffusion_model_flag: true,
    clip_on_cpu: true,
    needs_clip_l: true,
    needs_clip_g: false,
    needs_t5xxl: true,
    needs_vae: true,
};

/// All supported model configurations
pub const ALL_MODELS: &[&ModelConfig] = &[
    &SD35_MEDIUM,
    &SD35_LARGE,
    &SD35_LARGE_TURBO,
    &FLUX_SCHNELL,
    &FLUX_DEV,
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
        None => (1024, 1024, 20, 4.5, "euler"), // Fallback defaults
    }
}
