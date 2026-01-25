/**
 * Cache Utilities
 *
 * Helper functions for building cache keys and common caching patterns.
 */

import type { CacheKeyBuilder } from '@/types/cache';

// =============================================================================
// Hash Utility
// =============================================================================

/**
 * Generate a simple hash from a string for cache key deduplication.
 * Uses djb2 algorithm - fast and good distribution for short strings.
 */
export function simpleHash(str: string): string {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 33) ^ str.charCodeAt(i);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Generate a hash from an object for cache key deduplication.
 */
export function hashObject(obj: Record<string, unknown>): string {
  // Sort keys for consistent ordering
  const sortedKeys = Object.keys(obj).sort();
  const normalized = sortedKeys.map((key) => `${key}:${JSON.stringify(obj[key])}`).join('|');
  return simpleHash(normalized);
}

// =============================================================================
// Cache Key Builder
// =============================================================================

/**
 * Build cache keys with consistent formatting.
 */
export const cacheKeyBuilder: CacheKeyBuilder = {
  /**
   * Build key for GitHub issues list.
   * Example: "github:issues:owner/repo:abc123"
   */
  githubIssues: (owner: string, repo: string, params?: Record<string, unknown>): string => {
    const baseKey = `github:issues:${owner}/${repo}`;
    if (!params || Object.keys(params).length === 0) {
      return baseKey;
    }
    return `${baseKey}:${hashObject(params)}`;
  },

  /**
   * Build key for a single GitHub issue.
   * Example: "github:issue:owner/repo:123"
   */
  githubIssue: (owner: string, repo: string, issueNumber: number): string => {
    return `github:issue:${owner}/${repo}:${issueNumber}`;
  },

  /**
   * Build key for GitHub pull requests list.
   * Example: "github:prs:owner/repo:abc123"
   */
  githubPullRequests: (owner: string, repo: string, params?: Record<string, unknown>): string => {
    const baseKey = `github:prs:${owner}/${repo}`;
    if (!params || Object.keys(params).length === 0) {
      return baseKey;
    }
    return `${baseKey}:${hashObject(params)}`;
  },

  /**
   * Build key for a single GitHub pull request.
   * Example: "github:pr:owner/repo:456"
   */
  githubPullRequest: (owner: string, repo: string, prNumber: number): string => {
    return `github:pr:${owner}/${repo}:${prNumber}`;
  },

  /**
   * Build key for GitHub repository.
   * Example: "github:repo:owner/repo"
   */
  githubRepository: (owner: string, repo: string): string => {
    return `github:repo:${owner}/${repo}`;
  },

  /**
   * Build key for task output.
   * Example: "task:abc123:def456"
   */
  taskOutput: (taskId: string, inputHash: string): string => {
    return `task:${taskId}:${inputHash}`;
  },

  /**
   * Build generic API key.
   * Example: "api:users/list:abc123"
   */
  api: (endpoint: string, params?: Record<string, unknown>): string => {
    const normalized = endpoint.replace(/^\/+|\/+$/g, '').replace(/\//g, ':');
    if (!params || Object.keys(params).length === 0) {
      return `api:${normalized}`;
    }
    return `api:${normalized}:${hashObject(params)}`;
  },
};

// =============================================================================
// Tag Generators
// =============================================================================

/**
 * Generate tags for GitHub-related cache entries.
 */
export function generateGitHubTags(owner: string, repo: string, type: string): string[] {
  return [`github`, `github:${owner}`, `github:${owner}/${repo}`, `github:${type}`];
}

/**
 * Generate tags for task-related cache entries.
 */
export function generateTaskTags(taskType: string, taskId?: string): string[] {
  const tags = ['task', `task:${taskType}`];
  if (taskId) {
    tags.push(`task:id:${taskId}`);
  }
  return tags;
}

// =============================================================================
// TTL Constants
// =============================================================================

/**
 * Common TTL values in milliseconds.
 */
export const TTL = {
  /** 30 seconds - for real-time data */
  SHORT: 30 * 1000,
  /** 1 minute */
  ONE_MINUTE: 60 * 1000,
  /** 5 minutes - for frequently changing data */
  MEDIUM: 5 * 60 * 1000,
  /** 15 minutes - for moderately stable data */
  LONG: 15 * 60 * 1000,
  /** 1 hour - for stable data */
  ONE_HOUR: 60 * 60 * 1000,
  /** 24 hours - for very stable data */
  ONE_DAY: 24 * 60 * 60 * 1000,
} as const;

// =============================================================================
// Wrapped Fetch with Cache
// =============================================================================

export interface CachedFetchOptions<T> {
  /** Function to fetch fresh data */
  fetcher: () => Promise<T>;
  /** Cache key */
  key: string;
  /** Cache namespace */
  namespace: string;
  /** TTL in milliseconds */
  ttlMs?: number;
  /** Tags for invalidation */
  tags?: string[];
  /** Force fetch, bypassing cache */
  forceRefresh?: boolean;
  /** Allow stale data while revalidating */
  staleWhileRevalidate?: boolean;
  /** Callback when data comes from cache */
  onCacheHit?: (data: T) => void;
  /** Callback when data is fetched fresh */
  onCacheMiss?: (data: T) => void;
}

/**
 * Create a cached fetch wrapper.
 * This is a factory function - the actual cache instance is passed when calling.
 */
export function createCachedFetch<T>(
  cache: {
    get: <U>(namespace: string, key: string) => U | null;
    set: <U>(
      namespace: string,
      key: string,
      data: U,
      options?: { ttlMs?: number; tags?: string[] }
    ) => void;
  },
  options: CachedFetchOptions<T>
): Promise<T> {
  const {
    fetcher,
    key,
    namespace,
    ttlMs,
    tags,
    forceRefresh = false,
    staleWhileRevalidate = false,
    onCacheHit,
    onCacheMiss,
  } = options;

  // Check cache first (unless forced refresh)
  if (!forceRefresh) {
    const cached = cache.get<T>(namespace, key);
    if (cached !== null) {
      onCacheHit?.(cached);

      // If stale-while-revalidate, trigger background refresh
      if (staleWhileRevalidate) {
        fetcher()
          .then((freshData) => {
            cache.set(namespace, key, freshData, { ttlMs, tags });
          })
          .catch(() => {
            // Silently fail - we already have cached data
          });
      }

      return Promise.resolve(cached);
    }
  }

  // Fetch fresh data
  return fetcher().then((data) => {
    cache.set(namespace, key, data, { ttlMs, tags });
    onCacheMiss?.(data);
    return data;
  });
}

// =============================================================================
// Deduplication Helper
// =============================================================================

type PendingRequest<T> = {
  promise: Promise<T>;
  timestamp: number;
};

const pendingRequests = new Map<string, PendingRequest<unknown>>();

/**
 * Deduplicate concurrent requests for the same resource.
 * If a request is already in-flight for the same key, returns the pending promise.
 */
export async function deduplicatedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  maxAgeMs: number = 100
): Promise<T> {
  const now = Date.now();
  const pending = pendingRequests.get(key);

  // Return pending request if still valid
  if (pending && now - pending.timestamp < maxAgeMs) {
    return pending.promise as Promise<T>;
  }

  // Create new request
  const promise = fetcher().finally(() => {
    // Clean up after request completes
    const current = pendingRequests.get(key);
    if (current && current.promise === promise) {
      pendingRequests.delete(key);
    }
  });

  pendingRequests.set(key, { promise, timestamp: now });
  return promise;
}
