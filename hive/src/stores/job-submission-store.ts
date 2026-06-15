/**
 * Job Submission Store
 *
 * Manages the consumer/developer image generation flow:
 * - Form state (prompt, model, parameters)
 * - Job submission to coordinator API
 * - Job status polling
 * - Result display
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { MODEL_CATALOG, type ModelInfo, type ModelType } from '@/lib/model-catalog';

// Default timeout for coordinator HTTP requests. Without this, a stalled or
// mistyped coordinator URL leaves the UI hanging in 'Submitting...' forever.
const REQUEST_TIMEOUT_MS = 15000;

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

/**
 * Normalize a FastAPI `detail` payload into a human-readable string.
 * 422 responses return an array of {loc, msg, type}; HTTPException returns a string;
 * custom handlers may return an arbitrary object.
 */
function formatApiErrorDetail(detail: unknown, fallback: string): string {
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (!item || typeof item !== 'object') return String(item);
        const obj = item as { loc?: unknown; msg?: unknown };
        const msg = typeof obj.msg === 'string' ? obj.msg : '';
        const loc = Array.isArray(obj.loc)
          ? obj.loc.filter((p) => p !== 'body').join('.')
          : '';
        if (msg && loc) return `${loc}: ${msg}`;
        return msg || JSON.stringify(item);
      })
      .filter(Boolean);
    if (messages.length) return messages.join('; ');
  }
  if (detail && typeof detail === 'object') {
    try {
      return JSON.stringify(detail);
    } catch {
      // fall through
    }
  }
  return fallback;
}

interface ModelDefaults {
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  sampler: string;
}

// Model-specific default parameters, keyed on the live `ModelType` union from
// model-catalog.ts. Distilled/turbo/schnell variants run at CFG ~1 with few
// steps; full models use higher CFG + step counts. Typed as
// `Record<ModelType, ...>` so a future catalog change fails compilation rather
// than silently falling through to a default.
const MODEL_DEFAULTS: Record<ModelType, ModelDefaults> = {
  'sd35-medium': { width: 1024, height: 1024, steps: 28, cfgScale: 4.5, sampler: 'euler' },
  'sd35-large': { width: 1024, height: 1024, steps: 28, cfgScale: 4.5, sampler: 'euler' },
  'sd35-large-turbo': { width: 1024, height: 1024, steps: 4, cfgScale: 1.0, sampler: 'euler' },
  'flux-schnell': { width: 1024, height: 1024, steps: 4, cfgScale: 1.0, sampler: 'euler' },
  'flux-dev': { width: 1024, height: 1024, steps: 28, cfgScale: 3.5, sampler: 'euler' },
  'flux-2-dev': { width: 1024, height: 1024, steps: 28, cfgScale: 3.5, sampler: 'euler' },
};

// Models supporting negative prompts: those running at CFG > 1 (classifier-free
// guidance). Distilled turbo/schnell variants run at CFG ~1 where a negative
// prompt has no effect.
const NEGATIVE_PROMPT_MODELS: ReadonlySet<ModelType> = new Set<ModelType>([
  'sd35-medium',
  'sd35-large',
  'flux-dev',
  'flux-2-dev',
]);

type JobStatus =
  | 'idle'
  | 'submitting'
  | 'pending'
  | 'assigned'
  | 'processing'
  | 'completed'
  | 'failed';

interface JobSubmissionState {
  // API configuration (persisted)
  coordinatorUrl: string;
  apiKey: string;

  // Form state
  prompt: string;
  negativePrompt: string;
  modelType: ModelType;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  sampler: string;

  // Job state
  status: JobStatus;
  jobId: string | null;
  error: string | null;
  resultImageUrl: string | null;
  estimatedCost: number | null;

  // Actions
  setCoordinatorUrl: (url: string) => void;
  setApiKey: (key: string) => void;
  setPrompt: (prompt: string) => void;
  setNegativePrompt: (prompt: string) => void;
  setModelType: (type: ModelType) => void;
  setWidth: (width: number) => void;
  setHeight: (height: number) => void;
  setSteps: (steps: number) => void;
  setCfgScale: (scale: number) => void;
  setSampler: (sampler: string) => void;
  submitJob: () => Promise<void>;
  pollJobStatus: () => Promise<void>;
  reset: () => void;
}

