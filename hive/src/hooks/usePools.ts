/**
 * usePools Hook
 *
 * Fetches pool data from the coordinator API.
 * Provides hooks for listing pools, managing memberships, and pool details.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { invoke } from '@/lib/tauri';
import { createLogger } from '@/lib/logger';

const logger = createLogger('usePools');

// Types matching the Rust Tauri commands

export interface PoolListing {
  id: string;
  name: string;
  description: string;
  avatarUrl: string | null;
  memberCount: number;
  onlineMemberCount: number;
  reputationScore: number;
  totalJobs: number;
  isVerified: boolean;
  tags: string[];
  poolFeePercent: number;
  requireApproval: boolean;
  minReputationToJoin: number;
}

export interface MemberContribution {
  totalComputeSeconds: number;
  totalJobs: number;
  successfulJobs: number;
  failedJobs: number;
  totalCreditsEarned: number;
  pendingCredits: number;
  uptimePercent: number;
  avgResponseMs: number;
  jobsToday: number;
  computeTodaySeconds: number;
}

export interface MyPoolMembership {
  pool: PoolListing;
  role: 'owner' | 'admin' | 'member';
  joinedAt: number;
  contribution: MemberContribution;
  pendingEarnings: number;
}

export interface PoolMember {
  workerId: string;
  poolId: string;
  displayName: string;
  role: 'owner' | 'admin' | 'member';
  joinedAt: number;
  lastActiveAt: number;
  isOnline: boolean;
  contribution: MemberContribution;
  gpuInfo: {
    model: string;
    vendor: string;
    vramGb: number;
    isActive: boolean;
  } | null;
  reputationScore: number;
}

export interface UsePoolsOptions {
  /** Auto-refresh interval in ms (default: 60000 = 60s) */
  refreshInterval?: number;
  /** Whether to enable auto-refresh (default: true) */
  autoRefresh?: boolean;
}

export interface UsePoolsReturn {
  /** List of public pools */
  pools: PoolListing[];
  /** Whether data is loading */
  loading: boolean;
  /** Error message if fetch failed */
  error: string | null;
  /** Manually refresh pools */
  refresh: () => Promise<void>;
  /** Search pools by name */
  search: (query: string) => Promise<void>;
}

export function usePools(options: UsePoolsOptions = {}): UsePoolsReturn {
  const { refreshInterval = 60000, autoRefresh = true } = options;

  const [pools, setPools] = useState<PoolListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string | undefined>(undefined);

  const mountedRef = useRef(true);

  const fetchPools = useCallback(async (query?: string) => {
    try {
      const result = await invoke<PoolListing[]>('get_pool_listings', {
        search: query,
        limit: 50,
        offset: 0,
      });
      if (mountedRef.current) {
        setPools(result);
        setError(null);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.warn('Failed to fetch pools:', errMsg);
      if (mountedRef.current) {
        setError(errMsg);
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await fetchPools(searchQuery);
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [fetchPools, searchQuery]);

  const search = useCallback(async (query: string) => {
    setSearchQuery(query || undefined);
    setLoading(true);
    try {
      await fetchPools(query || undefined);
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [fetchPools]);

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
      fetchPools(searchQuery).catch((err) => {
        logger.warn('Background pools refresh failed:', err);
      });
    }, refreshInterval);

    return () => clearInterval(interval);
  }, [autoRefresh, refreshInterval, fetchPools, searchQuery]);

  return {
    pools,
    loading,
    error,
    refresh,
    search,
  };
}

/**
 * Hook for fetching the current worker's pool memberships
 */
export function useMyPools(options: UsePoolsOptions = {}) {
  const { refreshInterval = 60000, autoRefresh = true } = options;

  const [memberships, setMemberships] = useState<MyPoolMembership[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);

  const fetchMemberships = useCallback(async () => {
    try {
      const result = await invoke<MyPoolMembership[]>('get_my_pools');
      if (mountedRef.current) {
        setMemberships(result);
        setError(null);
        setLoading(false);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.warn('Failed to fetch my pools:', errMsg);
      if (mountedRef.current) {
        setError(errMsg);
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    fetchMemberships();

    return () => {
      mountedRef.current = false;
    };
  }, [fetchMemberships]);

  useEffect(() => {
    if (!autoRefresh || refreshInterval <= 0) return;

    const interval = setInterval(fetchMemberships, refreshInterval);
    return () => clearInterval(interval);
  }, [autoRefresh, refreshInterval, fetchMemberships]);

  return { memberships, loading, error, refresh: fetchMemberships };
}

/**
 * Hook for fetching pool members
 */
export function usePoolMembers(poolId: string | null) {
  const [members, setMembers] = useState<PoolMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);

  const fetchMembers = useCallback(async () => {
    if (!poolId) {
      setMembers([]);
      return;
    }

    setLoading(true);
    try {
      const result = await invoke<PoolMember[]>('get_pool_members', { poolId });
      if (mountedRef.current) {
        setMembers(result);
        setError(null);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.warn('Failed to fetch pool members:', errMsg);
      if (mountedRef.current) {
        setError(errMsg);
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [poolId]);

  useEffect(() => {
    mountedRef.current = true;
    fetchMembers();

    return () => {
      mountedRef.current = false;
    };
  }, [fetchMembers]);

  return { members, loading, error, refresh: fetchMembers };
}

/**
 * Hook for pool actions (join, leave, etc.)
 */
export function usePoolActions() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const joinPool = useCallback(async (poolId: string, message?: string) => {
    setLoading(true);
    setError(null);
    try {
      await invoke('join_pool', { poolId, message });
      return true;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setError(errMsg);
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const leavePool = useCallback(async (poolId: string) => {
    setLoading(true);
    setError(null);
    try {
      await invoke('leave_pool', { poolId });
      return true;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setError(errMsg);
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  return { joinPool, leavePool, loading, error };
}
