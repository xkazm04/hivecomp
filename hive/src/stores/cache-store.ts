/**
 * Cache Store
 *
 * Zustand store for managing the intelligent caching layer.
 * Provides reactive access to cache metrics and configuration.
 */

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { CacheService } from '@/lib/cache/cache-service';
import { createLogger } from '@/lib/logger';
import type {
  CacheConfig,
  CacheMetrics,
  CacheEvent,
  InvalidationStrategy,
  InvalidationResult,
  CacheSetOptions,
  CacheGetOptions,
} from '@/types/cache';

const logger = createLogger('CacheStore');

// =============================================================================
// Default Configuration
// =============================================================================

const DEFAULT_CONFIG: CacheConfig = {
  enabled: true,
  metricsEnabled: true,
  debugLogging: false,
  storageKeyPrefix: 'hive_cache_',
  namespaces: {
    github: {
      name: 'github',
      defaultTtlMs: 5 * 60 * 1000,
      maxEntries: 500,
      evictionStrategy: 'lru',
      persist: true,
      cleanupIntervalMs: 60 * 1000,
    },
    taskOutputs: {
      name: 'taskOutputs',
      defaultTtlMs: 15 * 60 * 1000,
      maxEntries: 200,
      evictionStrategy: 'lru',
      persist: true,
      cleanupIntervalMs: 2 * 60 * 1000,
    },
    api: {
      name: 'api',
      defaultTtlMs: 30 * 1000,
      maxEntries: 100,
      evictionStrategy: 'lru',
      persist: false,
      cleanupIntervalMs: 30 * 1000,
    },
    user: {
      name: 'user',
      defaultTtlMs: 10 * 60 * 1000,
      maxEntries: 50,
      evictionStrategy: 'lru',
      persist: true,
      cleanupIntervalMs: 60 * 1000,
    },
  },
};

// =============================================================================
// Store State Type
// =============================================================================

interface CacheStoreState {
  // Service instance
  service: CacheService | null;

  // Configuration
  config: CacheConfig;

  // Metrics (updated periodically)
  metrics: {
    totalHits: number;
    totalMisses: number;
    totalEntries: number;
    overallHitRate: number;
    byNamespace: Record<string, CacheMetrics>;
    snapshotAt: number;
  };

  // Recent events for debugging
  recentEvents: CacheEvent[];

  // Actions
  initialize: (config?: Partial<CacheConfig>) => void;
  get: <T>(namespace: string, key: string, options?: CacheGetOptions) => T | null;
  set: <T>(namespace: string, key: string, data: T, options?: CacheSetOptions) => void;
  delete: (namespace: string, key: string) => boolean;
  has: (namespace: string, key: string) => boolean;
  invalidate: (namespace: string, strategy: InvalidationStrategy) => InvalidationResult;
  invalidateAll: (strategy: InvalidationStrategy) => InvalidationResult;
  clear: (namespace?: string) => void;
  cleanup: () => number;
  refreshMetrics: () => void;
  resetMetrics: (namespace?: string) => void;
  destroy: () => void;

  // Configuration updates
  setEnabled: (enabled: boolean) => void;
  setDebugLogging: (enabled: boolean) => void;
}

// =============================================================================
// Store Implementation
// =============================================================================

