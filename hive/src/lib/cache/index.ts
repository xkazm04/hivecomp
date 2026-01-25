/**
 * Cache Module
 *
 * Intelligent data caching layer with TTL support for:
 * - GitHub API responses
 * - Task outputs
 * - Generic API caching
 *
 * Features:
 * - Configurable TTL per entry and namespace
 * - Multiple eviction strategies (LRU, LFU, FIFO)
 * - Cache hit/miss metrics tracking
 * - Tag-based invalidation
 * - Optional persistence to localStorage
 * - Stale-while-revalidate support
 * - Request deduplication
 */

// Core cache service
export { CacheService, CacheNamespace } from './cache-service';

// Cache utilities
export {
  cacheKeyBuilder,
  simpleHash,
  hashObject,
  generateGitHubTags,
  generateTaskTags,
  TTL,
  createCachedFetch,
  deduplicatedFetch,
} from './cache-utils';

// GitHub cache integration
export {
  GitHubCacheService,
  getGitHubCacheService,
  resetGitHubCacheService,
  useGitHubCache,
  type GitHubIssueParams,
  type GitHubPullRequestParams,
  type GitHubApiConfig,
} from './github-cache';

// Task output cache
export {
  TaskOutputCacheService,
  getTaskOutputCacheService,
  cachedTask,
  memoizeTask,
  useTaskOutputCache,
  type TaskExecutionOptions,
  type TaskCacheStats,
} from './task-output-cache';

// Re-export types
export type {
  CacheEntry,
  CacheEntryStatus,
  CacheSetOptions,
  CacheGetOptions,
  CacheMetrics,
  AggregateCacheMetrics,
  CacheConfig,
  CacheNamespaceConfig,
  InvalidationStrategy,
  InvalidationResult,
  CacheEvent,
  CacheEventListener,
  CachedGitHubIssue,
  CachedGitHubPullRequest,
  CachedGitHubRepository,
  CachedTaskOutput,
  CacheKeyBuilder,
} from '@/types/cache';
