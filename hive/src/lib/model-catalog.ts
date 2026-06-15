// Model catalog with hardcoded market stats
// These values will be dynamic from coordinator API in the future

export type ModelType =
  | 'sd35-medium'
  | 'sd35-large'
  | 'sd35-large-turbo'
  | 'flux-schnell'
  | 'flux-dev'
  | 'flux-2-dev';

export interface ModelDependency {
  id: string; // e.g. "clip_l"
  filename: string; // e.g. "clip_l.safetensors"
  downloadUrl: string;
  sizeBytes: number;
  subdirectory: string; // e.g. "shared" -- stored in models/shared/
}

export interface ModelInfo {
  id: string;
  name: string;
  type: ModelType;
  description: string;
  minVramMb: number;
  recommendedVramMb: number;
  sizeGb: number;
  sizeBytes: number;
  // Hardcoded market stats (will be dynamic later)
  pricePerImage: number; // e.g., 0.002 ($0.002)
  weeklyGenerations: number; // Network demand - images generated last week
  avgQueueTime: number; // Average queue time in seconds
  // Download info
  filename: string; // Local filename when downloaded
  downloadUrl: string; // HuggingFace or other URL
  checksum?: string; // SHA256 checksum for verification
  requiresManualDownload?: boolean; // True for gated models requiring HuggingFace login
  // Dependency files (text encoders, VAE) auto-downloaded to models/shared/
  dependencies?: ModelDependency[];
  // sd.cpp flag selection: true = --diffusion-model, false/undefined = -m
  useDiffusionModelFlag?: boolean;
  // Add --clip-on-cpu to reduce VRAM usage
  clipOnCpu?: boolean;
}

// ---------------------------------------------------------------------------
// Shared dependency definitions (downloaded once, reused across models)
// ---------------------------------------------------------------------------

const COMFY_ORG_BASE =
  'https://huggingface.co/Comfy-Org/stable-diffusion-3.5-fp8/resolve/main/text_encoders';

const CLIP_L_DEP: ModelDependency = {
  id: 'clip_l',
  filename: 'clip_l.safetensors',
  downloadUrl: `${COMFY_ORG_BASE}/clip_l.safetensors`,
  sizeBytes: 246_144_000, // ~235 MB
  subdirectory: 'shared',
};

const CLIP_G_DEP: ModelDependency = {
  id: 'clip_g',
  filename: 'clip_g.safetensors',
  downloadUrl: `${COMFY_ORG_BASE}/clip_g.safetensors`,
  sizeBytes: 1_395_864_064, // ~1.3 GB
  subdirectory: 'shared',
};

const T5XXL_DEP: ModelDependency = {
  id: 't5xxl',
  filename: 't5xxl_fp8_e4m3fn.safetensors',
  downloadUrl: `${COMFY_ORG_BASE}/t5xxl_fp8_e4m3fn.safetensors`,
  sizeBytes: 5_251_891_200, // ~4.89 GB
  subdirectory: 'shared',
};

const AE_VAE_DEP: ModelDependency = {
  id: 'ae_vae',
  filename: 'ae.sft',
  downloadUrl:
    'https://huggingface.co/Madespace/vae/resolve/main/ae.sft',
  sizeBytes: 335_304_704, // ~320 MB
  subdirectory: 'shared',
};

// SD 3.5 models share: clip_l + clip_g + t5xxl
const SD35_DEPS: ModelDependency[] = [CLIP_L_DEP, CLIP_G_DEP, T5XXL_DEP];

// Flux models share: clip_l + t5xxl + VAE (no clip_g)
const FLUX_DEPS: ModelDependency[] = [CLIP_L_DEP, T5XXL_DEP, AE_VAE_DEP];

// ---------------------------------------------------------------------------
// Model catalog
// ---------------------------------------------------------------------------

