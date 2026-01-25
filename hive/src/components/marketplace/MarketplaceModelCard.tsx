import { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/ProgressBar';
import {
  formatCreditsToUsd,
  getCategoryIcon,
  getAccessTypeLabel,
  getAccessTypeColor,
  MODEL_CATEGORY_LABELS,
  type MarketplaceModel,
  type MarketplaceModelDownload,
} from '@/types/marketplace-models';
import { useModelComparisonStore, MAX_COMPARISON_MODELS } from '@/stores/model-comparison-store';
import { cn } from '@/lib/cn';
import { ModelPlayground } from './ModelPlayground';

interface MarketplaceModelCardProps {
  model: MarketplaceModel;
  download?: MarketplaceModelDownload;
  onSelect?: (model: MarketplaceModel) => void;
  onDownload?: (modelId: string) => void;
  onEnable?: (modelId: string, enabled: boolean) => void;
  onRate?: (modelId: string) => void;
  onTryModel?: (model: MarketplaceModel) => void;
  compact?: boolean;
  showCompare?: boolean;
  showTryIt?: boolean;
}

export function MarketplaceModelCard({
  model,
  download,
  onSelect,
  onDownload,
  onEnable,
  onRate,
  onTryModel,
  compact = false,
  showCompare = true,
  showTryIt = true,
}: MarketplaceModelCardProps) {
  const { toggleModel, isSelected, canAddMore, selectedModels } = useModelComparisonStore();
  const isModelSelected = isSelected(model.id);
  const canAdd = canAddMore();
  const isDownloading = download?.status === 'downloading' || download?.status === 'verifying';
  const downloadFailed = download?.status === 'failed';

  // Playground state
  const [isPlaygroundOpen, setIsPlaygroundOpen] = useState(false);

  const handleOpenPlayground = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      setIsPlaygroundOpen(true);
      onTryModel?.(model);
    },
    [model, onTryModel]
  );

  const handleClosePlayground = useCallback(() => {
    setIsPlaygroundOpen(false);
  }, []);

  const handlePlaygroundDownload = useCallback(() => {
    onDownload?.(model.id);
    setIsPlaygroundOpen(false);
  }, [model.id, onDownload]);

  const handleCompareToggle = (e: React.MouseEvent | React.ChangeEvent) => {
    e.stopPropagation();
    toggleModel(model);
  };

  const formatBytes = (bytes: number): string => {
    if (bytes >= 1_000_000_000) {
      return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
    }
    return `${(bytes / 1_000_000).toFixed(0)} MB`;
  };

  const formatVram = (mb: number): string => {
    if (mb >= 1024) {
      return `${(mb / 1024).toFixed(0)} GB`;
    }
    return `${mb} MB`;
  };

  if (compact) {
    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="group">
        <Card
          variant="default"
          interactive
          onClick={() => onSelect?.(model)}
          className="hover:border-cyan-500/30"
          data-testid={`marketplace-model-card-${model.id}`}
        >
          <div className="flex items-center gap-4">
            {/* Category icon */}
            <div className="text-2xl" data-testid={`model-category-icon-${model.id}`}>
              {getCategoryIcon(model.category)}
            </div>

            {/* Model info */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3
                  className="text-white font-semibold truncate"
                  data-testid={`model-name-${model.id}`}
                >
                  {model.name}
                </h3>
                {model.creator.isVerified && (
                  <span
                    className="text-cyan-400 text-xs"
                    title="Verified Creator"
                    data-testid={`model-verified-badge-${model.id}`}
                  >
                    ✓
                  </span>
                )}
              </div>
              <p className="text-comqute-muted text-sm truncate">{model.tagline}</p>
            </div>

            {/* Stats */}
            <div className="flex items-center gap-4 text-sm">
              <div className="text-center">
                <div className="text-comqute-cyan font-mono font-bold">
                  {formatCreditsToUsd(model.pricing.pricePerGeneration)}
                </div>
                <div className="text-comqute-muted text-xs">per gen</div>
              </div>
              <div className="text-center">
                <div className="text-yellow-400 font-bold">
                  {model.stats.averageRating.toFixed(1)} ⭐
                </div>
                <div className="text-comqute-muted text-xs">{model.stats.ratingCount} ratings</div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-2">
              {/* Try It button - show for non-installed models */}
              {showTryIt && !model.isInstalled && model.stats.activeWorkers > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleOpenPlayground}
                  className="text-cyan-400 hover:text-cyan-300"
                  data-testid={`model-try-btn-${model.id}`}
                >
                  Try It
                </Button>
              )}

              {model.isInstalled ? (
                <Button
                  size="sm"
                  variant={model.isEnabled ? 'primary' : 'secondary'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onEnable?.(model.id, !model.isEnabled);
                  }}
                  data-testid={`model-toggle-btn-${model.id}`}
                >
                  {model.isEnabled ? 'Enabled' : 'Disabled'}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDownload?.(model.id);
                  }}
                  isLoading={isDownloading}
                  disabled={isDownloading}
                  data-testid={`model-download-btn-${model.id}`}
                >
                  {isDownloading ? 'Downloading...' : 'Download'}
                </Button>
              )}
            </div>

            {/* Compare checkbox */}
            {showCompare && (
              <label
                className={cn(
                  'flex items-center gap-2 cursor-pointer select-none',
                  !canAdd && !isModelSelected && 'opacity-50 cursor-not-allowed'
                )}
                onClick={(e) => e.stopPropagation()}
                data-testid={`model-compare-label-${model.id}`}
              >
                <input
                  type="checkbox"
                  checked={isModelSelected}
                  onChange={handleCompareToggle}
                  disabled={!canAdd && !isModelSelected}
                  className="w-4 h-4 rounded border-hive-border bg-comqute-darker text-cyan-500 focus:ring-cyan-500 focus:ring-offset-0"
                  data-testid={`model-compare-checkbox-${model.id}`}
                />
                <span className="text-xs text-comqute-muted">Compare</span>
              </label>
            )}
          </div>

          {/* Download progress */}
          {isDownloading && download && (
            <div className="mt-3 pt-3 border-t border-hive-border">
              <div className="flex justify-between text-xs text-comqute-muted mb-1">
                <span>Downloading {model.name}...</span>
                <span>{download.progress.toFixed(0)}%</span>
              </div>
              <ProgressBar value={download.progress} max={100} />
            </div>
          )}
        </Card>

        {/* Playground Modal */}
        <ModelPlayground
          model={model}
          isOpen={isPlaygroundOpen}
          onClose={handleClosePlayground}
          onDownload={handlePlaygroundDownload}
        />
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="group">
      <Card
        variant="elevated"
        className="overflow-hidden hover:border-cyan-500/30 transition-all duration-300"
        data-testid={`marketplace-model-card-${model.id}`}
      >
        {/* Preview image */}
        {model.previewImages.length > 0 && (
          <div
            className="h-40 bg-comqute-darker -mx-4 -mt-4 mb-4 relative overflow-hidden cursor-pointer"
            onClick={() => onSelect?.(model)}
            data-testid={`model-preview-${model.id}`}
          >
            <div className="absolute inset-0 bg-gradient-to-t from-hive-surface to-transparent z-10" />
            <div className="w-full h-full flex items-center justify-center text-4xl text-comqute-muted">
              {getCategoryIcon(model.category)}
            </div>
          </div>
        )}

        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <h3
                className="text-white font-semibold text-lg truncate cursor-pointer hover:text-cyan-400 transition-colors"
                onClick={() => onSelect?.(model)}
                data-testid={`model-name-${model.id}`}
              >
                {model.name}
              </h3>
              {model.creator.isVerified && (
                <span
                  className="text-cyan-400 text-sm"
                  title="Verified Creator"
                  data-testid={`model-verified-badge-${model.id}`}
                >
                  ✓
                </span>
              )}
            </div>
            <p className="text-comqute-muted text-sm line-clamp-2">{model.tagline}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span
              className={cn(
                'text-xs font-medium px-2 py-1 rounded',
                getAccessTypeColor(model.accessType)
              )}
            >
              {getAccessTypeLabel(model.accessType)}
            </span>
            {/* Compare checkbox */}
            {showCompare && (
              <label
                className={cn(
                  'flex items-center gap-2 cursor-pointer select-none',
                  !canAdd && !isModelSelected && 'opacity-50 cursor-not-allowed'
                )}
                data-testid={`model-compare-label-${model.id}`}
              >
                <input
                  type="checkbox"
                  checked={isModelSelected}
                  onChange={handleCompareToggle}
                  disabled={!canAdd && !isModelSelected}
                  className="w-4 h-4 rounded border-hive-border bg-comqute-darker text-cyan-500 focus:ring-cyan-500 focus:ring-offset-0"
                  data-testid={`model-compare-checkbox-${model.id}`}
                />
                <span className="text-xs text-comqute-muted">Compare</span>
              </label>
            )}
          </div>
        </div>

        {/* Category and tags */}
        <div className="flex flex-wrap gap-2 mb-4">
          <span className="inline-flex items-center gap-1 text-xs bg-comqute-darker px-2 py-1 rounded text-comqute-text">
            {getCategoryIcon(model.category)} {MODEL_CATEGORY_LABELS[model.category]}
          </span>
          {model.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="text-xs bg-comqute-darker px-2 py-1 rounded text-comqute-muted"
            >
              #{tag}
            </span>
          ))}
          {model.tags.length > 3 && (
            <span className="text-xs text-comqute-muted">+{model.tags.length - 3} more</span>
          )}
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-4 gap-2 mb-4 text-center">
          <div>
            <div className="text-comqute-cyan font-mono font-bold text-sm">
              {formatCreditsToUsd(model.pricing.pricePerGeneration)}
            </div>
            <div className="text-comqute-muted text-xs">per gen</div>
          </div>
          <div>
            <div className="text-yellow-400 font-bold text-sm">
              {model.stats.averageRating.toFixed(1)} ⭐
            </div>
            <div className="text-comqute-muted text-xs">{model.stats.ratingCount}</div>
          </div>
          <div>
            <div className="text-white font-bold text-sm">
              {model.stats.totalGenerations.toLocaleString()}
            </div>
            <div className="text-comqute-muted text-xs">gens</div>
          </div>
          <div>
            <div className="text-comqute-fuchsia font-bold text-sm">
              {model.stats.activeWorkers}
            </div>
            <div className="text-comqute-muted text-xs">workers</div>
          </div>
        </div>

        {/* Requirements */}
        <div className="flex items-center gap-4 text-xs text-comqute-muted mb-4">
          <span title="File size">📦 {formatBytes(model.sizeBytes)}</span>
          <span title="Minimum VRAM">🎮 Min: {formatVram(model.minVramMb)}</span>
          <span title="Base model">🔧 {model.baseModel}</span>
        </div>

        {/* Creator */}
        <div
          className="flex items-center gap-2 mb-4 pb-4 border-b border-hive-border"
          data-testid={`model-creator-${model.id}`}
        >
          <div className="w-6 h-6 rounded-full bg-comqute-darker flex items-center justify-center text-xs">
            {model.creator.avatarUrl ? (
              <span className="text-comqute-muted">👤</span>
            ) : (
              <span className="text-comqute-muted">
                {model.creator.name.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <span className="text-sm text-comqute-text">{model.creator.name}</span>
          {model.creator.isVerified && <span className="text-cyan-400 text-xs">✓ Verified</span>}
        </div>

        {/* Actions */}
        <div className="flex gap-2">
          {model.isInstalled ? (
            <>
              <Button
                size="sm"
                variant={model.isEnabled ? 'primary' : 'secondary'}
                className="flex-1"
                onClick={() => onEnable?.(model.id, !model.isEnabled)}
                data-testid={`model-toggle-btn-${model.id}`}
              >
                {model.isEnabled ? 'Disable' : 'Enable'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onRate?.(model.id)}
                data-testid={`model-rate-btn-${model.id}`}
              >
                Rate
              </Button>
            </>
          ) : (
            <>
              {/* Try It button - prominent for non-installed models with active workers */}
              {showTryIt && model.stats.activeWorkers > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="border-cyan-500/50 text-cyan-400 hover:bg-cyan-500/10"
                  onClick={handleOpenPlayground}
                  data-testid={`model-try-btn-${model.id}`}
                >
                  Try It
                </Button>
              )}
              <Button
                size="sm"
                variant="primary"
                className="flex-1"
                onClick={() => onDownload?.(model.id)}
                isLoading={isDownloading}
                disabled={isDownloading}
                data-testid={`model-download-btn-${model.id}`}
              >
                {isDownloading ? 'Downloading...' : 'Download & Install'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onSelect?.(model)}
                data-testid={`model-details-btn-${model.id}`}
              >
                Details
              </Button>
            </>
          )}
        </div>

        {/* Download progress */}
        {isDownloading && download && (
          <div className="mt-4 pt-4 border-t border-hive-border">
            <div className="flex justify-between text-xs text-comqute-muted mb-2">
              <span>
                {download.status === 'verifying'
                  ? 'Verifying checksum...'
                  : `Downloading... ${formatBytes(download.downloadedBytes)} / ${formatBytes(download.totalBytes)}`}
              </span>
              <span>{download.progress.toFixed(0)}%</span>
            </div>
            <ProgressBar value={download.progress} max={100} />
            {download.speedBps > 0 && download.etaSeconds && (
              <div className="text-xs text-comqute-muted mt-1">
                {formatBytes(download.speedBps)}/s • ETA: {Math.ceil(download.etaSeconds / 60)} min
              </div>
            )}
          </div>
        )}

        {/* Download error */}
        {downloadFailed && download?.error && (
          <div className="mt-4 pt-4 border-t border-hive-border">
            <div className="text-xs text-red-400">Download failed: {download.error}</div>
            <Button
              size="sm"
              variant="danger"
              className="mt-2 w-full"
              onClick={() => onDownload?.(model.id)}
              data-testid={`model-retry-btn-${model.id}`}
            >
              Retry Download
            </Button>
          </div>
        )}
      </Card>

      {/* Playground Modal */}
      <ModelPlayground
        model={model}
        isOpen={isPlaygroundOpen}
        onClose={handleClosePlayground}
        onDownload={handlePlaygroundDownload}
      />
    </motion.div>
  );
}
