/**
 * useMarketData Hook
 *
 * Fetches real market statistics and pricing suggestions from the coordinator API.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { invoke } from '@/lib/tauri';
import { createLogger } from '@/lib/logger';

const logger = createLogger('useMarketData');

// Types matching the Rust Tauri commands

export interface MarketStats {
  totalWorkers: number;
  onlineWorkers: number;
  availableWorkers: number;
  averagePrice: number;
  averageReputation: number;
  demandLevel: 'low' | 'medium' | 'high';
  jobsCompleted24h: number;
  totalEarnings24h: number;
  activeJobs: number;
  modelsAvailable: Record<string, number>;
}

export interface PricingSuggestion {
  currentPrice: number;
  suggestedPrice: number;
  marketAverage: number;
  demandLevel: 'low' | 'medium' | 'high';
  model: string;
  reasoning: string;
}

export interface UseMarketDataOptions {
  /** Auto-refresh interval in ms (default: 30000 = 30s) */
  refreshInterval?: number;
  /** Whether to enable auto-refresh (default: true) */
  autoRefresh?: boolean;
}

export interface UseMarketDataReturn {
  /** Market statistics */
  stats: MarketStats | null;
  /** Whether data is loading */
  loading: boolean;
  /** Error message if fetch failed */
  error: string | null;
  /** Manually refresh market stats */
  refresh: () => Promise<void>;
  /** Get pricing suggestion for a specific model */
  getPricingSuggestion: (model: string) => Promise<PricingSuggestion | null>;
}

export function useMarketData(options: UseMarketDataOptions = {}): UseMarketDataReturn {
  const { refreshInterval = 30000, autoRefresh = true } = options;

  const [stats, setStats] = useState<MarketStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);

  const fetchStats = useCallback(async () => {
    try {
      const result = await invoke<MarketStats>('get_detailed_market_stats');
      if (mountedRef.current) {
        setStats(result);
        setError(null);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.warn('Failed to fetch market stats:', errMsg);
      if (mountedRef.current) {
        setError(errMsg);
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await fetchStats();
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [fetchStats]);

  const getPricingSuggestion = useCallback(async (model: string): Promise<PricingSuggestion | null> => {
    try {
      const result = await invoke<PricingSuggestion>('get_pricing_suggestion', { model });
      return result;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.warn('Failed to get pricing suggestion:', errMsg);
      return null;
    }
  }, []);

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
      fetchStats().catch((err) => {
        logger.warn('Background market stats refresh failed:', err);
      });
    }, refreshInterval);

    return () => clearInterval(interval);
  }, [autoRefresh, refreshInterval, fetchStats]);

  return {
    stats,
    loading,
    error,
    refresh,
    getPricingSuggestion,
  };
}

/**
 * Hook specifically for pricing suggestions
 */
export function usePricingSuggestion(model: string | null) {
  const [suggestion, setSuggestion] = useState<PricingSuggestion | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);

  const fetchSuggestion = useCallback(async () => {
    if (!model) {
      setSuggestion(null);
      return;
    }

    setLoading(true);
    try {
      const result = await invoke<PricingSuggestion>('get_pricing_suggestion', { model });
      if (mountedRef.current) {
        setSuggestion(result);
        setError(null);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.warn('Failed to get pricing suggestion:', errMsg);
      if (mountedRef.current) {
        setError(errMsg);
        setSuggestion(null);
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [model]);

  useEffect(() => {
    mountedRef.current = true;
    fetchSuggestion();

    return () => {
      mountedRef.current = false;
    };
  }, [fetchSuggestion]);

  return { suggestion, loading, error, refresh: fetchSuggestion };
}
