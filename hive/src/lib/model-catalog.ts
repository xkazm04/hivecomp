// Model catalog with hardcoded market stats
// These values will be dynamic from coordinator API in the future

export type ModelType =
  | 'sd-1.5'
  | 'sdxl-turbo'
  | 'sdxl-base'
  | 'flux-schnell'
  | 'flux-dev'
  | 'fibo'
  | 'flux-2-dev';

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
}

export const MODEL_CATALOG: ModelInfo[] = [
  {
    id: 'sd-1.5-fp16',
    name: 'Stable Diffusion 1.5',
    type: 'sd-1.5',
    description: 'Fast, lightweight, great for high volume',
    minVramMb: 4096,
    recommendedVramMb: 6144,
    sizeGb: 2.0,
    sizeBytes: 2_147_483_648,
    pricePerImage: 0.001,
    weeklyGenerations: 250000,
    avgQueueTime: 2,
    filename: 'v1-5-pruned-emaonly.safetensors',
    downloadUrl:
      'https://huggingface.co/runwayml/stable-diffusion-v1-5/resolve/main/v1-5-pruned-emaonly.safetensors',
  },
  {
    id: 'sdxl-turbo-fp16',
    name: 'SDXL Turbo',
    type: 'sdxl-turbo',
    description: 'Fast SDXL, 4 steps, good quality',
    minVramMb: 6144,
    recommendedVramMb: 8192,
    sizeGb: 6.9,
    sizeBytes: 7_410_376_704,
    pricePerImage: 0.003,
    weeklyGenerations: 180000,
    avgQueueTime: 3,
    filename: 'sd_xl_turbo_1.0_fp16.safetensors',
    downloadUrl:
      'https://huggingface.co/stabilityai/sdxl-turbo/resolve/main/sd_xl_turbo_1.0_fp16.safetensors',
  },
  {
    id: 'sdxl-base-1.0',
    name: 'SDXL Base 1.0',
    type: 'sdxl-base',
    description: 'High quality, industry standard',
    minVramMb: 8192,
    recommendedVramMb: 10240,
    sizeGb: 6.9,
    sizeBytes: 7_410_376_704,
    pricePerImage: 0.005,
    weeklyGenerations: 95000,
    avgQueueTime: 8,
    filename: 'sd_xl_base_1.0.safetensors',
    downloadUrl:
      'https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/resolve/main/sd_xl_base_1.0.safetensors',
  },
  {
    id: 'flux-schnell-q8',
    name: 'Flux Schnell',
    type: 'flux-schnell',
    description: 'Latest architecture, excellent quality',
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
    downloadUrl: 'https://huggingface.co/leejet/FLUX.1-dev-gguf/resolve/main/flux1-dev-q8_0.gguf',
  },
  {
    id: 'fibo-fp16',
    name: 'FIBO',
    type: 'fibo',
    description: 'Fast image generation by Bria AI (manual download)',
    minVramMb: 8192,
    recommendedVramMb: 12288,
    sizeGb: 6.5,
    sizeBytes: 6_979_321_856,
    pricePerImage: 0.006,
    weeklyGenerations: 35000,
    avgQueueTime: 6,
    filename: 'fibo.safetensors',
    downloadUrl: 'https://huggingface.co/briaai/FIBO',
    requiresManualDownload: true,
  },
  {
    id: 'flux-2-dev',
    name: 'FLUX.2-dev',
    type: 'flux-2-dev',
    description: 'Latest FLUX architecture, exceptional quality (manual download)',
    minVramMb: 16384,
    recommendedVramMb: 24576,
    sizeGb: 23.8,
    sizeBytes: 25_560_645_632,
    pricePerImage: 0.025,
    weeklyGenerations: 15000,
    avgQueueTime: 18,
    filename: 'flux2-dev.safetensors',
    downloadUrl: 'https://huggingface.co/black-forest-labs/FLUX.2-dev',
    requiresManualDownload: true,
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
