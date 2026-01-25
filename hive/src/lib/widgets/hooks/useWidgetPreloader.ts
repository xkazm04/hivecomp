/**
 * Widget Preloader Hook
 *
 * Provides intelligent preloading of widgets based on priority,
 * user behavior, and viewport visibility.
 */

import { useEffect, useCallback, useRef } from 'react';
import { widgetRegistry } from '../registry';
import { useWidgetStore } from '../store';
import type { WidgetPriority } from '../types';
import { createLogger } from '@/lib/logger';

const logger = createLogger('useWidgetPreloader');

interface PreloaderOptions {
  /** Whether to auto-preload critical widgets */
  preloadCritical?: boolean;
  /** Delay before preloading high priority widgets (ms) */
  highPriorityDelay?: number;
  /** Delay before preloading medium priority widgets (ms) */
  mediumPriorityDelay?: number;
  /** Delay before preloading low priority widgets (ms) */
  lowPriorityDelay?: number;
  /** Whether to preload on idle */
  preloadOnIdle?: boolean;
  /** Custom widget IDs to preload immediately */
  immediatePreload?: string[];
}

const defaultOptions: PreloaderOptions = {
  preloadCritical: true,
  highPriorityDelay: 1000,
  mediumPriorityDelay: 3000,
  lowPriorityDelay: 5000,
  preloadOnIdle: true,
};

/**
 * Hook for intelligent widget preloading.
 *
 * Preloads widgets in priority order with configurable delays
 * to avoid blocking the main thread during initial render.
 *
 * @example
 * ```tsx
 * function App() {
 *   const { preloadWidget, preloadStats } = useWidgetPreloader({
 *     preloadCritical: true,
 *     immediatePreload: ['earnings', 'gpu-stats'],
 *   });
 *
 *   return <Dashboard />;
 * }
 * ```
 */
export function useWidgetPreloader(options: PreloaderOptions = {}) {
  const mergedOptions = { ...defaultOptions, ...options };
  const preloadByPriority = useWidgetStore((s) => s.preloadByPriority);
  const preload = useWidgetStore((s) => s.preload);
  const preloadedRef = useRef(new Set<string>());
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  /**
   * Preload a specific widget by ID.
   */
  const preloadWidget = useCallback(
    async (id: string) => {
      if (preloadedRef.current.has(id)) {
        return;
      }
      preloadedRef.current.add(id);
      await preload(id);
    },
    [preload]
  );

  /**
   * Preload widgets by priority level.
   */
  const preloadPriority = useCallback(
    async (priority: WidgetPriority) => {
      const widgets = widgetRegistry.getByPriority(priority);
      const unloaded = widgets.filter((w) => !preloadedRef.current.has(w.metadata.id));

      for (const widget of unloaded) {
        preloadedRef.current.add(widget.metadata.id);
      }

      await preloadByPriority(priority);
      logger.debug(`Preloaded ${unloaded.length} ${priority} priority widgets`);
    },
    [preloadByPriority]
  );

  /**
   * Preload remaining widgets when idle.
   */
  const preloadOnIdle = useCallback(() => {
    if (typeof window === 'undefined' || !('requestIdleCallback' in window)) {
      return;
    }

    (window as any).requestIdleCallback(
      (deadline: { timeRemaining: () => number }) => {
        const allWidgets = widgetRegistry.getSortedByLoadOrder();
        const remaining = allWidgets.filter((w) => !preloadedRef.current.has(w.metadata.id));

        for (const widget of remaining) {
          if (deadline.timeRemaining() < 10) {
            // Schedule another idle callback if running low on time
            preloadOnIdle();
            break;
          }
          preloadWidget(widget.metadata.id);
        }
      },
      { timeout: 10000 }
    );
  }, [preloadWidget]);

  // Run preloading strategy on mount
  useEffect(() => {
    const {
      preloadCritical,
      highPriorityDelay,
      mediumPriorityDelay,
      lowPriorityDelay,
      immediatePreload,
    } = mergedOptions;

    // Preload immediate widgets first
    if (immediatePreload?.length) {
      Promise.all(immediatePreload.map(preloadWidget)).catch((err) =>
        logger.error('Failed to preload immediate widgets:', err)
      );
    }

    // Preload critical widgets
    if (preloadCritical) {
      preloadPriority('critical').catch((err) =>
        logger.error('Failed to preload critical widgets:', err)
      );
    }

    // Schedule deferred preloading
    if (highPriorityDelay !== undefined) {
      const t1 = setTimeout(() => {
        preloadPriority('high').catch((err) =>
          logger.error('Failed to preload high priority widgets:', err)
        );
      }, highPriorityDelay);
      timeoutsRef.current.push(t1);
    }

    if (mediumPriorityDelay !== undefined) {
      const t2 = setTimeout(() => {
        preloadPriority('medium').catch((err) =>
          logger.error('Failed to preload medium priority widgets:', err)
        );
      }, mediumPriorityDelay);
      timeoutsRef.current.push(t2);
    }

    if (lowPriorityDelay !== undefined) {
      const t3 = setTimeout(() => {
        preloadPriority('low').catch((err) =>
          logger.error('Failed to preload low priority widgets:', err)
        );

        // After all priorities, preload remaining on idle
        if (mergedOptions.preloadOnIdle) {
          preloadOnIdle();
        }
      }, lowPriorityDelay);
      timeoutsRef.current.push(t3);
    }

    return () => {
      // Cleanup timeouts on unmount
      for (const t of timeoutsRef.current) {
        clearTimeout(t);
      }
      timeoutsRef.current = [];
    };
  }, []); // Only run once on mount

  /**
   * Get preload statistics.
   */
  const getPreloadStats = useCallback(() => {
    const all = widgetRegistry.getAllIds();
    const preloaded = preloadedRef.current.size;
    return {
      total: all.length,
      preloaded,
      pending: all.length - preloaded,
      percentage: all.length > 0 ? Math.round((preloaded / all.length) * 100) : 0,
    };
  }, []);

  return {
    preloadWidget,
    preloadPriority,
    preloadOnIdle,
    preloadStats: getPreloadStats,
  };
}
