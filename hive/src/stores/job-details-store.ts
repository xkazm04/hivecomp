import { create } from 'zustand';
import { invoke } from '@/lib/tauri';
import { createLogger } from '@/lib/logger';
import { createEventListenerManager } from '@/lib/event-listener-manager';
import type { JobDetails, JobLogEntry, JobOutput } from '@/types/job-details';

const logger = createLogger('JobDetailsStore');
const eventManager = createEventListenerManager('JobDetailsStore');

interface JobDetailsState {
  /** Cached job details by job ID */
  jobDetailsCache: Map<string, JobDetails>;
  /** Currently loading job IDs */
  loadingJobIds: Set<string>;
  /** Expanded job IDs (for UI state) */
  expandedJobIds: Set<string>;
  /** Error messages by job ID */
  errors: Map<string, string>;

  // Actions
  fetchJobDetails: (jobId: string) => Promise<JobDetails | null>;
  setExpanded: (jobId: string, isExpanded: boolean) => void;
  toggleExpanded: (jobId: string) => void;
  appendLog: (jobId: string, log: JobLogEntry) => void;
  appendOutput: (jobId: string, output: JobOutput) => void;
  updateJobDetails: (jobId: string, updates: Partial<JobDetails>) => void;
  clearCache: () => void;
  removeFromCache: (jobId: string) => void;
}

