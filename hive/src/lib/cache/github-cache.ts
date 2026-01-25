/**
 * GitHub API Cache Integration
 *
 * Provides cached access to GitHub API data with intelligent TTL management
 * and cache invalidation strategies.
 */

import { useCacheStore } from '@/stores/cache-store';
import {
  cacheKeyBuilder,
  generateGitHubTags,
  TTL,
  deduplicatedFetch,
} from '@/lib/cache/cache-utils';
import { createLogger } from '@/lib/logger';
import type {
  CachedGitHubIssue,
  CachedGitHubPullRequest,
  CachedGitHubRepository,
  InvalidationResult,
} from '@/types/cache';

const logger = createLogger('GitHubCache');

// =============================================================================
// GitHub API Types
// =============================================================================

export interface GitHubIssueParams {
  state?: 'open' | 'closed' | 'all';
  labels?: string;
  sort?: 'created' | 'updated' | 'comments';
  direction?: 'asc' | 'desc';
  per_page?: number;
  page?: number;
}

export interface GitHubPullRequestParams {
  state?: 'open' | 'closed' | 'all';
  sort?: 'created' | 'updated' | 'popularity' | 'long-running';
  direction?: 'asc' | 'desc';
  per_page?: number;
  page?: number;
}

export interface GitHubApiConfig {
  /** GitHub API base URL */
  baseUrl?: string;
  /** Personal access token for authentication */
  token?: string;
  /** Default owner for API calls */
  defaultOwner?: string;
  /** Default repo for API calls */
  defaultRepo?: string;
}

// =============================================================================
// GitHub Cache Service
// =============================================================================

/**
 * GitHub API cache service with automatic caching and deduplication.
 */
export class GitHubCacheService {
  private config: GitHubApiConfig;

  constructor(config: GitHubApiConfig = {}) {
    this.config = {
      baseUrl: 'https://api.github.com',
      ...config,
    };
  }

  /**
   * Get repository information.
   */
  async getRepository(
    owner: string,
    repo: string,
    options?: { forceRefresh?: boolean }
  ): Promise<CachedGitHubRepository | null> {
    const key = cacheKeyBuilder.githubRepository(owner, repo);
    const cache = useCacheStore.getState();

    // Check cache first
    if (!options?.forceRefresh) {
      const cached = cache.get<CachedGitHubRepository>('github', key);
      if (cached) {
        logger.log(`Cache hit for repository ${owner}/${repo}`);
        return cached;
      }
    }

    // Fetch from API with deduplication
    try {
      const data = await deduplicatedFetch<CachedGitHubRepository>(key, async () => {
        const response = await this.fetchGitHub<CachedGitHubRepository>(`/repos/${owner}/${repo}`);
        return response;
      });

      // Cache the result
      cache.set('github', key, data, {
        ttlMs: TTL.LONG,
        tags: generateGitHubTags(owner, repo, 'repo'),
      });

      return data;
    } catch (error) {
      logger.error(`Failed to fetch repository ${owner}/${repo}:`, error);
      return null;
    }
  }

  /**
   * Get list of issues with caching.
   */
  async getIssues(
    owner: string,
    repo: string,
    params?: GitHubIssueParams,
    options?: { forceRefresh?: boolean }
  ): Promise<CachedGitHubIssue[]> {
    const key = cacheKeyBuilder.githubIssues(owner, repo, params as Record<string, unknown>);
    const cache = useCacheStore.getState();

    // Check cache first
    if (!options?.forceRefresh) {
      const cached = cache.get<CachedGitHubIssue[]>('github', key);
      if (cached) {
        logger.log(`Cache hit for issues ${owner}/${repo}`);
        return cached;
      }
    }

    // Fetch from API with deduplication
    try {
      const data = await deduplicatedFetch<CachedGitHubIssue[]>(key, async () => {
        const queryParams = new URLSearchParams();
        if (params) {
          Object.entries(params).forEach(([k, v]) => {
            if (v !== undefined) queryParams.set(k, String(v));
          });
        }
        const query = queryParams.toString();
        const url = `/repos/${owner}/${repo}/issues${query ? `?${query}` : ''}`;
        return this.fetchGitHub<CachedGitHubIssue[]>(url);
      });

      // Cache the result
      cache.set('github', key, data, {
        ttlMs: TTL.MEDIUM,
        tags: generateGitHubTags(owner, repo, 'issues'),
      });

      return data;
    } catch (error) {
      logger.error(`Failed to fetch issues for ${owner}/${repo}:`, error);
      return [];
    }
  }

