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

// Model-specific default parameters
const MODEL_DEFAULTS: Record<
  string,
  { width: number; height: number; steps: number; cfgScale: number; sampler: string }
> = {
  'sd-1.5': { width: 512, height: 512, steps: 25, cfgScale: 7.5, sampler: 'euler_a' },
  'sdxl-turbo': { width: 512, height: 512, steps: 4, cfgScale: 1.0, sampler: 'euler' },
  'sdxl-base': { width: 1024, height: 1024, steps: 20, cfgScale: 7.0, sampler: 'euler' },
  'flux-schnell': { width: 1024, height: 1024, steps: 4, cfgScale: 1.0, sampler: 'euler' },
  'flux-dev': { width: 1024, height: 1024, steps: 28, cfgScale: 3.5, sampler: 'euler' },
};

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
      modelType: 'sdxl-turbo',
      width: 512,
      height: 512,
      steps: 4,
      cfgScale: 1.0,
      sampler: 'euler',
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
        const defaults = MODEL_DEFAULTS[type] || MODEL_DEFAULTS['sdxl-turbo'];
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
          });

          if (!response.ok) {
            const errorData = await response.json().catch(() => ({ detail: response.statusText }));
            throw new Error(errorData.detail || `HTTP ${response.status}`);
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
          set({
            status: 'failed',
            error: err instanceof Error ? err.message : 'Failed to submit job',
          });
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

/** Check if a model type supports negative prompts */
export function supportsNegativePrompt(modelType: ModelType): boolean {
  return modelType === 'sd-1.5';
}
