/**
 * Intelligent Data Cache Service with TTL
 *
 * A robust caching layer for API responses and task outputs with:
 * - Configurable TTL per entry and namespace
 * - Multiple eviction strategies (LRU, LFU, FIFO)
 * - Cache hit/miss metrics tracking
 * - Tag-based invalidation
 * - Optional persistence to storage
 * - Stale-while-revalidate support
 */

import { createLogger } from '@/lib/logger';
import type {
  CacheEntry,
  CacheEntryStatus,
  CacheSetOptions,
  CacheGetOptions,
  CacheMetrics,
  CacheConfig,
  CacheNamespaceConfig,
  InvalidationStrategy,
  InvalidationResult,
  CacheEvent,
  CacheEventListener,
} from '@/types/cache';

const logger = createLogger('CacheService');

// =============================================================================
// Cache Namespace Implementation
// =============================================================================

/**
 * A single cache namespace with its own configuration and metrics.
 */
class CacheNamespace {
  private entries: Map<string, CacheEntry> = new Map();
  private metrics: CacheMetrics;
  private config: CacheNamespaceConfig;
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;
  private eventListeners: Set<CacheEventListener> = new Set();

  constructor(config: CacheNamespaceConfig) {
    this.config = config;
    this.metrics = this.createInitialMetrics();

    // Start cleanup interval if configured
    if (config.cleanupIntervalMs && config.cleanupIntervalMs > 0) {
      this.startCleanupTimer();
    }

    // Load from storage if persistence is enabled
    if (config.persist) {
      this.loadFromStorage();
    }
  }

  private createInitialMetrics(): CacheMetrics {
    return {
      hits: 0,
      misses: 0,
      entries: 0,
      evictions: 0,
      invalidations: 0,
      hitRate: 0,
      avgEntryAgeMs: 0,
      lastResetAt: Date.now(),
      memoryEstimateBytes: 0,
    };
  }

  /**
   * Get an entry from the cache.
   */
  get<T>(key: string, options: CacheGetOptions = {}): T | null {
    const { allowStale = false, staleGraceMs = 30000, updateAccess = true } = options;

    const entry = this.entries.get(key);
    const now = Date.now();

    if (!entry) {
      this.metrics.misses++;
      this.updateHitRate();
      this.emitEvent({ type: 'miss', key, namespace: this.config.name });
      return null;
    }

    const status = this.getEntryStatus(entry, now);

    if (status === 'expired') {
      // Entry is expired - check if stale data is allowed
      if (allowStale && now - entry.expiresAt < staleGraceMs) {
        // Return stale data within grace period
        this.metrics.hits++;
        this.updateHitRate();
        if (updateAccess) {
          entry.hitCount++;
          entry.lastAccessedAt = now;
        }
        this.emitEvent({ type: 'hit', key, namespace: this.config.name });
        return entry.data as T;
      }

      // Remove expired entry
      this.entries.delete(key);
      this.metrics.evictions++;
      this.metrics.misses++;
      this.updateHitRate();
      this.emitEvent({ type: 'evict', key, namespace: this.config.name, reason: 'expired' });
      this.emitEvent({ type: 'miss', key, namespace: this.config.name });
      return null;
    }

    // Cache hit
    this.metrics.hits++;
    this.updateHitRate();
    if (updateAccess) {
      entry.hitCount++;
      entry.lastAccessedAt = now;
    }
    this.emitEvent({ type: 'hit', key, namespace: this.config.name });

    return entry.data as T;
  }

