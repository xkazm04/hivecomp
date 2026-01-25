/**
 * Task Output Cache
 *
 * Caches task execution outputs with intelligent TTL management.
 * Useful for caching expensive computations and API aggregations.
 */

import { useCacheStore } from '@/stores/cache-store';
import { cacheKeyBuilder, simpleHash, generateTaskTags, TTL } from '@/lib/cache/cache-utils';
import { createLogger } from '@/lib/logger';
import type { CachedTaskOutput, InvalidationResult } from '@/types/cache';

const logger = createLogger('TaskOutputCache');

// =============================================================================
// Types
// =============================================================================

export interface TaskExecutionOptions<T> {
  /** Unique task identifier */
  taskId: string;
  /** Task type for categorization */
  taskType: string;
  /** Input parameters for the task */
  input: Record<string, unknown>;
  /** Function to execute if cache miss */
  executor: () => Promise<T>;
  /** TTL in milliseconds (default: 15 minutes) */
  ttlMs?: number;
  /** Force execution, bypassing cache */
  forceExecute?: boolean;
  /** Additional tags for invalidation */
  tags?: string[];
}

export interface TaskCacheStats {
  /** Total cached task outputs */
  totalCached: number;
  /** Number of unique task types */
  taskTypes: number;
  /** Breakdown by task type */
  byTaskType: Record<string, number>;
  /** Average output age in milliseconds */
  avgAgeMs: number;
  /** Total cache hit rate for tasks */
  hitRate: number;
}

// =============================================================================
// Task Output Cache Service
// =============================================================================

/**
 * Task output cache service for caching expensive computations.
 */
export class TaskOutputCacheService {
  private readonly namespace = 'taskOutputs';

  /**
   * Execute a task with caching.
   * Returns cached result if available, otherwise executes and caches.
   */
  async execute<T>(options: TaskExecutionOptions<T>): Promise<T> {
    const {
      taskId,
      taskType,
      input,
      executor,
      ttlMs = TTL.LONG,
      forceExecute = false,
      tags = [],
    } = options;

    const inputHash = simpleHash(JSON.stringify(input));
    const key = cacheKeyBuilder.taskOutput(taskId, inputHash);
    const cache = useCacheStore.getState();

    // Check cache first (unless forced)
    if (!forceExecute) {
      const cached = cache.get<CachedTaskOutput>(this.namespace, key);
      if (cached && cached.success) {
        logger.log(`Task cache hit: ${taskType}/${taskId}`);
        return cached.output as T;
      }
    }

    // Execute the task
    const startTime = Date.now();
    let success = false;
    let output: T | null = null;
    let error: string | undefined;

    try {
      output = await executor();
      success = true;
      logger.log(`Task executed: ${taskType}/${taskId} (${Date.now() - startTime}ms)`);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      logger.error(`Task failed: ${taskType}/${taskId}:`, error);
      throw e;
    }

    // Cache the result
    const cachedOutput: CachedTaskOutput = {
      taskId,
      taskType,
      inputHash,
      output,
      success,
      error,
      durationMs: Date.now() - startTime,
      completedAt: Date.now(),
    };

    cache.set(this.namespace, key, cachedOutput, {
      ttlMs,
      tags: [...generateTaskTags(taskType, taskId), ...tags],
    });

    return output;
  }

  /**
   * Get a cached task output if available.
   */
  getCached(taskId: string, input: Record<string, unknown>): CachedTaskOutput | null {
    const inputHash = simpleHash(JSON.stringify(input));
    const key = cacheKeyBuilder.taskOutput(taskId, inputHash);
    const cache = useCacheStore.getState();
    return cache.get<CachedTaskOutput>(this.namespace, key);
  }

  /**
   * Manually cache a task output.
   */
  setCached<T>(
    taskId: string,
    taskType: string,
    input: Record<string, unknown>,
    output: T,
    options?: { ttlMs?: number; tags?: string[] }
  ): void {
    const inputHash = simpleHash(JSON.stringify(input));
    const key = cacheKeyBuilder.taskOutput(taskId, inputHash);
    const cache = useCacheStore.getState();

    const cachedOutput: CachedTaskOutput = {
      taskId,
      taskType,
      inputHash,
      output,
      success: true,
      durationMs: 0,
      completedAt: Date.now(),
    };

    cache.set(this.namespace, key, cachedOutput, {
      ttlMs: options?.ttlMs ?? TTL.LONG,
      tags: [...generateTaskTags(taskType, taskId), ...(options?.tags || [])],
    });
  }

