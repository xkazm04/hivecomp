/**
 * Reputation Domain - Core Type Definitions
 *
 * This file contains all reputation-related type definitions.
 * For selectors and derived data, see ./selectors.ts
 * For display helpers, see ./formatters.ts
 * For constants and configurations, see ./constants.ts
 */

/** Achievement/badge category types */
export type AchievementCategory = 'jobs' | 'uptime' | 'speed' | 'quality' | 'special';

/** Achievement tier levels */
export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';

/** Achievement unlock status */
export interface Achievement {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
  tier: AchievementTier;
  icon: string;
  /** Progress towards unlocking (0-100) */
  progress: number;
  /** Whether the achievement is unlocked */
  unlocked: boolean;
  /** Timestamp when unlocked (Unix millis), null if not unlocked */
  unlockedAt: number | null;
  /** Required value to unlock */
  requirement: number;
  /** Current value towards requirement */
  currentValue: number;
  /** Points awarded for this achievement */
  points: number;
  /** Network rarity: % of active workers holding this badge (0-100). Null if not yet computed. */
  rarityPercent: number | null;
  /** True when fewer than 5% of workers hold this badge. */
  isRare: boolean;
}

/** Reputation tier unlocking job access */
export type WorkerReputationTier = 'newcomer' | 'trusted' | 'verified' | 'expert' | 'elite';

/** Configuration for reputation tiers */
export interface ReputationTierConfig {
  tier: WorkerReputationTier;
  name: string;
  minScore: number;
  maxScore: number;
  color: string;
  perks: string[];
  jobMultiplier: number;
}

/** Feedback from a job requester */
export interface JobFeedback {
  id: string;
  jobId: string;
  rating: 1 | 2 | 3 | 4 | 5;
  comment: string | null;
  timestamp: number;
  requesterName: string | null;
  jobType: string;
}

/** Overall reputation statistics */
export interface ReputationStats {
  /** Overall reputation score (0-1000) */
  score: number;
  /** Current reputation tier */
  tier: WorkerReputationTier;
  /** Total jobs completed */
  totalJobs: number;
  /** Successful jobs */
  successfulJobs: number;
  /** Failed jobs */
  failedJobs: number;
  /** Success rate percentage */
  successRate: number;
  /** Average rating from requesters (1-5) */
  averageRating: number;
  /** Total ratings received */
  totalRatings: number;
  /** Uptime percentage (0-100) */
  uptimePercent: number;
  /** Average job completion time in ms */
  avgCompletionTimeMs: number;
  /** Total achievement points earned */
  achievementPoints: number;
  /** Progress to next tier (0-100) */
  tierProgress: number;
  /** Score needed for next tier */
  nextTierScore: number;
  /** Date when worker joined (Unix millis) */
  memberSince: number;
  /** Current day streak */
  currentStreak: number;
}

/** Summary for public profile */
export interface PublicProfileSummary {
  workerId: string;
  displayName: string | null;
  avatarUrl: string | null;
  stats: ReputationStats;
  achievements: Achievement[];
  recentFeedback: JobFeedback[];
  gpuModel: string | null;
  specializationModels: string[];
  isOnline: boolean;
  lastActiveAt: number | null;
  /** Achievement IDs pinned to the top of the public profile (ordered, max 5).
   *  Backend pre-fills via rarity-based auto-suggest when the worker hasn't pinned any. */
  featuredAchievementIds: string[];
}

/** Maximum number of achievements a worker can pin to their public profile. */
export const MAX_FEATURED_ACHIEVEMENTS = 5;

/** Rarity threshold below which an achievement is flagged "rare". */
export const RARE_ACHIEVEMENT_THRESHOLD_PERCENT = 5;

/** Status of reputation data fetch */
export type ReputationFetchStatus = 'idle' | 'loading' | 'success' | 'error';

/** Reputation summary from Tauri backend */
export interface ReputationSummary {
  stats: ReputationStats;
  achievements: Achievement[];
  recent_feedback: JobFeedback[];
  fetch_status: ReputationFetchStatus;
  error_message: string | null;
  last_fetched_at: number | null;
}

/** Achievement definition for backend */
export interface AchievementDefinition {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
  tier: AchievementTier;
  icon: string;
  requirement: number;
  points: number;
  /** Field to check against (e.g., 'totalJobs', 'uptimePercent') */
  statField: string;
}
