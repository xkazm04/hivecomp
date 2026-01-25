/**
 * useWorkerJobs Hook
 *
 * Fetches real worker job history and queue status from the coordinator API.
 * Replaces mock data with actual data from the backend.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { invoke } from '@/lib/tauri';
import { createLogger } from '@/lib/logger';

const logger = createLogger('useWorkerJobs');

// Types matching the Rust Tauri commands

export interface WorkerJobHistoryItem {
  id: string;
  model: string;
  modelName: string;
  width: number;
  height: number;
  steps: number;
  status: string;
  estimatedCredits: number;
  actualCredits: number | null;
  createdAt: string;
  assignedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  generationTimeMs: number | null;
  errorMessage: string | null;
}

export interface WorkerJobHistoryResult {
  jobs: WorkerJobHistoryItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface WorkerQueueStatusResult {
  active: WorkerJobHistoryItem[];
  pending: WorkerJobHistoryItem[];
  queueSize: number;
}

export interface UseWorkerJobsOptions {
  /** Auto-refresh interval in ms (default: 10000 = 10s) */
  refreshInterval?: number;
  /** Whether to enable auto-refresh (default: true) */
  autoRefresh?: boolean;
  /** Status filter for job history */
  statusFilter?: string;
  /** Limit for job history query */
  limit?: number;
}

export interface UseWorkerJobsReturn {
  /** Job history from the coordinator */
  history: WorkerJobHistoryResult | null;
  /** Current queue status (active + pending jobs) */
  queue: WorkerQueueStatusResult | null;
  /** Whether data is currently being fetched */
  loading: boolean;
  /** Error message if fetch failed */
  error: string | null;
  /** Manually refresh all data */
  refresh: () => Promise<void>;
  /** Refresh only job history */
  refreshHistory: () => Promise<void>;
  /** Refresh only queue status */
  refreshQueue: () => Promise<void>;
}

export function useWorkerJobs(options: UseWorkerJobsOptions = {}): UseWorkerJobsReturn {
  const { refreshInterval = 10000, autoRefresh = true, statusFilter, limit = 50 } = options;

  const [history, setHistory] = useState<WorkerJobHistoryResult | null>(null);
  const [queue, setQueue] = useState<WorkerQueueStatusResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);

  const fetchHistory = useCallback(async () => {
    try {
      const result = await invoke<WorkerJobHistoryResult>('get_worker_job_history', {
        status: statusFilter,
        limit,
        offset: 0,
      });
      if (mountedRef.current) {
        setHistory(result);
        setError(null);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.warn('Failed to fetch job history:', errMsg);
      if (mountedRef.current) {
        setError(errMsg);
      }
    }
  }, [statusFilter, limit]);

  const fetchQueue = useCallback(async () => {
    try {
      const result = await invoke<WorkerQueueStatusResult>('get_worker_queue_status');
      if (mountedRef.current) {
        setQueue(result);
        setError(null);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.warn('Failed to fetch queue status:', errMsg);
      if (mountedRef.current) {
        setError(errMsg);
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([fetchHistory(), fetchQueue()]);
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [fetchHistory, fetchQueue]);

  // Initial fetch
  useEffect(() => {
    mountedRef.current = true;
    refresh();

    return () => {
      mountedRef.current = false;
    };
  }, [refresh]);

  // Auto-refresh
  useEffect(() => {
    if (!autoRefresh || refreshInterval <= 0) return;

    const interval = setInterval(() => {
      // Don't set loading to true for background refreshes
      Promise.all([fetchHistory(), fetchQueue()]).catch((err) => {
        logger.warn('Background refresh failed:', err);
      });
    }, refreshInterval);

    return () => clearInterval(interval);
  }, [autoRefresh, refreshInterval, fetchHistory, fetchQueue]);

  return {
    history,
    queue,
    loading,
    error,
    refresh,
    refreshHistory: fetchHistory,
    refreshQueue: fetchQueue,
  };
}

/**
 * Hook for fetching only job history (no queue status)
 */
export function useWorkerJobHistory(
  options: Omit<UseWorkerJobsOptions, 'autoRefresh'> & { autoRefresh?: boolean } = {}
) {
  const { refreshInterval = 30000, autoRefresh = true, statusFilter, limit = 50 } = options;

  const [history, setHistory] = useState<WorkerJobHistoryResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);

  const fetchHistory = useCallback(async () => {
    try {
      const result = await invoke<WorkerJobHistoryResult>('get_worker_job_history', {
        status: statusFilter,
        limit,
        offset: 0,
      });
      if (mountedRef.current) {
        setHistory(result);
        setError(null);
        setLoading(false);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.warn('Failed to fetch job history:', errMsg);
      if (mountedRef.current) {
        setError(errMsg);
        setLoading(false);
      }
    }
  }, [statusFilter, limit]);

  useEffect(() => {
    mountedRef.current = true;
    fetchHistory();

    return () => {
      mountedRef.current = false;
    };
  }, [fetchHistory]);

  useEffect(() => {
    if (!autoRefresh || refreshInterval <= 0) return;

    const interval = setInterval(fetchHistory, refreshInterval);
    return () => clearInterval(interval);
  }, [autoRefresh, refreshInterval, fetchHistory]);

  return { history, loading, error, refresh: fetchHistory };
}
