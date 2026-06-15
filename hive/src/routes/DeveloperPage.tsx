import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useUserStore, useMarketplaceStore } from '@/stores';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { FilterSidebar, FormSelect, FormCheckbox } from '@/components/ui/form';
import {
  useJobSubmissionStore,
  getSubmittableModels,
  supportsNegativePrompt,
  getEstimateForModel,
} from '@/stores/job-submission-store';
import { formatPrice, type ModelType } from '@/lib/model-catalog';
import type { MarketplaceWorker, SortBy } from '@/types/marketplace';

// ============================================================================
// Generation Form
// ============================================================================

function GenerateSection() {
  const {
    coordinatorUrl,
    apiKey,
    prompt,
    negativePrompt,
    modelType,
    width,
    height,
    steps,
    cfgScale,
    status,
    jobId,
    error,
    estimatedCost,
    resultImageUrl,
    setCoordinatorUrl,
    setApiKey,
    setPrompt,
    setNegativePrompt,
    setModelType,
    setWidth,
    setHeight,
    setSteps,
    setCfgScale,
    submitJob,
    reset,
  } = useJobSubmissionStore();

  const models = getSubmittableModels();
  const showNegativePrompt = supportsNegativePrompt(modelType);
  const isSubmitting = status === 'submitting';
  const isRunning = ['pending', 'assigned', 'processing'].includes(status);
  const estimate = getEstimateForModel(modelType);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>Generate Image</span>
          {status !== 'idle' && (
            <Button size="sm" variant="ghost" onClick={reset}>
              Reset
            </Button>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {/* API Key (collapsible) */}
          <details className="group">
            <summary className="text-comqute-muted text-sm cursor-pointer hover:text-comqute-text">
              API Configuration {apiKey ? '(configured)' : '(required)'}
            </summary>
            <div className="mt-2 space-y-2">
              <div>
                <label className="text-comqute-muted text-xs block mb-1">Coordinator URL</label>
                <input
                  type="text"
                  value={coordinatorUrl}
                  onChange={(e) => setCoordinatorUrl(e.target.value)}
                  className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white font-mono"
                  placeholder="http://localhost:8000"
                />
              </div>
              <div>
                <label className="text-comqute-muted text-xs block mb-1">API Key</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white font-mono"
                  placeholder="hive_xxxx..."
                />
              </div>
            </div>
          </details>

          {/* Prompt */}
          <div>
            <label className="text-comqute-muted text-xs block mb-1">Prompt</label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white resize-none"
              placeholder="Describe the image you want to generate..."
              disabled={isRunning}
            />
          </div>

          {/* Negative prompt (only for CFG > 1 models that support it) */}
          {showNegativePrompt && (
            <div>
              <label className="text-comqute-muted text-xs block mb-1">
                Negative Prompt (optional)
              </label>
              <input
                type="text"
                value={negativePrompt}
                onChange={(e) => setNegativePrompt(e.target.value)}
                className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
                placeholder="blurry, low quality, distorted..."
                disabled={isRunning}
              />
            </div>
          )}

          {/* Model + Parameters */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-comqute-muted text-xs block mb-1">Model</label>
              <select
                value={modelType}
                onChange={(e) => setModelType(e.target.value as ModelType)}
                className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
                disabled={isRunning}
              >
                {models.map((m) => (
                  <option key={m.id} value={m.type}>
                    {m.name} ({Math.round(m.minVramMb / 1024)}GB+)
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-comqute-muted text-xs block mb-1">Width</label>
                <input
                  type="number"
                  value={width}
                  onChange={(e) => setWidth(parseInt(e.target.value) || 512)}
                  min={256}
                  max={2048}
                  step={64}
                  className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
                  disabled={isRunning}
                />
              </div>
              <div>
                <label className="text-comqute-muted text-xs block mb-1">Height</label>
                <input
                  type="number"
                  value={height}
                  onChange={(e) => setHeight(parseInt(e.target.value) || 512)}
                  min={256}
                  max={2048}
                  step={64}
                  className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
                  disabled={isRunning}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-comqute-muted text-xs block mb-1">Steps</label>
              <input
                type="number"
                value={steps}
                onChange={(e) => setSteps(parseInt(e.target.value) || 4)}
                min={1}
                max={100}
                className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
                disabled={isRunning}
              />
            </div>
            <div>
              <label className="text-comqute-muted text-xs block mb-1">CFG Scale</label>
              <input
                type="number"
                value={cfgScale}
                onChange={(e) => setCfgScale(parseFloat(e.target.value) || 1.0)}
                min={1}
                max={30}
                step={0.5}
                className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
                disabled={isRunning}
              />
            </div>
          </div>

          {/* Pre-submission estimate (per-image price + typical queue time) */}
          {estimate && (
            <div className="flex items-center justify-between rounded-lg bg-comqute-darker px-3 py-2 text-sm">
              <span className="text-comqute-muted">Estimated cost</span>
              <span className="text-white">
                <span className="font-mono">~{formatPrice(estimate.pricePerImage)}</span>
                <span className="text-comqute-muted"> / image</span>
                <span className="text-comqute-muted"> · ~{estimate.avgQueueTime}s queue</span>
              </span>
            </div>
          )}

          {/* Submit button */}
          <Button
            variant="primary"
            className="w-full"
            onClick={submitJob}
            disabled={isSubmitting || isRunning || !prompt.trim()}
          >
            {isSubmitting
              ? 'Submitting...'
              : isRunning
                ? `${status.charAt(0).toUpperCase() + status.slice(1)}...`
                : 'Generate Image'}
          </Button>

          {/* Status display */}
          {error && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-sm text-red-400">
              {error}
            </div>
          )}

          {jobId && (
            <div className="bg-comqute-darker rounded-lg p-3 text-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-comqute-muted">Job ID:</span>
                <span className="text-white font-mono text-xs">{jobId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-comqute-muted">Status:</span>
                <span
                  className={
                    status === 'completed'
                      ? 'text-status-earning'
                      : status === 'failed'
                        ? 'text-red-400'
                        : 'text-comqute-cyan'
                  }
                >
                  {status}
                </span>
              </div>
              {estimatedCost !== null && (
                <div className="flex justify-between">
                  <span className="text-comqute-muted">Cost:</span>
                  <span className="text-white">{estimatedCost} credits</span>
                </div>
              )}
            </div>
          )}

          {/* Result image */}
          {status === 'completed' && resultImageUrl && (
            <div className="rounded-lg overflow-hidden border border-comqute-border">
              <img src={resultImageUrl} alt="Generated image" className="w-full h-auto" />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Worker Browser (existing, now collapsible)
// ============================================================================

function WorkerCard({ worker }: { worker: MarketplaceWorker }) {
  const priceUsd = worker.pricePerImage * 0.0001;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="card-glow"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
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
        </div>
      </div>
    </motion.div>
  );
}

const WORKER_SORT_OPTIONS = [
  { value: 'reputation_desc', label: 'Best Reputation' },
  { value: 'price_asc', label: 'Lowest Price' },
  { value: 'price_desc', label: 'Highest Price' },
  { value: 'latency_asc', label: 'Fastest Response' },
  { value: 'jobs_completed_desc', label: 'Most Jobs Completed' },
];

function FilterPanel() {
  const { filters, setFilters, sortBy, setSortBy } = useMarketplaceStore();
  const [localFilters, setLocalFilters] = useState(filters);

  const handleApplyFilters = () => {
    setFilters(localFilters);
  };

  return (
    <FilterSidebar>
      <FormSelect
        label="Sort By"
        value={sortBy}
        onChange={(e) => setSortBy(e.target.value as SortBy)}
        options={WORKER_SORT_OPTIONS}
      />

      <FormCheckbox
        label="Only Online Workers"
        checked={localFilters.onlyOnline ?? true}
        onChange={(e) => setLocalFilters({ ...localFilters, onlyOnline: e.target.checked })}
      />

      <Button variant="primary" className="w-full" onClick={handleApplyFilters}>
        Apply Filters
      </Button>
    </FilterSidebar>
  );
}

// ============================================================================
// Main Developer Page
// ============================================================================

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

  const [showWorkers, setShowWorkers] = useState(false);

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
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Generation form - primary focus */}
          <GenerateSection />

          {/* Worker browser - collapsible */}
          <Card>
            <CardHeader>
              <CardTitle>
                <button
                  onClick={() => setShowWorkers(!showWorkers)}
                  className="flex items-center gap-2 w-full text-left"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className={`w-4 h-4 transition-transform ${showWorkers ? 'rotate-90' : ''}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                  <span>
                    Available Workers{' '}
                    <span className="text-comqute-muted font-normal text-sm">({total} total)</span>
                  </span>
                </button>
              </CardTitle>
            </CardHeader>
            {showWorkers && (
              <CardContent>
                <div className="grid grid-cols-[200px_1fr] gap-4">
                  <FilterPanel />
                  <div>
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
                      <div className="text-center py-8 text-comqute-muted">No workers found.</div>
                    ) : (
                      <>
                        <div className="space-y-3">
                          {workers.map((worker) => (
                            <WorkerCard key={worker.id} worker={worker} />
                          ))}
                        </div>
                        {(page > 1 || hasMore) && (
                          <div className="flex justify-center gap-4 mt-6">
                            <Button
                              variant="secondary"
                              disabled={page === 1}
                              onClick={() => setPage(page - 1)}
                            >
                              Previous
                            </Button>
                            <span className="text-comqute-muted flex items-center">
                              Page {page}
                            </span>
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
                  </div>
                </div>
              </CardContent>
            )}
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
                <div className="text-comqute-text pl-4">-H "Content-Type: application/json" \</div>
                <div className="text-comqute-text pl-4">-d '{'{'}</div>
                <div className="text-comqute-text pl-8">"model": "flux-schnell",</div>
                <div className="text-comqute-text pl-8">
                  "prompt": "a beautiful sunset over mountains",
                </div>
                <div className="text-comqute-text pl-8">"width": 1024,</div>
                <div className="text-comqute-text pl-8">"height": 1024</div>
                <div className="text-comqute-text pl-4">{'}'}'</div>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
