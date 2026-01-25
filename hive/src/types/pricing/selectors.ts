/**
 * Pricing Domain - Selectors & Derived Data
 */

import type { DemandLevel, PricingFactors, WorkerPricing, HourlyForecast } from './types';

/**
 * Calculate effective rate from pricing factors
 */
export function calculateEffectiveRate(baseRate: number, factors: PricingFactors): number {
  const totalMultiplier =
    factors.demandMultiplier *
    factors.reputationMultiplier *
    factors.modelMultiplier *
    factors.timeMultiplier *
    factors.queueMultiplier;

  return Math.round(baseRate * totalMultiplier);
}

/**
 * Get demand level from queue length and worker count
 */
export function getDemandLevelFromMetrics(queueLength: number, workerCount: number): DemandLevel {
  if (workerCount === 0) return 'surge';

  const ratio = queueLength / workerCount;

  if (ratio > 5) return 'surge';
  if (ratio > 2) return 'high';
  if (ratio > 0.5) return 'medium';
  return 'low';
}

/**
 * Check if surge pricing is active
 */
export function isSurgePricingActive(pricing: WorkerPricing): boolean {
  return pricing.surge.isActive && pricing.surge.multiplier > 1;
}

/**
 * Get total multiplier from all factors
 */
export function getTotalMultiplier(factors: PricingFactors): number {
  return (
    factors.demandMultiplier *
    factors.reputationMultiplier *
    factors.modelMultiplier *
    factors.timeMultiplier *
    factors.queueMultiplier
  );
}

/**
 * Check if rate is above network average
 */
export function isAboveAverage(
  currentRate: number,
  avgRate: number,
  threshold: number = 0
): boolean {
  return currentRate > avgRate * (1 + threshold);
}

/**
 * Find best hour for earning based on forecast
 */
export function findBestEarningHour(forecast: HourlyForecast[]): HourlyForecast | null {
  if (forecast.length === 0) return null;

  return forecast.reduce((best, current) => {
    if (current.avgRateCents > best.avgRateCents) {
      return current;
    }
    return best;
  }, forecast[0]);
}

/**
 * Find lowest rate hour based on forecast (for developers)
 */
export function findLowestRateHour(forecast: HourlyForecast[]): HourlyForecast | null {
  if (forecast.length === 0) return null;

  return forecast.reduce((lowest, current) => {
    if (current.avgRateCents < lowest.avgRateCents) {
      return current;
    }
    return lowest;
  }, forecast[0]);
}

/**
 * Calculate potential earnings for a time period
 */
export function calculatePotentialEarnings(
  ratePerJob: number,
  jobsPerHour: number,
  hours: number,
  uptimePercent: number = 100
): number {
  return Math.round(ratePerJob * jobsPerHour * hours * (uptimePercent / 100));
}

/**
 * Get urgency level for pricing alert
 */
export function getPricingAlertUrgency(
  type: string,
  surgeMultiplier?: number
): 'low' | 'medium' | 'high' {
  if (type === 'surge_start' && surgeMultiplier && surgeMultiplier > 2) {
    return 'high';
  }
  if (type === 'surge_start' || type === 'tier_upgrade') {
    return 'medium';
  }
  return 'low';
}

/**
 * Calculate savings percentage from optimal timing
 */
export function calculateSavingsPercent(currentRate: number, optimalRate: number): number {
  if (currentRate <= 0 || optimalRate >= currentRate) return 0;
  return Math.round(((currentRate - optimalRate) / currentRate) * 100);
}
