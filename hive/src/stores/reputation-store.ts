/**
 * @deprecated This store is deprecated. Use `useEarningsDomainStore` from '@/stores/earnings-domain-store' instead.
 * The reputation functionality is included in the ReputationSlice of the earnings domain store.
 * This file will be removed in a future version.
 *
 * Migration:
 * ```typescript
 * // Old usage:
 * import { useReputationStore } from '@/stores/reputation-store';
 *
 * // New usage:
 * import { useEarningsDomainStore } from '@/stores/earnings-domain-store';
 * // Access reputation via: useEarningsDomainStore(state => state.reputationStats)
 * ```
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@/lib/tauri';
import type {
  Achievement,
  JobFeedback,
  ReputationStats,
  ReputationFetchStatus,
  PublicProfileSummary,
  WorkerReputationTier,
  AchievementCategory,
  AchievementTier,
} from '@/types/reputation';

// Raw types from Rust backend (snake_case)
interface RawReputationStats {
  score: number;
  tier: WorkerReputationTier;
  total_jobs: number;
  successful_jobs: number;
  failed_jobs: number;
  success_rate: number;
  average_rating: number;
  total_ratings: number;
  uptime_percent: number;
  avg_completion_time_ms: number;
  achievement_points: number;
  tier_progress: number;
  next_tier_score: number;
  member_since: number;
  current_streak: number;
}

interface RawAchievement {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
  tier: AchievementTier;
  icon: string;
  progress: number;
  unlocked: boolean;
  unlocked_at: number | null;
  requirement: number;
  current_value: number;
  points: number;
  rarity_percent: number | null;
  is_rare: boolean;
}

interface RawJobFeedback {
  id: string;
  job_id: string;
  rating: number;
  comment: string | null;
  timestamp: number;
  requester_name: string | null;
  job_type: string;
}

interface RawReputationSummary {
  stats: RawReputationStats;
  achievements: RawAchievement[];
  recent_feedback: RawJobFeedback[];
  fetch_status: ReputationFetchStatus;
  error_message: string | null;
  last_fetched_at: number | null;
}

interface RawPublicProfileSummary {
  worker_id: string;
  display_name: string | null;
  avatar_url: string | null;
  stats: RawReputationStats;
  achievements: RawAchievement[];
  recent_feedback: RawJobFeedback[];
  gpu_model: string | null;
  specialization_models: string[];
  is_online: boolean;
  last_active_at: number | null;
  featured_achievement_ids: string[];
}

// Helper functions to convert from raw to typed
function mapRawStats(raw: RawReputationStats): ReputationStats {
  return {
    score: raw.score,
    tier: raw.tier,
    totalJobs: raw.total_jobs,
    successfulJobs: raw.successful_jobs,
    failedJobs: raw.failed_jobs,
    successRate: raw.success_rate,
    averageRating: raw.average_rating,
    totalRatings: raw.total_ratings,
    uptimePercent: raw.uptime_percent,
    avgCompletionTimeMs: raw.avg_completion_time_ms,
    achievementPoints: raw.achievement_points,
    tierProgress: raw.tier_progress,
    nextTierScore: raw.next_tier_score,
    memberSince: raw.member_since,
    currentStreak: raw.current_streak,
  };
}

function mapRawAchievement(raw: RawAchievement): Achievement {
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description,
    category: raw.category,
    tier: raw.tier,
    icon: raw.icon,
    progress: raw.progress,
    unlocked: raw.unlocked,
    unlockedAt: raw.unlocked_at,
    requirement: raw.requirement,
    currentValue: raw.current_value,
    points: raw.points,
    rarityPercent: raw.rarity_percent ?? null,
    isRare: raw.is_rare ?? false,
  };
}

function mapRawFeedback(raw: RawJobFeedback): JobFeedback {
  return {
    id: raw.id,
    jobId: raw.job_id,
    rating: raw.rating as 1 | 2 | 3 | 4 | 5,
    comment: raw.comment,
    timestamp: raw.timestamp,
    requesterName: raw.requester_name,
    jobType: raw.job_type,
  };
}

interface ReputationState {
  // Stats
  stats: ReputationStats | null;
  achievements: Achievement[];
  recentFeedback: JobFeedback[];

  // Public profile
  publicProfile: PublicProfileSummary | null;
  profileShareUrl: string | null;

  // Fetch status
  fetchStatus: ReputationFetchStatus;
  errorMessage: string | null;
  lastFetchedAt: number | null;
  isLoading: boolean;

  // Actions
  setStats: (stats: ReputationStats) => void;
  setAchievements: (achievements: Achievement[]) => void;
  setRecentFeedback: (feedback: JobFeedback[]) => void;
  setPublicProfile: (profile: PublicProfileSummary | null) => void;
  setProfileShareUrl: (url: string | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;

  // Async actions
  fetchReputation: () => Promise<void>;
  fetchPublicProfile: () => Promise<PublicProfileSummary>;
  fetchAchievements: () => Promise<Achievement[]>;
  fetchRecentFeedback: () => Promise<JobFeedback[]>;
  fetchProfileShareUrl: () => Promise<string>;
  /** Persist pinned achievement IDs. Backend dedupes and clamps to MAX_FEATURED_ACHIEVEMENTS. */
  setFeaturedAchievements: (ids: string[]) => Promise<string[]>;
}

