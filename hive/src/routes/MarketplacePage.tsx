import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useUserStore, useMarketplaceModelsStore } from '@/stores';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import {
  MarketplaceModelCard,
  ModelUploadForm,
  ModelAnalytics,
  ModelPricingSettings,
  CommunityPrompts,
} from '@/components/marketplace';
import {
  MODEL_CATEGORY_LABELS,
  type ModelCategory,
  type MarketplaceModel,
  type MarketplaceSortBy,
  type UploadModelRequest,
} from '@/types/marketplace-models';
import { cn } from '@/lib/cn';

type Tab = 'browse' | 'my-models' | 'upload';
type ModelView = 'list' | 'grid';

const SORT_OPTIONS: { value: MarketplaceSortBy; label: string }[] = [
  { value: 'popular', label: 'Most Popular' },
  { value: 'rating', label: 'Highest Rated' },
  { value: 'newest', label: 'Newest' },
  { value: 'price_low', label: 'Lowest Price' },
  { value: 'price_high', label: 'Highest Price' },
];

const CATEGORIES = Object.entries(MODEL_CATEGORY_LABELS) as [ModelCategory, string][];

function FilterSidebar() {
  const { filters, setFilters, sortBy, setSortBy, resetFilters } = useMarketplaceModelsStore();
  const [localQuery, setLocalQuery] = useState(filters.query || '');

  const handleSearch = useCallback(() => {
    setFilters({ ...filters, query: localQuery || undefined });
  }, [filters, localQuery, setFilters]);

  return (
    <div className="bg-comqute-dark rounded-xl p-4 space-y-4">
      <h3 className="text-white font-semibold mb-3">Filters</h3>

      {/* Search */}
      <div>
        <label className="text-comqute-muted text-xs block mb-1">Search</label>
        <div className="flex gap-2">
          <input
            type="text"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="Search models..."
            className="flex-1 bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
            data-testid="marketplace-search-input"
          />
          <Button
            size="sm"
            variant="secondary"
            onClick={handleSearch}
            data-testid="marketplace-search-btn"
          >
            Search
          </Button>
        </div>
      </div>

      {/* Sort */}
      <div>
        <label className="text-comqute-muted text-xs block mb-1">Sort By</label>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as MarketplaceSortBy)}
          className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
          data-testid="marketplace-sort-select"
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {/* Category */}
      <div>
        <label className="text-comqute-muted text-xs block mb-1">Category</label>
        <select
          value={filters.category || ''}
          onChange={(e) =>
            setFilters({
              ...filters,
              category: e.target.value ? (e.target.value as ModelCategory) : undefined,
            })
          }
          className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
          data-testid="marketplace-category-select"
        >
          <option value="">All Categories</option>
          {CATEGORIES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {/* Base Model */}
      <div>
        <label className="text-comqute-muted text-xs block mb-1">Base Model</label>
        <select
          value={filters.baseModel || ''}
          onChange={(e) => setFilters({ ...filters, baseModel: e.target.value || undefined })}
          className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
          data-testid="marketplace-basemodel-select"
        >
          <option value="">All Base Models</option>
          <option value="SD 1.5">SD 1.5</option>
          <option value="SDXL">SDXL</option>
          <option value="Flux">Flux</option>
        </select>
      </div>

      {/* Min Rating */}
      <div>
        <label className="text-comqute-muted text-xs block mb-1">Minimum Rating</label>
        <select
          value={filters.minRating || ''}
          onChange={(e) =>
            setFilters({
              ...filters,
              minRating: e.target.value ? parseFloat(e.target.value) : undefined,
            })
          }
          className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
          data-testid="marketplace-rating-select"
        >
          <option value="">Any Rating</option>
          <option value="4.5">4.5+ ⭐</option>
          <option value="4.0">4.0+ ⭐</option>
          <option value="3.5">3.5+ ⭐</option>
          <option value="3.0">3.0+ ⭐</option>
        </select>
      </div>

      {/* Max Price */}
      <div>
        <label className="text-comqute-muted text-xs block mb-1">Max Price (credits)</label>
        <input
          type="number"
          min="0"
          value={filters.maxPrice || ''}
          onChange={(e) =>
            setFilters({
              ...filters,
              maxPrice: e.target.value ? parseInt(e.target.value) : undefined,
            })
          }
          placeholder="e.g., 200"
          className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
          data-testid="marketplace-maxprice-input"
        />
      </div>

      {/* Checkboxes */}
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm text-comqute-text cursor-pointer">
          <input
            type="checkbox"
            checked={filters.onlyInstalled || false}
            onChange={(e) =>
              setFilters({ ...filters, onlyInstalled: e.target.checked || undefined })
            }
            className="rounded"
            data-testid="marketplace-installed-checkbox"
          />
          Only Installed
        </label>
        <label className="flex items-center gap-2 text-sm text-comqute-text cursor-pointer">
          <input
            type="checkbox"
            checked={filters.onlyVerifiedCreators || false}
            onChange={(e) =>
              setFilters({ ...filters, onlyVerifiedCreators: e.target.checked || undefined })
            }
            className="rounded"
            data-testid="marketplace-verified-checkbox"
          />
          Verified Creators Only
        </label>
      </div>

      {/* Reset */}
      <Button
        variant="ghost"
        className="w-full"
        onClick={resetFilters}
        data-testid="marketplace-reset-filters-btn"
      >
        Reset Filters
      </Button>
    </div>
  );
}