export const useJobSubmissionStore = create<JobSubmissionState>()(
  persist(
    (set, get) => ({
      // Defaults
      coordinatorUrl: 'http://localhost:8000',
      apiKey: '',
      prompt: '',
      negativePrompt: '',
      modelType: 'flux-schnell',
      width: MODEL_DEFAULTS['flux-schnell'].width,
      height: MODEL_DEFAULTS['flux-schnell'].height,
      steps: MODEL_DEFAULTS['flux-schnell'].steps,
      cfgScale: MODEL_DEFAULTS['flux-schnell'].cfgScale,
      sampler: MODEL_DEFAULTS['flux-schnell'].sampler,
      status: 'idle',
      jobId: null,
      error: null,
      resultImageUrl: null,
      estimatedCost: null,

      setCoordinatorUrl: (url) => set({ coordinatorUrl: url }),
      setApiKey: (key) => set({ apiKey: key }),
      setPrompt: (prompt) => set({ prompt }),
      setNegativePrompt: (prompt) => set({ negativePrompt: prompt }),

      setModelType: (type) => {
        const defaults = MODEL_DEFAULTS[type] ?? MODEL_DEFAULTS['flux-schnell'];
        set({
          modelType: type,
          width: defaults.width,
          height: defaults.height,
          steps: defaults.steps,
          cfgScale: defaults.cfgScale,
          sampler: defaults.sampler,
        });
      },

      setWidth: (width) => set({ width }),
      setHeight: (height) => set({ height }),
      setSteps: (steps) => set({ steps }),
      setCfgScale: (scale) => set({ cfgScale: scale }),
      setSampler: (sampler) => set({ sampler }),

      submitJob: async () => {
        const state = get();

        if (!state.apiKey) {
          set({ error: 'API key is required. Register as a developer first.' });
          return;
        }
        if (!state.prompt.trim()) {
          set({ error: 'Prompt is required.' });
          return;
        }

        set({ status: 'submitting', error: null, jobId: null, resultImageUrl: null });

        try {
          const response = await fetch(`${state.coordinatorUrl}/v1/jobs/`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-API-Key': state.apiKey,
            },
            body: JSON.stringify({
              model: state.modelType,
              width: state.width,
              height: state.height,
              steps: state.steps,
              cfg_scale: state.cfgScale,
              sampler: state.sampler,
              developer_pubkey: 'placeholder', // E2E encryption setup needed for production
              prompt_hash: null,
            }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          });

          if (!response.ok) {
            const errorData = await response.json().catch(() => ({ detail: response.statusText }));
            throw new Error(
              formatApiErrorDetail(errorData?.detail, `HTTP ${response.status}`)
            );
          }

          const data = await response.json();
          set({
            status: 'pending',
            jobId: data.job_id,
            estimatedCost: data.estimated_credits,
          });

          // Start polling
          get().pollJobStatus();
        } catch (err) {
          const message = isAbortError(err)
            ? `Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s. Check the coordinator URL and try again.`
            : err instanceof Error
              ? err.message
              : 'Failed to submit job';
          set({ status: 'failed', error: message });
        }
      },

      pollJobStatus: async () => {
        const state = get();
        if (!state.jobId || !state.apiKey) return;

        const pollInterval = 2000; // 2 seconds
        const maxAttempts = 150; // 5 minutes max

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const currentState = get();
          if (currentState.status === 'idle' || currentState.status === 'failed') break;

          try {
            const response = await fetch(
              `${currentState.coordinatorUrl}/v1/jobs/${currentState.jobId}`,
              {
                headers: { 'X-API-Key': currentState.apiKey },
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
              }
            );

            if (!response.ok) break;

            const data = await response.json();
            const jobStatus = data.status?.toLowerCase();

            if (jobStatus === 'completed') {
              set({
                status: 'completed',
                resultImageUrl: data.result_url || null,
              });
              return;
            } else if (
              jobStatus === 'failed' ||
              jobStatus === 'cancelled' ||
              jobStatus === 'expired'
            ) {
              set({
                status: 'failed',
                error: data.error_message || `Job ${jobStatus}`,
              });
              return;
            } else if (jobStatus === 'processing' || jobStatus === 'accepted') {
              set({ status: 'processing' });
            } else if (jobStatus === 'assigned') {
              set({ status: 'assigned' });
            }
          } catch {
            // Network error during polling - continue trying
          }

          await new Promise((resolve) => setTimeout(resolve, pollInterval));
        }
      },

      reset: () =>
        set({
          status: 'idle',
          jobId: null,
          error: null,
          resultImageUrl: null,
          estimatedCost: null,
          prompt: '',
          negativePrompt: '',
        }),
    }),
    {
      name: 'comqute-job-submission',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        coordinatorUrl: state.coordinatorUrl,
        apiKey: state.apiKey,
        modelType: state.modelType,
      }),
    }
  )
);

/** Get available models for job submission */
export function getSubmittableModels(): ModelInfo[] {
  return MODEL_CATALOG.filter((m) => !m.requiresManualDownload);
}

/** Look up catalog entry for a given model type (first match wins). */
export function getModelByType(type: ModelType): ModelInfo | undefined {
  return MODEL_CATALOG.find((m) => m.type === type);
}

/**
 * Best-effort pre-submission cost/time estimate for the selected model.
 *
 * The catalog only carries a flat `pricePerImage` (USD) and `avgQueueTime`
 * (seconds) per model — there is no per-step or per-resolution multiplier and
 * no developer credit balance is tracked anywhere in the app yet. So this is a
 * flat per-image estimate, surfaced as an estimate (not a quote). The
 * authoritative cost still comes back from the coordinator on submit
 * (`estimated_credits`).
 */
export interface CostEstimate {
  pricePerImage: number; // USD
  avgQueueTime: number; // seconds
}

export function getEstimateForModel(type: ModelType): CostEstimate | null {
  const model = getModelByType(type);
  if (!model) return null;
  return { pricePerImage: model.pricePerImage, avgQueueTime: model.avgQueueTime };
}

/** Check if a model type supports negative prompts (CFG > 1 models). */
export function supportsNegativePrompt(modelType: ModelType): boolean {
  return NEGATIVE_PROMPT_MODELS.has(modelType);
}