  /**
   * Set an entry in the cache.
   */
  set<T>(key: string, data: T, options: CacheSetOptions = {}): void {
    const { ttlMs = this.config.defaultTtlMs, tags, overwrite = true } = options;
    const now = Date.now();

    // Check if entry exists and overwrite is disabled
    if (!overwrite && this.entries.has(key)) {
      return;
    }

    // Enforce max entries limit
    if (this.entries.size >= this.config.maxEntries && !this.entries.has(key)) {
      this.evictOne();
    }

    const entry: CacheEntry<T> = {
      data,
      createdAt: now,
      expiresAt: now + ttlMs,
      ttlMs,
      key,
      tags,
      hitCount: 0,
      lastAccessedAt: now,
    };

    this.entries.set(key, entry);
    this.metrics.entries = this.entries.size;
    this.updateMemoryEstimate();
    this.emitEvent({ type: 'set', key, namespace: this.config.name, ttlMs });

    // Persist if enabled
    if (this.config.persist) {
      this.saveToStorage();
    }
  }

  /**
   * Delete an entry from the cache.
   */
  delete(key: string): boolean {
    const deleted = this.entries.delete(key);
    if (deleted) {
      this.metrics.entries = this.entries.size;
      this.updateMemoryEstimate();
      this.emitEvent({ type: 'delete', key, namespace: this.config.name });

      if (this.config.persist) {
        this.saveToStorage();
      }
    }
    return deleted;
  }