export const useCacheStore = create<CacheStoreState>()(
  subscribeWithSelector((set, get) => ({
    // Initial state
    service: null,
    config: DEFAULT_CONFIG,
    metrics: {
      totalHits: 0,
      totalMisses: 0,
      totalEntries: 0,
      overallHitRate: 0,
      byNamespace: {},
      snapshotAt: Date.now(),
    },
    recentEvents: [],

    // ==========================================================================
    // Initialization
    // ==========================================================================

    initialize: (configOverrides?: Partial<CacheConfig>) => {
      const { service: existingService, config: currentConfig } = get();

      // Clean up existing service
      if (existingService) {
        existingService.destroy();
      }

      // Merge config
      const config: CacheConfig = {
        ...currentConfig,
        ...configOverrides,
        namespaces: {
          ...currentConfig.namespaces,
          ...(configOverrides?.namespaces || {}),
        },
      };

      // Create new service
      const service = new CacheService(config);

      // Subscribe to events
      service.addEventListener((event) => {
        set((state) => ({
          recentEvents: [event, ...state.recentEvents.slice(0, 99)],
        }));

        // Auto-refresh metrics on certain events
        if (['hit', 'miss', 'set', 'evict', 'cleanup', 'invalidate'].includes(event.type)) {
          get().refreshMetrics();
        }
      });

      set({ service, config });
      get().refreshMetrics();

      logger.log('Cache service initialized with config:', config);
    },

    // ==========================================================================
    // Cache Operations
    // ==========================================================================

    get: <T>(namespace: string, key: string, options?: CacheGetOptions): T | null => {
      const { service, config } = get();
      if (!service || !config.enabled) return null;
      return service.get<T>(namespace, key, options);
    },

    set: <T>(namespace: string, key: string, data: T, options?: CacheSetOptions): void => {
      const { service, config } = get();
      if (!service || !config.enabled) return;
      service.set(namespace, key, data, options);
    },

    delete: (namespace: string, key: string): boolean => {
      const { service } = get();
      if (!service) return false;
      return service.delete(namespace, key);
    },

    has: (namespace: string, key: string): boolean => {
      const { service, config } = get();
      if (!service || !config.enabled) return false;
      return service.has(namespace, key);
    },

    invalidate: (namespace: string, strategy: InvalidationStrategy): InvalidationResult => {
      const { service } = get();
      if (!service) {
        return { invalidatedCount: 0, invalidatedKeys: [], invalidatedAt: Date.now() };
      }
      const result = service.invalidate(namespace, strategy);
      logger.log(`Invalidated ${result.invalidatedCount} entries in "${namespace}"`, strategy);
      return result;
    },

    invalidateAll: (strategy: InvalidationStrategy): InvalidationResult => {
      const { service } = get();
      if (!service) {
        return { invalidatedCount: 0, invalidatedKeys: [], invalidatedAt: Date.now() };
      }
      const result = service.invalidateAll(strategy);
      logger.log(`Invalidated ${result.invalidatedCount} entries across all namespaces`, strategy);
      return result;
    },

    clear: (namespace?: string): void => {
      const { service } = get();
      if (!service) return;
      service.clear(namespace);
      get().refreshMetrics();
      logger.log(namespace ? `Cleared cache namespace "${namespace}"` : 'Cleared all cache');
    },

    cleanup: (): number => {
      const { service } = get();
      if (!service) return 0;
      const evicted = service.cleanup();
      get().refreshMetrics();
      return evicted;
    },

    // ==========================================================================
    // Metrics
    // ==========================================================================

    refreshMetrics: () => {
      const { service } = get();
      if (!service) return;

      const aggregateMetrics = service.getAggregateMetrics();
      set({ metrics: aggregateMetrics });
    },

    resetMetrics: (namespace?: string) => {
      const { service } = get();
      if (!service) return;
      service.resetMetrics(namespace);
      get().refreshMetrics();
      logger.log(namespace ? `Reset metrics for "${namespace}"` : 'Reset all metrics');
    },

    // ==========================================================================
    // Lifecycle
    // ==========================================================================

    destroy: () => {
      const { service } = get();
      if (service) {
        service.destroy();
      }
      set({
        service: null,
        metrics: {
          totalHits: 0,
          totalMisses: 0,
          totalEntries: 0,
          overallHitRate: 0,
          byNamespace: {},
          snapshotAt: Date.now(),
        },
        recentEvents: [],
      });
      logger.log('Cache service destroyed');
    },

    // ==========================================================================
    // Configuration Updates
    // ==========================================================================

    setEnabled: (enabled: boolean) => {
      set((state) => ({
        config: { ...state.config, enabled },
      }));
      logger.log(`Cache ${enabled ? 'enabled' : 'disabled'}`);
    },

    setDebugLogging: (enabled: boolean) => {
      set((state) => ({
        config: { ...state.config, debugLogging: enabled },
      }));
    },
  }))
);

