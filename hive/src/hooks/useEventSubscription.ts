/**
 * useEventSubscription Hook
 *
 * A type-safe React hook for subscribing to Tauri events with automatic cleanup.
 * Eliminates manual setup/cleanup boilerplate and prevents resource leaks.
 *
 * @example
 * ```typescript
 * // Basic usage - subscribes to event and returns latest payload
 * const gpuStats = useEventSubscription('gpu:stats', defaultStats);
 *
 * // With transform function
 * const temperature = useEventSubscription('gpu:stats', 0, {
 *   transform: (payload) => payload.temperature
 * });
 *
 * // With callback for side effects
 * const job = useEventSubscription('job_assigned', null, {
 *   onEvent: (payload) => {
 *     console.log('New job assigned:', payload.jobId);
 *   }
 * });
 * ```
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { listen, isTauri } from '@/lib/tauri';
import { createLogger } from '@/lib/logger';
import type { TauriEventMap, TauriEventName, TauriEventPayload } from '@/types/events';

const logger = createLogger('useEventSubscription');

/**
 * Options for useEventSubscription hook
 */
export interface UseEventSubscriptionOptions<E extends TauriEventName, R = TauriEventPayload<E>> {
  /**
   * Optional transform function to extract/modify data from the event payload.
   * Useful when you only need a subset of the payload or want to compute derived values.
   *
   * @example
   * ```typescript
   * const temp = useEventSubscription('gpu:stats', 0, {
   *   transform: (payload) => payload.temperature
   * });
   * ```
   */
  transform?: (payload: TauriEventPayload<E>) => R;

  /**
   * Optional callback invoked when an event is received.
   * Useful for side effects like logging, analytics, or triggering other actions.
   *
   * @example
   * ```typescript
   * useEventSubscription('job_completed', null, {
   *   onEvent: (payload) => {
   *     toast.success(`Job ${payload.jobId} completed!`);
   *   }
   * });
   * ```
   */
  onEvent?: (payload: TauriEventPayload<E>) => void;

  /**
   * Whether to listen to browser CustomEvents in addition to Tauri events.
   * Useful for mock mode where some events are dispatched via window.dispatchEvent.
   * Defaults to true for download progress events, false otherwise.
   */
  listenToCustomEvents?: boolean;

  /**
   * Whether the subscription is enabled. Set to false to temporarily disable listening.
   * Defaults to true.
   *
   * @example
   * ```typescript
   * const [isPaused, setIsPaused] = useState(false);
   * const stats = useEventSubscription('gpu:stats', defaultStats, {
   *   enabled: !isPaused
   * });
   * ```
   */
  enabled?: boolean;

  /**
   * Optional validator function to check if the payload is valid before processing.
   * If validation fails, the event is ignored.
   *
   * @example
   * ```typescript
   * const stats = useEventSubscription('gpu:stats', defaultStats, {
   *   validate: (payload) => payload.temperature >= 0 && payload.temperature <= 150
   * });
   * ```
   */
  validate?: (payload: unknown) => payload is TauriEventPayload<E>;
}

/**
 * Return type for useEventSubscription hook
 */
export interface UseEventSubscriptionReturn<T> {
  /** Current data (latest event payload or transformed value) */
  data: T;
  /** Whether the subscription is active and listening */
  isListening: boolean;
  /** Number of events received since subscription started */
  eventCount: number;
  /** Timestamp of the last received event */
  lastEventAt: number | null;
  /** Any error that occurred during subscription setup */
  error: Error | null;
  /** Manually trigger a reset to initial value */
  reset: () => void;
}

// Events that commonly use CustomEvent in mock mode
const CUSTOM_EVENT_NAMES = new Set([
  'model-download-progress',
  'engine-download-progress',
  'generation-progress',
]);

/**
 * Type-safe hook for subscribing to Tauri events with automatic cleanup.
 *
 * Features:
 * - Automatic listener setup and cleanup on mount/unmount
 * - Type inference from event name via TauriEventMap
 * - Optional transform function for data extraction
 * - Optional callback for side effects
 * - Support for both Tauri and browser CustomEvents (mock mode)
 * - Validates payloads before processing
 *
 * @param eventName - The Tauri event name to subscribe to
 * @param initialValue - Initial value before any events are received
 * @param options - Optional configuration
 * @returns Object containing current data, status, and utility functions
 */
