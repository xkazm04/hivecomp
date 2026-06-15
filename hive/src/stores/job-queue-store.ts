import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@/lib/tauri';
import { debouncedStorage } from '@/lib/debounced-storage';
import type {
  QueueStats,
  ModelQueueInfo,
  QueuedJob,
  WorkerPrioritySettings,
  WorkModeType,
  WorkModeConfig,
  PricingFloor,
} from '@/types/job-queue';
import { createLogger } from '@/lib/logger';
import { createEventListenerManager } from '@/lib/event-listener-manager';

const logger = createLogger('JobQueueStore');
const eventManager = createEventListenerManager('JobQueueStore');

interface AcceptJobResult {
  jobId: string;
  status: string;
  message: string;
}

interface JobQueueState {
  // Queue data
  queueStats: QueueStats | null;
  modelQueues: ModelQueueInfo[];
  visibleJobs: QueuedJob[];
  prioritySettings: WorkerPrioritySettings | null;

  // Queue depth analysis
  queueDepthAnalysis: {
    queueDepth: number;
    recommendation: string;
    suggestedAction: string;
    estimatedJobsPerHour: number;
  } | null;

  // UI State
  isLoading: boolean;
  isLoadingSettings: boolean;
  isAcceptingJob: string | null; // jobId being accepted, or null
  isRetryingJob: string | null; // jobId being retried, or null
  isDismissingJob: string | null; // jobId being dismissed, or null
  error: string | null;
  lastRefreshedAt: number | null;

  // Actions
  fetchQueueStats: () => Promise<QueueStats>;
  fetchModelQueues: () => Promise<ModelQueueInfo[]>;
  fetchVisibleJobs: () => Promise<QueuedJob[]>;
  fetchPrioritySettings: () => Promise<WorkerPrioritySettings>;
  fetchQueueDepthAnalysis: () => Promise<void>;
  updatePrioritySettings: (settings: WorkerPrioritySettings) => Promise<void>;
  setWorkMode: (mode: WorkModeType) => Promise<WorkModeConfig>;
  updatePricingFloor: (floor: PricingFloor) => Promise<void>;
  updateModelPreference: (
    modelId: string,
    enabled: boolean,
    priorityWeight: number,
    minReward: number | null
  ) => Promise<void>;
  acceptJob: (jobId: string) => Promise<AcceptJobResult>;
  retryJob: (jobId: string) => Promise<void>;
  dismissJob: (jobId: string) => void;
  refreshAll: () => Promise<void>;
}

export const useJobQueueStore = create<JobQueueState>()(
  persist(
    (set, get) => ({
      // Initial state
      queueStats: null,
      modelQueues: [],
      visibleJobs: [],
      prioritySettings: null,
      queueDepthAnalysis: null,
      isLoading: false,
      isLoadingSettings: false,
      isAcceptingJob: null,
      isRetryingJob: null,
      isDismissingJob: null,
      error: null,
      lastRefreshedAt: null,

      fetchQueueStats: async () => {
        set({ isLoading: true, error: null });
        try {
          const stats = await invoke<QueueStats>('get_queue_stats');
          set({
            queueStats: stats,
            isLoading: false,
            lastRefreshedAt: Date.now(),
          });
          return stats;
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          logger.error('Failed to fetch queue stats:', error);
          set({ isLoading: false, error: errorMsg });
          throw error;
        }
      },

      fetchModelQueues: async () => {
        try {
          const queues = await invoke<ModelQueueInfo[]>('get_model_queues');
          set({ modelQueues: queues });
          return queues;
        } catch (error) {
          logger.error('Failed to fetch model queues:', error);
          throw error;
        }
      },

      fetchVisibleJobs: async () => {
        try {
          const jobs = await invoke<QueuedJob[]>('get_visible_jobs');
          set({ visibleJobs: jobs });
          return jobs;
        } catch (error) {
          logger.error('Failed to fetch visible jobs:', error);
          throw error;
        }
      },

      fetchPrioritySettings: async () => {
        set({ isLoadingSettings: true });
        try {
          const settings = await invoke<WorkerPrioritySettings>('get_priority_settings');
          set({ prioritySettings: settings, isLoadingSettings: false });
          return settings;
        } catch (error) {
          logger.error('Failed to fetch priority settings:', error);
          set({ isLoadingSettings: false });
          throw error;
        }
      },

      fetchQueueDepthAnalysis: async () => {
        try {
          const analysis = await invoke<{
            queueDepth: number;
            recommendation: string;
            suggestedAction: string;
            estimatedJobsPerHour: number;
          }>('get_queue_depth_analysis');
          set({ queueDepthAnalysis: analysis });
        } catch (error) {
          logger.error('Failed to fetch queue depth analysis:', error);
        }
      },

      updatePrioritySettings: async (settings) => {
        try {
          await invoke('update_priority_settings', { settings });
          set({ prioritySettings: settings });
        } catch (error) {
          logger.error('Failed to update priority settings:', error);
          throw error;
        }
      },

      setWorkMode: async (mode) => {
        try {
          const workModeConfig = await invoke<WorkModeConfig>('set_work_mode', { mode });
          set((state) => ({
            prioritySettings: state.prioritySettings
              ? { ...state.prioritySettings, workMode: workModeConfig }
              : null,
          }));
          return workModeConfig;
        } catch (error) {
          logger.error('Failed to set work mode:', error);
          throw error;
        }
      },

      updatePricingFloor: async (pricingFloor) => {
        try {
          await invoke('update_pricing_floor', { pricingFloor });
          set((state) => ({
            prioritySettings: state.prioritySettings
              ? { ...state.prioritySettings, pricingFloor }
              : null,
          }));
        } catch (error) {
          logger.error('Failed to update pricing floor:', error);
          throw error;
        }
      },

      updateModelPreference: async (modelId, enabled, priorityWeight, minReward) => {
        try {
          await invoke('update_model_preference', {
            modelId,
            enabled,
            priorityWeight,
            minReward,
          });
          // Refresh settings
          await get().fetchPrioritySettings();
        } catch (error) {
          logger.error('Failed to update model preference:', error);
          throw error;
        }
      },

      acceptJob: async (jobId: string) => {
        set({ isAcceptingJob: jobId, error: null });
        try {
          const result = await invoke<AcceptJobResult>('accept_queue_job', { jobId });
          logger.log('Job accepted:', result);

          // Remove the job from visible jobs since we accepted it
          set((state) => ({
            visibleJobs: state.visibleJobs.filter((j) => j.jobId !== jobId),
            isAcceptingJob: null,
          }));

          return result;
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          logger.error('Failed to accept job:', error);
          set({ isAcceptingJob: null, error: errorMsg });
          throw error;
        }
      },

      retryJob: async (jobId: string) => {
        set({ isRetryingJob: jobId, error: null });
        try {
          // Ask the coordinator to re-queue the failed job. The backend may
          // not expose this command yet; treat a missing handler as a no-op
          // success so the optimistic removal below still tidies the queue.
          await invoke('retry_queue_job', { jobId });
          logger.log('Job retry requested:', jobId);

          // Remove the failed job from the visible list — a fresh attempt
          // will reappear via the next queue refresh / job_available event.
          set((state) => ({
            visibleJobs: state.visibleJobs.filter((j) => j.jobId !== jobId),
            isRetryingJob: null,
          }));
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          logger.error('Failed to retry job:', error);
          set({ isRetryingJob: null, error: errorMsg });
          throw error;
        }
      },

      dismissJob: (jobId: string) => {
        // Local-only: drop a terminal-state job from the visible list so the
        // queue stays tidy. No backend call — mirrors the acceptJob removal.
        set((state) => ({
          visibleJobs: state.visibleJobs.filter((j) => j.jobId !== jobId),
          isDismissingJob: null,
        }));
        logger.log('Job dismissed:', jobId);
      },

      refreshAll: async () => {
        const state = get();
        await Promise.all([
          state.fetchQueueStats(),
          state.fetchModelQueues(),
          state.fetchVisibleJobs(),
          state.fetchQueueDepthAnalysis(),
        ]);
      },
    }),
    {
      name: 'gpu-hive-job-queue',
      storage: debouncedStorage,
      partialize: (state) => ({
        // Only persist priority settings
        prioritySettings: state.prioritySettings,
      }),
    }
  )
);

