import { create } from 'zustand';
import type {
  MarketplaceWorker,
  MarketplaceStats,
  MarketplaceFilters,
  SortBy,
} from '@/types/marketplace';
import { createLogger } from '@/lib/logger';

const logger = createLogger('MarketplaceStore');

// Coordinator API URL - in production this would come from config
const COORDINATOR_URL = 'http://localhost:8000';

// Default timeout for coordinator HTTP requests. Without this, a stalled or
// mistyped coordinator URL leaves the marketplace stuck on a spinner forever.
const REQUEST_TIMEOUT_MS = 15000;

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function describeFetchError(err: unknown, fallback: string): string {
  if (isAbortError(err)) {
    return `Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s. Check the coordinator URL and try again.`;
  }
  return err instanceof Error ? err.message : fallback;
}

interface MarketplaceState {
  // Data
  workers: MarketplaceWorker[];
  stats: MarketplaceStats | null;

  // Pagination
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;

  // Filters & Sort
  sortBy: SortBy;
  filters: MarketplaceFilters;

  // UI State
  isLoading: boolean;
  isLoadingStats: boolean;
  error: string | null;

  // Actions
  fetchWorkers: () => Promise<void>;
  fetchStats: () => Promise<void>;
  setPage: (page: number) => void;
  setSortBy: (sortBy: SortBy) => void;
  setFilters: (filters: MarketplaceFilters) => void;
  resetFilters: () => void;
}

const defaultFilters: MarketplaceFilters = {
  onlyOnline: true,
  onlyAvailable: false,
};

export const useMarketplaceStore = create<MarketplaceState>()((set, get) => ({
  // Initial state
  workers: [],
  stats: null,
  page: 1,
  pageSize: 20,
  total: 0,
  hasMore: false,
  sortBy: 'reputation_desc',
  filters: defaultFilters,
  isLoading: false,
  isLoadingStats: false,
  error: null,

  fetchWorkers: async () => {
    const { page, pageSize, sortBy, filters } = get();

    set({ isLoading: true, error: null });

    try {
      // Build query params
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('page_size', String(pageSize));
      params.set('sort_by', sortBy);

      // Add filters
      if (filters.model) params.set('model', filters.model);
      if (filters.minReputation !== undefined)
        params.set('min_reputation', String(filters.minReputation));
      if (filters.maxLatencyMs !== undefined)
        params.set('max_latency_ms', String(filters.maxLatencyMs));
      if (filters.minJobsCompleted !== undefined)
        params.set('min_jobs_completed', String(filters.minJobsCompleted));
      if (filters.maxPrice !== undefined) params.set('max_price', String(filters.maxPrice));
      if (filters.minVramMb !== undefined) params.set('min_vram_mb', String(filters.minVramMb));
      if (filters.gpuVendor) params.set('gpu_vendor', filters.gpuVendor);
      if (filters.region) params.set('region', filters.region);
      if (filters.onlyOnline !== undefined) params.set('only_online', String(filters.onlyOnline));
      if (filters.onlyAvailable !== undefined)
        params.set('only_available', String(filters.onlyAvailable));

      const response = await fetch(`${COORDINATOR_URL}/v1/marketplace/workers?${params}`, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      const data = await response.json();

      // Transform snake_case to camelCase
      const workers: MarketplaceWorker[] = data.workers.map((w: Record<string, unknown>) => ({
        id: w.id,
        nodeId: w.node_id,
        gpuName: w.gpu_name,
        gpuVramMb: w.gpu_vram_mb,
        gpuVendor: w.gpu_vendor,
        supportedModels: w.supported_models || [],
        maxResolution: w.max_resolution,
        region: w.region,
        isOnline: w.is_online,
        isAvailable: w.is_available,
        reputationScore: w.reputation_score,
        totalJobsCompleted: w.total_jobs_completed,
        totalJobsFailed: w.total_jobs_failed,
        avgGenerationTimeMs: w.avg_generation_time_ms,
        pricePerImage: w.price_per_image,
      }));

      set({
        workers,
        total: data.total,
        hasMore: data.has_more,
        isLoading: false,
      });
    } catch (error) {
      logger.error('Failed to fetch marketplace workers:', error);
      set({
        isLoading: false,
        error: describeFetchError(error, 'Failed to fetch workers'),
      });
    }
  },

  fetchStats: async () => {
    set({ isLoadingStats: true });

    try {
      const response = await fetch(`${COORDINATOR_URL}/v1/marketplace/stats`, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      const data = await response.json();

      const stats: MarketplaceStats = {
        totalWorkers: data.total_workers,
        onlineWorkers: data.online_workers,
        availableWorkers: data.available_workers,
        avgPricePerImage: data.avg_price_per_image,
        totalVramGb: data.total_vram_gb,
        avgLatencyMs: data.avg_latency_ms,
        modelsAvailable: data.models_available || [],
      };

      set({ stats, isLoadingStats: false });
    } catch (error) {
      logger.error('Failed to fetch marketplace stats:', error);
      set({ isLoadingStats: false });
    }
  },

  setPage: (page) => {
    set({ page });
    get().fetchWorkers();
  },

  setSortBy: (sortBy) => {
    set({ sortBy, page: 1 });
    get().fetchWorkers();
  },

  setFilters: (filters) => {
    set({ filters: { ...get().filters, ...filters }, page: 1 });
    get().fetchWorkers();
  },

  resetFilters: () => {
    set({ filters: defaultFilters, page: 1 });
    get().fetchWorkers();
  },
}));
