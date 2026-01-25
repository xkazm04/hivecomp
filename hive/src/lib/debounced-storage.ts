import type { PersistStorage, StorageValue } from 'zustand/middleware';
import { createLogger } from '@/lib/logger';

const logger = createLogger('DebouncedStorage');

interface PendingWrite<T> {
  value: StorageValue<T>;
  timestamp: number;
}

/**
 * Creates a debounced localStorage storage for Zustand persist middleware.
 * Batches writes to reduce main thread blocking during rapid state updates.
 *
 * @param debounceMs - Time to wait before writing to localStorage (default: 2000ms)
 * @returns PersistStorage compatible with Zustand persist middleware
 */
export function createDebouncedStorage<T>(debounceMs = 2000): PersistStorage<T> {
  // Track pending writes per key
  const pendingWrites = new Map<string, PendingWrite<T>>();
  const timeoutIds = new Map<string, ReturnType<typeof setTimeout>>();

  // Track if beforeunload handler is registered
  let isBeforeUnloadRegistered = false;

  /**
   * Flush a specific key's pending write to localStorage immediately
   */
  function flushKey(key: string): void {
    const pending = pendingWrites.get(key);
    if (pending) {
      try {
        localStorage.setItem(key, JSON.stringify(pending.value));
        pendingWrites.delete(key);
        logger.log(`Flushed pending write for ${key}`);
      } catch (error) {
        logger.error(`Failed to flush ${key} to localStorage:`, error);
      }
    }

    // Clear any pending timeout
    const timeoutId = timeoutIds.get(key);
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutIds.delete(key);
    }
  }

  /**
   * Flush all pending writes immediately
   */
  function flushAll(): void {
    for (const key of pendingWrites.keys()) {
      flushKey(key);
    }
  }

  /**
   * Register beforeunload handler to ensure unsaved state persists on close
   */
  function registerBeforeUnload(): void {
    if (isBeforeUnloadRegistered) return;

    window.addEventListener('beforeunload', () => {
      flushAll();
    });

    // Also handle page visibility change (for mobile/tab switches)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushAll();
      }
    });

    isBeforeUnloadRegistered = true;
    logger.log('Registered beforeunload and visibilitychange handlers');
  }

  /**
   * Schedule a debounced write for a key
   */
  function scheduleWrite(key: string, value: StorageValue<T>): void {
    // Store the pending write
    pendingWrites.set(key, {
      value,
      timestamp: Date.now(),
    });

    // Clear any existing timeout for this key
    const existingTimeout = timeoutIds.get(key);
    if (existingTimeout) {
      clearTimeout(existingTimeout);
    }

    // Schedule the write
    const timeoutId = setTimeout(() => {
      flushKey(key);
    }, debounceMs);

    timeoutIds.set(key, timeoutId);
  }

  // Ensure beforeunload is registered
  if (typeof window !== 'undefined') {
    registerBeforeUnload();
  }

  return {
    getItem: (name: string): StorageValue<T> | null => {
      // Check pending writes first (most recent state)
      const pending = pendingWrites.get(name);
      if (pending) {
        return pending.value;
      }

      // Fall back to localStorage
      try {
        const item = localStorage.getItem(name);
        if (item === null) {
          return null;
        }
        return JSON.parse(item) as StorageValue<T>;
      } catch (error) {
        logger.error(`Failed to get ${name} from localStorage:`, error);
        return null;
      }
    },

    setItem: (name: string, value: StorageValue<T>): void => {
      scheduleWrite(name, value);
    },

    removeItem: (name: string): void => {
      // Remove from pending writes
      pendingWrites.delete(name);

      // Clear any pending timeout
      const timeoutId = timeoutIds.get(name);
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutIds.delete(name);
      }

      // Remove from localStorage immediately
      try {
        localStorage.removeItem(name);
      } catch (error) {
        logger.error(`Failed to remove ${name} from localStorage:`, error);
      }
    },
  };
}

/**
 * Shared instance of debounced storage with 2-second debounce.
 * Use this for all Zustand stores that need debounced persistence.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const debouncedStorage: PersistStorage<any> = createDebouncedStorage(2000);

/**
 * Utility to manually flush all pending writes.
 * Useful for testing or when you need to ensure state is persisted immediately.
 */
export function flushDebouncedStorage(): void {
  // Trigger the beforeunload event to flush all pending writes
  if (typeof window !== 'undefined') {
    const event = new Event('beforeunload');
    window.dispatchEvent(event);
  }
}