  /**
   * Check if a key exists and is not expired.
   */
  has(key: string): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    return this.getEntryStatus(entry, Date.now()) !== 'expired';
  }

  /**
   * Invalidate entries based on strategy.
   */
  invalidate(strategy: InvalidationStrategy): InvalidationResult {
    const invalidatedKeys: string[] = [];
    const now = Date.now();

    switch (strategy.type) {
      case 'key':
        if (this.entries.delete(strategy.key)) {
          invalidatedKeys.push(strategy.key);
        }
        break;

      case 'pattern': {
        const regex = new RegExp(strategy.pattern);
        for (const [key] of this.entries) {
          if (regex.test(key)) {
            this.entries.delete(key);
            invalidatedKeys.push(key);
          }
        }
        break;
      }

      case 'tag':
        for (const [key, entry] of this.entries) {
          if (entry.tags?.includes(strategy.tag)) {
            this.entries.delete(key);
            invalidatedKeys.push(key);
          }
        }
        break;

      case 'tags': {
        const tagSet = new Set(strategy.tags);
        for (const [key, entry] of this.entries) {
          if (!entry.tags) continue;
          const matches =
            strategy.mode === 'all'
              ? strategy.tags.every((tag) => entry.tags!.includes(tag))
              : entry.tags.some((tag) => tagSet.has(tag));
          if (matches) {
            this.entries.delete(key);
            invalidatedKeys.push(key);
          }
        }
        break;
      }

      case 'namespace':
      case 'all':
        for (const key of this.entries.keys()) {
          invalidatedKeys.push(key);
        }
        this.entries.clear();
        break;
    }

    const result: InvalidationResult = {
      invalidatedCount: invalidatedKeys.length,
      invalidatedKeys,
      invalidatedAt: now,
    };

    this.metrics.invalidations += invalidatedKeys.length;
    this.metrics.entries = this.entries.size;
    this.updateMemoryEstimate();
    this.emitEvent({ type: 'invalidate', strategy, result });

    if (this.config.persist && invalidatedKeys.length > 0) {
      this.saveToStorage();
    }

    return result;
  }

  /**
   * Get cache metrics.
   */
  getMetrics(): CacheMetrics {
    this.updateAverageEntryAge();
    return { ...this.metrics };
  }

  /**
   * Reset metrics.
   */
  resetMetrics(): void {
    this.metrics = this.createInitialMetrics();
  }

  /**
   * Get all entries (for debugging).
   */
  getAllEntries(): Map<string, CacheEntry> {
    return new Map(this.entries);
  }

  /**
   * Clear all entries.
   */
  clear(): void {
    this.entries.clear();
    this.metrics.entries = 0;
    this.updateMemoryEstimate();

    if (this.config.persist) {
      this.saveToStorage();
    }
  }

  /**
   * Cleanup expired entries.
   */
  cleanup(): number {
    const now = Date.now();
    let evictedCount = 0;

    for (const [key, entry] of this.entries) {
      if (this.getEntryStatus(entry, now) === 'expired') {
        this.entries.delete(key);
        evictedCount++;
        this.emitEvent({ type: 'evict', key, namespace: this.config.name, reason: 'expired' });
      }
    }

    if (evictedCount > 0) {
      this.metrics.evictions += evictedCount;
      this.metrics.entries = this.entries.size;
      this.updateMemoryEstimate();
      this.emitEvent({ type: 'cleanup', namespace: this.config.name, evictedCount });

      if (this.config.persist) {
        this.saveToStorage();
      }
    }

    return evictedCount;
  }

  /**
   * Add event listener.
   */
  addEventListener(listener: CacheEventListener): void {
    this.eventListeners.add(listener);
  }

  /**
   * Remove event listener.
   */
  removeEventListener(listener: CacheEventListener): void {
    this.eventListeners.delete(listener);
  }

  /**
   * Destroy the namespace.
   */
  destroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.entries.clear();
    this.eventListeners.clear();
  }

  // ==========================================================================
  // Private Methods
  // ==========================================================================

  private getEntryStatus(entry: CacheEntry, now: number): CacheEntryStatus {
    if (now >= entry.expiresAt) {
      return 'expired';
    }
    // Consider "stale" if more than 80% of TTL has elapsed
    const elapsed = now - entry.createdAt;
    if (elapsed > entry.ttlMs * 0.8) {
      return 'stale';
    }
    return 'fresh';
  }

  private updateHitRate(): void {
    const total = this.metrics.hits + this.metrics.misses;
    this.metrics.hitRate = total > 0 ? (this.metrics.hits / total) * 100 : 0;
  }

  private updateAverageEntryAge(): void {
    if (this.entries.size === 0) {
      this.metrics.avgEntryAgeMs = 0;
      return;
    }

    const now = Date.now();
    let totalAge = 0;
    for (const entry of this.entries.values()) {
      totalAge += now - entry.createdAt;
    }
    this.metrics.avgEntryAgeMs = totalAge / this.entries.size;
  }

  private updateMemoryEstimate(): void {
    // Rough estimate: ~100 bytes per entry + data size estimate
    let estimate = this.entries.size * 100;
    for (const entry of this.entries.values()) {
      estimate += this.estimateDataSize(entry.data);
    }
    this.metrics.memoryEstimateBytes = estimate;
  }

  private estimateDataSize(data: unknown): number {
    try {
      return JSON.stringify(data).length * 2; // UTF-16 encoding
    } catch {
      return 500; // Default estimate for non-serializable data
    }
  }

  private evictOne(): void {
    if (this.entries.size === 0) return;

    let keyToEvict: string | null = null;

    switch (this.config.evictionStrategy) {
      case 'lru': {
        // Least Recently Used
        let oldestAccess = Infinity;
        for (const [key, entry] of this.entries) {
          if (entry.lastAccessedAt < oldestAccess) {
            oldestAccess = entry.lastAccessedAt;
            keyToEvict = key;
          }
        }
        break;
      }

      case 'lfu': {
        // Least Frequently Used
        let lowestHitCount = Infinity;
        for (const [key, entry] of this.entries) {
          if (entry.hitCount < lowestHitCount) {
            lowestHitCount = entry.hitCount;
            keyToEvict = key;
          }
        }
        break;
      }

      case 'fifo': {
        // First In First Out
        let oldestCreated = Infinity;
        for (const [key, entry] of this.entries) {
          if (entry.createdAt < oldestCreated) {
            oldestCreated = entry.createdAt;
            keyToEvict = key;
          }
        }
        break;
      }
    }

    if (keyToEvict) {
      this.entries.delete(keyToEvict);
      this.metrics.evictions++;
      this.emitEvent({
        type: 'evict',
        key: keyToEvict,
        namespace: this.config.name,
        reason: 'capacity',
      });
    }
  }

  private startCleanupTimer(): void {
    this.cleanupTimer = setInterval(() => {
      this.cleanup();
    }, this.config.cleanupIntervalMs!);
  }

  private emitEvent(event: CacheEvent): void {
    for (const listener of this.eventListeners) {
      try {
        listener(event);
      } catch (e) {
        logger.warn('Cache event listener error:', e);
      }
    }
  }

  private getStorageKey(): string {
    return `hive_cache_${this.config.name}`;
  }

  private saveToStorage(): void {
    try {
      const serializable: Array<[string, CacheEntry]> = [];
      for (const [key, entry] of this.entries) {
        try {
          // Only persist if data is serializable
          JSON.stringify(entry.data);
          serializable.push([key, entry]);
        } catch {
          // Skip non-serializable entries
        }
      }
      localStorage.setItem(this.getStorageKey(), JSON.stringify(serializable));
    } catch (e) {
      logger.warn(`Failed to persist cache namespace "${this.config.name}":`, e);
    }
  }

  private loadFromStorage(): void {
    try {
      const stored = localStorage.getItem(this.getStorageKey());
      if (!stored) return;

      const parsed = JSON.parse(stored) as Array<[string, CacheEntry]>;
      const now = Date.now();

      for (const [key, entry] of parsed) {
        // Only restore non-expired entries
        if (entry.expiresAt > now) {
          this.entries.set(key, entry);
        }
      }

      this.metrics.entries = this.entries.size;
      this.updateMemoryEstimate();
      logger.log(
        `Loaded ${this.entries.size} entries from storage for namespace "${this.config.name}"`
      );
    } catch (e) {
      logger.warn(`Failed to load cache namespace "${this.config.name}" from storage:`, e);
    }
  }
}

