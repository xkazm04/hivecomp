import { create } from 'zustand';
import { invoke } from '@/lib/tauri';
import type {
  JobAssignment,
  JobCompletedEvent,
  JobFailedEvent,
  JobCancelledEvent,
} from '@/types/network';
import { useEarningsStore } from './earnings-store';
import { createLogger } from '@/lib/logger';
import { createEventListenerManager } from '@/lib/event-listener-manager';

const logger = createLogger('JobStore');
const eventManager = createEventListenerManager('JobStore');

interface JobState {
  // Current job
  currentJob: JobAssignment | null;
  // Timestamp when job started (for timeout tracking)
  jobStartedAt: number | null;
  // Whether a cancellation is in progress
  isCancelling: boolean;
  // Error message from last cancellation attempt
  cancelError: string | null;

  // Actions
  setCurrentJob: (job: JobAssignment | null) => void;
  clearCurrentJob: () => void;
  setCancelling: (isCancelling: boolean) => void;
  setCancelError: (error: string | null) => void;
}

export const useJobStore = create<JobState>()((set) => ({
  // Initial state
  currentJob: null,
  jobStartedAt: null,
  isCancelling: false,
  cancelError: null,

  // State setters
  setCurrentJob: (job) =>
    set({
      currentJob: job,
      jobStartedAt: job ? Date.now() : null,
      isCancelling: false,
      cancelError: null,
    }),

  clearCurrentJob: () =>
    set({
      currentJob: null,
      jobStartedAt: null,
      isCancelling: false,
      cancelError: null,
    }),

  setCancelling: (isCancelling) => set({ isCancelling }),
  setCancelError: (error) => set({ cancelError: error }),
}));

/**
 * Cancel the current job
 * Reports cancellation to the backend which will kill the inference process
 */
export async function cancelCurrentJob(): Promise<void> {
  const store = useJobStore.getState();
  const { currentJob } = store;

  if (!currentJob) {
    logger.warn('No current job to cancel');
    return;
  }

  store.setCancelling(true);
  store.setCancelError(null);

  try {
    logger.log('Cancelling job:', currentJob.job_id);

    // Call backend to cancel the job
    await invoke('cancel_current_job', { jobId: currentJob.job_id });

    logger.log('Job cancellation requested:', currentJob.job_id);
    // The network:job_cancelled event listener will handle clearing the job state
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Failed to cancel job:', errorMessage);
    store.setCancelError(errorMessage);
    store.setCancelling(false);
  }
}

// Event listener setup for job-related Tauri events
export async function setupJobEventListeners(): Promise<void> {
  const store = useJobStore.getState();
  const earningsStore = useEarningsStore.getState();

  // Note: Event names use 'network:' prefix from Tauri backend
  await eventManager.setup([
    {
      eventName: 'network:job_assigned',
      handler: (event: { payload: JobAssignment }) => {
        logger.log('Job assigned:', event.payload);
        store.setCurrentJob(event.payload);
      },
    },
    {
      eventName: 'network:job_completed',
      handler: (event: { payload: JobCompletedEvent }) => {
        logger.log('Job completed:', event.payload);
        store.setCurrentJob(null);
        // Refresh earnings after job completion
        earningsStore.fetchEarnings();
      },
    },
    {
      eventName: 'network:job_failed',
      handler: (event: { payload: JobFailedEvent }) => {
        logger.log('Job failed:', event.payload);
        store.setCurrentJob(null);
      },
    },
    {
      eventName: 'network:job_cancelled',
      handler: (event: { payload: JobCancelledEvent }) => {
        logger.log('Job cancelled:', event.payload);
        store.setCurrentJob(null);
      },
    },
  ]);
}

export async function cleanupJobEventListeners(): Promise<void> {
  await eventManager.cleanup();
}
