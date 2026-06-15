import { useEffect, useState } from 'react';
import {
  useCacheStore,
  useCacheMetrics,
  useCacheOperations,
  selectHitRate,
  selectTotalEntries,
  selectIsEnabled,
} from '@/stores';
import { cn } from '@/lib/cn';
import type { CacheMetrics } from '@/types/cache';

/** Human-friendly label for each known cache namespace. */
const NAMESPACE_LABELS: Record<string, string> = {
  github: 'GitHub API',
  taskOutputs: 'Task Outputs',
  api: 'API Responses',
  user: 'User Data',
};

/** Format a byte count into a readable string (B / KB / MB). */
function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Format a percentage (0-100) with one decimal. */
function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

interface StatCardProps {
  label: string;
  value: string;
  accent?: 'cyan' | 'fuchsia' | 'default';
}

function StatCard({ label, value, accent = 'default' }: StatCardProps) {
  return (
    <div className="p-density-md rounded-lg bg-comqute-surface border border-comqute-border">
      <p className="text-fluid-xs text-comqute-muted uppercase tracking-wide">{label}</p>
      <p
        className={cn(
          'text-fluid-2xl font-bold mt-density-xs',
          accent === 'cyan' && 'text-comqute-cyan',
          accent === 'fuchsia' && 'text-comqute-fuchsia',
          accent === 'default' && 'text-white'
        )}
      >
        {value}
      </p>
    </div>
  );
}

interface NamespaceRowProps {
  name: string;
  metrics: CacheMetrics;
}

function NamespaceRow({ name, metrics }: NamespaceRowProps) {
  const label = NAMESPACE_LABELS[name] ?? name;
  return (
    <div
      className="p-density-md rounded-lg bg-comqute-surface border border-comqute-border"
      data-testid={`cache-namespace-${name}`}
    >
      <div className="flex items-center justify-between mb-density-sm">
        <span className="text-fluid-base font-medium text-white">{label}</span>
        <span className="text-fluid-sm text-comqute-cyan">{formatPercent(metrics.hitRate)} hit</span>
      </div>
      <div className="grid grid-cols-3 gap-density-md text-fluid-sm">
        <div>
          <span className="block text-comqute-muted text-fluid-xs">Entries</span>
          <span className="text-white">{metrics.entries}</span>
        </div>
        <div>
          <span className="block text-comqute-muted text-fluid-xs">Memory</span>
          <span className="text-white">{formatBytes(metrics.memoryEstimateBytes)}</span>
        </div>
        <div>
          <span className="block text-comqute-muted text-fluid-xs">Evictions</span>
          <span className="text-white">{metrics.evictions}</span>
        </div>
      </div>
    </div>
  );
}

