/**
 * Cache Types and Configuration
 *
 * Defines the type system for the intelligent data caching layer with TTL support.
 * Supports caching for API responses (GitHub, task outputs) with configurable expiration.
 */

// =============================================================================
// Cache Entry Types
// =============================================================================

/**
 * Represents a cached item with TTL metadata.
 */
export interface CacheEntry<T = unknown> {
  /** The cached data */
  data: T;
  /** Timestamp when the entry was created (ms since epoch) */
  createdAt: number;
  /** Timestamp when the entry expires (ms since epoch) */
  expiresAt: number;
  /** Time-to-live in milliseconds */
  ttlMs: number;
  /** Cache key for this entry */
  key: string;
  /** Optional tags for cache invalidation */
  tags?: string[];
  /** Number of times this entry has been accessed */
  hitCount: number;
  /** Last access timestamp */
  lastAccessedAt: number;
}

/**
 * Cache entry status for determining freshness.
 */
export type CacheEntryStatus = 'fresh' | 'stale' | 'expired';

/**
 * Options for setting a cache entry.
 */
export interface CacheSetOptions {
  /** Time-to-live in milliseconds (default: 5 minutes) */
  ttlMs?: number;
  /** Tags for grouped invalidation */
  tags?: string[];
  /** Whether to overwrite existing entry */
  overwrite?: boolean;
}

/**
 * Options for getting a cache entry.
 */
export interface CacheGetOptions {
  /** Allow returning stale data if within grace period */
  allowStale?: boolean;
  /** Grace period in ms for stale data (default: 30 seconds) */
  staleGraceMs?: number;
  /** Update last accessed timestamp */
  updateAccess?: boolean;
}

// =============================================================================
// Cache Metrics Types
// =============================================================================

/**
 * Metrics for a single cache namespace.
 */
export interface CacheMetrics {
  /** Total number of cache hits */
  hits: number;
  /** Total number of cache misses */
  misses: number;
  /** Total number of entries currently in cache */
  entries: number;
  /** Total number of expired entries cleaned up */
  evictions: number;
  /** Total number of invalidations */
  invalidations: number;
  /** Cache hit rate as percentage (0-100) */
  hitRate: number;
  /** Average entry age in milliseconds */
  avgEntryAgeMs: number;
  /** Timestamp of last metric reset */
  lastResetAt: number;
  /** Memory usage estimate in bytes */
  memoryEstimateBytes: number;
}

/**
 * Aggregated metrics across all cache namespaces.
 */
export interface AggregateCacheMetrics {
  /** Total hits across all namespaces */
  totalHits: number;
  /** Total misses across all namespaces */
  totalMisses: number;
  /** Total entries across all namespaces */
  totalEntries: number;
  /** Overall hit rate percentage */
  overallHitRate: number;
  /** Per-namespace metrics */
  byNamespace: Record<string, CacheMetrics>;
  /** Timestamp of metrics snapshot */
  snapshotAt: number;
}

// =============================================================================
// Cache Configuration Types
// =============================================================================

/**
 * Configuration for a cache namespace.
 */
export interface CacheNamespaceConfig {
  /** Namespace identifier */
  name: string;
  /** Default TTL in milliseconds */
  defaultTtlMs: number;
  /** Maximum number of entries */
  maxEntries: number;
  /** Eviction strategy when max entries reached */
  evictionStrategy: 'lru' | 'lfu' | 'fifo';
  /** Enable persistence to storage */
  persist?: boolean;
  /** Auto-cleanup interval in milliseconds */
  cleanupIntervalMs?: number;
}

/**
 * Global cache configuration.
 */
export interface CacheConfig {
  /** Whether caching is enabled */
  enabled: boolean;
  /** Namespace configurations */
  namespaces: Record<string, CacheNamespaceConfig>;
  /** Enable metrics collection */
  metricsEnabled: boolean;
  /** Log cache operations for debugging */
  debugLogging: boolean;
  /** Storage key prefix for persistence */
  storageKeyPrefix: string;
}

/**
 * Default cache configurations by namespace.
 */