// =============================================================================
// Main Cache Service
// =============================================================================

/**
 * Main cache service managing multiple namespaces.
 */
class CacheService {
  private namespaces: Map<string, CacheNamespace> = new Map();
  private config: CacheConfig;
  private globalListeners: Set<CacheEventListener> = new Set();

  constructor(config: CacheConfig) {
    this.config = config;
    this.initializeNamespaces();
  }

  private initializeNamespaces(): void {
    for (const [name, nsConfig] of Object.entries(this.config.namespaces)) {
      const namespace = new CacheNamespace(nsConfig);
      // Forward events to global listeners
      namespace.addEventListener((event) => this.emitGlobalEvent(event));
      this.namespaces.set(name, namespace);
    }
  }

  /**
   * Get the cache namespace instance.
   */
  namespace(name: string): CacheNamespace | undefined {
    return this.namespaces.get(name);
  }

  /**
   * Get an entry from a namespace.
   */
  get<T>(namespace: string, key: string, options?: CacheGetOptions): T | null {
    const ns = this.namespaces.get(namespace);
    if (!ns) {
      logger.warn(`Cache namespace "${namespace}" not found`);
      return null;
    }
    return ns.get<T>(key, options);
  }

  /**
   * Set an entry in a namespace.
   */
  set<T>(namespace: string, key: string, data: T, options?: CacheSetOptions): void {
    const ns = this.namespaces.get(namespace);
    if (!ns) {
      logger.warn(`Cache namespace "${namespace}" not found`);
      return;
    }
    ns.set(key, data, options);
  }

  /**
   * Delete an entry from a namespace.
   */
  delete(namespace: string, key: string): boolean {
    const ns = this.namespaces.get(namespace);
    if (!ns) return false;
    return ns.delete(key);
  }

  /**
   * Check if a key exists in a namespace.
   */
  has(namespace: string, key: string): boolean {
    const ns = this.namespaces.get(namespace);
    if (!ns) return false;
    return ns.has(key);
  }

  /**
   * Invalidate entries based on strategy.
   */
  invalidate(namespace: string, strategy: InvalidationStrategy): InvalidationResult {
    const ns = this.namespaces.get(namespace);
    if (!ns) {
      return { invalidatedCount: 0, invalidatedKeys: [], invalidatedAt: Date.now() };
    }
    return ns.invalidate(strategy);
  }

