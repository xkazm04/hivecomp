import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useUserStore, useMarketplaceStore } from '@/stores';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { BudgetEstimator } from '@/components/dashboard/BudgetEstimator';
import { CommandLogViewer } from '@/components/dashboard/CommandLogViewer';
import type { MarketplaceWorker, SortBy } from '@/types/marketplace';

function WorkerCard({ worker }: { worker: MarketplaceWorker }) {
  // Convert credits to USD (assuming 1 credit = $0.0001)
  const priceUsd = worker.pricePerImage * 0.0001;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="card-glow"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          {/* Status indicator */}
          <div
            className={`w-3 h-3 rounded-full ${
              worker.isOnline
                ? worker.isAvailable
                  ? 'bg-status-earning animate-pulse'
                  : 'bg-yellow-500'
                : 'bg-status-offline'
            }`}
            title={
              worker.isOnline
                ? worker.isAvailable
                  ? 'Online & Available'
                  : 'Online (Busy)'
                : 'Offline'
            }
          />

          {/* Worker info */}
          <div>
            <h3 className="text-white font-semibold font-mono text-sm">
              {worker.nodeId.slice(0, 12)}...
            </h3>
            <p className="text-comqute-muted text-sm">
              {worker.gpuName || 'Unknown GPU'} -{' '}
              {worker.gpuVramMb ? `${Math.round(worker.gpuVramMb / 1024)}GB` : '?'} VRAM
            </p>
          </div>
        </div>

        {/* Stats */}
        <div className="flex items-center gap-6 text-sm">
          <div className="text-center">
            <div className="text-comqute-cyan font-mono font-bold">${priceUsd.toFixed(4)}</div>
            <div className="text-comqute-muted text-xs">per image</div>
          </div>

          <div className="text-center">
            <div className="text-comqute-fuchsia font-bold">
              {worker.reputationScore.toFixed(1)}
            </div>
            <div className="text-comqute-muted text-xs">rating</div>
          </div>

          <div className="text-center">
            <div className="text-white font-mono">
              {worker.avgGenerationTimeMs ? `${worker.avgGenerationTimeMs}ms` : 'N/A'}
            </div>
            <div className="text-comqute-muted text-xs">avg latency</div>
          </div>

          <div className="text-center">
            <div className="text-white font-mono">{worker.totalJobsCompleted.toLocaleString()}</div>
            <div className="text-comqute-muted text-xs">jobs</div>
          </div>

          <Button size="sm" variant="secondary" className="ml-4">
            Select
          </Button>
        </div>
      </div>
    </motion.div>
  );
}