export const useJobDetailsStore = create<JobDetailsState>((set, get) => ({
  jobDetailsCache: new Map(),
  loadingJobIds: new Set(),
  expandedJobIds: new Set(),
  errors: new Map(),

  fetchJobDetails: async (jobId: string) => {
    const state = get();

    // Return cached if available and not loading
    if (state.jobDetailsCache.has(jobId) && !state.loadingJobIds.has(jobId)) {
      return state.jobDetailsCache.get(jobId) || null;
    }

    // Mark as loading
    set((s) => ({
      loadingJobIds: new Set([...s.loadingJobIds, jobId]),
      errors: new Map([...s.errors].filter(([k]) => k !== jobId)),
    }));

    try {
      const details = await invoke<JobDetails>('get_job_details', { jobId });

      set((s) => {
        const newCache = new Map(s.jobDetailsCache);
        newCache.set(jobId, details);
        const newLoading = new Set(s.loadingJobIds);
        newLoading.delete(jobId);
        return {
          jobDetailsCache: newCache,
          loadingJobIds: newLoading,
        };
      });

      return details;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to fetch job details for ${jobId}:`, error);

      set((s) => {
        const newLoading = new Set(s.loadingJobIds);
        newLoading.delete(jobId);
        const newErrors = new Map(s.errors);
        newErrors.set(jobId, errorMsg);
        return {
          loadingJobIds: newLoading,
          errors: newErrors,
        };
      });

      return null;
    }
  },

  setExpanded: (jobId: string, isExpanded: boolean) => {
    set((s) => {
      const newExpanded = new Set(s.expandedJobIds);
      if (isExpanded) {
        newExpanded.add(jobId);
      } else {
        newExpanded.delete(jobId);
      }
      return { expandedJobIds: newExpanded };
    });

    // Fetch details when expanding
    if (isExpanded) {
      get().fetchJobDetails(jobId);
    }
  },

  toggleExpanded: (jobId: string) => {
    const isCurrentlyExpanded = get().expandedJobIds.has(jobId);
    get().setExpanded(jobId, !isCurrentlyExpanded);
  },

  appendLog: (jobId: string, log: JobLogEntry) => {
    set((s) => {
      const existing = s.jobDetailsCache.get(jobId);
      if (!existing) return s;

      const newCache = new Map(s.jobDetailsCache);
      newCache.set(jobId, {
        ...existing,
        logs: [...existing.logs, log],
      });
      return { jobDetailsCache: newCache };
    });
  },

  appendOutput: (jobId: string, output: JobOutput) => {
    set((s) => {
      const existing = s.jobDetailsCache.get(jobId);
      if (!existing) return s;

      const newCache = new Map(s.jobDetailsCache);
      newCache.set(jobId, {
        ...existing,
        output: [...existing.output, output],
      });
      return { jobDetailsCache: newCache };
    });
  },

  updateJobDetails: (jobId: string, updates: Partial<JobDetails>) => {
    set((s) => {
      const existing = s.jobDetailsCache.get(jobId);
      if (!existing) return s;

      const newCache = new Map(s.jobDetailsCache);
      newCache.set(jobId, { ...existing, ...updates });
      return { jobDetailsCache: newCache };
    });
  },

  clearCache: () => {
    set({ jobDetailsCache: new Map(), errors: new Map() });
  },

  removeFromCache: (jobId: string) => {
    set((s) => {
      const newCache = new Map(s.jobDetailsCache);
      newCache.delete(jobId);
      const newErrors = new Map(s.errors);
      newErrors.delete(jobId);
      return { jobDetailsCache: newCache, errors: newErrors };
    });
  },
}));

// Event listeners for real-time job updates
export async function setupJobDetailsEventListeners(): Promise<void> {
  await eventManager.setup([
    {
      eventName: 'job_log',
      handler: (event: { payload: { jobId: string; log: JobLogEntry } }) => {
        logger.log('Job log received:', event.payload.jobId);
        useJobDetailsStore.getState().appendLog(event.payload.jobId, event.payload.log);
      },
    },
    {
      eventName: 'job_output',
      handler: (event: { payload: { jobId: string; output: JobOutput } }) => {
        logger.log('Job output received:', event.payload.jobId);
        useJobDetailsStore.getState().appendOutput(event.payload.jobId, event.payload.output);
      },
    },
    {
      eventName: 'job_details_update',
      handler: (event: { payload: { jobId: string; updates: Partial<JobDetails> } }) => {
        logger.log('Job details update:', event.payload.jobId);
        useJobDetailsStore.getState().updateJobDetails(event.payload.jobId, event.payload.updates);
      },
    },
  ]);
}

export async function cleanupJobDetailsEventListeners(): Promise<void> {
  await eventManager.cleanup();
}

/**
 * Build a real (non-fabricated) JobDetails view from a QueuedJob.
 *
 * Only carries over the fields the backend actually provides on a queued job.
 * Rich telemetry (logs, GPU metrics, tokens, error trace, output) is left
 * empty/undefined until the real `get_job_details` Tauri command — or the
 * realtime job_log/job_output/job_details_update events — populate it.
 * The expandable card renders clean "no data" states for those, so workers
 * never see invented numbers.
 */
export function createBaseJobDetails(job: import('@/types/job-queue').QueuedJob): JobDetails {
  return {
    ...job,
    logs: [],
    output: [],
    retryCount: 0,
  };
}

// Helper to convert QueuedJob to JobDetails with mock data for demo.
// NOTE: For tests/storybook only — never rendered as production telemetry.
// Production rendering uses createBaseJobDetails + real fetchJobDetails data.
export function createMockJobDetails(job: import('@/types/job-queue').QueuedJob): JobDetails {
  const now = Date.now();
  const isProcessing = job.status === 'processing';
  const isCompleted = job.status === 'completed';
  const isFailed = job.status === 'failed';

  const startedAt =
    isProcessing || isCompleted || isFailed ? now - Math.random() * 60000 : undefined;
  const durationMs = isCompleted || isFailed ? Math.random() * 30000 + 5000 : undefined;

  return {
    ...job,
    startedAt,
    completedAt: isCompleted || isFailed ? now : undefined,
    durationMs,
    inferenceParams: {
      model: job.modelName,
      maxTokens: Math.floor(Math.random() * 2000) + 500,
      temperature: Math.random() * 0.8 + 0.2,
      topP: Math.random() * 0.3 + 0.7,
    },
    gpuMetrics:
      isCompleted || isProcessing
        ? {
            avgUtilization: Math.random() * 30 + 70,
            peakUtilization: Math.random() * 10 + 90,
            avgVramMb: Math.random() * 4000 + 4000,
            peakVramMb: Math.random() * 2000 + 6000,
            avgTempCelsius: Math.random() * 20 + 60,
            peakTempCelsius: Math.random() * 10 + 75,
            avgPowerWatts: Math.random() * 100 + 200,
            peakPowerWatts: Math.random() * 50 + 280,
          }
        : undefined,
    logs: [
      {
        timestamp: now - 5000,
        level: 'info',
        message: 'Job received from network',
        source: 'scheduler',
      },
      {
        timestamp: now - 4500,
        level: 'info',
        message: `Loading model: ${job.modelName}`,
        source: 'model-loader',
      },
      {
        timestamp: now - 3000,
        level: 'debug',
        message: 'CUDA memory allocated: 6.2GB',
        source: 'gpu',
      },
      { timestamp: now - 2000, level: 'info', message: 'Inference started', source: 'engine' },
      ...(isFailed
        ? [
            {
              timestamp: now - 1000,
              level: 'error' as const,
              message: 'CUDA out of memory',
              source: 'gpu',
            },
            {
              timestamp: now - 500,
              level: 'error' as const,
              message: 'Job failed with exit code 1',
              source: 'scheduler',
            },
          ]
        : []),
      ...(isCompleted
        ? [
            {
              timestamp: now - 1000,
              level: 'info' as const,
              message: 'Inference completed successfully',
              source: 'engine',
            },
            {
              timestamp: now - 500,
              level: 'info' as const,
              message: 'Result uploaded to network',
              source: 'uploader',
            },
          ]
        : []),
    ],
    output:
      isProcessing || isCompleted
        ? [
            {
              type: 'stdout',
              content: `[${new Date().toISOString()}] Starting inference...\n`,
              timestamp: now - 2000,
            },
            {
              type: 'stdout',
              content: `Loading tokenizer from ${job.modelName}...\n`,
              timestamp: now - 1800,
            },
            {
              type: 'stdout',
              content: 'Tokenizer loaded. Processing input...\n',
              timestamp: now - 1500,
            },
            ...(isCompleted
              ? [
                  {
                    type: 'stdout' as const,
                    content: 'Generation complete. Tokens: 512\n',
                    timestamp: now - 500,
                  },
                  {
                    type: 'stdout' as const,
                    content: 'Speed: 45.2 tokens/sec\n',
                    timestamp: now - 400,
                  },
                ]
              : []),
          ]
        : [],
    errorTrace: isFailed
      ? {
          errorType: 'CudaOutOfMemory',
          message: 'Failed to allocate CUDA memory. Requested 8GB but only 2GB available.',
          stackTrace: `at allocate_cuda_memory (cuda_utils.rs:142)\nat load_model_weights (model_loader.rs:89)\nat inference_engine::run (engine.rs:256)\nat main (main.rs:45)`,
          occurredAt: now - 1000,
          recoverable: true,
          suggestedResolution:
            'Try reducing batch size or context length. Consider closing other GPU-intensive applications.',
        }
      : undefined,
    tokensProcessed: isCompleted ? Math.floor(Math.random() * 1000) + 200 : undefined,
    tokensPerSecond: isCompleted ? Math.random() * 30 + 30 : undefined,
    inputTokens: isCompleted ? Math.floor(Math.random() * 200) + 50 : undefined,
    outputTokens: isCompleted ? Math.floor(Math.random() * 500) + 150 : undefined,
    retryCount: isFailed ? Math.floor(Math.random() * 3) : 0,
    workerNodeId: 'node-' + Math.random().toString(36).substring(2, 10),
    requestId: 'req-' + Math.random().toString(36).substring(2, 18),
  };
}
