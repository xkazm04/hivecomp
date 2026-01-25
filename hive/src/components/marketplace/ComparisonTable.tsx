import { motion, AnimatePresence } from 'framer-motion';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  useModelComparisonStore,
  selectCanCompare,
  MAX_COMPARISON_MODELS,
} from '@/stores/model-comparison-store';
import {
  formatCreditsToUsd,
  getCategoryIcon,
  MODEL_CATEGORY_LABELS,
  type MarketplaceModel,
} from '@/types/marketplace-models';
import { cn } from '@/lib/cn';

interface ComparisonRowProps {
  label: string;
  values: (string | number | React.ReactNode)[];
  highlight?: 'best' | 'worst' | 'none';
  bestIndex?: number;
}

function ComparisonRow({ label, values, highlight = 'none', bestIndex }: ComparisonRowProps) {
  return (
    <tr className="border-b border-hive-border/50 last:border-0">
      <td className="py-3 px-4 text-comqute-muted text-sm font-medium whitespace-nowrap">
        {label}
      </td>
      {values.map((value, idx) => (
        <td
          key={idx}
          className={cn(
            'py-3 px-4 text-center',
            highlight === 'best' && bestIndex === idx && 'text-green-400 font-semibold',
            highlight === 'worst' && bestIndex === idx && 'text-red-400'
          )}
        >
          {value}
        </td>
      ))}
    </tr>
  );
}

interface SampleOutputsRowProps {
  models: MarketplaceModel[];
}

function SampleOutputsRow({ models }: SampleOutputsRowProps) {
  return (
    <tr className="border-b border-hive-border/50">
      <td className="py-3 px-4 text-comqute-muted text-sm font-medium whitespace-nowrap align-top">
        Sample Outputs
      </td>
      {models.map((model) => (
        <td key={model.id} className="py-3 px-4">
          <div className="flex flex-wrap gap-2 justify-center">
            {model.previewImages.length > 0 ? (
              model.previewImages.slice(0, 3).map((_, idx) => (
                <div
                  key={idx}
                  className="w-16 h-16 rounded bg-comqute-darker flex items-center justify-center text-2xl"
                  data-testid={`comparison-sample-${model.id}-${idx}`}
                >
                  {getCategoryIcon(model.category)}
                </div>
              ))
            ) : (
              <div className="text-comqute-muted text-sm">No samples</div>
            )}
          </div>
        </td>
      ))}
    </tr>
  );
}

