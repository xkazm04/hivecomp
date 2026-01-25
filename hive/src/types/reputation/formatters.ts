/**
 * Reputation Domain - Formatters & Display Helpers
 *
 * This file contains functions for formatting reputation data for display.
 */

import type { WorkerReputationTier, AchievementTier, AchievementCategory } from './types';
import { getTierConfig } from './selectors';

/** Format reputation tier for display */
export function formatReputationTier(tier: WorkerReputationTier): string {
  const config = getTierConfig(tier);
  return config.name;
}

/** Get tier color for UI display */
export function getTierColor(tier: WorkerReputationTier): string {
  const config = getTierConfig(tier);
  return config.color;
}

/** Format achievement tier for display */
export function formatAchievementTier(tier: AchievementTier): string {
  switch (tier) {
    case 'bronze':
      return 'Bronze';
    case 'silver':
      return 'Silver';
    case 'gold':
      return 'Gold';
    case 'platinum':
      return 'Platinum';
    case 'diamond':
      return 'Diamond';
    default:
      return 'Unknown';
  }
}

/** Get achievement tier color */
export function getAchievementTierColor(tier: AchievementTier): string {
  switch (tier) {
    case 'bronze':
      return '#cd7f32';
    case 'silver':
      return '#c0c0c0';
    case 'gold':
      return '#ffd700';
    case 'platinum':
      return '#e5e4e2';
    case 'diamond':
      return '#b9f2ff';
    default:
      return '#6b7280';
  }
}

/** Format achievement category for display */
export function formatAchievementCategory(category: AchievementCategory): string {
  switch (category) {
    case 'jobs':
      return 'Jobs';
    case 'uptime':
      return 'Uptime';
    case 'speed':
      return 'Speed';
    case 'quality':
      return 'Quality';
    case 'special':
      return 'Special';
    default:
      return 'Unknown';
  }
}

/** Get category icon name */
export function getAchievementCategoryIcon(category: AchievementCategory): string {
  switch (category) {
    case 'jobs':
      return 'briefcase';
    case 'uptime':
      return 'clock';
    case 'speed':
      return 'zap';
    case 'quality':
      return 'star';
    case 'special':
      return 'award';
    default:
      return 'circle';
  }
}

/** Format reputation score for display */
export function formatReputationScore(score: number): string {
  return score.toLocaleString();
}

/** Format rating (1-5) for display */
export function formatRating(rating: number): string {
  return rating.toFixed(1);
}

/** Format success rate percentage */
export function formatSuccessRate(rate: number): string {
  return `${rate.toFixed(1)}%`;
}

/** Format uptime percentage */
export function formatUptimePercent(percent: number): string {
  if (percent >= 99.9) {
    return `${percent.toFixed(2)}%`;
  }
  return `${percent.toFixed(1)}%`;
}

/** Format completion time in human-readable format */
export function formatCompletionTime(milliseconds: number): string {
  const seconds = milliseconds / 1000;
  if (seconds < 60) {
    return `${seconds.toFixed(1)}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}m ${remainingSeconds.toFixed(0)}s`;
}

/** Format member since date */
export function formatMemberSince(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** Format streak count */
export function formatStreak(days: number): string {
  if (days === 0) return 'No streak';
  if (days === 1) return '1 day';
  return `${days} days`;
}

/** Format achievement points */
export function formatAchievementPoints(points: number): string {
  return `${points.toLocaleString()} pts`;
}

/** Get tier badge emoji */
export function getTierBadge(tier: WorkerReputationTier): string {
  switch (tier) {
    case 'newcomer':
      return '';
    case 'trusted':
      return '';
    case 'verified':
      return '';
    case 'expert':
      return '';
    case 'elite':
      return '';
    default:
      return '';
  }
}

/** Format job multiplier as percentage bonus */
export function formatJobMultiplier(multiplier: number): string {
  const bonus = (multiplier - 1) * 100;
  if (bonus === 0) return 'No bonus';
  return `+${bonus.toFixed(0)}% bonus`;
}
