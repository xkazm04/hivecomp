/**
 * Leaderboard Domain - Constants & Configurations
 *
 * Predefined milestone badge definitions and leaderboard configurations.
 */

import type { MilestoneBadge, MilestoneBadgeType, MilestoneTier } from './types';

/** Milestone badge definition for configuration */
export interface MilestoneBadgeDefinition {
  id: string;
  type: MilestoneBadgeType;
  tier: MilestoneTier;
  name: string;
  description: string;
  icon: string;
  requirement: number;
  /** Field in stats to check progress against */
  statField: string;
}

/** Tier color configurations */
export const MILESTONE_TIER_COLORS: Record<
  MilestoneTier,
  { bg: string; border: string; text: string; glow: string }
> = {
  bronze: {
    bg: 'bg-amber-900/30',
    border: 'border-amber-600/50',
    text: 'text-amber-400',
    glow: 'shadow-[0_0_10px_rgba(217,119,6,0.3)]',
  },
  silver: {
    bg: 'bg-gray-400/20',
    border: 'border-gray-400/50',
    text: 'text-gray-300',
    glow: 'shadow-[0_0_10px_rgba(156,163,175,0.3)]',
  },
  gold: {
    bg: 'bg-yellow-500/20',
    border: 'border-yellow-500/50',
    text: 'text-yellow-400',
    glow: 'shadow-[0_0_10px_rgba(234,179,8,0.3)]',
  },
  platinum: {
    bg: 'bg-cyan-500/20',
    border: 'border-cyan-400/50',
    text: 'text-cyan-300',
    glow: 'shadow-[0_0_10px_rgba(34,211,238,0.3)]',
  },
  diamond: {
    bg: 'bg-fuchsia-500/20',
    border: 'border-fuchsia-400/50',
    text: 'text-fuchsia-300',
    glow: 'shadow-[0_0_15px_rgba(232,121,249,0.4)]',
  },
};

