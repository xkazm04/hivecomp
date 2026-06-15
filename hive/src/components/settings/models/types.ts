import type { ModelWithCompatibility } from '@/lib/gpu-compatibility';

export type TestMode = 'quick' | 'hd';

export interface GenerationProgress {
  model_id: string;
  stage: 'loading' | 'generating' | 'decoding' | 'complete' | 'error';
  current_step: number;
  total_steps: number;
  message: string;
}

export interface BenchmarkResult {
  modelId: string;
  yourSpeed: number;
  marketAvg: number;
  percentile: number;
}

export interface TestGenerationResult {
  modelId: string;
  imagePath: string;
  imageBase64: string;
  generationTimeMs: number;
  success: boolean;
  error?: string;
  testMode: TestMode;
}

export interface GenerationState {
  stage: GenerationProgress['stage'];
  currentStep: number;
  totalSteps: number;
  message: string;
}

export interface TestConfig {
  mode: TestMode;
  label: string;
  prompt: string;
  width: number;
  height: number;
  steps: number;
  description: string;
}

export const TEST_CONFIGS: Record<TestMode, TestConfig> = {
  quick: {
    mode: 'quick',
    label: 'Quick Test',
    prompt: 'sunset over mountains',
    width: 512,
    height: 512,
    steps: 20,
    description: 'Fast test at 512x512',
  },
  hd: {
    mode: 'hd',
    label: 'HD Test',
    prompt:
      'a masterpiece rough color pencil sketch of a young female Chiss mercenary, approximately 35 years old, set amidst the Star Wars universe, exuding a cool and dark aura, with an emphasis on her exceptional marksmanship skills. Her facial features, illuminated by subtle, delicate shading, display a focused intensity, with piercing, glowing evil red eyes, a small nose, and a determined expression. There are visible marks of tiredness around her eyes and slight black eyes shadows with slightly squinted eyes. Her lips are smaller, and her v-shaped face is very slim with likeable features, her look is deeply concentrated. Her smooth, blue skin has no marks or patterns, except for the decent, attractive tattoo with a symbol of a crosshair coiled around her upper chest. Her dark, raven-black hair is pulled back, revealing a subtle, olive-toned complexion. A few stray strands frame her face, adding a touch of subtle vulnerability to her overall demeanor. She wears a black, worn vest, with a deep neckline, accentuating her attractive physique, and adorned with intricate, silver accents, emphasizing her mercenary persona. The background, rendered in soft, muted hues, features a subtle, textured paper effect, with visible pencil marks and soft, blending strokes, evoking a sense of rough, unrestrained creativity. Her entire body is seen in this shoot',
    width: 1024,
    height: 1024,
    steps: 30,
    description: 'HD test at 1024x1024 with detailed prompt',
  },
};

// Model-specific test config overrides for quick mode
// Flux models require 1024x1024 and fewer steps for quick tests
export const MODEL_TEST_OVERRIDES: Record<string, Partial<TestConfig>> = {
  'flux-schnell': { width: 1024, height: 1024, steps: 4 },
  'flux-dev': { width: 1024, height: 1024, steps: 8 },
  'flux-2-dev': { width: 1024, height: 1024, steps: 8 },
  'sd35-large-turbo': { steps: 4 },
};

export const getTestConfigForModel = (mode: TestMode, modelType: string): TestConfig => {
  const baseConfig = TEST_CONFIGS[mode];
  const overrides = MODEL_TEST_OVERRIDES[modelType];
  if (!overrides) return baseConfig;

  if (mode === 'quick') {
    // Quick mode: apply all overrides (resolution + steps)
    return { ...baseConfig, ...overrides };
  }
  // HD mode: only apply step overrides (keep HD resolution)
  // Distilled models like Flux Schnell (4 steps) or SD3.5 Turbo (4 steps)
  // don't benefit from extra steps — it just wastes time
  if (overrides.steps) {
    return { ...baseConfig, steps: overrides.steps };
  }
  return baseConfig;
};

// Hardcoded market averages (images per minute)
export const MARKET_BENCHMARKS: Record<string, number> = {
  'sd35-medium': 3.0,
  'sd35-large-q8': 1.5,
  'sd35-large-turbo-q8': 6.0,
  'flux-schnell-q8': 2.8,
  'flux-dev-q8': 1.2,
  'flux-2-dev-q4': 0.8,
};

export interface ModelRowProps {
  model: ModelWithCompatibility;
  state: {
    downloadState: 'available' | 'downloading' | 'installed' | 'resumable';
    progress?: {
      progress_percent: number;
      downloaded_bytes: number;
      total_bytes: number;
      speed_bps: number;
      status: string;
    };
    partialDownload?: { progress_percent: number };
  };
  testResult?: TestGenerationResult;
  benchmark?: BenchmarkResult;
  isExpanded: boolean;
  isTesting: boolean;
  isPendingDeletion: boolean;
  isCheckingManualInstall?: boolean;
  generationState: GenerationState | null;
  expandedBenchmarkDetails: Set<string>;
  sdBinaryInstalled: boolean | null;
  modelsDirectory: string;
  onDownload: () => void;
  onCancelDownload: (modelId: string) => void;
  onCleanupPartialDownload: (modelId: string) => void;
  onRemoveClick: (
    model: ModelWithCompatibility,
    event: React.MouseEvent<HTMLButtonElement>
  ) => void;
  onTestGeneration: (model: ModelWithCompatibility, mode: TestMode) => void;
  onToggleExpand: (modelId: string) => void;
  onToggleBenchmarkDetails: (modelId: string) => void;
  onCheckManualInstall: (modelId: string) => void;
}
