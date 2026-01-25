/**
 * useSparklineBuffer Hook
 *
 * A ring buffer hook for maintaining historical data points for sparkline visualization.
 * Efficiently stores the last N data points using a circular buffer pattern.
 *
 * @example
 * ```typescript
 * // Basic usage - stores last 60 values
 * const { data, push, clear } = useSparklineBuffer({ maxLength: 60 });
 *
 * // Push new values as they come in
 * push(currentTemperature);
 *
 * // Use data array for sparkline
 * <Sparkline data={data} />
 * ```
 */

import { useState, useCallback, useRef, useMemo } from 'react';

export interface UseSparklineBufferOptions {
  /** Maximum number of data points to store (default: 60) */
  maxLength?: number;
  /** Initial data points (optional) */
  initialData?: number[];
}

export interface UseSparklineBufferReturn {
  /** Current array of data points (oldest to newest) */
  data: number[];
  /** Push a new value to the buffer */
  push: (value: number) => void;
  /** Push multiple values at once */
  pushMany: (values: number[]) => void;
  /** Clear all data points */
  clear: () => void;
  /** Get the most recent value */
  latest: number | undefined;
  /** Get statistics about the data */
  stats: {
    min: number;
    max: number;
    avg: number;
    count: number;
  };
}

/**
 * Ring buffer hook for sparkline data management.
 * Maintains a fixed-size buffer of historical values.
 */
export function useSparklineBuffer(
  options: UseSparklineBufferOptions = {}
): UseSparklineBufferReturn {
  const { maxLength = 60, initialData = [] } = options;

  // Use a ref for the buffer to avoid re-renders on every push
  // We only update state when the component needs to read the data
  const bufferRef = useRef<number[]>(initialData.slice(-maxLength));

  // State to trigger re-renders when data changes
  const [version, setVersion] = useState(0);

  // Memoize the data array to prevent unnecessary re-renders
  const data = useMemo(() => {
    // This will re-compute when version changes
    void version; // Explicit dependency
    return [...bufferRef.current];
  }, [version]);

  /**
   * Push a single value to the buffer
   */
  const push = useCallback(
    (value: number) => {
      const buffer = bufferRef.current;

      if (buffer.length >= maxLength) {
        // Remove oldest value and add new one
        buffer.shift();
      }
      buffer.push(value);

      // Trigger re-render
      setVersion((v) => v + 1);
    },
    [maxLength]
  );

  /**
   * Push multiple values at once (more efficient than multiple push calls)
   */
  const pushMany = useCallback(
    (values: number[]) => {
      if (values.length === 0) return;

      const buffer = bufferRef.current;

      // If we're adding more than maxLength, just take the last maxLength values
      if (values.length >= maxLength) {
        bufferRef.current = values.slice(-maxLength);
      } else {
        // Calculate how many to remove
        const overflow = buffer.length + values.length - maxLength;
        if (overflow > 0) {
          buffer.splice(0, overflow);
        }
        buffer.push(...values);
      }

      // Trigger re-render
      setVersion((v) => v + 1);
    },
    [maxLength]
  );

  /**
   * Clear all data
   */
  const clear = useCallback(() => {
    bufferRef.current = [];
    setVersion((v) => v + 1);
  }, []);

  /**
   * Get the most recent value
   */
  const latest = useMemo(() => {
    void version;
    const buffer = bufferRef.current;
    return buffer.length > 0 ? buffer[buffer.length - 1] : undefined;
  }, [version]);

  /**
   * Calculate statistics
   */
  const stats = useMemo(() => {
    void version;
    const buffer = bufferRef.current;

    if (buffer.length === 0) {
      return { min: 0, max: 0, avg: 0, count: 0 };
    }

    let min = buffer[0];
    let max = buffer[0];
    let sum = 0;

    for (const value of buffer) {
      if (value < min) min = value;
      if (value > max) max = value;
      sum += value;
    }

    return {
      min,
      max,
      avg: sum / buffer.length,
      count: buffer.length,
    };
  }, [version]);

  return {
    data,
    push,
    pushMany,
    clear,
    latest,
    stats,
  };
}

