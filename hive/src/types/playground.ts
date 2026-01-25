// Playground types for try-before-download model testing
// Replicate-style playground for testing models with sample prompts

import type { ModelCategory } from './marketplace-models';

export interface PlaygroundGenerationParams {
  prompt: string;
  negativePrompt?: string;
  steps?: number;
  cfgScale?: number;
  sampler?: string;
  seed?: number;
  width?: number;
  height?: number;
}

export interface PlaygroundEstimate {
  estimatedTimeMs: number;
  estimatedCostCredits: number;
  availableWorkers: number;
  queuePosition: number;
}

export interface PlaygroundGenerationStatus {
  status: 'queued' | 'processing' | 'completed' | 'failed';
  progress: number;
  currentStep?: number;
  totalSteps?: number;
  elapsedMs?: number;
  error?: string;
}

export interface PlaygroundGenerationResult {
  id: string;
  modelId: string;
  prompt: string;
  negativePrompt?: string;
  imageUrl: string;
  thumbnailUrl: string;
  generationParams: PlaygroundGenerationParams;
  generationTimeMs: number;
  costCredits: number;
  workerInfo: {
    workerId: string;
    region: string;
    gpuModel: string;
  };
  createdAt: number;
}

export interface PlaygroundSession {
  id: string;
  modelId: string;
  modelName: string;
  modelCategory: ModelCategory;
  results: PlaygroundGenerationResult[];
  createdAt: number;
  expiresAt: number;
}

export interface PlaygroundRequest {
  modelId: string;
  params: PlaygroundGenerationParams;
}

export interface PlaygroundResponse {
  generationId: string;
  estimate: PlaygroundEstimate;
}

// Sample prompts for different model categories
export interface SamplePrompt {
  id: string;
  label: string;
  prompt: string;
  negativePrompt?: string;
  params?: Partial<PlaygroundGenerationParams>;
}