export const useReputationStore = create<ReputationState>()(
  persist(
    (set) => ({
      stats: null,
      achievements: [],
      recentFeedback: [],
      publicProfile: null,
      profileShareUrl: null,
      fetchStatus: 'idle',
      errorMessage: null,
      lastFetchedAt: null,
      isLoading: false,

      setStats: (stats) => set({ stats }),

      setAchievements: (achievements) => set({ achievements }),

      setRecentFeedback: (feedback) => set({ recentFeedback: feedback }),

      setPublicProfile: (profile) => set({ publicProfile: profile }),

      setProfileShareUrl: (url) => set({ profileShareUrl: url }),

      setLoading: (loading) => set({ isLoading: loading }),

      setError: (error) =>
        set({
          errorMessage: error,
          fetchStatus: error ? 'error' : 'success',
          isLoading: false,
        }),

      fetchReputation: async () => {
        set({ isLoading: true, fetchStatus: 'loading' });
        try {
          const summary = await invoke<RawReputationSummary>('get_reputation_summary');
          set({
            stats: mapRawStats(summary.stats),
            achievements: summary.achievements.map(mapRawAchievement),
            recentFeedback: summary.recent_feedback.map(mapRawFeedback),
            fetchStatus: summary.fetch_status,
            errorMessage: summary.error_message,
            lastFetchedAt: summary.last_fetched_at,
            isLoading: false,
          });
        } catch (error) {
          set({
            errorMessage: String(error),
            fetchStatus: 'error',
            isLoading: false,
          });
          throw error;
        }
      },

      fetchPublicProfile: async () => {
        set({ isLoading: true });
        try {
          const profile = await invoke<RawPublicProfileSummary>('get_public_profile');
          const mappedProfile: PublicProfileSummary = {
            workerId: profile.worker_id,
            displayName: profile.display_name,
            avatarUrl: profile.avatar_url,
            stats: mapRawStats(profile.stats),
            achievements: profile.achievements.map(mapRawAchievement),
            recentFeedback: profile.recent_feedback.map(mapRawFeedback),
            gpuModel: profile.gpu_model,
            specializationModels: profile.specialization_models,
            isOnline: profile.is_online,
            lastActiveAt: profile.last_active_at,
            featuredAchievementIds: profile.featured_achievement_ids ?? [],
          };
          set({ publicProfile: mappedProfile, isLoading: false });
          return mappedProfile;
        } catch (error) {
          set({
            errorMessage: String(error),
            isLoading: false,
          });
          throw error;
        }
      },

      fetchAchievements: async () => {
        try {
          const achievements = await invoke<RawAchievement[]>('get_achievements');
          const mapped = achievements.map(mapRawAchievement);
          set({ achievements: mapped });
          return mapped;
        } catch (error) {
          set({ errorMessage: String(error) });
          throw error;
        }
      },

      fetchRecentFeedback: async () => {
        try {
          const feedback = await invoke<RawJobFeedback[]>('get_recent_feedback');
          const mapped = feedback.map(mapRawFeedback);
          set({ recentFeedback: mapped });
          return mapped;
        } catch (error) {
          set({ errorMessage: String(error) });
          throw error;
        }
      },

      fetchProfileShareUrl: async () => {
        try {
          const url = await invoke<string>('get_profile_share_url');
          set({ profileShareUrl: url });
          return url;
        } catch (error) {
          set({ errorMessage: String(error) });
          throw error;
        }
      },

      setFeaturedAchievements: async (ids) => {
        try {
          const saved = await invoke<string[]>('set_featured_achievements', { ids });
          // Optimistically reflect the new pin order in the cached profile.
          set((state) => ({
            publicProfile: state.publicProfile
              ? { ...state.publicProfile, featuredAchievementIds: saved }
              : state.publicProfile,
          }));
          return saved;
        } catch (error) {
          set({ errorMessage: String(error) });
          throw error;
        }
      },
    }),
    {
      name: 'gpu-hive-reputation',
      partialize: (state) => ({
        stats: state.stats,
        achievements: state.achievements,
        lastFetchedAt: state.lastFetchedAt,
      }),
    }
  )
);

// Selector hooks for common data
export const useReputationStats = () => useReputationStore((state) => state.stats);
export const useAchievements = () => useReputationStore((state) => state.achievements);
export const useUnlockedAchievements = () =>
  useReputationStore((state) => state.achievements.filter((a) => a.unlocked));
export const useRecentFeedback = () => useReputationStore((state) => state.recentFeedback);
export const useReputationTier = () =>
  useReputationStore((state) => state.stats?.tier || 'newcomer');
export const useReputationScore = () => useReputationStore((state) => state.stats?.score || 0);