/**
 * Hook for managing multiple sparkline buffers (e.g., for GPU stats)
 * Useful when you need to track multiple metrics at once.
 *
 * @example
 * ```typescript
 * const { buffers, pushAll } = useMultiSparklineBuffer({
 *   keys: ['temperature', 'utilization', 'vram'],
 *   maxLength: 60,
 * });
 *
 * // Push all values at once
 * pushAll({ temperature: 65, utilization: 80, vram: 45 });
 *
 * // Access individual buffers
 * <Sparkline data={buffers.temperature.data} />
 * ```
 */
export interface UseMultiSparklineBufferOptions<K extends string> {
  /** Keys for the different buffers */
  keys: K[];
  /** Maximum length for each buffer (default: 60) */
  maxLength?: number;
}

export interface UseMultiSparklineBufferReturn<K extends string> {
  /** Object containing all buffers keyed by their names */
  buffers: Record<K, UseSparklineBufferReturn>;
  /** Push values to all buffers at once */
  pushAll: (values: Partial<Record<K, number>>) => void;
  /** Clear all buffers */
  clearAll: () => void;
}

export function useMultiSparklineBuffer<K extends string>(
  options: UseMultiSparklineBufferOptions<K>
): UseMultiSparklineBufferReturn<K> {
  const { keys, maxLength = 60 } = options;

  // Create individual buffers for each key
  const buffersRefs = useRef<Map<K, { buffer: number[]; version: number }>>(new Map());

  // Initialize buffers on first render
  if (buffersRefs.current.size === 0) {
    for (const key of keys) {
      buffersRefs.current.set(key, { buffer: [], version: 0 });
    }
  }

  const [globalVersion, setGlobalVersion] = useState(0);

  // Create buffer objects for each key
  const buffers = useMemo(() => {
    void globalVersion;

    const result = {} as Record<K, UseSparklineBufferReturn>;

    for (const key of keys) {
      const bufferState = buffersRefs.current.get(key) || { buffer: [], version: 0 };
      const buffer = bufferState.buffer;

      result[key] = {
        data: [...buffer],
        push: (value: number) => {
          if (buffer.length >= maxLength) {
            buffer.shift();
          }
          buffer.push(value);
          bufferState.version++;
          setGlobalVersion((v) => v + 1);
        },
        pushMany: (values: number[]) => {
          if (values.length === 0) return;
          if (values.length >= maxLength) {
            bufferState.buffer = values.slice(-maxLength);
          } else {
            const overflow = buffer.length + values.length - maxLength;
            if (overflow > 0) {
              buffer.splice(0, overflow);
            }
            buffer.push(...values);
          }
          bufferState.version++;
          setGlobalVersion((v) => v + 1);
        },
        clear: () => {
          bufferState.buffer = [];
          bufferState.version++;
          setGlobalVersion((v) => v + 1);
        },
        latest: buffer.length > 0 ? buffer[buffer.length - 1] : undefined,
        stats:
          buffer.length === 0
            ? { min: 0, max: 0, avg: 0, count: 0 }
            : {
                min: Math.min(...buffer),
                max: Math.max(...buffer),
                avg: buffer.reduce((a, b) => a + b, 0) / buffer.length,
                count: buffer.length,
              },
      };
    }

    return result;
  }, [keys, maxLength, globalVersion]);

  /**
   * Push values to all buffers at once
   */
  const pushAll = useCallback(
    (values: Partial<Record<K, number>>) => {
      let hasChanges = false;

      for (const key of keys) {
        const value = values[key];
        if (value !== undefined) {
          const bufferState = buffersRefs.current.get(key);
          if (bufferState) {
            if (bufferState.buffer.length >= maxLength) {
              bufferState.buffer.shift();
            }
            bufferState.buffer.push(value);
            bufferState.version++;
            hasChanges = true;
          }
        }
      }

      if (hasChanges) {
        setGlobalVersion((v) => v + 1);
      }
    },
    [keys, maxLength]
  );

  /**
   * Clear all buffers
   */
  const clearAll = useCallback(() => {
    for (const key of keys) {
      const bufferState = buffersRefs.current.get(key);
      if (bufferState) {
        bufferState.buffer = [];
        bufferState.version++;
      }
    }
    setGlobalVersion((v) => v + 1);
  }, [keys]);

  return {
    buffers,
    pushAll,
    clearAll,
  };
}
