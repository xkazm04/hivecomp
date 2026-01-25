import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { act } from '@testing-library/react';
import { useJobStore, cancelCurrentJob } from './job-store';
import type { JobAssignment } from '@/types/network';

// Mock the tauri invoke
vi.mock('@/lib/tauri', () => ({
  invoke: vi.fn(),
}));

// Mock the logger
vi.mock('@/lib/logger', () => ({
  createLogger: () => ({
    log: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

// Mock the event listener manager
vi.mock('@/lib/event-listener-manager', () => ({
  createEventListenerManager: () => ({
    setup: vi.fn(),
    cleanup: vi.fn(),
  }),
}));

// Mock earnings store
vi.mock('./earnings-store', () => ({
  useEarningsStore: {
    getState: () => ({
      fetchEarnings: vi.fn(),
    }),
  },
}));

describe('job-store', () => {
  beforeEach(() => {
    // Reset store state before each test
    useJobStore.setState({
      currentJob: null,
      jobStartedAt: null,
      isCancelling: false,
      cancelError: null,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('initial state', () => {
    it('has no current job initially', () => {
      const { currentJob } = useJobStore.getState();
      expect(currentJob).toBeNull();
    });

    it('has no job started timestamp initially', () => {
      const { jobStartedAt } = useJobStore.getState();
      expect(jobStartedAt).toBeNull();
    });

    it('is not cancelling initially', () => {
      const { isCancelling } = useJobStore.getState();
      expect(isCancelling).toBe(false);
    });

    it('has no cancel error initially', () => {
      const { cancelError } = useJobStore.getState();
      expect(cancelError).toBeNull();
    });
  });

  describe('setCurrentJob', () => {
    const mockJob: JobAssignment = {
      job_id: 'job-123',
      model: 'sdxl-turbo',
      width: 512,
      height: 512,
      steps: 4,
      cfg_scale: 7.0,
      sampler: 'euler',
      payload_url: 'https://example.com/payload',
      result_url: 'https://example.com/result',
      timeout_seconds: 300,
    };

    it('sets current job', () => {
      act(() => {
        useJobStore.getState().setCurrentJob(mockJob);
      });

      const { currentJob } = useJobStore.getState();
      expect(currentJob).toEqual(mockJob);
    });

    it('sets job started timestamp when job is assigned', () => {
      const before = Date.now();

      act(() => {
        useJobStore.getState().setCurrentJob(mockJob);
      });

      const { jobStartedAt } = useJobStore.getState();
      expect(jobStartedAt).not.toBeNull();
      expect(jobStartedAt).toBeGreaterThanOrEqual(before);
    });

    it('clears job started timestamp when job is cleared', () => {
      act(() => {
        useJobStore.getState().setCurrentJob(mockJob);
        useJobStore.getState().setCurrentJob(null);
      });

      const { jobStartedAt } = useJobStore.getState();
      expect(jobStartedAt).toBeNull();
    });

    it('resets cancelling state when new job is set', () => {
      act(() => {
        useJobStore.getState().setCancelling(true);
        useJobStore.getState().setCancelError('Previous error');
        useJobStore.getState().setCurrentJob(mockJob);
      });

      const { isCancelling, cancelError } = useJobStore.getState();
      expect(isCancelling).toBe(false);
      expect(cancelError).toBeNull();
    });
  });

  describe('clearCurrentJob', () => {
    const mockJob: JobAssignment = {
      job_id: 'job-456',
      model: 'flux-schnell',
      width: 1024,
      height: 1024,
      steps: 20,
      cfg_scale: 7.0,
      sampler: 'euler_a',
      payload_url: 'https://example.com/payload',
      result_url: 'https://example.com/result',
      timeout_seconds: 300,
    };

    it('clears current job', () => {
      act(() => {
        useJobStore.getState().setCurrentJob(mockJob);
        useJobStore.getState().clearCurrentJob();
      });

      const { currentJob } = useJobStore.getState();
      expect(currentJob).toBeNull();
    });

    it('clears all job-related state', () => {
      act(() => {
        useJobStore.getState().setCurrentJob(mockJob);
        useJobStore.getState().setCancelling(true);
        useJobStore.getState().setCancelError('Some error');
        useJobStore.getState().clearCurrentJob();
      });

      const { currentJob, jobStartedAt, isCancelling, cancelError } = useJobStore.getState();
      expect(currentJob).toBeNull();
      expect(jobStartedAt).toBeNull();
      expect(isCancelling).toBe(false);
      expect(cancelError).toBeNull();
    });
  });

  describe('setCancelling', () => {
    it('sets cancelling state to true', () => {
      act(() => {
        useJobStore.getState().setCancelling(true);
      });

      expect(useJobStore.getState().isCancelling).toBe(true);
    });

    it('sets cancelling state to false', () => {
      act(() => {
        useJobStore.getState().setCancelling(true);
        useJobStore.getState().setCancelling(false);
      });

      expect(useJobStore.getState().isCancelling).toBe(false);
    });
  });

  describe('setCancelError', () => {
    it('sets cancel error message', () => {
      act(() => {
        useJobStore.getState().setCancelError('Network error');
      });

      expect(useJobStore.getState().cancelError).toBe('Network error');
    });

    it('clears cancel error message', () => {
      act(() => {
        useJobStore.getState().setCancelError('Network error');
        useJobStore.getState().setCancelError(null);
      });

      expect(useJobStore.getState().cancelError).toBeNull();
    });
  });
});

describe('cancelCurrentJob', () => {
  const mockJob: JobAssignment = {
    job_id: 'job-789',
    model: 'sd-1.5',
    width: 512,
    height: 512,
    steps: 20,
    cfg_scale: 7.0,
    sampler: 'euler',
    payload_url: 'https://example.com/payload',
    result_url: 'https://example.com/result',
    timeout_seconds: 300,
  };

  beforeEach(() => {
    useJobStore.setState({
      currentJob: null,
      jobStartedAt: null,
      isCancelling: false,
      cancelError: null,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('does nothing when no current job', async () => {
    const { invoke } = await import('@/lib/tauri');

    await cancelCurrentJob();

    expect(invoke).not.toHaveBeenCalled();
  });

  it('sets cancelling state when cancelling job', async () => {
    const { invoke } = await import('@/lib/tauri');
    vi.mocked(invoke).mockResolvedValue(undefined);

    useJobStore.setState({ currentJob: mockJob });

    // Don't await to check intermediate state
    const promise = cancelCurrentJob();

    // Check that cancelling was set
    expect(useJobStore.getState().isCancelling).toBe(true);

    await promise;
  });

  it('calls invoke with correct parameters', async () => {
    const { invoke } = await import('@/lib/tauri');
    vi.mocked(invoke).mockResolvedValue(undefined);

    useJobStore.setState({ currentJob: mockJob });

    await cancelCurrentJob();

    expect(invoke).toHaveBeenCalledWith('cancel_current_job', { jobId: 'job-789' });
  });

  it('sets error when cancellation fails', async () => {
    const { invoke } = await import('@/lib/tauri');
    vi.mocked(invoke).mockRejectedValue(new Error('Network error'));

    useJobStore.setState({ currentJob: mockJob });

    await cancelCurrentJob();

    const { cancelError, isCancelling } = useJobStore.getState();
    expect(cancelError).toBe('Network error');
    expect(isCancelling).toBe(false);
  });

  it('clears cancel error before new cancellation attempt', async () => {
    const { invoke } = await import('@/lib/tauri');
    vi.mocked(invoke).mockResolvedValue(undefined);

    useJobStore.setState({
      currentJob: mockJob,
      cancelError: 'Previous error',
    });

    await cancelCurrentJob();

    expect(useJobStore.getState().cancelError).toBeNull();
  });
});