function FilterPanel() {
  const { filters, setFilters, sortBy, setSortBy } = useMarketplaceStore();
  const [localFilters, setLocalFilters] = useState(filters);

  const handleApplyFilters = () => {
    setFilters(localFilters);
  };

  return (
    <div className="bg-comqute-dark rounded-xl p-4 space-y-4">
      <h3 className="text-white font-semibold mb-3">Filters</h3>

      {/* Sort */}
      <div>
        <label className="text-comqute-muted text-xs block mb-1">Sort By</label>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortBy)}
          className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
        >
          <option value="reputation_desc">Best Reputation</option>
          <option value="price_asc">Lowest Price</option>
          <option value="price_desc">Highest Price</option>
          <option value="latency_asc">Fastest Response</option>
          <option value="jobs_completed_desc">Most Jobs Completed</option>
        </select>
      </div>

      {/* Min Reputation */}
      <div>
        <label className="text-comqute-muted text-xs block mb-1">Min Reputation</label>
        <input
          type="number"
          min="0"
          max="5"
          step="0.1"
          value={localFilters.minReputation || ''}
          onChange={(e) =>
            setLocalFilters({
              ...localFilters,
              minReputation: e.target.value ? parseFloat(e.target.value) : undefined,
            })
          }
          placeholder="e.g., 4.0"
          className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
        />
      </div>

      {/* Max Price */}
      <div>
        <label className="text-comqute-muted text-xs block mb-1">Max Price (credits)</label>
        <input
          type="number"
          min="0"
          value={localFilters.maxPrice || ''}
          onChange={(e) =>
            setLocalFilters({
              ...localFilters,
              maxPrice: e.target.value ? parseInt(e.target.value) : undefined,
            })
          }
          placeholder="e.g., 20"
          className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
        />
      </div>

      {/* Max Latency */}
      <div>
        <label className="text-comqute-muted text-xs block mb-1">Max Latency (ms)</label>
        <input
          type="number"
          min="0"
          value={localFilters.maxLatencyMs || ''}
          onChange={(e) =>
            setLocalFilters({
              ...localFilters,
              maxLatencyMs: e.target.value ? parseInt(e.target.value) : undefined,
            })
          }
          placeholder="e.g., 2000"
          className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
        />
      </div>

      {/* Min VRAM */}
      <div>
        <label className="text-comqute-muted text-xs block mb-1">Min VRAM (GB)</label>
        <input
          type="number"
          min="0"
          value={localFilters.minVramMb ? localFilters.minVramMb / 1024 : ''}
          onChange={(e) =>
            setLocalFilters({
              ...localFilters,
              minVramMb: e.target.value ? parseInt(e.target.value) * 1024 : undefined,
            })
          }
          placeholder="e.g., 8"
          className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
        />
      </div>

      {/* GPU Vendor */}
      <div>
        <label className="text-comqute-muted text-xs block mb-1">GPU Vendor</label>
        <select
          value={localFilters.gpuVendor || ''}
          onChange={(e) =>
            setLocalFilters({ ...localFilters, gpuVendor: e.target.value || undefined })
          }
          className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
        >
          <option value="">Any</option>
          <option value="nvidia">NVIDIA</option>
          <option value="amd">AMD</option>
        </select>
      </div>

      {/* Online Only */}
      <label className="flex items-center gap-2 text-sm text-comqute-text cursor-pointer">
        <input
          type="checkbox"
          checked={localFilters.onlyOnline ?? true}
          onChange={(e) => setLocalFilters({ ...localFilters, onlyOnline: e.target.checked })}
          className="rounded"
        />
        Only Online Workers
      </label>

      {/* Available Only */}
      <label className="flex items-center gap-2 text-sm text-comqute-text cursor-pointer">
        <input
          type="checkbox"
          checked={localFilters.onlyAvailable ?? false}
          onChange={(e) => setLocalFilters({ ...localFilters, onlyAvailable: e.target.checked })}
          className="rounded"
        />
        Only Available (Not Busy)
      </label>

      <Button variant="primary" className="w-full" onClick={handleApplyFilters}>
        Apply Filters
      </Button>
    </div>
  );
}