export function CacheSection() {
  const { metrics, refreshMetrics, resetMetrics } = useCacheMetrics();
  const { cleanup, invalidateAll, clear } = useCacheOperations();

  const hitRate = useCacheStore(selectHitRate);
  const totalEntries = useCacheStore(selectTotalEntries);
  const isEnabled = useCacheStore(selectIsEnabled);
  const setEnabled = useCacheStore((s) => s.setEnabled);
  const service = useCacheStore((s) => s.service);

  // Last action feedback (e.g. "Cleared cache", "Removed 4 stale entries").
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Keep metrics fresh while this panel is mounted.
  useEffect(() => {
    refreshMetrics();
    const interval = setInterval(() => {
      refreshMetrics();
    }, 3000);
    return () => clearInterval(interval);
  }, [refreshMetrics]);

  const namespaceEntries = Object.entries(metrics.byNamespace);
  const isReady = service !== null;

  const handleCleanup = () => {
    const evicted = cleanup();
    setStatusMessage(
      evicted > 0 ? `Removed ${evicted} expired ${evicted === 1 ? 'entry' : 'entries'}` : 'No expired entries to remove'
    );
  };

  const handleClear = () => {
    clear();
    setStatusMessage('Cache cleared');
  };

  const handleInvalidateAll = () => {
    const result = invalidateAll({ type: 'all' });
    setStatusMessage(
      `Invalidated ${result.invalidatedCount} ${result.invalidatedCount === 1 ? 'entry' : 'entries'}`
    );
    refreshMetrics();
  };

  const handleResetMetrics = () => {
    resetMetrics();
    setStatusMessage('Metrics reset');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-fluid-xl font-semibold text-white mb-density-sm">Cache &amp; Storage</h2>
        <p className="text-fluid-sm text-comqute-muted">
          Cached GitHub and task data keeps the app fast and reduces network calls. Inspect cache
          performance and reclaim storage here.
        </p>
      </div>

      {/* Enable toggle */}
      <button
        onClick={() => setEnabled(!isEnabled)}
        data-testid="cache-enabled-toggle-btn"
        role="switch"
        aria-checked={isEnabled}
        className={cn(
          'w-full p-density-md rounded-lg text-left',
          'transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]',
          'border-2',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-dark',
          'hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99]',
          isEnabled
            ? 'border-comqute-fuchsia bg-comqute-fuchsia/10'
            : 'border-comqute-border bg-comqute-surface hover:border-comqute-cyan/30 hover:bg-comqute-card'
        )}
      >
        <div className="flex items-center justify-between">
          <div>
            <span className="text-fluid-base font-medium text-white">Enable caching</span>
            <p className="text-fluid-sm text-comqute-muted mt-density-xs">
              When disabled, the app always fetches fresh data and ignores the cache.
            </p>
          </div>
          <div
            className={cn(
              'w-12 h-6 rounded-full p-1 transition-colors duration-200 flex-shrink-0',
              isEnabled ? 'bg-comqute-fuchsia' : 'bg-comqute-border'
            )}
          >
            <div
              className={cn(
                'w-4 h-4 rounded-full bg-white transition-transform duration-200',
                isEnabled ? 'translate-x-6' : 'translate-x-0'
              )}
            />
          </div>
        </div>
      </button>

      {!isReady ? (
        // Loading state - cache service not yet initialized
        <div
          className="p-density-lg rounded-lg bg-comqute-surface border border-comqute-border text-center"
          data-testid="cache-loading"
        >
          <p className="text-fluid-sm text-comqute-muted">Initializing cache metrics…</p>
        </div>
      ) : (
        <>
          {/* Overall metrics */}
          <div className="space-y-4">
            <h3 className="text-fluid-lg font-medium text-white">Performance</h3>
            <div className="grid grid-cols-2 gap-density-md">
              <StatCard label="Hit Rate" value={formatPercent(hitRate)} accent="cyan" />
              <StatCard label="Total Entries" value={String(totalEntries)} accent="fuchsia" />
              <StatCard label="Hits" value={String(metrics.totalHits)} />
              <StatCard label="Misses" value={String(metrics.totalMisses)} />
            </div>
          </div>

          {/* Per-namespace breakdown */}
          <div className="space-y-4 pt-density-lg border-t border-comqute-border">
            <h3 className="text-fluid-lg font-medium text-white">By Namespace</h3>
            {totalEntries === 0 || namespaceEntries.length === 0 ? (
              <div
                className="p-density-lg rounded-lg bg-comqute-surface/50 border border-comqute-border/50 text-center"
                data-testid="cache-empty"
              >
                <p className="text-fluid-sm text-comqute-muted">
                  No cached data yet. Entries will appear here as you browse GitHub and run tasks.
                </p>
              </div>
            ) : (
              <div className="grid gap-density-md">
                {namespaceEntries.map(([name, nsMetrics]) => (
                  <NamespaceRow key={name} name={name} metrics={nsMetrics} />
                ))}
              </div>
            )}
          </div>

          {/* Management actions */}
          <div className="space-y-4 pt-density-lg border-t border-comqute-border">
            <h3 className="text-fluid-lg font-medium text-white">Manage</h3>
            <div className="flex flex-wrap gap-density-md">
              <button
                type="button"
                onClick={handleCleanup}
                data-testid="cache-cleanup-btn"
                className="px-density-md py-density-sm text-fluid-sm bg-comqute-surface border border-comqute-border text-white rounded-lg font-medium transition-all duration-200 hover:border-comqute-cyan/30 hover:bg-comqute-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan"
              >
                Run cleanup
              </button>
              <button
                type="button"
                onClick={handleInvalidateAll}
                data-testid="cache-invalidate-btn"
                className="px-density-md py-density-sm text-fluid-sm bg-comqute-surface border border-comqute-border text-white rounded-lg font-medium transition-all duration-200 hover:border-comqute-cyan/30 hover:bg-comqute-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan"
              >
                Invalidate all
              </button>
              <button
                type="button"
                onClick={handleResetMetrics}
                data-testid="cache-reset-metrics-btn"
                className="px-density-md py-density-sm text-fluid-sm bg-comqute-surface border border-comqute-border text-white rounded-lg font-medium transition-all duration-200 hover:border-comqute-cyan/30 hover:bg-comqute-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan"
              >
                Reset metrics
              </button>
              <button
                type="button"
                onClick={handleClear}
                data-testid="cache-clear-btn"
                className="px-density-md py-density-sm text-fluid-sm bg-comqute-fuchsia text-comqute-darker rounded-lg font-medium transition-all duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-fuchsia focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-dark"
              >
                Clear cache
              </button>
            </div>

            {statusMessage && (
              <div
                className="p-density-md rounded-lg bg-comqute-cyan/10 border border-comqute-cyan/30"
                data-testid="cache-status-message"
                role="status"
                aria-live="polite"
              >
                <span className="text-fluid-sm font-medium text-comqute-cyan">{statusMessage}</span>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
