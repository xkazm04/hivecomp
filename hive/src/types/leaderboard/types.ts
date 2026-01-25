/**
 * Leaderboard Domain - Core Type Definitions
 *
 * Types for Folding@Home-style contribution leaderboards featuring:
 * - Individual contributor rankings
 * - Team rankings
 * - Personal contribution history
 * - Achievement milestone badges
 */

/** Time period for leaderboard rankings */
export type LeaderboardPeriod = 'week' | 'month' | 'all-time';

/** Category of leaderboard ranking */
export type LeaderboardCategory = 'contributions' | 'earnings' | 'jobs' | 'uptime';

/** Privacy mode for leaderboard participation */
export type PrivacyMode = 'public' | 'anonymous';

/** Milestone badge type for contribution achievements */
export type MilestoneBadgeType =
  | 'images_processed'
  | 'uptime_streak'
  | 'total_hours'
  | 'jobs_completed'
  | 'consecutive_days'
  | 'top_contributor';

/** Tier level for milestone badges */
export type MilestoneTier = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';

/** Individual leaderboard entry for a contributor */
export interface LeaderboardEntry {
  /** Unique identifier for the worker */
  workerId: string;
  /** Display name (or anonymous identifier if opted-in) */
  displayName: string;
  /** Whether user is in anonymous mode */
  isAnonymous: boolean;
  /** Current rank position (1-based) */
  rank: number;
  /** Previous rank position for comparison */
  previousRank: number | null;
  /** Total contribution value (images processed, compute hours, etc.) */
  contributionValue: number;
  /** Formatted contribution display (e.g., "12,450 images") */
  contributionDisplay: string;
  /** Total earnings in the period */
  totalEarnings: number;
  /** GPU model being used */
  gpuModel: string | null;
  /** Uptime percentage */
  uptimePercent: number;
  /** Number of jobs completed */
  jobsCompleted: number;
  /** Average job rating */
  averageRating: number;
  /** Milestone badges earned */
  badges: MilestoneBadge[];
  /** Whether this is the current user */
  isCurrentUser: boolean;
  /** Team the worker belongs to (if any) */
  teamId: string | null;
  /** Team name */
  teamName: string | null;
  /** Member since timestamp */
  memberSince: number;
  /** Last active timestamp */
  lastActive: number;
  /** Country code for optional flag display */
  countryCode: string | null;
}

/** Team entry for team leaderboard */
export interface TeamLeaderboardEntry {
  /** Unique team identifier */
  teamId: string;
  /** Team display name */
  teamName: string;
  /** Team description/motto */
  description: string | null;
  /** Current rank position */
  rank: number;
  /** Previous rank for comparison */
  previousRank: number | null;
  /** Total team contribution value */
  totalContribution: number;
  /** Number of active members */
  memberCount: number;
  /** Average contribution per member */
  avgContributionPerMember: number;
  /** Total team earnings */
  totalEarnings: number;
  /** Team formation date */
  createdAt: number;
  /** Team badges earned */
  badges: MilestoneBadge[];
  /** Top 3 contributors on team (brief preview) */
  topContributors: Pick<LeaderboardEntry, 'workerId' | 'displayName' | 'contributionValue'>[];
  /** Whether current user is a member */
  isCurrentUserMember: boolean;
}

/** Milestone achievement badge */
export interface MilestoneBadge {
  /** Unique badge identifier */
  id: string;
  /** Badge type category */
  type: MilestoneBadgeType;
  /** Badge tier level */
  tier: MilestoneTier;
  /** Display name */
  name: string;
  /** Description of how to earn */
  description: string;
  /** Icon identifier */
  icon: string;
  /** Whether the badge is unlocked */
  unlocked: boolean;
  /** Timestamp when unlocked (null if not unlocked) */
  unlockedAt: number | null;
  /** Progress towards unlocking (0-100) */
  progress: number;
  /** Requirement value to unlock */
  requirement: number;
  /** Current progress value */
  currentValue: number;
}

/** Personal contribution history entry */
export interface ContributionHistoryEntry {
  /** Date of the contribution (start of day timestamp) */
  date: number;
  /** Number of images processed */
  imagesProcessed: number;
  /** Number of jobs completed */
  jobsCompleted: number;
  /** Earnings for the day */
  earnings: number;
  /** Uptime hours for the day */
  uptimeHours: number;
  /** Compute time in hours */
  computeHours: number;
}

/** User's leaderboard settings */
export interface LeaderboardSettings {
  /** Privacy mode preference */
  privacyMode: PrivacyMode;
  /** Whether to show on public leaderboards */
  showOnLeaderboard: boolean;
  /** Display name for leaderboard (separate from account name) */
  displayName: string | null;
  /** Selected team ID (if any) */
  teamId: string | null;
  /** Whether to show country flag */
  showCountry: boolean;
  /** Whether to show GPU model */
  showGpuModel: boolean;
}

/** Full leaderboard data response */
export interface LeaderboardData {
  /** Current period being displayed */
  period: LeaderboardPeriod;
  /** Current category being displayed */
  category: LeaderboardCategory;
  /** Individual entries (paginated) */
  entries: LeaderboardEntry[];
  /** Total number of entries */
  totalEntries: number;
  /** Current user's entry (for quick reference) */
  currentUserEntry: LeaderboardEntry | null;
  /** Last updated timestamp */
  lastUpdated: number;
}

/** Team leaderboard data response */
export interface TeamLeaderboardData {
  /** Current period being displayed */
  period: LeaderboardPeriod;
  /** Team entries (paginated) */
  entries: TeamLeaderboardEntry[];
  /** Total number of teams */
  totalTeams: number;
  /** Current user's team (if any) */
  currentUserTeam: TeamLeaderboardEntry | null;
  /** Last updated timestamp */
  lastUpdated: number;
}

/** Personal contribution history data */
export interface ContributionHistory {
  /** Daily history entries (last 30/90/365 days) */
  dailyHistory: ContributionHistoryEntry[];
  /** Total images processed all-time */
  totalImagesAllTime: number;
  /** Total jobs completed all-time */
  totalJobsAllTime: number;
  /** Total earnings all-time */
  totalEarningsAllTime: number;
  /** Total compute hours all-time */
  totalComputeHoursAllTime: number;
  /** Longest uptime streak in days */
  longestUptimeStreak: number;
  /** Current uptime streak in days */
  currentUptimeStreak: number;
  /** Best single day images processed */
  bestDayImages: number;
  /** Date of best single day */
  bestDayDate: number;
  /** Milestone badges earned */
  badges: MilestoneBadge[];
}

/** Status of leaderboard data fetch */
export type LeaderboardFetchStatus = 'idle' | 'loading' | 'success' | 'error';