// =============================================================================
// Selectors
// =============================================================================

/**
 * Select overall hit rate percentage.
 */
export const selectHitRate = (state: CacheStoreState): number => state.metrics.overallHitRate;

/**
 * Select total cache entries.
 */
export const selectTotalEntries = (state: CacheStoreState): number => state.metrics.totalEntries;

/**
 * Select metrics for a specific namespace.
 */
export const selectNamespaceMetrics =
  (namespace: string) =>
  (state: CacheStoreState): CacheMetrics | null =>
    state.metrics.byNamespace[namespace] || null;

/**
 * Check if cache is enabled.
 */
export const selectIsEnabled = (state: CacheStoreState): boolean => state.config.enabled;

/**
 * Get recent cache events (for debugging).
 */
export const selectRecentEvents = (state: CacheStoreState): CacheEvent[] => state.recentEvents;

/**
 * Calculate API call reduction percentage based on hit rate.
 * Assumes 60% target means we're reducing calls by that amount.
 */
export const selectApiCallReduction = (state: CacheStoreState): number => {
  const total = state.metrics.totalHits + state.metrics.totalMisses;
  if (total === 0) return 0;
  return state.metrics.overallHitRate;
};

// =============================================================================
// Hooks
// =============================================================================

/**
 * Hook for accessing cache operations.
 */
export function useCacheOperations() {
  const { get, set, delete: del, has, invalidate, invalidateAll, cleanup, clear } = useCacheStore();

  return {
    get,
    set,
    delete: del,
    has,
    invalidate,
    invalidateAll,
    cleanup,
    clear,
  };
}

/**
 * Hook for accessing cache metrics.
 */
export function useCacheMetrics() {
  const metrics = useCacheStore((state) => state.metrics);
  const refreshMetrics = useCacheStore((state) => state.refreshMetrics);
  const resetMetrics = useCacheStore((state) => state.resetMetrics);

  return {
    metrics,
    refreshMetrics,
    resetMetrics,
  };
}

/**
 * Hook for namespace-specific cache operations.
 */
export function useNamespacedCache(namespace: string) {
  const service = useCacheStore((state) => state.service);
  const config = useCacheStore((state) => state.config);
  const namespaceMetrics = useCacheStore((state) => state.metrics.byNamespace[namespace] || null);

  return {
    get: <T>(key: string, options?: CacheGetOptions): T | null => {
      if (!service || !config.enabled) return null;
      return service.get<T>(namespace, key, options);
    },
    set: <T>(key: string, data: T, options?: CacheSetOptions): void => {
      if (!service || !config.enabled) return;
      service.set(namespace, key, data, options);
    },
    delete: (key: string): boolean => {
      if (!service) return false;
      return service.delete(namespace, key);
    },
    has: (key: string): boolean => {
      if (!service || !config.enabled) return false;
      return service.has(namespace, key);
    },
    invalidate: (strategy: InvalidationStrategy): InvalidationResult => {
      if (!service) {
        return { invalidatedCount: 0, invalidatedKeys: [], invalidatedAt: Date.now() };
      }
      return service.invalidate(namespace, strategy);
    },
    clear: (): void => {
      if (!service) return;
      service.clear(namespace);
    },
    metrics: namespaceMetrics,
    isEnabled: config.enabled,
  };
}

// =============================================================================
// Auto-initialization
// =============================================================================

// Initialize cache service when module loads (if in browser)
if (typeof window !== 'undefined') {
  // Delay initialization to ensure DOM is ready
  setTimeout(() => {
    const { initialize } = useCacheStore.getState();
    initialize();
  }, 0);
}
