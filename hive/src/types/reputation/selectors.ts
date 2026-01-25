/**
 * Reputation Domain - Selectors & Derived Data
 *
 * This file contains functions for deriving data from reputation state.
 */

import type { WorkerReputationTier, ReputationTierConfig } from './types';
import { REPUTATION_TIERS } from './constants';

/** Get tier config by score */
export function getTierByScore(score: number): ReputationTierConfig {
  for (const tier of REPUTATION_TIERS) {
    if (score >= tier.minScore && score <= tier.maxScore) {
      return tier;
    }
  }
  return REPUTATION_TIERS[0];
}

/** Get tier config by tier name */
export function getTierConfig(tier: WorkerReputationTier): ReputationTierConfig {
  return REPUTATION_TIERS.find((t) => t.tier === tier) || REPUTATION_TIERS[0];
}

/** Calculate progress percentage to next tier */
export function calculateTierProgress(score: number): { progress: number; nextScore: number } {
  const currentTier = getTierByScore(score);
  const currentTierIndex = REPUTATION_TIERS.findIndex((t) => t.tier === currentTier.tier);

  if (currentTierIndex === REPUTATION_TIERS.length - 1) {
    return { progress: 100, nextScore: currentTier.maxScore };
  }

  const nextTier = REPUTATION_TIERS[currentTierIndex + 1];
  const scoreInTier = score - currentTier.minScore;
  const tierRange = nextTier.minScore - currentTier.minScore;
  const progress = Math.min(100, Math.round((scoreInTier / tierRange) * 100));

  return { progress, nextScore: nextTier.minScore };
}

/** Get next tier from current tier */
export function getNextTier(tier: WorkerReputationTier): ReputationTierConfig | null {
  const currentIndex = REPUTATION_TIERS.findIndex((t) => t.tier === tier);
  if (currentIndex === -1 || currentIndex === REPUTATION_TIERS.length - 1) {
    return null;
  }
  return REPUTATION_TIERS[currentIndex + 1];
}

/** Get previous tier from current tier */
export function getPreviousTier(tier: WorkerReputationTier): ReputationTierConfig | null {
  const currentIndex = REPUTATION_TIERS.findIndex((t) => t.tier === tier);
  if (currentIndex <= 0) {
    return null;
  }
  return REPUTATION_TIERS[currentIndex - 1];
}

/** Check if a score qualifies for a specific tier */
export function scoreQualifiesForTier(score: number, tier: WorkerReputationTier): boolean {
  const tierConfig = getTierConfig(tier);
  return score >= tierConfig.minScore;
}

/** Get points needed to reach next tier */
export function pointsToNextTier(score: number): number | null {
  const currentTier = getTierByScore(score);
  const currentIndex = REPUTATION_TIERS.findIndex((t) => t.tier === currentTier.tier);

  if (currentIndex === REPUTATION_TIERS.length - 1) {
    return null;
  }

  const nextTier = REPUTATION_TIERS[currentIndex + 1];
  return nextTier.minScore - score;
}

/** Calculate success rate from successful and failed jobs */
export function calculateSuccessRate(successfulJobs: number, failedJobs: number): number {
  const total = successfulJobs + failedJobs;
  if (total === 0) return 0;
  return Math.round((successfulJobs / total) * 100 * 10) / 10; // One decimal place
}

/** Check if an achievement is unlocked based on stats */
export function isAchievementUnlocked(
  requirement: number,
  currentValue: number,
  statField: string
): boolean {
  // For speed achievements, lower is better
  if (statField === 'avgCompletionTimeMs') {
    return currentValue > 0 && currentValue <= requirement;
  }
  return currentValue >= requirement;
}

/** Calculate achievement progress (0-100) */
export function calculateAchievementProgress(
  requirement: number,
  currentValue: number,
  statField: string
): number {
  if (requirement === 0) return 100;

  // For speed achievements, invert the calculation
  if (statField === 'avgCompletionTimeMs') {
    if (currentValue === 0) return 0;
    // Lower time = higher progress
    const progress = (requirement / currentValue) * 100;
    return Math.min(100, Math.round(progress));
  }

  return Math.min(100, Math.round((currentValue / requirement) * 100));
}