export function DeveloperPage() {
  const resetUserType = useUserStore((s) => s.resetUserType);
  const {
    workers,
    stats,
    isLoading,
    error,
    total,
    page,
    hasMore,
    fetchWorkers,
    fetchStats,
    setPage,
  } = useMarketplaceStore();

  // Fetch data on mount
  useEffect(() => {
    fetchWorkers();
    fetchStats();
  }, [fetchWorkers, fetchStats]);

  return (
    <div className="min-h-screen bg-comqute-darker">
      {/* Header */}
      <header className="h-14 bg-comqute-dark border-b border-comqute-border flex items-center justify-between px-6">
        <div className="flex items-center gap-3">
          <span className="text-2xl font-bold text-gradient">Comqute</span>
          <span className="text-comqute-muted text-sm font-mono">/ Developer</span>
        </div>

        <div className="flex items-center gap-4">
          <span className="text-comqute-muted text-sm">
            <span className="text-status-earning">●</span> {stats?.onlineWorkers ?? '...'} workers
            online
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={resetUserType}
            className="text-comqute-muted hover:text-white"
          >
            Switch Role
          </Button>
        </div>
      </header>

      {/* Main content */}
      <main className="p-6">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-[280px_1fr_320px] gap-6">
            {/* Left sidebar - Filters */}
            <div>
              <FilterPanel />
            </div>

            {/* Right content */}
            <div className="space-y-6">
              {/* Stats overview */}
              <div className="grid grid-cols-4 gap-4">
                <Card>
                  <CardContent className="pt-4">
                    <div className="text-comqute-muted text-sm mb-1">Total Workers</div>
                    <div className="text-2xl font-bold text-white">
                      {stats?.totalWorkers ?? '...'}
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-4">
                    <div className="text-comqute-muted text-sm mb-1">Avg Price</div>
                    <div className="text-2xl font-bold text-comqute-cyan">
                      {stats ? `$${(stats.avgPricePerImage * 0.0001).toFixed(4)}` : '...'}
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-4">
                    <div className="text-comqute-muted text-sm mb-1">Total VRAM</div>
                    <div className="text-2xl font-bold text-comqute-fuchsia">
                      {stats ? `${stats.totalVramGb.toFixed(1)} GB` : '...'}
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-4">
                    <div className="text-comqute-muted text-sm mb-1">Avg Latency</div>
                    <div className="text-2xl font-bold text-white">
                      {stats?.avgLatencyMs ? `${(stats.avgLatencyMs / 1000).toFixed(1)}s` : 'N/A'}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Workers list */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <span>
                      Available Workers{' '}
                      <span className="text-comqute-muted font-normal text-sm">
                        ({total} total)
                      </span>
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <div className="text-center py-8 text-comqute-muted">Loading workers...</div>
                  ) : error ? (
                    <div className="text-center py-8">
                      <p className="text-red-400 mb-4">{error}</p>
                      <Button variant="secondary" onClick={fetchWorkers}>
                        Retry
                      </Button>
                    </div>
                  ) : workers.length === 0 ? (
                    <div className="text-center py-8 text-comqute-muted">
                      No workers found matching your criteria.
                      <br />
                      <span className="text-sm">
                        Try adjusting your filters or check back later.
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-4">
                        {workers.map((worker) => (
                          <WorkerCard key={worker.id} worker={worker} />
                        ))}
                      </div>

                      {/* Pagination */}
                      {(page > 1 || hasMore) && (
                        <div className="flex justify-center gap-4 mt-6">
                          <Button
                            variant="secondary"
                            disabled={page === 1}
                            onClick={() => setPage(page - 1)}
                          >
                            Previous
                          </Button>
                          <span className="text-comqute-muted flex items-center">Page {page}</span>
                          <Button
                            variant="secondary"
                            disabled={!hasMore}
                            onClick={() => setPage(page + 1)}
                          >
                            Next
                          </Button>
                        </div>
                      )}
                    </>
                  )}
                </CardContent>
              </Card>

              {/* API Section */}
              <Card>
                <CardHeader>
                  <CardTitle>API Access</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="bg-comqute-darker rounded-xl p-4 font-mono text-sm">
                    <div className="text-comqute-muted mb-2">
                      # Generate an image using the Comqute API
                    </div>
                    <div className="text-comqute-cyan">
                      curl -X POST http://localhost:8000/v1/jobs \
                    </div>
                    <div className="text-comqute-text pl-4">-H "X-API-Key: YOUR_API_KEY" \</div>
                    <div className="text-comqute-text pl-4">
                      -H "Content-Type: application/json" \
                    </div>
                    <div className="text-comqute-text pl-4">-d '{'{'}</div>
                    <div className="text-comqute-text pl-8">"model": "sdxl-turbo",</div>
                    <div className="text-comqute-text pl-8">
                      "prompt": "a beautiful sunset over mountains",
                    </div>
                    <div className="text-comqute-text pl-8">"width": 1024,</div>
                    <div className="text-comqute-text pl-8">"height": 1024</div>
                    <div className="text-comqute-text pl-4">{'}'}'</div>
                  </div>
                  <div className="mt-4 flex gap-4">
                    <Button variant="primary" data-testid="get-api-key-btn">
                      Get API Key
                    </Button>
                    <Button variant="secondary" data-testid="view-docs-btn">
                      View Documentation
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Command Log Viewer - Developer Tools */}
              <CommandLogViewer />
            </div>

            {/* Right sidebar - Budget Estimator */}
            <div>
              <BudgetEstimator />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