export function ComparisonTable() {
  const { selectedModels, isComparisonVisible, hideComparison, removeModel, clearSelection } =
    useModelComparisonStore();
  const canCompare = useModelComparisonStore(selectCanCompare);

  if (!isComparisonVisible || selectedModels.length === 0) {
    return null;
  }

  const formatVram = (mb: number): string => {
    if (mb >= 1024) {
      return `${(mb / 1024).toFixed(0)} GB`;
    }
    return `${mb} MB`;
  };

  const formatBytes = (bytes: number): string => {
    if (bytes >= 1_000_000_000) {
      return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
    }
    return `${(bytes / 1_000_000).toFixed(0)} MB`;
  };

  const formatLatency = (ms: number): string => {
    return `${(ms / 1000).toFixed(2)}s`;
  };

  // Find best values for highlighting
  const prices = selectedModels.map((m) => m.pricing.pricePerGeneration);
  const lowestPriceIdx = prices.indexOf(Math.min(...prices));

  const vrams = selectedModels.map((m) => m.minVramMb);
  const lowestVramIdx = vrams.indexOf(Math.min(...vrams));

  const ratings = selectedModels.map((m) => m.stats.averageRating);
  const highestRatingIdx = ratings.indexOf(Math.max(...ratings));

  const latencies = selectedModels.map((m) => m.stats.avgGenerationTimeMs);
  const lowestLatencyIdx = latencies.indexOf(Math.min(...latencies));

  const generations = selectedModels.map((m) => m.stats.totalGenerations);
  const highestGenerationsIdx = generations.indexOf(Math.max(...generations));

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 20 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        onClick={(e) => {
          if (e.target === e.currentTarget) hideComparison();
        }}
        data-testid="comparison-table-overlay"
      >
        <motion.div
          initial={{ scale: 0.95 }}
          animate={{ scale: 1 }}
          exit={{ scale: 0.95 }}
          className="w-full max-w-6xl max-h-[90vh] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <Card variant="elevated" className="overflow-hidden">
            <CardHeader className="border-b border-hive-border">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <CardTitle>Model Comparison</CardTitle>
                  <span className="text-comqute-muted text-sm">
                    {selectedModels.length} of {MAX_COMPARISON_MODELS} models
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearSelection}
                    data-testid="comparison-clear-btn"
                  >
                    Clear All
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={hideComparison}
                    data-testid="comparison-close-btn"
                  >
                    Close
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0 overflow-auto max-h-[calc(90vh-80px)]">
              {!canCompare ? (
                <div className="p-8 text-center text-comqute-muted">
                  <p className="text-lg mb-2">Select at least 2 models to compare</p>
                  <p className="text-sm">
                    Use the &quot;Compare&quot; checkbox on model cards to add models
                  </p>
                </div>
              ) : (
                <table className="w-full border-collapse" data-testid="comparison-table">
                  <thead>
                    <tr className="border-b border-hive-border bg-comqute-darker/50">
                      <th className="py-4 px-4 text-left text-comqute-muted text-sm font-medium w-40">
                        Property
                      </th>
                      {selectedModels.map((model) => (
                        <th key={model.id} className="py-4 px-4 text-center min-w-[200px]">
                          <div className="flex flex-col items-center gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-2xl">{getCategoryIcon(model.category)}</span>
                              <span className="text-white font-semibold truncate max-w-[150px]">
                                {model.name}
                              </span>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => removeModel(model.id)}
                              className="text-red-400 hover:text-red-300 text-xs"
                              data-testid={`comparison-remove-${model.id}-btn`}
                            >
                              Remove
                            </Button>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {/* Pricing */}
                    <ComparisonRow
                      label="Price per Generation"
                      values={selectedModels.map((m) =>
                        formatCreditsToUsd(m.pricing.pricePerGeneration)
                      )}
                      highlight="best"
                      bestIndex={lowestPriceIdx}
                    />

                    {/* VRAM Requirements */}
                    <ComparisonRow
                      label="Min VRAM"
                      values={selectedModels.map((m) => formatVram(m.minVramMb))}
                      highlight="best"
                      bestIndex={lowestVramIdx}
                    />

                    <ComparisonRow
                      label="Recommended VRAM"
                      values={selectedModels.map((m) => formatVram(m.recommendedVramMb))}
                    />

                    {/* Performance */}
                    <ComparisonRow
                      label="Avg Latency"
                      values={selectedModels.map((m) => formatLatency(m.stats.avgGenerationTimeMs))}
                      highlight="best"
                      bestIndex={lowestLatencyIdx}
                    />

                    {/* Ratings */}
                    <ComparisonRow
                      label="Rating"
                      values={selectedModels.map((m) => (
                        <span key={m.id} className="inline-flex items-center gap-1">
                          <span className="text-yellow-400">
                            {m.stats.averageRating.toFixed(1)}
                          </span>
                          <span className="text-yellow-400">⭐</span>
                          <span className="text-comqute-muted text-xs">
                            ({m.stats.ratingCount})
                          </span>
                        </span>
                      ))}
                      highlight="best"
                      bestIndex={highestRatingIdx}
                    />

                    {/* Usage Stats */}
                    <ComparisonRow
                      label="Total Generations"
                      values={selectedModels.map((m) => m.stats.totalGenerations.toLocaleString())}
                      highlight="best"
                      bestIndex={highestGenerationsIdx}
                    />

                    <ComparisonRow
                      label="Success Rate"
                      values={selectedModels.map((m) => `${m.stats.successRate.toFixed(1)}%`)}
                    />

                    <ComparisonRow
                      label="Active Workers"
                      values={selectedModels.map((m) => m.stats.activeWorkers)}
                    />

                    {/* Model Info */}
                    <ComparisonRow
                      label="Category"
                      values={selectedModels.map((m) => MODEL_CATEGORY_LABELS[m.category])}
                    />

                    <ComparisonRow
                      label="Base Model"
                      values={selectedModels.map((m) => m.baseModel)}
                    />

                    <ComparisonRow
                      label="File Size"
                      values={selectedModels.map((m) => formatBytes(m.sizeBytes))}
                    />

                    <ComparisonRow
                      label="Creator"
                      values={selectedModels.map((m) => (
                        <span key={m.id} className="inline-flex items-center gap-1">
                          {m.creator.name}
                          {m.creator.isVerified && <span className="text-cyan-400 text-xs">✓</span>}
                        </span>
                      ))}
                    />

                    {/* Sample Outputs */}
                    <SampleOutputsRow models={selectedModels} />
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

// Floating comparison bar that shows at the bottom of the screen
export function ComparisonBar() {
  const { selectedModels, showComparison, clearSelection } = useModelComparisonStore();
  const canCompare = useModelComparisonStore(selectCanCompare);

  if (selectedModels.length === 0) {
    return null;
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 100, opacity: 0 }}
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40"
        data-testid="comparison-bar"
      >
        <Card variant="elevated" className="flex items-center gap-4 px-4 py-3 shadow-xl">
          <div className="flex items-center gap-2">
            <span className="text-comqute-muted text-sm">Comparing:</span>
            <div className="flex items-center gap-1">
              {selectedModels.map((model) => (
                <div
                  key={model.id}
                  className="w-8 h-8 rounded bg-comqute-darker flex items-center justify-center text-lg"
                  title={model.name}
                  data-testid={`comparison-bar-model-${model.id}`}
                >
                  {getCategoryIcon(model.category)}
                </div>
              ))}
              {Array.from({ length: MAX_COMPARISON_MODELS - selectedModels.length }).map(
                (_, idx) => (
                  <div
                    key={`empty-${idx}`}
                    className="w-8 h-8 rounded border border-dashed border-hive-border flex items-center justify-center text-comqute-muted text-xs"
                  >
                    +
                  </div>
                )
              )}
            </div>
          </div>

          <div className="h-6 w-px bg-hive-border" />

          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={showComparison}
              disabled={!canCompare}
              data-testid="comparison-bar-compare-btn"
            >
              Compare ({selectedModels.length})
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={clearSelection}
              data-testid="comparison-bar-clear-btn"
            >
              Clear
            </Button>
          </div>
        </Card>
      </motion.div>
    </AnimatePresence>
  );
}