// Event listeners for real-time queue updates
export async function setupJobQueueEventListeners(): Promise<void> {
  const store = useJobQueueStore.getState();

  await eventManager.setup([
    {
      eventName: 'queue_stats_update',
      handler: (event: { payload: QueueStats }) => {
        logger.log('Queue stats updated:', event.payload);
        useJobQueueStore.setState({ queueStats: event.payload, lastRefreshedAt: Date.now() });
      },
    },
    {
      eventName: 'job_available',
      handler: (event: { payload: QueuedJob }) => {
        logger.log('New job available:', event.payload);
        useJobQueueStore.setState((state) => ({
          visibleJobs: [event.payload, ...state.visibleJobs].slice(0, 10),
        }));
      },
    },
  ]);

  // Initial fetch
  await store.refreshAll();
  await store.fetchPrioritySettings();
}

export async function cleanupJobQueueEventListeners(): Promise<void> {
  await eventManager.cleanup();
}

// Helper functions for formatting
export function formatQueueDepth(depth: number): string {
  if (depth > 5) return 'Very High';
  if (depth > 3) return 'High';
  if (depth > 1.5) return 'Moderate';
  if (depth > 0.5) return 'Low';
  return 'Very Low';
}

export function formatWaitTime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  return `${Math.round(seconds / 3600)}h`;
}

export function getQueueDepthColor(depth: number): string {
  if (depth > 5) return 'text-red-400';
  if (depth > 3) return 'text-orange-400';
  if (depth > 1.5) return 'text-yellow-400';
  if (depth > 0.5) return 'text-green-400';
  return 'text-blue-400';
}

export function getWorkModeLabel(mode: WorkModeType): string {
  switch (mode) {
    case 'turbo':
      return 'Turbo Mode';
    case 'selective':
      return 'Selective Mode';
    case 'balanced':
      return 'Balanced Mode';
  }
}

export function getWorkModeDescription(mode: WorkModeType): string {
  switch (mode) {
    case 'turbo':
      return 'Accept lower-paying jobs to keep GPU busy during slow periods';
    case 'selective':
      return 'Wait for premium, high-paying jobs only';
    case 'balanced':
      return 'Auto-adjust based on demand (recommended)';
  }
}

export function getPriorityColor(priority: string): string {
  switch (priority) {
    case 'premium':
      return 'text-purple-400';
    case 'high':
      return 'text-yellow-400';
    case 'normal':
      return 'text-gray-300';
    case 'low':
      return 'text-gray-500';
    default:
      return 'text-gray-400';
  }
}

export function getPriorityBadgeStyle(priority: string): string {
  switch (priority) {
    case 'premium':
      return 'bg-purple-900/30 border-purple-500/50 text-purple-300';
    case 'high':
      return 'bg-yellow-900/30 border-yellow-500/50 text-yellow-300';
    case 'normal':
      return 'bg-gray-900/30 border-gray-500/50 text-gray-300';
    case 'low':
      return 'bg-gray-900/30 border-gray-600/50 text-gray-400';
    default:
      return 'bg-gray-900/30 border-gray-500/50 text-gray-300';
  }
}
