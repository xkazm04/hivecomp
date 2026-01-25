/**
 * Widget Visibility Hook
 *
 * Uses IntersectionObserver for viewport-based lazy loading
 * and visibility tracking of widgets.
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { useWidgetStore } from '../store';
import { createLogger } from '@/lib/logger';

const logger = createLogger('useWidgetVisibility');

interface VisibilityOptions {
  /** Root margin for intersection observer */
  rootMargin?: string;
  /** Visibility threshold (0-1) */
  threshold?: number;
  /** Delay before considering widget "visible" (debounce) */
  visibilityDelay?: number;
  /** Whether to preload when entering viewport */
  preloadOnVisible?: boolean;
  /** Widget ID for preloading */
  widgetId?: string;
}

const defaultOptions: VisibilityOptions = {
  rootMargin: '100px',
  threshold: 0.1,
  visibilityDelay: 100,
  preloadOnVisible: true,
};

/**
 * Hook for tracking widget visibility in viewport.
 *
 * Uses IntersectionObserver to detect when a widget enters
 * the viewport, enabling true lazy loading of widgets.
 *
 * @example
 * ```tsx
 * function WidgetContainer({ id }: { id: string }) {
 *   const { ref, isVisible, hasBeenVisible } = useWidgetVisibility({
 *     widgetId: id,
 *     preloadOnVisible: true,
 *   });
 *
 *   return (
 *     <div ref={ref}>
 *       {hasBeenVisible && <LazyWidget id={id} />}
 *     </div>
 *   );
 * }
 * ```
 */
export function useWidgetVisibility<T extends HTMLElement = HTMLDivElement>(
  options: VisibilityOptions = {}
) {
  const mergedOptions = { ...defaultOptions, ...options };
  const ref = useRef<T>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [hasBeenVisible, setHasBeenVisible] = useState(false);
  const preload = useWidgetStore((s) => s.preload);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasPreloadedRef = useRef(false);

  const handleVisibility = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      const entry = entries[0];
      if (!entry) return;

      const visible = entry.isIntersecting;

      // Clear any pending visibility timeout
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }

      if (visible) {
        // Debounce visibility to avoid flickering
        timeoutRef.current = setTimeout(() => {
          setIsVisible(true);
          setHasBeenVisible(true);

          // Preload widget when visible
          if (
            mergedOptions.preloadOnVisible &&
            mergedOptions.widgetId &&
            !hasPreloadedRef.current
          ) {
            hasPreloadedRef.current = true;
            preload(mergedOptions.widgetId).catch((err) =>
              logger.error(`Failed to preload widget "${mergedOptions.widgetId}":`, err)
            );
          }
        }, mergedOptions.visibilityDelay);
      } else {
        setIsVisible(false);
      }
    },
    [mergedOptions.preloadOnVisible, mergedOptions.widgetId, mergedOptions.visibilityDelay, preload]
  );

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    // Check if IntersectionObserver is available
    if (typeof IntersectionObserver === 'undefined') {
      // Fallback: mark as visible immediately
      setIsVisible(true);
      setHasBeenVisible(true);
      return;
    }

    const observer = new IntersectionObserver(handleVisibility, {
      rootMargin: mergedOptions.rootMargin,
      threshold: mergedOptions.threshold,
    });

    observer.observe(element);

    return () => {
      observer.disconnect();
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [handleVisibility, mergedOptions.rootMargin, mergedOptions.threshold]);

  /**
   * Manually trigger visibility (for testing or manual control).
   */
  const triggerVisible = useCallback(() => {
    setIsVisible(true);
    setHasBeenVisible(true);
  }, []);

  /**
   * Reset visibility state.
   */
  const resetVisibility = useCallback(() => {
    setIsVisible(false);
    setHasBeenVisible(false);
    hasPreloadedRef.current = false;
  }, []);

  return {
    ref,
    isVisible,
    hasBeenVisible,
    triggerVisible,
    resetVisibility,
  };
}

/**
 * Hook for batch visibility tracking of multiple widgets.
 *
 * Efficiently tracks visibility of many widgets using a single
 * IntersectionObserver instance.
 */
export function useWidgetBatchVisibility(widgetIds: string[]) {
  const [visibilityMap, setVisibilityMap] = useState<Map<string, boolean>>(
    () => new Map(widgetIds.map((id) => [id, false]))
  );
  const [hasBeenVisibleMap, setHasBeenVisibleMap] = useState<Map<string, boolean>>(
    () => new Map(widgetIds.map((id) => [id, false]))
  );
  const elementsRef = useRef<Map<string, HTMLElement>>(new Map());
  const observerRef = useRef<IntersectionObserver | null>(null);

  // Setup observer
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      // Fallback: mark all as visible
      setVisibilityMap(new Map(widgetIds.map((id) => [id, true])));
      setHasBeenVisibleMap(new Map(widgetIds.map((id) => [id, true])));
      return;
    }

    observerRef.current = new IntersectionObserver(
      (entries) => {
        setVisibilityMap((prev) => {
          const next = new Map(prev);
          for (const entry of entries) {
            const id = entry.target.getAttribute('data-widget-id');
            if (id) {
              next.set(id, entry.isIntersecting);
            }
          }
          return next;
        });

        setHasBeenVisibleMap((prev) => {
          const next = new Map(prev);
          for (const entry of entries) {
            if (entry.isIntersecting) {
              const id = entry.target.getAttribute('data-widget-id');
              if (id) {
                next.set(id, true);
              }
            }
          }
          return next;
        });
      },
      { rootMargin: '100px', threshold: 0.1 }
    );

    // Observe all registered elements
    for (const element of elementsRef.current.values()) {
      observerRef.current.observe(element);
    }

    return () => {
      observerRef.current?.disconnect();
    };
  }, [widgetIds]);

  /**
   * Register an element for visibility tracking.
   */
  const registerElement = useCallback((id: string, element: HTMLElement | null) => {
    if (element) {
      element.setAttribute('data-widget-id', id);
      elementsRef.current.set(id, element);
      observerRef.current?.observe(element);
    } else {
      const existing = elementsRef.current.get(id);
      if (existing) {
        observerRef.current?.unobserve(existing);
        elementsRef.current.delete(id);
      }
    }
  }, []);

  /**
   * Check if a widget is currently visible.
   */
  const isVisible = useCallback((id: string) => visibilityMap.get(id) ?? false, [visibilityMap]);

  /**
   * Check if a widget has ever been visible.
   */
  const hasBeenVisible = useCallback(
    (id: string) => hasBeenVisibleMap.get(id) ?? false,
    [hasBeenVisibleMap]
  );

  return {
    registerElement,
    isVisible,
    hasBeenVisible,
    visibilityMap,
    hasBeenVisibleMap,
  };
}