  /**
   * Invalidate cached output for a specific task and input.
   */
  invalidateTask(taskId: string, input: Record<string, unknown>): boolean {
    const inputHash = simpleHash(JSON.stringify(input));
    const key = cacheKeyBuilder.taskOutput(taskId, inputHash);
    const cache = useCacheStore.getState();
    return cache.delete(this.namespace, key);
  }

  /**
   * Invalidate all cached outputs for a task ID (all inputs).
   */
  invalidateAllForTask(taskId: string): InvalidationResult {
    const cache = useCacheStore.getState();
    return cache.invalidate(this.namespace, {
      type: 'tag',
      tag: `task:id:${taskId}`,
    });
  }

  /**
   * Invalidate all cached outputs for a task type.
   */
  invalidateTaskType(taskType: string): InvalidationResult {
    const cache = useCacheStore.getState();
    return cache.invalidate(this.namespace, {
      type: 'tag',
      tag: `task:${taskType}`,
    });
  }

  /**
   * Clear all cached task outputs.
   */
  clearAll(): void {
    const cache = useCacheStore.getState();
    cache.clear(this.namespace);
  }

  /**
   * Get cache statistics for task outputs.
   */
  getStats(): TaskCacheStats {
    const cache = useCacheStore.getState();
    const namespace = cache.service?.namespace(this.namespace);

    if (!namespace) {
      return {
        totalCached: 0,
        taskTypes: 0,
        byTaskType: {},
        avgAgeMs: 0,
        hitRate: 0,
      };
    }

    const entries = namespace.getAllEntries();
    const byTaskType: Record<string, number> = {};
    let totalAge = 0;
    const now = Date.now();

    for (const entry of entries.values()) {
      const data = entry.data as CachedTaskOutput;
      byTaskType[data.taskType] = (byTaskType[data.taskType] || 0) + 1;
      totalAge += now - entry.createdAt;
    }

    const metrics = namespace.getMetrics();

    return {
      totalCached: entries.size,
      taskTypes: Object.keys(byTaskType).length,
      byTaskType,
      avgAgeMs: entries.size > 0 ? totalAge / entries.size : 0,
      hitRate: metrics.hitRate,
    };
  }
}

// =============================================================================
// Singleton Instance
// =============================================================================

let _taskOutputCacheService: TaskOutputCacheService | null = null;

/**
 * Get the task output cache service instance.
 */
export function getTaskOutputCacheService(): TaskOutputCacheService {
  if (!_taskOutputCacheService) {
    _taskOutputCacheService = new TaskOutputCacheService();
  }
  return _taskOutputCacheService;
}

// =============================================================================
// Convenience Functions
// =============================================================================

/**
 * Execute a task with caching.
 * Shorthand for getTaskOutputCacheService().execute()
 */
export async function cachedTask<T>(options: TaskExecutionOptions<T>): Promise<T> {
  return getTaskOutputCacheService().execute(options);
}

/**
 * Create a memoized version of an async function with caching.
 */
export function memoizeTask<TInput extends Record<string, unknown>, TOutput>(
  taskId: string,
  taskType: string,
  fn: (input: TInput) => Promise<TOutput>,
  options?: { ttlMs?: number; tags?: string[] }
): (input: TInput, forceExecute?: boolean) => Promise<TOutput> {
  const service = getTaskOutputCacheService();

  return (input: TInput, forceExecute = false) => {
    return service.execute<TOutput>({
      taskId,
      taskType,
      input: input as Record<string, unknown>,
      executor: () => fn(input),
      forceExecute,
      ...options,
    });
  };
}

// =============================================================================
// React Hooks
// =============================================================================

/**
 * Hook for accessing task output cache.
 */
export function useTaskOutputCache() {
  const service = getTaskOutputCacheService();

  return {
    execute: service.execute.bind(service),
    getCached: service.getCached.bind(service),
    setCached: service.setCached.bind(service),
    invalidateTask: service.invalidateTask.bind(service),
    invalidateAllForTask: service.invalidateAllForTask.bind(service),
    invalidateTaskType: service.invalidateTaskType.bind(service),
    clearAll: service.clearAll.bind(service),
    getStats: service.getStats.bind(service),
  };
}