export const MODEL_CATALOG: ModelInfo[] = [
  // --- SD 3.5 Family ---
  {
    id: 'sd35-medium',
    name: 'SD 3.5 Medium',
    type: 'sd35-medium',
    description: 'Balanced quality and speed, great all-rounder',
    minVramMb: 10240,
    recommendedVramMb: 12288,
    sizeGb: 5.1,
    sizeBytes: 5_486_886_912,
    pricePerImage: 0.004,
    weeklyGenerations: 200000,
    avgQueueTime: 4,
    filename: 'sd3.5_medium.safetensors',
    downloadUrl:
      'https://huggingface.co/frankjoshua/stable-diffusion-3.5-medium/resolve/main/sd3.5_medium.safetensors',
    dependencies: SD35_DEPS,
    useDiffusionModelFlag: false, // safetensors uses -m
    clipOnCpu: true,
  },
  {
    id: 'sd35-large-q8',
    name: 'SD 3.5 Large',
    type: 'sd35-large',
    description: 'High quality, 8.1B parameters',
    minVramMb: 16384,
    recommendedVramMb: 24576,
    sizeGb: 8.8,
    sizeBytes: 9_449_062_400,
    pricePerImage: 0.008,
    weeklyGenerations: 80000,
    avgQueueTime: 10,
    filename: 'sd3.5_large-Q8_0.gguf',
    downloadUrl:
      'https://huggingface.co/city96/stable-diffusion-3.5-large-gguf/resolve/main/sd3.5_large-Q8_0.gguf',
    dependencies: SD35_DEPS,
    useDiffusionModelFlag: true,
    clipOnCpu: true,
  },
  {
    id: 'sd35-large-turbo-q8',
    name: 'SD 3.5 Large Turbo',
    type: 'sd35-large-turbo',
    description: 'Fast 4-step distilled, excellent quality',
    minVramMb: 16384,
    recommendedVramMb: 24576,
    sizeGb: 8.8,
    sizeBytes: 9_449_062_400,
    pricePerImage: 0.006,
    weeklyGenerations: 120000,
    avgQueueTime: 5,
    filename: 'sd3.5_large_turbo-Q8_0.gguf',
    downloadUrl:
      'https://huggingface.co/city96/stable-diffusion-3.5-large-turbo-gguf/resolve/main/sd3.5_large_turbo-Q8_0.gguf',
    dependencies: SD35_DEPS,
    useDiffusionModelFlag: true,
    clipOnCpu: true,
  },

  // --- Flux Family ---
  {
    id: 'flux-schnell-q8',
    name: 'Flux Schnell',
    type: 'flux-schnell',
    description: 'Fast 4-step generation, excellent quality',
    minVramMb: 10240,
    recommendedVramMb: 12288,
    sizeGb: 11.9,
    sizeBytes: 12_780_322_816,
    pricePerImage: 0.008,
    weeklyGenerations: 45000,
    avgQueueTime: 5,
    filename: 'flux1-schnell-q8_0.gguf',
    downloadUrl:
      'https://huggingface.co/leejet/FLUX.1-schnell-gguf/resolve/main/flux1-schnell-q8_0.gguf',
    dependencies: FLUX_DEPS,
    useDiffusionModelFlag: true,
    clipOnCpu: true,
  },
  {
    id: 'flux-dev-q8',
    name: 'Flux Dev',
    type: 'flux-dev',
    description: 'Premium quality, highest payouts',
    minVramMb: 12288,
    recommendedVramMb: 16384,
    sizeGb: 11.9,
    sizeBytes: 12_780_322_816,
    pricePerImage: 0.015,
    weeklyGenerations: 28000,
    avgQueueTime: 12,
    filename: 'flux1-dev-q8_0.gguf',
    downloadUrl:
      'https://huggingface.co/leejet/FLUX.1-dev-gguf/resolve/main/flux1-dev-q8_0.gguf',
    dependencies: FLUX_DEPS,
    useDiffusionModelFlag: true,
    clipOnCpu: true,
  },

  // --- FLUX.2 ---
  {
    id: 'flux-2-dev-q4',
    name: 'FLUX.2-dev',
    type: 'flux-2-dev',
    description: 'Latest FLUX architecture, exceptional quality',
    minVramMb: 16384,
    recommendedVramMb: 24576,
    sizeGb: 19.3,
    sizeBytes: 20_724_940_800,
    pricePerImage: 0.025,
    weeklyGenerations: 15000,
    avgQueueTime: 18,
    filename: 'flux2-dev-Q4_K_S.gguf',
    downloadUrl:
      'https://huggingface.co/city96/FLUX.2-dev-gguf/resolve/main/flux2-dev-Q4_K_S.gguf',
    // FLUX.2 uses Mistral LLM encoder (--llm flag) instead of CLIP/T5.
    // Dependencies deferred until sd.cpp --llm support is verified.
    useDiffusionModelFlag: true,
    clipOnCpu: true,
  },
];

export function getModelById(id: string): ModelInfo | undefined {
  return MODEL_CATALOG.find((m) => m.id === id);
}

export function formatPrice(price: number): string {
  return `$${price.toFixed(3)}`;
}

export function formatWeeklyGenerations(count: number): string {
  if (count >= 1000000) {
    return `${(count / 1000000).toFixed(1)}M`;
  }
  if (count >= 1000) {
    return `${(count / 1000).toFixed(0)}K`;
  }
  return count.toString();
}

export function formatSize(sizeGb: number): string {
  if (sizeGb >= 1) {
    return `${sizeGb.toFixed(1)} GB`;
  }
  return `${(sizeGb * 1024).toFixed(0)} MB`;
}
