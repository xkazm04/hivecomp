import { useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { usePricingStore, formatRate } from '@/stores';
import { Spinner } from '@/components/ui/Spinner';
import type { BudgetEstimation, BudgetEstimationRequest } from '@/types/pricing';

interface FormState {
  modelId: string;
  imageCount: number;
  timeWindowHours: number;
  priority: 'low' | 'normal' | 'high';
}

const AVAILABLE_MODELS = [
  { id: 'stable-diffusion-xl', name: 'Stable Diffusion XL' },
  { id: 'stable-diffusion-1.5', name: 'Stable Diffusion 1.5' },
  { id: 'flux-schnell', name: 'Flux Schnell' },
];

export function BudgetEstimator() {
  const { estimateBudget } = usePricingStore();
  const [isLoading, setIsLoading] = useState(false);
  const [estimation, setEstimation] = useState<BudgetEstimation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<FormState>({
    modelId: 'stable-diffusion-xl',
    imageCount: 100,
    timeWindowHours: 24,
    priority: 'normal',
  });

  const handleEstimate = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const request: BudgetEstimationRequest = {
        modelId: form.modelId,
        imageCount: form.imageCount,
        timeWindowHours: form.timeWindowHours,
        priority: form.priority,
      };
      const result = await estimateBudget(request);
      setEstimation(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to estimate budget');
    } finally {
      setIsLoading(false);
    }
  };

  const formatTime = (seconds: number): string => {
    if (seconds < 60) return `${seconds}s`;
    if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
    return `${(seconds / 3600).toFixed(1)}h`;
  };

  const formatDateTime = (timestamp: number | null): string => {
    if (!timestamp) return 'Now';
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <Card className="h-full" data-testid="budget-estimator">
      <CardHeader>
        <CardTitle>Budget Estimator</CardTitle>
      </CardHeader>
      <CardContent>
        {/* Form */}
        <div className="space-y-density-md mb-4">
          {/* Model Selection */}
          <div>
            <label className="block text-fluid-sm text-gray-400 mb-1">Model</label>
            <select
              value={form.modelId}
              onChange={(e) => setForm({ ...form, modelId: e.target.value })}
              className="w-full bg-hive-surface border border-hive-border rounded-lg px-3 py-2 text-white text-fluid-sm transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] hover:border-cyan-500/30 focus:outline-none focus:ring-2 focus:ring-hive-yellow/50 focus:border-hive-yellow"
              data-testid="model-select"
            >
              {AVAILABLE_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          {/* Image Count */}
          <div>
            <label className="block text-fluid-sm text-gray-400 mb-1">Number of Images</label>
            <input
              type="number"
              min={1}
              max={10000}
              value={form.imageCount}
              onChange={(e) => setForm({ ...form, imageCount: parseInt(e.target.value) || 1 })}
              className="w-full bg-hive-surface border border-hive-border rounded-lg px-3 py-2 text-white text-fluid-sm transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] hover:border-cyan-500/30 focus:outline-none focus:ring-2 focus:ring-hive-yellow/50 focus:border-hive-yellow"
              data-testid="image-count-input"
            />
          </div>

          {/* Priority */}
          <div>
            <label className="block text-fluid-sm text-gray-400 mb-1">Priority</label>
            <div className="flex gap-density-xs">
              {(['low', 'normal', 'high'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setForm({ ...form, priority: p })}
                  className={`flex-1 px-3 py-1.5 rounded-lg text-fluid-sm transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hive-yellow focus-visible:ring-offset-1 focus-visible:ring-offset-comqute-darker ${
                    form.priority === p
                      ? 'bg-hive-yellow text-black font-medium scale-[1.02] shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                      : 'bg-hive-surface border border-hive-border text-gray-300 hover:border-gray-500 hover:-translate-y-0.5 active:scale-95'
                  }`}
                  data-testid={`priority-${p}-btn`}
                >
                  {p.charAt(0).toUpperCase() + p.slice(1)}
                </button>
              ))}
            </div>
            <p className="text-fluid-xs text-gray-500 mt-1">
              {form.priority === 'low' && 'Lower cost, longer wait times'}
              {form.priority === 'normal' && 'Standard pricing and wait times'}
              {form.priority === 'high' && 'Premium pricing, faster completion'}
            </p>
          </div>

          {/* Estimate Button */}
          <Button
            onClick={handleEstimate}
            disabled={isLoading}
            className="w-full"
            data-testid="estimate-btn"
          >
            {isLoading ? (
              <span className="flex items-center gap-density-xs">
                <Spinner size="sm" />
                Calculating...
              </span>
            ) : (
              'Estimate Cost'
            )}
          </Button>

          {error && (
            <p className="text-red-400 text-fluid-sm" data-testid="estimate-error">
              {error}
            </p>
          )}
        </div>

        {/* Results */}
        {estimation && (
          <div
            className="pt-4 border-t border-hive-border space-y-density-md"
            data-testid="estimation-results"
          >
            {/* Main Cost */}
            <div className="text-center">
              <span className="text-gray-400 text-fluid-sm">Estimated Total Cost</span>
              <div className="flex items-baseline justify-center gap-density-xs">
                <span
                  className="text-4xl font-bold text-hive-yellow"
                  data-testid="estimated-cost-value"
                >
                  {formatRate(estimation.estimatedCostCents)}
                </span>
              </div>
              <div className="text-fluid-xs text-gray-500 mt-1">
                Range: {formatRate(estimation.lowEstimateCents)} -{' '}
                {formatRate(estimation.highEstimateCents)}
              </div>
            </div>

            {/* Details Grid */}
            <div className="grid grid-cols-2 gap-density-sm text-fluid-sm">
              <div className="bg-hive-surface/50 rounded-lg p-2">
                <span className="text-gray-500 text-fluid-xs">Per Image</span>
                <div className="text-white font-medium" data-testid="rate-per-image">
                  {formatRate(estimation.currentRateCents)}
                </div>
              </div>
              <div className="bg-hive-surface/50 rounded-lg p-2">
                <span className="text-gray-500 text-fluid-xs">Est. Time</span>
                <div className="text-white font-medium" data-testid="estimated-time">
                  {formatTime(estimation.estimatedTimeSeconds)}
                </div>
              </div>
              <div className="bg-hive-surface/50 rounded-lg p-2">
                <span className="text-gray-500 text-fluid-xs">Queue Length</span>
                <div className="text-white font-medium" data-testid="queue-length">
                  {estimation.queueLength} jobs
                </div>
              </div>
              <div className="bg-hive-surface/50 rounded-lg p-2">
                <span className="text-gray-500 text-fluid-xs">Available Workers</span>
                <div className="text-white font-medium" data-testid="available-workers">
                  {estimation.availableWorkers}
                </div>
              </div>
            </div>

            {/* Savings Tip */}
            {estimation.potentialSavingsCents > 0 && estimation.optimalSubmitTime && (
              <div className="bg-green-900/20 border border-green-700/50 rounded-lg p-3">
                <div className="flex items-start gap-density-xs">
                  <svg
                    className="w-5 h-5 text-green-400 flex-shrink-0 mt-0.5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                  <div>
                    <p className="text-green-300 text-fluid-sm font-medium">Save Money</p>
                    <p className="text-green-200/70 text-fluid-xs">
                      Submit at {formatDateTime(estimation.optimalSubmitTime)} to save{' '}
                      <span className="font-medium">
                        {formatRate(estimation.potentialSavingsCents)}
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