function ModelDetailModal({
  model,
  onClose,
  onDownload,
  onEnable,
}: {
  model: MarketplaceModel;
  onClose: () => void;
  onDownload: (modelId: string) => void;
  onEnable: (modelId: string, enabled: boolean) => void;
}) {
  const [activeTab, setActiveTab] = useState<'overview' | 'prompts' | 'analytics' | 'pricing'>(
    'overview'
  );
  const userType = useUserStore((s) => s.userType);
  const { updatePricing } = useMarketplaceModelsStore();

  const isOwner = userType === 'developer'; // Simplified check

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="bg-comqute-dark border border-comqute-border rounded-xl w-full max-w-4xl max-h-[90vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        data-testid="model-detail-modal"
      >
        {/* Header */}
        <div className="p-6 border-b border-comqute-border">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                {model.name}
                {model.creator.isVerified && <span className="text-cyan-400 text-sm">✓</span>}
              </h2>
              <p className="text-comqute-muted mt-1">{model.tagline}</p>
            </div>
            <button
              onClick={onClose}
              className="text-comqute-muted hover:text-white transition-colors"
              data-testid="model-detail-close-btn"
            >
              ✕
            </button>
          </div>

          {/* Tabs */}
          <div className="flex gap-4 mt-4">
            <button
              onClick={() => setActiveTab('overview')}
              className={cn(
                'px-4 py-2 text-sm font-medium rounded-lg transition-colors',
                activeTab === 'overview'
                  ? 'bg-hive-surface text-white'
                  : 'text-comqute-muted hover:text-white'
              )}
              data-testid="model-detail-overview-tab"
            >
              Overview
            </button>
            <button
              onClick={() => setActiveTab('prompts')}
              className={cn(
                'px-4 py-2 text-sm font-medium rounded-lg transition-colors',
                activeTab === 'prompts'
                  ? 'bg-hive-surface text-white'
                  : 'text-comqute-muted hover:text-white'
              )}
              data-testid="model-detail-prompts-tab"
            >
              Community Prompts
            </button>
            {isOwner && (
              <>
                <button
                  onClick={() => setActiveTab('analytics')}
                  className={cn(
                    'px-4 py-2 text-sm font-medium rounded-lg transition-colors',
                    activeTab === 'analytics'
                      ? 'bg-hive-surface text-white'
                      : 'text-comqute-muted hover:text-white'
                  )}
                  data-testid="model-detail-analytics-tab"
                >
                  Analytics
                </button>
                <button
                  onClick={() => setActiveTab('pricing')}
                  className={cn(
                    'px-4 py-2 text-sm font-medium rounded-lg transition-colors',
                    activeTab === 'pricing'
                      ? 'bg-hive-surface text-white'
                      : 'text-comqute-muted hover:text-white'
                  )}
                  data-testid="model-detail-pricing-tab"
                >
                  Pricing
                </button>
              </>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto max-h-[calc(90vh-180px)]">
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Description */}
              <div>
                <h3 className="text-white font-semibold mb-2">Description</h3>
                <p className="text-comqute-text">{model.description}</p>
              </div>

              {/* Stats */}
              <div className="grid grid-cols-4 gap-4">
                <Card>
                  <CardContent className="pt-4 text-center">
                    <div className="text-2xl font-bold text-comqute-cyan">
                      {model.stats.totalGenerations.toLocaleString()}
                    </div>
                    <div className="text-xs text-comqute-muted">Total Generations</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-4 text-center">
                    <div className="text-2xl font-bold text-yellow-400">
                      {model.stats.averageRating.toFixed(1)} ⭐
                    </div>
                    <div className="text-xs text-comqute-muted">
                      {model.stats.ratingCount} Ratings
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-4 text-center">
                    <div className="text-2xl font-bold text-comqute-fuchsia">
                      {model.stats.activeWorkers}
                    </div>
                    <div className="text-xs text-comqute-muted">Active Workers</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-4 text-center">
                    <div className="text-2xl font-bold text-white">
                      {(model.stats.avgGenerationTimeMs / 1000).toFixed(2)}s
                    </div>
                    <div className="text-xs text-comqute-muted">Avg Latency</div>
                  </CardContent>
                </Card>
              </div>

              {/* Technical Details */}
              <div>
                <h3 className="text-white font-semibold mb-2">Technical Details</h3>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-comqute-muted">Base Model</span>
                    <span className="text-white">{model.baseModel}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-comqute-muted">Version</span>
                    <span className="text-white">{model.version}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-comqute-muted">File Size</span>
                    <span className="text-white">
                      {(model.sizeBytes / 1_000_000_000).toFixed(1)} GB
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-comqute-muted">Min VRAM</span>
                    <span className="text-white">{(model.minVramMb / 1024).toFixed(0)} GB</span>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-3 pt-4 border-t border-hive-border">
                {model.isInstalled ? (
                  <Button
                    variant={model.isEnabled ? 'danger' : 'primary'}
                    onClick={() => onEnable(model.id, !model.isEnabled)}
                    data-testid="model-detail-toggle-btn"
                  >
                    {model.isEnabled ? 'Disable Model' : 'Enable Model'}
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    onClick={() => onDownload(model.id)}
                    data-testid="model-detail-download-btn"
                  >
                    Download & Install ({(model.sizeBytes / 1_000_000_000).toFixed(1)} GB)
                  </Button>
                )}
                <Button
                  variant="secondary"
                  onClick={onClose}
                  data-testid="model-detail-close-btn-2"
                >
                  Close
                </Button>
              </div>
            </div>
          )}

          {activeTab === 'prompts' && (
            <CommunityPrompts modelId={model.id} modelName={model.name} isModelOwner={isOwner} />
          )}

          {activeTab === 'analytics' && isOwner && (
            <ModelAnalytics modelId={model.id} modelName={model.name} />
          )}

          {activeTab === 'pricing' && isOwner && (
            <ModelPricingSettings
              model={model}
              onSave={(pricing) => updatePricing(model.id, pricing)}
            />
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

export function MarketplacePage() {
  const userType = useUserStore((s) => s.userType);
  const resetUserType = useUserStore((s) => s.resetUserType);

  const {
    models,
    myModels,
    isLoading,
    isLoadingMyModels,
    error,
    total,
    page,
    hasMore,
    downloads,
    fetchModels,
    fetchMyModels,
    setPage,
    downloadModel,
    setModelEnabled,
    uploadModel,
  } = useMarketplaceModelsStore();

  const [activeTab, setActiveTab] = useState<Tab>('browse');
  const [viewMode, setViewMode] = useState<ModelView>('grid');
  const [selectedModel, setSelectedModel] = useState<MarketplaceModel | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    fetchModels();
    if (userType === 'developer') {
      fetchMyModels();
    }
  }, [fetchModels, fetchMyModels, userType]);

  const handleUpload = async (request: UploadModelRequest) => {
    setIsUploading(true);
    try {
      await uploadModel(request);
      setActiveTab('my-models');
    } finally {
      setIsUploading(false);
    }
  };

  const isDeveloper = userType === 'developer';

  return (
    <div className="min-h-screen bg-comqute-darker">
      {/* Header */}
      <header className="h-14 bg-comqute-dark border-b border-comqute-border flex items-center justify-between px-6">
        <div className="flex items-center gap-3">
          <span className="text-2xl font-bold text-gradient">Comqute</span>
          <span className="text-comqute-muted text-sm font-mono">/ Marketplace</span>
        </div>

        <div className="flex items-center gap-4">
          <span className="text-comqute-muted text-sm">{total} models available</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={resetUserType}
            className="text-comqute-muted hover:text-white"
            data-testid="marketplace-switch-role-btn"
          >
            Switch Role
          </Button>
        </div>
      </header>

      {/* Tab Navigation */}
      <div className="bg-comqute-dark border-b border-comqute-border px-6">
        <div className="flex gap-6">
          <button
            onClick={() => setActiveTab('browse')}
            className={cn(
              'py-4 text-sm font-medium border-b-2 transition-colors',
              activeTab === 'browse'
                ? 'border-hive-yellow text-white'
                : 'border-transparent text-comqute-muted hover:text-white'
            )}
            data-testid="marketplace-browse-tab"
          >
            Browse Models
          </button>
          {isDeveloper && (
            <>
              <button
                onClick={() => setActiveTab('my-models')}
                className={cn(
                  'py-4 text-sm font-medium border-b-2 transition-colors',
                  activeTab === 'my-models'
                    ? 'border-hive-yellow text-white'
                    : 'border-transparent text-comqute-muted hover:text-white'
                )}
                data-testid="marketplace-mymodels-tab"
              >
                My Models
                {myModels.length > 0 && (
                  <span className="ml-2 bg-hive-surface px-2 py-0.5 rounded text-xs">
                    {myModels.length}
                  </span>
                )}
              </button>
              <button
                onClick={() => setActiveTab('upload')}
                className={cn(
                  'py-4 text-sm font-medium border-b-2 transition-colors',
                  activeTab === 'upload'
                    ? 'border-hive-yellow text-white'
                    : 'border-transparent text-comqute-muted hover:text-white'
                )}
                data-testid="marketplace-upload-tab"
              >
                Upload Model
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Content */}
      <main className="p-6">
        <div className="max-w-7xl mx-auto">
          {/* Browse Tab */}
          {activeTab === 'browse' && (
            <div className="grid grid-cols-[280px_1fr] gap-6">
              {/* Sidebar */}
              <FilterSidebar />

              {/* Models Grid */}
              <div className="space-y-4">
                {/* View Toggle */}
                <div className="flex items-center justify-between">
                  <div className="text-sm text-comqute-muted">
                    Showing {models.length} of {total} models
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
                      onClick={() => setViewMode('grid')}
                      data-testid="marketplace-grid-view-btn"
                    >
                      Grid
                    </Button>
                    <Button
                      size="sm"
                      variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                      onClick={() => setViewMode('list')}
                      data-testid="marketplace-list-view-btn"
                    >
                      List
                    </Button>
                  </div>
                </div>

                {/* Loading State */}
                {isLoading && models.length === 0 ? (
                  <div className="flex items-center justify-center py-12">
                    <Spinner size="lg" />
                  </div>
                ) : error ? (
                  <Card>
                    <CardContent className="text-center py-12">
                      <p className="text-red-400 mb-4">{error}</p>
                      <Button
                        variant="secondary"
                        onClick={fetchModels}
                        data-testid="marketplace-retry-btn"
                      >
                        Retry
                      </Button>
                    </CardContent>
                  </Card>
                ) : models.length === 0 ? (
                  <Card>
                    <CardContent className="text-center py-12 text-comqute-muted">
                      No models found matching your criteria.
                    </CardContent>
                  </Card>
                ) : (
                  <>
                    {/* Models */}
                    <div
                      className={cn(viewMode === 'grid' ? 'grid grid-cols-2 gap-4' : 'space-y-3')}
                    >
                      {models.map((model) => (
                        <MarketplaceModelCard
                          key={model.id}
                          model={model}
                          download={downloads[model.id]}
                          onSelect={setSelectedModel}
                          onDownload={downloadModel}
                          onEnable={setModelEnabled}
                          compact={viewMode === 'list'}
                        />
                      ))}
                    </div>

                    {/* Pagination */}
                    {(page > 1 || hasMore) && (
                      <div className="flex justify-center gap-4 mt-6">
                        <Button
                          variant="secondary"
                          disabled={page === 1}
                          onClick={() => setPage(page - 1)}
                          data-testid="marketplace-prev-btn"
                        >
                          Previous
                        </Button>
                        <span className="text-comqute-muted flex items-center">Page {page}</span>
                        <Button
                          variant="secondary"
                          disabled={!hasMore}
                          onClick={() => setPage(page + 1)}
                          data-testid="marketplace-next-btn"
                        >
                          Next
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* My Models Tab */}
          {activeTab === 'my-models' && isDeveloper && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-white">Your Models</h2>
                <Button
                  variant="primary"
                  onClick={() => setActiveTab('upload')}
                  data-testid="marketplace-upload-new-btn"
                >
                  Upload New Model
                </Button>
              </div>

              {isLoadingMyModels ? (
                <div className="flex items-center justify-center py-12">
                  <Spinner size="lg" />
                </div>
              ) : myModels.length === 0 ? (
                <Card>
                  <CardContent className="text-center py-12">
                    <div className="text-4xl mb-4">📦</div>
                    <h3 className="text-white font-semibold mb-2">No models yet</h3>
                    <p className="text-comqute-muted mb-4">
                      Start by uploading your first fine-tuned model to the marketplace.
                    </p>
                    <Button
                      variant="primary"
                      onClick={() => setActiveTab('upload')}
                      data-testid="marketplace-upload-first-btn"
                    >
                      Upload Your First Model
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  {myModels.map((model) => (
                    <MarketplaceModelCard
                      key={model.id}
                      model={model}
                      download={downloads[model.id]}
                      onSelect={setSelectedModel}
                      onDownload={downloadModel}
                      onEnable={setModelEnabled}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Upload Tab */}
          {activeTab === 'upload' && isDeveloper && (
            <div className="max-w-2xl mx-auto py-6">
              <ModelUploadForm
                onSubmit={handleUpload}
                onCancel={() => setActiveTab('browse')}
                isLoading={isUploading}
              />
            </div>
          )}
        </div>
      </main>

      {/* Model Detail Modal */}
      <AnimatePresence>
        {selectedModel && (
          <ModelDetailModal
            model={selectedModel}
            onClose={() => setSelectedModel(null)}
            onDownload={downloadModel}
            onEnable={setModelEnabled}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