/** All predefined milestone badges */
export const MILESTONE_BADGE_DEFINITIONS: MilestoneBadgeDefinition[] = [
  // Images Processed Milestones
  {
    id: 'images_100',
    type: 'images_processed',
    tier: 'bronze',
    name: 'First Hundred',
    description: 'Process 100 images',
    icon: 'image',
    requirement: 100,
    statField: 'totalImagesAllTime',
  },
  {
    id: 'images_1000',
    type: 'images_processed',
    tier: 'silver',
    name: 'Thousand Strong',
    description: 'Process 1,000 images',
    icon: 'image',
    requirement: 1000,
    statField: 'totalImagesAllTime',
  },
  {
    id: 'images_10000',
    type: 'images_processed',
    tier: 'gold',
    name: 'Ten Thousand',
    description: 'Process 10,000 images',
    icon: 'images',
    requirement: 10000,
    statField: 'totalImagesAllTime',
  },
  {
    id: 'images_100000',
    type: 'images_processed',
    tier: 'platinum',
    name: 'Centurion',
    description: 'Process 100,000 images',
    icon: 'images',
    requirement: 100000,
    statField: 'totalImagesAllTime',
  },
  {
    id: 'images_1000000',
    type: 'images_processed',
    tier: 'diamond',
    name: 'Million Maker',
    description: 'Process 1,000,000 images',
    icon: 'crown',
    requirement: 1000000,
    statField: 'totalImagesAllTime',
  },

  // Uptime Streak Milestones
  {
    id: 'uptime_24h',
    type: 'uptime_streak',
    tier: 'bronze',
    name: '24h Warrior',
    description: 'Maintain 24 hours continuous uptime',
    icon: 'clock',
    requirement: 24,
    statField: 'currentUptimeStreak',
  },
  {
    id: 'uptime_7d',
    type: 'uptime_streak',
    tier: 'silver',
    name: 'Week Warrior',
    description: 'Maintain 7 days continuous uptime',
    icon: 'calendar',
    requirement: 168, // 7 * 24
    statField: 'currentUptimeStreak',
  },
  {
    id: 'uptime_30d',
    type: 'uptime_streak',
    tier: 'gold',
    name: 'Monthly Marathon',
    description: 'Maintain 30 days continuous uptime',
    icon: 'calendar',
    requirement: 720, // 30 * 24
    statField: 'currentUptimeStreak',
  },
  {
    id: 'uptime_90d',
    type: 'uptime_streak',
    tier: 'platinum',
    name: 'Quarter Champion',
    description: 'Maintain 90 days continuous uptime',
    icon: 'shield',
    requirement: 2160, // 90 * 24
    statField: 'currentUptimeStreak',
  },
  {
    id: 'uptime_365d',
    type: 'uptime_streak',
    tier: 'diamond',
    name: 'Year-Round Legend',
    description: 'Maintain 365 days continuous uptime',
    icon: 'crown',
    requirement: 8760, // 365 * 24
    statField: 'currentUptimeStreak',
  },

  // Total Hours Milestones
  {
    id: 'hours_100',
    type: 'total_hours',
    tier: 'bronze',
    name: 'Century Club',
    description: 'Contribute 100 compute hours',
    icon: 'clock',
    requirement: 100,
    statField: 'totalComputeHoursAllTime',
  },
  {
    id: 'hours_500',
    type: 'total_hours',
    tier: 'silver',
    name: 'Half Millennium',
    description: 'Contribute 500 compute hours',
    icon: 'clock',
    requirement: 500,
    statField: 'totalComputeHoursAllTime',
  },
  {
    id: 'hours_1000',
    type: 'total_hours',
    tier: 'gold',
    name: 'Thousand Hours',
    description: 'Contribute 1,000 compute hours',
    icon: 'zap',
    requirement: 1000,
    statField: 'totalComputeHoursAllTime',
  },
  {
    id: 'hours_5000',
    type: 'total_hours',
    tier: 'platinum',
    name: 'Power Contributor',
    description: 'Contribute 5,000 compute hours',
    icon: 'zap',
    requirement: 5000,
    statField: 'totalComputeHoursAllTime',
  },
  {
    id: 'hours_10000',
    type: 'total_hours',
    tier: 'diamond',
    name: 'Compute Legend',
    description: 'Contribute 10,000 compute hours',
    icon: 'crown',
    requirement: 10000,
    statField: 'totalComputeHoursAllTime',
  },

  // Jobs Completed Milestones
  {
    id: 'jobs_100',
    type: 'jobs_completed',
    tier: 'bronze',
    name: 'Task Starter',
    description: 'Complete 100 jobs',
    icon: 'check-circle',
    requirement: 100,
    statField: 'totalJobsAllTime',
  },
  {
    id: 'jobs_1000',
    type: 'jobs_completed',
    tier: 'silver',
    name: 'Task Master',
    description: 'Complete 1,000 jobs',
    icon: 'check-circle',
    requirement: 1000,
    statField: 'totalJobsAllTime',
  },
  {
    id: 'jobs_5000',
    type: 'jobs_completed',
    tier: 'gold',
    name: 'Job Guru',
    description: 'Complete 5,000 jobs',
    icon: 'award',
    requirement: 5000,
    statField: 'totalJobsAllTime',
  },
  {
    id: 'jobs_10000',
    type: 'jobs_completed',
    tier: 'platinum',
    name: 'Elite Executor',
    description: 'Complete 10,000 jobs',
    icon: 'star',
    requirement: 10000,
    statField: 'totalJobsAllTime',
  },
  {
    id: 'jobs_50000',
    type: 'jobs_completed',
    tier: 'diamond',
    name: 'Job Legend',
    description: 'Complete 50,000 jobs',
    icon: 'crown',
    requirement: 50000,
    statField: 'totalJobsAllTime',
  },

  // Consecutive Days Milestones
  {
    id: 'days_7',
    type: 'consecutive_days',
    tier: 'bronze',
    name: 'Week Streak',
    description: 'Contribute for 7 consecutive days',
    icon: 'flame',
    requirement: 7,
    statField: 'currentDayStreak',
  },
  {
    id: 'days_30',
    type: 'consecutive_days',
    tier: 'silver',
    name: 'Month Streak',
    description: 'Contribute for 30 consecutive days',
    icon: 'flame',
    requirement: 30,
    statField: 'currentDayStreak',
  },
  {
    id: 'days_90',
    type: 'consecutive_days',
    tier: 'gold',
    name: 'Quarter Streak',
    description: 'Contribute for 90 consecutive days',
    icon: 'flame',
    requirement: 90,
    statField: 'currentDayStreak',
  },
  {
    id: 'days_180',
    type: 'consecutive_days',
    tier: 'platinum',
    name: 'Half Year Hero',
    description: 'Contribute for 180 consecutive days',
    icon: 'flame',
    requirement: 180,
    statField: 'currentDayStreak',
  },
  {
    id: 'days_365',
    type: 'consecutive_days',
    tier: 'diamond',
    name: 'Year-Long Legend',
    description: 'Contribute for 365 consecutive days',
    icon: 'crown',
    requirement: 365,
    statField: 'currentDayStreak',
  },

  // Top Contributor Milestones
  {
    id: 'top_100',
    type: 'top_contributor',
    tier: 'bronze',
    name: 'Top 100',
    description: 'Reach top 100 contributors',
    icon: 'trophy',
    requirement: 100,
    statField: 'bestRank',
  },
  {
    id: 'top_50',
    type: 'top_contributor',
    tier: 'silver',
    name: 'Top 50',
    description: 'Reach top 50 contributors',
    icon: 'trophy',
    requirement: 50,
    statField: 'bestRank',
  },
  {
    id: 'top_25',
    type: 'top_contributor',
    tier: 'gold',
    name: 'Top 25',
    description: 'Reach top 25 contributors',
    icon: 'trophy',
    requirement: 25,
    statField: 'bestRank',
  },
  {
    id: 'top_10',
    type: 'top_contributor',
    tier: 'platinum',
    name: 'Top 10',
    description: 'Reach top 10 contributors',
    icon: 'medal',
    requirement: 10,
    statField: 'bestRank',
  },
  {
    id: 'top_1',
    type: 'top_contributor',
    tier: 'diamond',
    name: 'Champion',
    description: 'Reach #1 contributor position',
    icon: 'crown',
    requirement: 1,
    statField: 'bestRank',
  },
];

