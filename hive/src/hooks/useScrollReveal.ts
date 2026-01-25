import { useEffect, useRef, useState, useCallback, useSyncExternalStore } from 'react';

interface ScrollRevealOptions {
  threshold?: number;
  staggerDelay?: number;
  rootMargin?: string;
}

interface ScrollRevealResult {
  ref: React.RefObject<HTMLDivElement | null>;
  isVisible: boolean;
  style: React.CSSProperties;
}

// Helper to get reduced motion preference using useSyncExternalStore pattern
function getReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function subscribeToReducedMotion(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  mediaQuery.addEventListener('change', callback);
  return () => mediaQuery.removeEventListener('change', callback);
}

/**
 * Hook that creates scroll-linked reveal animations using IntersectionObserver.
 * Items fade in with a 20px y-translate and stagger by configurable delay.
 * Respects prefers-reduced-motion by disabling scroll animations.
 *
 * @param index - The index of the item in the list (for stagger calculation)
 * @param options - Configuration options
 * @returns Object with ref, visibility state, and animation styles
 */
export function useScrollReveal(
  index: number,
  options: ScrollRevealOptions = {}
): ScrollRevealResult {
  const { threshold = 0.1, staggerDelay = 30, rootMargin = '0px' } = options;

  const ref = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  // Use useSyncExternalStore for reduced motion preference
  const prefersReducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    () => false // Server snapshot
  );

  // Handle reduced motion preference change - only set visible once if reduced motion
  // This is intentional - we're responding to an accessibility preference from the OS
  useEffect(() => {
    if (prefersReducedMotion && !isVisible) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Intentional: responding to OS accessibility preference
      setIsVisible(true);
    }
  }, [prefersReducedMotion, isVisible]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    // If reduced motion is preferred, skip intersection observer
    if (prefersReducedMotion) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            // Add stagger delay based on index
            setTimeout(() => {
              setIsVisible(true);
            }, index * staggerDelay);

            // Once revealed, stop observing
            observer.unobserve(element);
          }
        });
      },
      {
        threshold,
        rootMargin,
      }
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [index, threshold, staggerDelay, rootMargin, prefersReducedMotion]);

  // Generate animation styles
  const style: React.CSSProperties = prefersReducedMotion
    ? {}
    : {
        opacity: isVisible ? 1 : 0,
        transform: isVisible ? 'translateY(0)' : 'translateY(20px)',
        transition: 'opacity 300ms ease-out, transform 300ms ease-out',
      };

  return { ref, isVisible, style };
}

/**
 * Hook for managing scroll reveal state for a list of items.
 * Returns a function that generates props for each list item.
 */
export function useScrollRevealList(options: ScrollRevealOptions = {}) {
  const { threshold = 0.1, staggerDelay = 30, rootMargin = '0px' } = options;

  const [visibleItems, setVisibleItems] = useState<Set<string>>(new Set());
  const observerRef = useRef<IntersectionObserver | null>(null);
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());

  // Use useSyncExternalStore for reduced motion preference
  const prefersReducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    () => false // Server snapshot
  );

  // Create observer
  useEffect(() => {
    if (prefersReducedMotion) return;

    observerRef.current = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute('data-scroll-reveal-id');
            const indexAttr = entry.target.getAttribute('data-scroll-reveal-index');
            if (id && indexAttr) {
              const index = parseInt(indexAttr, 10);
              setTimeout(() => {
                setVisibleItems((prev) => new Set([...prev, id]));
              }, index * staggerDelay);
              observerRef.current?.unobserve(entry.target);
            }
          }
        });
      },
      {
        threshold,
        rootMargin,
      }
    );

    // Observe all existing items
    itemRefs.current.forEach((element) => {
      observerRef.current?.observe(element);
    });

    return () => {
      observerRef.current?.disconnect();
    };
  }, [threshold, staggerDelay, rootMargin, prefersReducedMotion]);

  const registerItem = useCallback(
    (id: string, index: number) => {
      return (element: HTMLElement | null) => {
        if (element) {
          element.setAttribute('data-scroll-reveal-id', id);
          element.setAttribute('data-scroll-reveal-index', index.toString());
          itemRefs.current.set(id, element);
          if (prefersReducedMotion) {
            setVisibleItems((prev) => new Set([...prev, id]));
          } else {
            observerRef.current?.observe(element);
          }
        } else {
          itemRefs.current.delete(id);
        }
      };
    },
    [prefersReducedMotion]
  );

  const getItemStyle = useCallback(
    (id: string): React.CSSProperties => {
      if (prefersReducedMotion) {
        return {};
      }
      const isVisible = visibleItems.has(id);
      return {
        opacity: isVisible ? 1 : 0,
        transform: isVisible ? 'translateY(0)' : 'translateY(20px)',
        transition: 'opacity 300ms ease-out, transform 300ms ease-out',
      };
    },
    [visibleItems, prefersReducedMotion]
  );

  const isItemVisible = useCallback(
    (id: string) => {
      return prefersReducedMotion || visibleItems.has(id);
    },
    [visibleItems, prefersReducedMotion]
  );

  return {
    registerItem,
    getItemStyle,
    isItemVisible,
    prefersReducedMotion,
  };
}