  /**
   * Invalidate entries across all namespaces.
   */
  invalidateAll(strategy: InvalidationStrategy): InvalidationResult {
    let totalInvalidated = 0;
    const allKeys: string[] = [];

    for (const ns of this.namespaces.values()) {
      const result = ns.invalidate(strategy);
      totalInvalidated += result.invalidatedCount;
      allKeys.push(...result.invalidatedKeys);
    }

    return {
      invalidatedCount: totalInvalidated,
      invalidatedKeys: allKeys,
      invalidatedAt: Date.now(),
    };
  }

  /**
   * Get metrics for a namespace.
   */
  getMetrics(namespace: string): CacheMetrics | null {
    const ns = this.namespaces.get(namespace);
    if (!ns) return null;
    return ns.getMetrics();
  }

  /**
   * Get aggregated metrics across all namespaces.
   */
  getAggregateMetrics(): {
    totalHits: number;
    totalMisses: number;
    totalEntries: number;
    overallHitRate: number;
    byNamespace: Record<string, CacheMetrics>;
    snapshotAt: number;
  } {
    let totalHits = 0;
    let totalMisses = 0;
    let totalEntries = 0;
    const byNamespace: Record<string, CacheMetrics> = {};

    for (const [name, ns] of this.namespaces) {
      const metrics = ns.getMetrics();
      byNamespace[name] = metrics;
      totalHits += metrics.hits;
      totalMisses += metrics.misses;
      totalEntries += metrics.entries;
    }

    const total = totalHits + totalMisses;
    const overallHitRate = total > 0 ? (totalHits / total) * 100 : 0;

    return {
      totalHits,
      totalMisses,
      totalEntries,
      overallHitRate,
      byNamespace,
      snapshotAt: Date.now(),
    };
  }

  /**
   * Reset metrics for a namespace or all namespaces.
   */
  resetMetrics(namespace?: string): void {
    if (namespace) {
      const ns = this.namespaces.get(namespace);
      if (ns) ns.resetMetrics();
    } else {
      for (const ns of this.namespaces.values()) {
        ns.resetMetrics();
      }
    }
  }

  /**
   * Clear a namespace or all namespaces.
   */
  clear(namespace?: string): void {
    if (namespace) {
      const ns = this.namespaces.get(namespace);
      if (ns) ns.clear();
    } else {
      for (const ns of this.namespaces.values()) {
        ns.clear();
      }
    }
  }

  /**
   * Run cleanup on all namespaces.
   */
  cleanup(): number {
    let totalEvicted = 0;
    for (const ns of this.namespaces.values()) {
      totalEvicted += ns.cleanup();
    }
    return totalEvicted;
  }

  /**
   * Add global event listener.
   */
  addEventListener(listener: CacheEventListener): void {
    this.globalListeners.add(listener);
  }

  /**
   * Remove global event listener.
   */
  removeEventListener(listener: CacheEventListener): void {
    this.globalListeners.delete(listener);
  }

  /**
   * Check if caching is enabled.
   */
  isEnabled(): boolean {
    return this.config.enabled;
  }

  /**
   * Destroy the cache service.
   */
  destroy(): void {
    for (const ns of this.namespaces.values()) {
      ns.destroy();
    }
    this.namespaces.clear();
    this.globalListeners.clear();
  }

  private emitGlobalEvent(event: CacheEvent): void {
    for (const listener of this.globalListeners) {
      try {
        listener(event);
      } catch (e) {
        logger.warn('Global cache event listener error:', e);
      }
    }

    // Debug logging if enabled
    if (this.config.debugLogging) {
      logger.log('[CacheEvent]', event);
    }
  }
}

// =============================================================================
// Exports
// =============================================================================

export { CacheNamespace, CacheService };