/** Period display labels */
export const LEADERBOARD_PERIOD_LABELS: Record<string, string> = {
  week: 'This Week',
  month: 'This Month',
  'all-time': 'All Time',
};

/** Category display labels */
export const LEADERBOARD_CATEGORY_LABELS: Record<string, string> = {
  contributions: 'Contributions',
  earnings: 'Earnings',
  jobs: 'Jobs Completed',
  uptime: 'Uptime',
};

/** Get badge color configuration by tier */
export function getBadgeTierColors(tier: MilestoneTier) {
  return MILESTONE_TIER_COLORS[tier];
}

/** Get badge definition by ID */
export function getBadgeDefinition(id: string): MilestoneBadgeDefinition | undefined {
  return MILESTONE_BADGE_DEFINITIONS.find((b) => b.id === id);
}

/** Get all badges for a specific type */
export function getBadgesByType(type: MilestoneBadgeType): MilestoneBadgeDefinition[] {
  return MILESTONE_BADGE_DEFINITIONS.filter((b) => b.type === type);
}

/** Get all badges for a specific tier */
export function getBadgesByTier(tier: MilestoneTier): MilestoneBadgeDefinition[] {
  return MILESTONE_BADGE_DEFINITIONS.filter((b) => b.tier === tier);
}

/** Calculate rank change indicator */
export function getRankChange(
  currentRank: number,
  previousRank: number | null
): { direction: 'up' | 'down' | 'same' | 'new'; amount: number } {
  if (previousRank === null) {
    return { direction: 'new', amount: 0 };
  }
  if (currentRank < previousRank) {
    return { direction: 'up', amount: previousRank - currentRank };
  }
  if (currentRank > previousRank) {
    return { direction: 'down', amount: currentRank - previousRank };
  }
  return { direction: 'same', amount: 0 };
}

/** Format contribution value based on category */
export function formatContributionValue(value: number, category: string): string {
  if (category === 'earnings') {
    return `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (category === 'uptime') {
    return `${value.toFixed(1)}%`;
  }
  return value.toLocaleString();
}