export const SAMPLE_PROMPTS_BY_CATEGORY: Record<ModelCategory, SamplePrompt[]> = {
  product_photography: [
    {
      id: 'product-1',
      label: 'Product on Marble',
      prompt:
        'Professional product photography of a luxury item on white marble surface, soft studio lighting, high-end commercial aesthetic, 8K resolution',
      negativePrompt: 'blurry, low quality, amateur, harsh shadows',
    },
    {
      id: 'product-2',
      label: 'Minimalist Display',
      prompt:
        'Minimalist product shot with clean white background, floating object, professional lighting setup, commercial photography',
      negativePrompt: 'cluttered, busy background, poor lighting',
    },
  ],
  anime: [
    {
      id: 'anime-1',
      label: 'Anime Portrait',
      prompt:
        'Beautiful anime girl, detailed eyes, soft lighting, studio ghibli style, masterpiece quality, vibrant colors',
      negativePrompt: 'bad anatomy, extra limbs, blurry, low quality',
    },
    {
      id: 'anime-2',
      label: 'Action Scene',
      prompt:
        'Dynamic anime battle scene, dramatic lighting, detailed background, energy effects, high quality illustration',
      negativePrompt: 'static pose, flat colors, amateur',
    },
  ],
  architecture: [
    {
      id: 'arch-1',
      label: 'Modern Interior',
      prompt:
        'Modern minimalist interior design, natural lighting through large windows, high-end furniture, architectural photography',
      negativePrompt: 'cluttered, dark, low quality',
    },
    {
      id: 'arch-2',
      label: 'Exterior Render',
      prompt:
        'Contemporary building exterior, golden hour lighting, architectural visualization, photorealistic render',
      negativePrompt: 'unrealistic, poorly lit, distorted',
    },
  ],
  portrait: [
    {
      id: 'portrait-1',
      label: 'Professional Portrait',
      prompt:
        'Professional headshot portrait, soft studio lighting, clean background, high-end photography, detailed skin texture',
      negativePrompt: 'distorted features, bad anatomy, low quality',
    },
    {
      id: 'portrait-2',
      label: 'Cinematic Portrait',
      prompt:
        'Cinematic portrait with dramatic lighting, film grain, moody atmosphere, professional photography',
      negativePrompt: 'flat lighting, amateur, poor composition',
    },
  ],
  landscape: [
    {
      id: 'landscape-1',
      label: 'Mountain Vista',
      prompt:
        'Majestic mountain landscape at sunset, dramatic clouds, professional nature photography, high resolution',
      negativePrompt: 'low quality, blurry, oversaturated',
    },
    {
      id: 'landscape-2',
      label: 'Coastal Scene',
      prompt:
        'Serene coastal landscape, golden hour, calm ocean waves, professional photography, wide angle',
      negativePrompt: 'artificial, poor composition, low quality',
    },
  ],
  abstract: [
    {
      id: 'abstract-1',
      label: 'Fluid Art',
      prompt:
        'Abstract fluid art, vibrant colors blending together, organic shapes, high resolution texture',
      negativePrompt: 'flat, boring, low contrast',
    },
    {
      id: 'abstract-2',
      label: 'Geometric Patterns',
      prompt:
        'Abstract geometric patterns, modern art style, bold colors, clean lines, minimalist composition',
      negativePrompt: 'messy, cluttered, low quality',
    },
  ],
  logo: [
    {
      id: 'logo-1',
      label: 'Modern Logo',
      prompt:
        'Modern minimalist logo design, clean vector style, professional branding, simple geometric shapes',
      negativePrompt: 'complex, cluttered, amateur design',
    },
    {
      id: 'logo-2',
      label: 'Tech Logo',
      prompt: 'Tech company logo, futuristic design, gradient colors, sleek modern aesthetic',
      negativePrompt: 'outdated, complex, poor typography',
    },
  ],
  render_3d: [
    {
      id: '3d-1',
      label: 'Product Render',
      prompt:
        '3D product render, studio lighting, realistic materials, high-quality CGI, octane render style',
      negativePrompt: 'low poly, unrealistic lighting, amateur',
    },
    {
      id: '3d-2',
      label: 'Character Model',
      prompt:
        '3D character model, detailed textures, professional lighting, Blender render, high quality',
      negativePrompt: 'low quality, flat shading, poor topology',
    },
  ],
  photorealistic: [
    {
      id: 'photo-1',
      label: 'Photorealistic Portrait',
      prompt:
        'Photorealistic portrait, detailed skin pores, professional photography, studio lighting, 8K resolution',
      negativePrompt: 'artificial, plastic looking, low quality',
    },
    {
      id: 'photo-2',
      label: 'Product Photography',
      prompt:
        'Photorealistic product photography, commercial quality, studio setup, perfect lighting',
      negativePrompt: 'fake, artificial, poor quality',
    },
  ],
  fantasy: [
    {
      id: 'fantasy-1',
      label: 'Fantasy Character',
      prompt:
        'Epic fantasy character portrait, detailed armor, magical effects, dramatic lighting, digital art masterpiece',
      negativePrompt: 'low quality, amateur, poor anatomy',
    },
    {
      id: 'fantasy-2',
      label: 'Fantasy Landscape',
      prompt:
        'Fantasy landscape with floating islands, magical atmosphere, vibrant colors, concept art style',
      negativePrompt: 'boring, flat, low quality',
    },
  ],
  other: [
    {
      id: 'other-1',
      label: 'Creative Scene',
      prompt: 'Creative artistic scene, unique composition, professional quality, high resolution',
      negativePrompt: 'low quality, amateur, blurry',
    },
    {
      id: 'other-2',
      label: 'Abstract Art',
      prompt: 'Creative abstract artwork, bold colors, interesting textures, professional art',
      negativePrompt: 'boring, low effort, poor quality',
    },
  ],
};

// Helper functions

export function formatEstimatedTime(ms: number): string {
  if (ms < 1000) {
    return 'Under 1 second';
  }
  const seconds = Math.ceil(ms / 1000);
  if (seconds < 60) {
    return `~${seconds} seconds`;
  }
  const minutes = Math.ceil(seconds / 60);
  return `~${minutes} minute${minutes > 1 ? 's' : ''}`;
}

export function formatPlaygroundCost(credits: number): string {
  const usd = credits * 0.0001;
  if (usd < 0.01) {
    return 'Free trial';
  }
  return `$${usd.toFixed(4)}`;
}

export function getDefaultSamplePrompt(category: ModelCategory): SamplePrompt {
  const prompts = SAMPLE_PROMPTS_BY_CATEGORY[category];
  return prompts[0] || SAMPLE_PROMPTS_BY_CATEGORY.other[0];
}
