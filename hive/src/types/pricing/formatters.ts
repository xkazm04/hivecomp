/**
 * Pricing Domain - Formatters & Display Helpers
 */

import type { DemandLevel, TimePeriod, PricingTier } from './types';
import { formatCurrency } from '@/lib/format';

/**
 * Format cents as currency string
 * @deprecated Use formatCurrency from '@/lib/format' instead
 */
export const formatCents = formatCurrency;

/**
 * Format cents with decimals for small amounts
 */
export function formatCentsPrecise(cents: number): string {
  if (cents < 10) {
    return `$${(cents / 100).toFixed(3)}`;
  }
  return formatCents(cents);
}

/**
 * Format multiplier as percentage change
 */
export function formatMultiplier(multiplier: number): string {
  if (multiplier === 1) return 'Normal';
  const change = (multiplier - 1) * 100;
  const sign = change > 0 ? '+' : '';
  return `${sign}${change.toFixed(0)}%`;
}

/**
 * Format demand level for display
 */
export function formatDemandLevel(level: DemandLevel): string {
  switch (level) {
    case 'low':
      return 'Low';
    case 'medium':
      return 'Medium';
    case 'high':
      return 'High';
    case 'surge':
      return 'Surge';
    default:
      return 'Unknown';
  }
}

/**
 * Get demand level color for UI
 */
export function getDemandLevelColor(level: DemandLevel): string {
  switch (level) {
    case 'low':
      return 'gray';
    case 'medium':
      return 'blue';
    case 'high':
      return 'yellow';
    case 'surge':
      return 'red';
    default:
      return 'gray';
  }
}

/**
 * Format time period for display
 */
export function formatTimePeriod(period: TimePeriod): string {
  switch (period) {
    case 'peak':
      return 'Peak Hours';
    case 'off_peak':
      return 'Off-Peak';
    case 'weekend':
      return 'Weekend';
    case 'weekday':
      return 'Weekday';
    default:
      return 'Unknown';
  }
}

/**
 * Format pricing tier for display
 */
export function formatPricingTier(tier: PricingTier): string {
  switch (tier) {
    case 'standard':
      return 'Standard';
    case 'trusted':
      return 'Trusted';
    case 'premium':
      return 'Premium';
    case 'elite':
      return 'Elite';
    default:
      return 'Unknown';
  }
}

/** @deprecated Use formatPricingTier instead */
export const formatPricingReputationTier = formatPricingTier;

/**
 * Get pricing tier color
 */
export function getPricingTierColor(tier: PricingTier): string {
  switch (tier) {
    case 'standard':
      return 'gray';
    case 'trusted':
      return 'blue';
    case 'premium':
      return 'purple';
    case 'elite':
      return 'gold';
    default:
      return 'gray';
  }
}

/** @deprecated Use getPricingTierColor instead */
export const getPricingReputationTierColor = getPricingTierColor;

/**
 * Format wait time in seconds
 */
export function formatWaitTime(seconds: number): string {
  if (seconds < 60) {
    return `${Math.round(seconds)}s`;
  }
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    return `${mins}m`;
  }
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

/**
 * Format queue length for display
 */
export function formatQueueLength(length: number): string {
  if (length === 0) return 'Empty';
  if (length === 1) return '1 job';
  return `${length.toLocaleString()} jobs`;
}

/**
 * Format confidence level as percentage
 */
export function formatConfidence(confidence: number): string {
  return `${Math.round(confidence * 100)}%`;
}

/**
 * Format rate with demand indicator
 */
export function formatRateWithDemand(cents: number, demandLevel: DemandLevel): string {
  const rate = formatCents(cents);
  const indicator =
    demandLevel === 'surge'
      ? '⚡'
      : demandLevel === 'high'
        ? '↑'
        : demandLevel === 'low'
          ? '↓'
          : '';
  return indicator ? `${rate} ${indicator}` : rate;
}

/**
 * Format surge duration
 */
export function formatSurgeDuration(
  startedAt: number | null,
  estimatedEndAt: number | null
): string {
  if (!startedAt) return 'Not active';

  const now = Date.now();
  const duration = now - startedAt;
  const durationMins = Math.floor(duration / 60000);

  if (!estimatedEndAt) {
    return `Active for ${durationMins}m`;
  }

  const remaining = estimatedEndAt - now;
  if (remaining <= 0) {
    return 'Ending soon';
  }

  const remainingMins = Math.ceil(remaining / 60000);
  return `~${remainingMins}m remaining`;
}

/**
 * Format hour for display (12-hour format)
 */
export function formatHour(hour: number): string {
  if (hour === 0) return '12 AM';
  if (hour === 12) return '12 PM';
  if (hour < 12) return `${hour} AM`;
  return `${hour - 12} PM`;
}

/**
 * Format day of week
 */
export function formatDayOfWeek(day: number): string {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return days[day] || 'Unknown';
}