  /**
   * Get a single issue with caching.
   */
  async getIssue(
    owner: string,
    repo: string,
    issueNumber: number,
    options?: { forceRefresh?: boolean }
  ): Promise<CachedGitHubIssue | null> {
    const key = cacheKeyBuilder.githubIssue(owner, repo, issueNumber);
    const cache = useCacheStore.getState();

    // Check cache first
    if (!options?.forceRefresh) {
      const cached = cache.get<CachedGitHubIssue>('github', key);
      if (cached) {
        logger.log(`Cache hit for issue ${owner}/${repo}#${issueNumber}`);
        return cached;
      }
    }

    // Fetch from API
    try {
      const data = await deduplicatedFetch<CachedGitHubIssue>(key, async () => {
        return this.fetchGitHub<CachedGitHubIssue>(`/repos/${owner}/${repo}/issues/${issueNumber}`);
      });

      // Cache the result
      cache.set('github', key, data, {
        ttlMs: TTL.MEDIUM,
        tags: [...generateGitHubTags(owner, repo, 'issue'), `github:issue:${issueNumber}`],
      });

      return data;
    } catch (error) {
      logger.error(`Failed to fetch issue ${owner}/${repo}#${issueNumber}:`, error);
      return null;
    }
  }

  /**
   * Get list of pull requests with caching.
   */
  async getPullRequests(
    owner: string,
    repo: string,
    params?: GitHubPullRequestParams,
    options?: { forceRefresh?: boolean }
  ): Promise<CachedGitHubPullRequest[]> {
    const key = cacheKeyBuilder.githubPullRequests(owner, repo, params as Record<string, unknown>);
    const cache = useCacheStore.getState();

    // Check cache first
    if (!options?.forceRefresh) {
      const cached = cache.get<CachedGitHubPullRequest[]>('github', key);
      if (cached) {
        logger.log(`Cache hit for PRs ${owner}/${repo}`);
        return cached;
      }
    }

    // Fetch from API
    try {
      const data = await deduplicatedFetch<CachedGitHubPullRequest[]>(key, async () => {
        const queryParams = new URLSearchParams();
        if (params) {
          Object.entries(params).forEach(([k, v]) => {
            if (v !== undefined) queryParams.set(k, String(v));
          });
        }
        const query = queryParams.toString();
        const url = `/repos/${owner}/${repo}/pulls${query ? `?${query}` : ''}`;
        return this.fetchGitHub<CachedGitHubPullRequest[]>(url);
      });

      // Cache the result
      cache.set('github', key, data, {
        ttlMs: TTL.MEDIUM,
        tags: generateGitHubTags(owner, repo, 'prs'),
      });

      return data;
    } catch (error) {
      logger.error(`Failed to fetch PRs for ${owner}/${repo}:`, error);
      return [];
    }
  }

  /**
   * Get a single pull request with caching.
   */
  async getPullRequest(
    owner: string,
    repo: string,
    prNumber: number,
    options?: { forceRefresh?: boolean }
  ): Promise<CachedGitHubPullRequest | null> {
    const key = cacheKeyBuilder.githubPullRequest(owner, repo, prNumber);
    const cache = useCacheStore.getState();

    // Check cache first
    if (!options?.forceRefresh) {
      const cached = cache.get<CachedGitHubPullRequest>('github', key);
      if (cached) {
        logger.log(`Cache hit for PR ${owner}/${repo}#${prNumber}`);
        return cached;
      }
    }

    // Fetch from API
    try {
      const data = await deduplicatedFetch<CachedGitHubPullRequest>(key, async () => {
        return this.fetchGitHub<CachedGitHubPullRequest>(
          `/repos/${owner}/${repo}/pulls/${prNumber}`
        );
      });

      // Cache the result
      cache.set('github', key, data, {
        ttlMs: TTL.MEDIUM,
        tags: [...generateGitHubTags(owner, repo, 'pr'), `github:pr:${prNumber}`],
      });

      return data;
    } catch (error) {
      logger.error(`Failed to fetch PR ${owner}/${repo}#${prNumber}:`, error);
      return null;
    }
  }