export const DEFAULT_CACHE_CONFIG: CacheConfig = {
  enabled: true,
  metricsEnabled: true,
  debugLogging: false,
  storageKeyPrefix: 'hive_cache_',
  namespaces: {
    // GitHub API responses - moderate TTL for issue/PR data
    github: {
      name: 'github',
      defaultTtlMs: 5 * 60 * 1000, // 5 minutes
      maxEntries: 500,
      evictionStrategy: 'lru',
      persist: true,
      cleanupIntervalMs: 60 * 1000, // 1 minute
    },
    // Task outputs - longer TTL for computed results
    taskOutputs: {
      name: 'taskOutputs',
      defaultTtlMs: 15 * 60 * 1000, // 15 minutes
      maxEntries: 200,
      evictionStrategy: 'lru',
      persist: true,
      cleanupIntervalMs: 2 * 60 * 1000, // 2 minutes
    },
    // API responses - short TTL for real-time data
    api: {
      name: 'api',
      defaultTtlMs: 30 * 1000, // 30 seconds
      maxEntries: 100,
      evictionStrategy: 'lru',
      persist: false,
      cleanupIntervalMs: 30 * 1000, // 30 seconds
    },
    // User data - medium TTL
    user: {
      name: 'user',
      defaultTtlMs: 10 * 60 * 1000, // 10 minutes
      maxEntries: 50,
      evictionStrategy: 'lru',
      persist: true,
      cleanupIntervalMs: 60 * 1000, // 1 minute
    },
  },
};

// =============================================================================
// Cache Invalidation Types
// =============================================================================

/**
 * Invalidation strategy options.
 */
export type InvalidationStrategy =
  | { type: 'key'; key: string }
  | { type: 'pattern'; pattern: string }
  | { type: 'tag'; tag: string }
  | { type: 'tags'; tags: string[]; mode: 'all' | 'any' }
  | { type: 'namespace'; namespace: string }
  | { type: 'all' };

/**
 * Result of an invalidation operation.
 */
export interface InvalidationResult {
  /** Number of entries invalidated */
  invalidatedCount: number;
  /** Keys that were invalidated */
  invalidatedKeys: string[];
  /** Timestamp of invalidation */
  invalidatedAt: number;
}

// =============================================================================
// GitHub API Cache Types
// =============================================================================

/**
 * GitHub issue data structure for caching.
 */
export interface CachedGitHubIssue {
  id: number;
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed';
  labels: Array<{ name: string; color: string }>;
  assignees: Array<{ login: string; avatar_url: string }>;
  created_at: string;
  updated_at: string;
  comments: number;
  html_url: string;
}

/**
 * GitHub pull request data structure for caching.
 */
export interface CachedGitHubPullRequest {
  id: number;
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed' | 'merged';
  draft: boolean;
  labels: Array<{ name: string; color: string }>;
  requested_reviewers: Array<{ login: string }>;
  head: { ref: string; sha: string };
  base: { ref: string };
  created_at: string;
  updated_at: string;
  merged_at: string | null;
  html_url: string;
}

/**
 * GitHub repository data structure for caching.
 */
export interface CachedGitHubRepository {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  private: boolean;
  default_branch: string;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  html_url: string;
}

// =============================================================================
// Task Output Cache Types
// =============================================================================

/**
 * Cached task output structure.
 */
export interface CachedTaskOutput {
  /** Unique task identifier */
  taskId: string;
  /** Task type/category */
  taskType: string;
  /** Input parameters hash for deduplication */
  inputHash: string;
  /** The actual output data */
  output: unknown;
  /** Whether the task completed successfully */
  success: boolean;
  /** Error message if failed */
  error?: string;
  /** Execution duration in milliseconds */
  durationMs: number;
  /** Timestamp when task completed */
  completedAt: number;
}

/**
 * Cache key builder utilities type.
 */
export interface CacheKeyBuilder {
  /** Build key for GitHub issues list */
  githubIssues: (owner: string, repo: string, params?: Record<string, unknown>) => string;
  /** Build key for single GitHub issue */
  githubIssue: (owner: string, repo: string, issueNumber: number) => string;
  /** Build key for GitHub PRs list */
  githubPullRequests: (owner: string, repo: string, params?: Record<string, unknown>) => string;
  /** Build key for single GitHub PR */
  githubPullRequest: (owner: string, repo: string, prNumber: number) => string;
  /** Build key for GitHub repository */
  githubRepository: (owner: string, repo: string) => string;
  /** Build key for task output */
  taskOutput: (taskId: string, inputHash: string) => string;
  /** Build generic API key */
  api: (endpoint: string, params?: Record<string, unknown>) => string;
}

// =============================================================================
// Cache Event Types
// =============================================================================

/**
 * Events emitted by the cache system.
 */
export type CacheEvent =
  | { type: 'hit'; key: string; namespace: string }
  | { type: 'miss'; key: string; namespace: string }
  | { type: 'set'; key: string; namespace: string; ttlMs: number }
  | { type: 'delete'; key: string; namespace: string }
  | { type: 'invalidate'; strategy: InvalidationStrategy; result: InvalidationResult }
  | { type: 'evict'; key: string; namespace: string; reason: 'expired' | 'capacity' }
  | { type: 'cleanup'; namespace: string; evictedCount: number };

/**
 * Cache event listener type.
 */
export type CacheEventListener = (event: CacheEvent) => void;
