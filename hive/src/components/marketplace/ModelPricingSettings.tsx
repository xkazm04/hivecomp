import { useState, useCallback, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  formatCreditsToUsd,
  type MarketplaceModelPricing,
  type MarketplaceModel,
} from '@/types/marketplace-models';
import { cn } from '@/lib/cn';

interface ModelPricingSettingsProps {
  model: MarketplaceModel;
  onSave: (pricing: MarketplaceModelPricing) => Promise<void>;
  isLoading?: boolean;
}

export function ModelPricingSettings({ model, onSave, isLoading }: ModelPricingSettingsProps) {
  const [pricing, setPricing] = useState<MarketplaceModelPricing>(model.pricing);
  const [hasChanges, setHasChanges] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Track the last model.pricing to detect external changes
  const lastModelPricingRef = useRef(model.pricing);

  // Sync with prop changes in effect - this is responding to external prop changes
  useEffect(() => {
    if (lastModelPricingRef.current !== model.pricing) {
      lastModelPricingRef.current = model.pricing;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Intentional: syncing local state
      setPricing(model.pricing);
      setHasChanges(false);
    }
  }, [model.pricing]);

  const updatePricing = useCallback((updates: Partial<MarketplaceModelPricing>) => {
    setPricing((prev) => {
      const newPricing = { ...prev, ...updates };
      return newPricing;
    });
    setHasChanges(true);
  }, []);

  const validatePricing = useCallback(() => {
    const newErrors: Record<string, string> = {};

    if (pricing.pricePerGeneration < pricing.minPrice) {
      newErrors.price = `Price must be at least ${pricing.minPrice} credits`;
    }
    if (pricing.pricePerGeneration > pricing.maxPrice) {
      newErrors.price = `Price cannot exceed ${pricing.maxPrice} credits`;
    }

    const totalShares =
      pricing.creatorRevenueShare + pricing.workerRevenueShare + pricing.platformFee;
    if (totalShares !== 100) {
      newErrors.shares = 'Revenue shares must sum to 100%';
    }
    if (pricing.creatorRevenueShare < 30) {
      newErrors.creator = 'Creator share must be at least 30%';
    }
    if (pricing.workerRevenueShare < 5) {
      newErrors.worker = 'Worker share must be at least 5%';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [pricing]);

  const handleSave = async () => {
    if (!validatePricing()) return;
    await onSave(pricing);
    setHasChanges(false);
  };

  const handleReset = () => {
    setPricing(model.pricing);
    setHasChanges(false);
    setErrors({});
  };

  // Calculate projected earnings based on model stats
  const projectedDailyGenerations = Math.round(model.stats.totalGenerations / 30);
  const projectedDailyRevenue = projectedDailyGenerations * pricing.pricePerGeneration;
  const creatorDailyEarnings = Math.round(
    projectedDailyRevenue * (pricing.creatorRevenueShare / 100)
  );

  const inputStyles =
    'w-full bg-comqute-darker border border-comqute-border rounded-lg px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent transition-all';
  const labelStyles = 'block text-sm font-medium text-comqute-text mb-2';
  const errorStyles = 'text-red-400 text-xs mt-1';

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      {/* Price Settings */}
      <Card>
        <CardHeader>
          <CardTitle>Price Per Generation</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {/* Price Input */}
            <div>
              <label className={labelStyles}>Price (in credits)</label>
              <div className="flex items-center gap-4">
                <input
                  type="range"
                  value={pricing.pricePerGeneration}
                  onChange={(e) => updatePricing({ pricePerGeneration: parseInt(e.target.value) })}
                  min={pricing.minPrice}
                  max={pricing.maxPrice}
                  step={10}
                  className="flex-1"
                  data-testid="pricing-price-slider"
                />
                <input
                  type="number"
                  value={pricing.pricePerGeneration}
                  onChange={(e) =>
                    updatePricing({ pricePerGeneration: parseInt(e.target.value) || 0 })
                  }
                  min={pricing.minPrice}
                  max={pricing.maxPrice}
                  className={cn(inputStyles, 'w-32 text-center')}
                  data-testid="pricing-price-input"
                />
              </div>
              {errors.price && <p className={errorStyles}>{errors.price}</p>}
              <div className="flex justify-between text-xs text-comqute-muted mt-2">
                <span>Min: {pricing.minPrice} credits</span>
                <span className="text-comqute-cyan font-bold">
                  = {formatCreditsToUsd(pricing.pricePerGeneration)}
                </span>
                <span>Max: {pricing.maxPrice} credits</span>
              </div>
            </div>

            {/* Price Comparison */}
            <div className="bg-comqute-darker rounded-lg p-4">
              <div className="text-sm font-medium text-white mb-3">Market Comparison</div>
              <div className="grid grid-cols-3 gap-4 text-center text-sm">
                <div>
                  <div className="text-comqute-muted">Below Market</div>
                  <div className="text-green-400 font-mono">
                    {'<'} {formatCreditsToUsd(80)}
                  </div>
                </div>
                <div>
                  <div className="text-comqute-muted">Market Average</div>
                  <div className="text-comqute-cyan font-mono">~{formatCreditsToUsd(120)}</div>
                </div>
                <div>
                  <div className="text-comqute-muted">Premium</div>
                  <div className="text-yellow-400 font-mono">
                    {'>'} {formatCreditsToUsd(200)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Revenue Distribution */}
      <Card>
        <CardHeader>
          <CardTitle>Revenue Distribution</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            {/* Creator Share */}
            <div>
              <div className="flex justify-between text-sm mb-2">
                <label className="text-comqute-text">Your Share (Creator)</label>
                <span className="text-hive-yellow font-mono font-bold">
                  {pricing.creatorRevenueShare}%
                </span>
              </div>
              <input
                type="range"
                value={pricing.creatorRevenueShare}
                onChange={(e) => {
                  const newCreatorShare = parseInt(e.target.value);
                  const remaining = 100 - newCreatorShare - pricing.platformFee;
                  updatePricing({
                    creatorRevenueShare: newCreatorShare,
                    workerRevenueShare: Math.max(5, remaining),
                  });
                }}
                min={30}
                max={85}
                className="w-full"
                data-testid="pricing-creator-share-slider"
              />
              {errors.creator && <p className={errorStyles}>{errors.creator}</p>}
            </div>

            {/* Worker Share */}
            <div>
              <div className="flex justify-between text-sm mb-2">
                <label className="text-comqute-text">Worker Share</label>
                <span className="text-comqute-cyan font-mono font-bold">
                  {pricing.workerRevenueShare}%
                </span>
              </div>
              <input
                type="range"
                value={pricing.workerRevenueShare}
                onChange={(e) => {
                  const newWorkerShare = parseInt(e.target.value);
                  const remaining = 100 - newWorkerShare - pricing.platformFee;
                  updatePricing({
                    workerRevenueShare: newWorkerShare,
                    creatorRevenueShare: Math.max(30, remaining),
                  });
                }}
                min={5}
                max={55}
                className="w-full"
                data-testid="pricing-worker-share-slider"
              />
              {errors.worker && <p className={errorStyles}>{errors.worker}</p>}
            </div>

            {/* Platform Fee (fixed) */}
            <div className="flex justify-between text-sm pt-4 border-t border-hive-border">
              <span className="text-comqute-muted">Platform Fee (fixed)</span>
              <span className="text-comqute-muted font-mono">{pricing.platformFee}%</span>
            </div>

            {errors.shares && <p className={errorStyles}>{errors.shares}</p>}

            {/* Visual Distribution Bar */}
            <div className="space-y-2">
              <div className="h-4 rounded-full overflow-hidden flex">
                <div
                  className="bg-hive-yellow transition-all"
                  style={{ width: `${pricing.creatorRevenueShare}%` }}
                />
                <div
                  className="bg-comqute-cyan transition-all"
                  style={{ width: `${pricing.workerRevenueShare}%` }}
                />
                <div
                  className="bg-comqute-muted transition-all"
                  style={{ width: `${pricing.platformFee}%` }}
                />
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-hive-yellow">Creator</span>
                <span className="text-comqute-cyan">Worker</span>
                <span className="text-comqute-muted">Platform</span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Earnings Projection */}
      <Card>
        <CardHeader>
          <CardTitle>Earnings Projection</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="bg-comqute-darker rounded-lg p-4">
            <div className="text-sm text-comqute-muted mb-4">
              Based on your model's current performance (
              {model.stats.totalGenerations.toLocaleString()} total generations)
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="text-center p-4 bg-hive-surface rounded-lg">
                <div className="text-2xl font-bold text-hive-yellow">
                  {formatCreditsToUsd(creatorDailyEarnings)}
                </div>
                <div className="text-xs text-comqute-muted mt-1">Estimated Daily</div>
              </div>
              <div className="text-center p-4 bg-hive-surface rounded-lg">
                <div className="text-2xl font-bold text-hive-yellow">
                  {formatCreditsToUsd(creatorDailyEarnings * 7)}
                </div>
                <div className="text-xs text-comqute-muted mt-1">Estimated Weekly</div>
              </div>
              <div className="text-center p-4 bg-hive-surface rounded-lg">
                <div className="text-2xl font-bold text-hive-yellow">
                  {formatCreditsToUsd(creatorDailyEarnings * 30)}
                </div>
                <div className="text-xs text-comqute-muted mt-1">Estimated Monthly</div>
              </div>
            </div>

            <p className="text-xs text-comqute-muted mt-4 text-center">
              * Projections based on ~{projectedDailyGenerations.toLocaleString()} daily
              generations. Actual earnings may vary.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Pricing Tips */}
      <Card>
        <CardHeader>
          <CardTitle>Pricing Tips</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-3">
              <span className="text-green-400">💡</span>
              <div>
                <span className="text-white font-medium">Competitive pricing</span>
                <p className="text-comqute-muted">
                  Lower prices can attract more users, while premium pricing signals higher quality.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-cyan-400">💡</span>
              <div>
                <span className="text-white font-medium">Worker incentives</span>
                <p className="text-comqute-muted">
                  Higher worker shares encourage more workers to host your model, improving
                  availability.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-yellow-400">💡</span>
              <div>
                <span className="text-white font-medium">Test different prices</span>
                <p className="text-comqute-muted">
                  Use A/B testing to find the optimal price point for your model.
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Actions */}
      {hasChanges && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="sticky bottom-4 flex justify-end gap-3"
        >
          <div className="bg-comqute-dark border border-hive-border rounded-xl p-4 flex items-center gap-4 shadow-lg">
            <span className="text-comqute-muted text-sm">You have unsaved changes</span>
            <Button variant="ghost" onClick={handleReset} data-testid="pricing-reset-btn">
              Reset
            </Button>
            <Button
              variant="primary"
              onClick={handleSave}
              isLoading={isLoading}
              data-testid="pricing-save-btn"
            >
              Save Changes
            </Button>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