  // ==========================================================================
  // Cache Invalidation
  // ==========================================================================

  /**
   * Invalidate all cached data for a repository.
   */
  invalidateRepository(owner: string, repo: string): InvalidationResult {
    const cache = useCacheStore.getState();
    return cache.invalidate('github', {
      type: 'tag',
      tag: `github:${owner}/${repo}`,
    });
  }

  /**
   * Invalidate all cached issues for a repository.
   */
  invalidateIssues(owner: string, repo: string): InvalidationResult {
    const cache = useCacheStore.getState();
    return cache.invalidate('github', {
      type: 'tags',
      tags: [`github:${owner}/${repo}`, 'github:issues'],
      mode: 'all',
    });
  }

  /**
   * Invalidate a specific issue.
   */
  invalidateIssue(owner: string, repo: string, issueNumber: number): InvalidationResult {
    const cache = useCacheStore.getState();
    const key = cacheKeyBuilder.githubIssue(owner, repo, issueNumber);
    return cache.invalidate('github', { type: 'key', key });
  }

  /**
   * Invalidate all cached PRs for a repository.
   */
  invalidatePullRequests(owner: string, repo: string): InvalidationResult {
    const cache = useCacheStore.getState();
    return cache.invalidate('github', {
      type: 'tags',
      tags: [`github:${owner}/${repo}`, 'github:prs'],
      mode: 'all',
    });
  }

  /**
   * Invalidate a specific PR.
   */
  invalidatePullRequest(owner: string, repo: string, prNumber: number): InvalidationResult {
    const cache = useCacheStore.getState();
    const key = cacheKeyBuilder.githubPullRequest(owner, repo, prNumber);
    return cache.invalidate('github', { type: 'key', key });
  }

  /**
   * Clear all GitHub cached data.
   */
  clearAll(): void {
    const cache = useCacheStore.getState();
    cache.clear('github');
  }

  // ==========================================================================
  // Private Methods
  // ==========================================================================

  private async fetchGitHub<T>(endpoint: string): Promise<T> {
    const url = `${this.config.baseUrl}${endpoint}`;
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github.v3+json',
    };

    if (this.config.token) {
      headers.Authorization = `Bearer ${this.config.token}`;
    }

    const response = await fetch(url, { headers });

    if (!response.ok) {
      throw new Error(`GitHub API error: ${response.status} ${response.statusText}`);
    }

    return response.json() as Promise<T>;
  }
}

// =============================================================================
// Singleton Instance
// =============================================================================

let _gitHubCacheService: GitHubCacheService | null = null;

/**
 * Get the GitHub cache service instance.
 */
export function getGitHubCacheService(config?: GitHubApiConfig): GitHubCacheService {
  if (!_gitHubCacheService || config) {
    _gitHubCacheService = new GitHubCacheService(config);
  }
  return _gitHubCacheService;
}

/**
 * Reset the GitHub cache service (for testing).
 */
export function resetGitHubCacheService(): void {
  _gitHubCacheService = null;
}

// =============================================================================
// React Hooks
// =============================================================================

/**
 * Hook for accessing GitHub cached data.
 */
export function useGitHubCache(config?: GitHubApiConfig) {
  const service = getGitHubCacheService(config);

  return {
    getRepository: service.getRepository.bind(service),
    getIssues: service.getIssues.bind(service),
    getIssue: service.getIssue.bind(service),
    getPullRequests: service.getPullRequests.bind(service),
    getPullRequest: service.getPullRequest.bind(service),
    invalidateRepository: service.invalidateRepository.bind(service),
    invalidateIssues: service.invalidateIssues.bind(service),
    invalidateIssue: service.invalidateIssue.bind(service),
    invalidatePullRequests: service.invalidatePullRequests.bind(service),
    invalidatePullRequest: service.invalidatePullRequest.bind(service),
    clearAll: service.clearAll.bind(service),
  };
}