export function useEventSubscription<E extends TauriEventName, R = TauriEventPayload<E>>(
  eventName: E,
  initialValue: R,
  options: UseEventSubscriptionOptions<E, R> = {}
): UseEventSubscriptionReturn<R> {
  const {
    transform,
    onEvent,
    listenToCustomEvents = CUSTOM_EVENT_NAMES.has(eventName),
    enabled = true,
    validate,
  } = options;

  const [data, setData] = useState<R>(initialValue);
  const [isListening, setIsListening] = useState(false);
  const [eventCount, setEventCount] = useState(0);
  const [lastEventAt, setLastEventAt] = useState<number | null>(null);
  const [error, setError] = useState<Error | null>(null);

  // Use refs to avoid stale closures in event handlers
  const transformRef = useRef(transform);
  const onEventRef = useRef(onEvent);
  const validateRef = useRef(validate);

  // Update refs when callbacks change
  useEffect(() => {
    transformRef.current = transform;
    onEventRef.current = onEvent;
    validateRef.current = validate;
  }, [transform, onEvent, validate]);

  /**
   * Process an incoming event payload
   */
  const handleEvent = useCallback(
    (payload: unknown) => {
      // Validate payload if validator provided
      if (validateRef.current && !validateRef.current(payload)) {
        logger.warn(`Invalid payload received for event "${eventName}":`, payload);
        return;
      }

      const typedPayload = payload as TauriEventPayload<E>;

      // Call onEvent callback if provided
      onEventRef.current?.(typedPayload);

      // Transform or use raw payload
      const newValue = transformRef.current
        ? transformRef.current(typedPayload)
        : (typedPayload as unknown as R);

      setData(newValue);
      setEventCount((c) => c + 1);
      setLastEventAt(Date.now());
    },
    [eventName]
  );

  /**
   * Reset to initial value
   */
  const reset = useCallback(() => {
    setData(initialValue);
    setEventCount(0);
    setLastEventAt(null);
    setError(null);
  }, [initialValue]);

  /**
   * Set up event listeners
   */
  useEffect(() => {
    // When disabled, we don't need to set up listeners
    // The isListening state is derived from whether we have an active listener
    if (!enabled) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Legitimate state sync when subscription is disabled
      setIsListening(false);
      return;
    }

    let isMounted = true;
    let unlistenFn: (() => void) | null = null;

    const setupListeners = async () => {
      try {
        // Set up Tauri event listener
        unlistenFn = await listen<TauriEventPayload<E>>(eventName, (event) => {
          if (isMounted) {
            handleEvent(event.payload);
          }
        });

        if (isMounted) {
          setIsListening(true);
          setError(null);
          logger.log(`Subscribed to event: ${eventName}`);
        }
      } catch (err) {
        if (isMounted) {
          const error = err instanceof Error ? err : new Error(String(err));
          setError(error);
          setIsListening(false);
          logger.error(`Failed to subscribe to event "${eventName}":`, err);
        }
      }
    };

    // Handler for browser CustomEvents (mock mode)
    const handleCustomEvent = (e: Event) => {
      if (isMounted) {
        const customEvent = e as CustomEvent<TauriEventPayload<E>>;
        handleEvent(customEvent.detail);
      }
    };

    setupListeners();

    // Set up CustomEvent listener for mock mode
    if (listenToCustomEvents && !isTauri()) {
      window.addEventListener(eventName, handleCustomEvent);
    }

    // Cleanup
    return () => {
      isMounted = false;
      setIsListening(false);

      if (unlistenFn) {
        unlistenFn();
        logger.log(`Unsubscribed from event: ${eventName}`);
      }

      if (listenToCustomEvents && !isTauri()) {
        window.removeEventListener(eventName, handleCustomEvent);
      }
    };
  }, [eventName, enabled, handleEvent, listenToCustomEvents]);

  return {
    data,
    isListening,
    eventCount,
    lastEventAt,
    error,
    reset,
  };
}

/**
 * Simplified hook that only returns the data value.
 * Use when you don't need subscription status or utilities.
 *
 * @example
 * ```typescript
 * const gpuStats = useEventData('gpu:stats', defaultStats);
 * ```
 */
export function useEventData<E extends TauriEventName, R = TauriEventPayload<E>>(
  eventName: E,
  initialValue: R,
  options?: Omit<UseEventSubscriptionOptions<E, R>, never>
): R {
  const { data } = useEventSubscription(eventName, initialValue, options);
  return data;
}

/**
 * Hook for subscribing to events without storing state.
 * Use when you only need the callback, not the data.
 *
 * @example
 * ```typescript
 * useEventCallback('job_completed', (payload) => {
 *   toast.success(`Earned ${payload.creditsEarned} credits!`);
 * });
 * ```
 */
export function useEventCallback<E extends TauriEventName>(
  eventName: E,
  callback: (payload: TauriEventPayload<E>) => void,
  options: Pick<
    UseEventSubscriptionOptions<E>,
    'enabled' | 'validate' | 'listenToCustomEvents'
  > = {}
): void {
  const { enabled = true, validate, listenToCustomEvents } = options;

  // Use ref to keep callback stable
  const callbackRef = useRef(callback);
  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return;

    let unlistenTauri: (() => void) | null = null;
    let isMounted = true;

    const handlePayload = (payload: unknown) => {
      if (!isMounted) return;
      if (validate && !validate(payload)) return;
      callbackRef.current(payload as TauriEventPayload<E>);
    };

    const setupListener = async () => {
      try {
        unlistenTauri = await listen<TauriEventPayload<E>>(eventName, (event) => {
          handlePayload(event.payload);
        });
      } catch (err) {
        logger.error(`Failed to subscribe to event "${eventName}":`, err);
      }
    };

    const handleCustomEvent = (e: Event) => {
      handlePayload((e as CustomEvent).detail);
    };

    setupListener();

    const shouldListenCustom =
      listenToCustomEvents ?? (CUSTOM_EVENT_NAMES.has(eventName) && !isTauri());
    if (shouldListenCustom) {
      window.addEventListener(eventName, handleCustomEvent);
    }

    return () => {
      isMounted = false;
      if (unlistenTauri) unlistenTauri();
      if (shouldListenCustom) {
        window.removeEventListener(eventName, handleCustomEvent);
      }
    };
  }, [eventName, enabled, validate, listenToCustomEvents]);
}

// Re-export types for convenience
export type { TauriEventName, TauriEventPayload, TauriEventMap };
