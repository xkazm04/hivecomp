import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@/lib/tauri';
import { debouncedStorage } from '@/lib/debounced-storage';
import type {
  DailyEarning,
  EarningsStats,
  EarningsFetchStatus,
  EarningsSummary,
} from '@/types/earnings';
import type {
  WorkerPricing,
  NetworkPricingStats,
  PricePrediction,
  HourlyForecast,
  PricingAlert,
  BudgetEstimation,
  BudgetEstimationRequest,
  EarningsProjection,
} from '@/types/pricing';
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
import type {
  MarketplaceWorker,
  MarketplaceStats,
  MarketplaceFilters as WorkerMarketplaceFilters,
  SortBy,
} from '@/types/marketplace';
import type {
  MarketplaceModel,
  MarketplaceFilters as ModelMarketplaceFilters,
  MarketplaceSortBy,
  MarketplaceListResponse,
  ModelAnalytics,
  AbTest,
  MarketplaceModelPricing,
  ModelAccessType,
  MarketplaceModelDownload,
  UploadModelRequest,
  UploadModelResponse,
  ModelVersion,
  AbTestVariant,
} from '@/types/marketplace-models';
import type {
  Pool,
  PoolListing,
  PoolMember,
  MyPoolMembership,
  PoolActivity,
  PoolStats,
  PoolInvitation,
  PoolJoinRequest,
  EarningsDistributionRecord,
  CreatePoolRequest,
  UpdatePoolRequest,
  PoolRole,
  StatsPeriod,
  MemberContribution,
} from '@/types/pool';
import { isDefined } from '@/lib/type-guards';
import { createLogger } from '@/lib/logger';

const logger = createLogger('EarningsDomainStore');

// Coordinator API URL
const COORDINATOR_URL = 'http://localhost:8000';

// ============================================================================
// Earnings Slice Interface
// ============================================================================

interface EarningsSlice {
  todayCents: number;
  thisWeekCents: number;
  thisMonthCents: number;
  allTimeCents: number;
  pendingPayoutCents: number;
  dailyHistory: DailyEarning[];

  earningsFetchStatus: EarningsFetchStatus;
  earningsErrorMessage: string | null;
  earningsLastFetchedAt: number | null;
  earningsIsLoading: boolean;

  addEarning: (amountCents: number) => void;
  setEarningsStats: (stats: EarningsStats) => void;
  setDailyHistory: (history: DailyEarning[]) => void;
  resetTodayEarnings: () => void;
  setFromSummary: (summary: EarningsSummary) => void;
  setEarningsLoading: (loading: boolean) => void;
  setEarningsError: (error: string | null) => void;
  fetchEarnings: () => Promise<EarningsSummary>;
}

// ============================================================================
// Pricing Slice Interface
// ============================================================================

interface PricingSlice {
  workerPricing: WorkerPricing | null;
  networkPricingStats: NetworkPricingStats | null;
  predictions: PricePrediction[];
  hourlyForecast: HourlyForecast[];
  pricingAlerts: PricingAlert[];
  earningsProjection: EarningsProjection | null;

  pricingIsLoading: boolean;
  isLoadingPredictions: boolean;
  isLoadingForecast: boolean;
  pricingError: string | null;
  pricingLastUpdatedAt: number | null;

  fetchWorkerPricing: () => Promise<WorkerPricing>;
  fetchNetworkPricingStats: () => Promise<NetworkPricingStats>;
  fetchPredictions: (hoursAhead?: number) => Promise<PricePrediction[]>;
  fetchHourlyForecast: () => Promise<HourlyForecast[]>;
  fetchPricingAlerts: () => Promise<PricingAlert[]>;
  fetchEarningsProjection: (periodHours?: number) => Promise<EarningsProjection>;
  estimateBudget: (request: BudgetEstimationRequest) => Promise<BudgetEstimation>;
  markPricingAlertRead: (alertId: string) => Promise<void>;
  clearPricingAlerts: () => Promise<void>;
  refreshPricing: () => Promise<void>;
}

// ============================================================================
// Reputation Slice Interface
// ============================================================================

interface ReputationSlice {
  reputationStats: ReputationStats | null;
  achievements: Achievement[];
  recentFeedback: JobFeedback[];

  publicProfile: PublicProfileSummary | null;
  profileShareUrl: string | null;

  reputationFetchStatus: ReputationFetchStatus;
  reputationErrorMessage: string | null;
  reputationLastFetchedAt: number | null;
  reputationIsLoading: boolean;

  setReputationStats: (stats: ReputationStats) => void;
  setAchievements: (achievements: Achievement[]) => void;
  setRecentFeedback: (feedback: JobFeedback[]) => void;
  setPublicProfile: (profile: PublicProfileSummary | null) => void;
  setProfileShareUrl: (url: string | null) => void;
  setReputationLoading: (loading: boolean) => void;
  setReputationError: (error: string | null) => void;

  fetchReputation: () => Promise<void>;
  fetchPublicProfile: () => Promise<PublicProfileSummary>;
  fetchAchievements: () => Promise<Achievement[]>;
  fetchRecentFeedback: () => Promise<JobFeedback[]>;
  fetchProfileShareUrl: () => Promise<string>;
  setFeaturedAchievements: (ids: string[]) => Promise<string[]>;
}

// ============================================================================
// Worker Marketplace Slice Interface
// ============================================================================

interface WorkerMarketplaceSlice {
  marketplaceWorkers: MarketplaceWorker[];
  marketplaceStats: MarketplaceStats | null;

  marketplacePage: number;
  marketplacePageSize: number;
  marketplaceTotal: number;
  marketplaceHasMore: boolean;

  marketplaceSortBy: SortBy;
  marketplaceFilters: WorkerMarketplaceFilters;

  marketplaceIsLoading: boolean;
  marketplaceIsLoadingStats: boolean;
  marketplaceError: string | null;

  fetchMarketplaceWorkers: () => Promise<void>;
  fetchMarketplaceStats: () => Promise<void>;
  setMarketplacePage: (page: number) => void;
  setMarketplaceSortBy: (sortBy: SortBy) => void;
  setMarketplaceFilters: (filters: WorkerMarketplaceFilters) => void;
  resetMarketplaceFilters: () => void;
}

// ============================================================================
// Model Marketplace Slice Interface
// ============================================================================

interface ModelMarketplaceSlice {
  marketplaceModels: MarketplaceModel[];
  selectedMarketplaceModel: MarketplaceModel | null;
  modelFilters: ModelMarketplaceFilters;
  modelSortBy: MarketplaceSortBy;
  modelPage: number;
  modelPageSize: number;
  modelTotal: number;
  modelHasMore: boolean;
  modelIsLoading: boolean;
  modelError: string | null;

  myModels: MarketplaceModel[];
  isLoadingMyModels: boolean;

  modelAnalytics: ModelAnalytics | null;
  isLoadingAnalytics: boolean;

  abTests: AbTest[];
  isLoadingAbTests: boolean;

  modelDownloads: Record<string, MarketplaceModelDownload>;

  availableUpdates: Array<{ modelId: string; version: ModelVersion }>;

  fetchMarketplaceModels: () => Promise<void>;
  fetchMarketplaceModel: (modelId: string) => Promise<void>;
  setModelFilters: (filters: ModelMarketplaceFilters) => void;
  setModelSortBy: (sortBy: MarketplaceSortBy) => void;
  setModelPage: (page: number) => void;
  resetModelFilters: () => void;

  fetchMyModels: () => Promise<void>;
  uploadModel: (request: UploadModelRequest) => Promise<UploadModelResponse>;
  updateModelPricing: (modelId: string, pricing: MarketplaceModelPricing) => Promise<void>;
  updateModelAccess: (
    modelId: string,
    accessType: ModelAccessType,
    allowedUsers?: string[]
  ) => Promise<void>;

  fetchModelAnalytics: (
    modelId: string,
    startTime?: number,
    endTime?: number,
    granularity?: string
  ) => Promise<void>;

  fetchAbTests: (modelId: string) => Promise<void>;
  createAbTest: (modelId: string, name: string, variants: AbTestVariant[]) => Promise<AbTest>;
  endAbTest: (testId: string, winnerId: string) => Promise<void>;

  downloadMarketplaceModel: (modelId: string) => Promise<void>;
  setMarketplaceModelEnabled: (modelId: string, enabled: boolean) => Promise<void>;
  rateModel: (modelId: string, rating: number, review?: string) => Promise<void>;

  checkForModelUpdates: () => Promise<void>;

  fetchModelVersions: (modelId: string) => Promise<ModelVersion[]>;
  uploadModelVersion: (modelId: string, version: string, releaseNotes: string) => Promise<string>;
}

// ============================================================================
// Pool Slice Interface
// ============================================================================

interface PoolSlice {
  poolListings: PoolListing[];
  poolListingsIsLoading: boolean;
  poolListingsError: string | null;
  poolSearchQuery: string;
  selectedPoolTags: string[];
  poolSortBy: 'members' | 'reputation' | 'jobs';

  myPools: MyPoolMembership[];
  myPoolsIsLoading: boolean;
  myPoolsError: string | null;

  selectedPool: Pool | null;
  selectedPoolMembers: PoolMember[];
  selectedPoolStats: PoolStats | null;
  selectedPoolActivity: PoolActivity[];
  selectedPoolEarnings: EarningsDistributionRecord[];
  poolIsLoading: boolean;
  poolError: string | null;

  pendingJoinRequests: PoolJoinRequest[];
  joinRequestsIsLoading: boolean;

  myInvitations: PoolInvitation[];
  invitationsIsLoading: boolean;

  // Browse actions
  fetchPoolListings: (search?: string, tags?: string[], sortBy?: string) => Promise<void>;
  setPoolSearchQuery: (query: string) => void;
  setSelectedPoolTags: (tags: string[]) => void;
  setPoolSortBy: (sort: 'members' | 'reputation' | 'jobs') => void;

  // My Pools actions
  fetchMyPools: () => Promise<void>;

  // Pool Detail actions
  selectPool: (poolId: string) => Promise<void>;
  clearSelectedPool: () => void;
  fetchPoolMembers: (poolId: string) => Promise<void>;
  fetchPoolStats: (poolId: string, period?: StatsPeriod) => Promise<void>;
  fetchPoolActivity: (poolId: string, limit?: number) => Promise<void>;
  fetchPoolEarnings: (poolId: string, limit?: number) => Promise<void>;

  // Pool CRUD actions
  createPool: (request: CreatePoolRequest) => Promise<Pool>;
  updatePool: (request: UpdatePoolRequest) => Promise<Pool>;
  deletePool: (poolId: string) => Promise<boolean>;

  // Membership actions
  joinPool: (poolId: string, message?: string) => Promise<PoolJoinRequest>;
  leavePool: (poolId: string) => Promise<boolean>;
  removeMember: (poolId: string, workerId: string, reason?: string) => Promise<boolean>;
  updateMemberRole: (poolId: string, workerId: string, newRole: PoolRole) => Promise<PoolMember>;

  // Invitation actions
  fetchMyInvitations: () => Promise<void>;
  sendInvitation: (
    poolId: string,
    invitee: string,
    role?: PoolRole,
    message?: string
  ) => Promise<PoolInvitation>;
  acceptInvitation: (invitationId: string) => Promise<PoolMember>;
  declineInvitation: (invitationId: string) => Promise<boolean>;

  // Join Request actions
  fetchJoinRequests: (poolId: string) => Promise<void>;
  approveJoinRequest: (requestId: string, role?: PoolRole) => Promise<PoolMember>;
  rejectJoinRequest: (requestId: string, reason?: string) => Promise<boolean>;

  // Member earnings
  getMemberPoolEarnings: (poolId: string, workerId?: string) => Promise<MemberContribution>;
}

// ============================================================================
// Combined Earnings Domain State
// ============================================================================

type EarningsDomainState = EarningsSlice &
  PricingSlice &
  ReputationSlice &
  WorkerMarketplaceSlice &
  ModelMarketplaceSlice &
  PoolSlice;

// ============================================================================
// Backend Type Mappings for Reputation
// ============================================================================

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

// ============================================================================
// Default Values
// ============================================================================

const defaultWorkerMarketplaceFilters: WorkerMarketplaceFilters = {
  onlyOnline: true,
  onlyAvailable: false,
};

const defaultModelFilters: ModelMarketplaceFilters = {};

// ============================================================================
// Earnings Domain Store
// ============================================================================

export const useEarningsDomainStore = create<EarningsDomainState>()(
  persist(
    (set, get) => ({
      // =======================================================================
      // Earnings Slice State
      // =======================================================================
      todayCents: 0,
      thisWeekCents: 0,
      thisMonthCents: 0,
      allTimeCents: 0,
      pendingPayoutCents: 0,
      dailyHistory: [],
      earningsFetchStatus: 'success' as EarningsFetchStatus,
      earningsErrorMessage: null,
      earningsLastFetchedAt: null,
      earningsIsLoading: false,

      addEarning: (amountCents) =>
        set((state) => ({
          todayCents: state.todayCents + amountCents,
          thisWeekCents: state.thisWeekCents + amountCents,
          thisMonthCents: state.thisMonthCents + amountCents,
          allTimeCents: state.allTimeCents + amountCents,
        })),

      setEarningsStats: (stats) =>
        set({
          todayCents: stats.todayCents,
          thisWeekCents: stats.thisWeekCents,
          thisMonthCents: stats.thisMonthCents,
          allTimeCents: stats.allTimeCents,
          pendingPayoutCents: stats.pendingPayoutCents,
        }),

      setDailyHistory: (history) => set({ dailyHistory: history }),

      resetTodayEarnings: () => set({ todayCents: 0 }),

      setFromSummary: (summary) =>
        set({
          allTimeCents: summary.total_credits,
          pendingPayoutCents: summary.pending_credits,
          earningsFetchStatus: summary.fetch_status,
          earningsErrorMessage: summary.error_message,
          earningsLastFetchedAt: summary.last_fetched_at,
          earningsIsLoading: false,
        }),

      setEarningsLoading: (loading) => set({ earningsIsLoading: loading }),

      setEarningsError: (error) =>
        set({
          earningsErrorMessage: error,
          earningsFetchStatus: error ? 'error' : 'success',
          earningsIsLoading: false,
        }),

      fetchEarnings: async () => {
        set({ earningsIsLoading: true });
        try {
          const earnings = await invoke<EarningsSummary>('get_earnings_summary');
          set({
            allTimeCents: earnings.total_credits,
            pendingPayoutCents: earnings.pending_credits,
            earningsFetchStatus: earnings.fetch_status,
            earningsErrorMessage: earnings.error_message,
            earningsLastFetchedAt: earnings.last_fetched_at,
            earningsIsLoading: false,
          });
          return earnings;
        } catch (error) {
          set({
            earningsErrorMessage: String(error),
            earningsFetchStatus: 'error',
            earningsIsLoading: false,
          });
          throw error;
        }
      },

      // =======================================================================
      // Pricing Slice State
      // =======================================================================
      workerPricing: null,
      networkPricingStats: null,
      predictions: [],
      hourlyForecast: [],
      pricingAlerts: [],
      earningsProjection: null,
      pricingIsLoading: false,
      isLoadingPredictions: false,
      isLoadingForecast: false,
      pricingError: null,
      pricingLastUpdatedAt: null,

      fetchWorkerPricing: async () => {
        set({ pricingIsLoading: true, pricingError: null });
        try {
          const pricing = await invoke<WorkerPricing>('get_worker_pricing');
          set({
            workerPricing: pricing,
            pricingIsLoading: false,
            pricingLastUpdatedAt: Date.now(),
          });
          return pricing;
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          set({ pricingIsLoading: false, pricingError: errorMsg });
          throw error;
        }
      },

      fetchNetworkPricingStats: async () => {
        try {
          const stats = await invoke<NetworkPricingStats>('get_network_pricing_stats');
          set({ networkPricingStats: stats });
          return stats;
        } catch (error) {
          logger.error('Failed to fetch network stats:', error);
          throw error;
        }
      },

      fetchPredictions: async (hoursAhead = 24) => {
        set({ isLoadingPredictions: true });
        try {
          const predictions = await invoke<PricePrediction[]>('get_price_predictions', {
            hoursAhead,
          });
          set({ predictions, isLoadingPredictions: false });
          return predictions;
        } catch (error) {
          logger.error('Failed to fetch predictions:', error);
          set({ isLoadingPredictions: false });
          throw error;
        }
      },

      fetchHourlyForecast: async () => {
        set({ isLoadingForecast: true });
        try {
          const forecast = await invoke<HourlyForecast[]>('get_hourly_forecast');
          set({ hourlyForecast: forecast, isLoadingForecast: false });
          return forecast;
        } catch (error) {
          logger.error('Failed to fetch hourly forecast:', error);
          set({ isLoadingForecast: false });
          throw error;
        }
      },

      fetchPricingAlerts: async () => {
        try {
          const alerts = await invoke<PricingAlert[]>('get_pricing_alerts');
          set({ pricingAlerts: alerts });
          return alerts;
        } catch (error) {
          logger.error('Failed to fetch pricing alerts:', error);
          throw error;
        }
      },

      fetchEarningsProjection: async (periodHours = 24) => {
        try {
          const projection = await invoke<EarningsProjection>('get_earnings_projection', {
            periodHours,
          });
          set({ earningsProjection: projection });
          return projection;
        } catch (error) {
          logger.error('Failed to fetch earnings projection:', error);
          throw error;
        }
      },

      estimateBudget: async (request) => {
        try {
          const estimation = await invoke<BudgetEstimation>('estimate_budget', { request });
          return estimation;
        } catch (error) {
          logger.error('Failed to estimate budget:', error);
          throw error;
        }
      },

      markPricingAlertRead: async (alertId) => {
        try {
          await invoke('mark_alert_read', { alertId });
          set((state) => ({
            pricingAlerts: state.pricingAlerts.map((a) =>
              a.id === alertId ? { ...a, isRead: true } : a
            ),
          }));
        } catch (error) {
          logger.error('Failed to mark alert as read:', error);
          throw error;
        }
      },

      clearPricingAlerts: async () => {
        try {
          await invoke('clear_pricing_alerts');
          set({ pricingAlerts: [] });
        } catch (error) {
          logger.error('Failed to clear alerts:', error);
          throw error;
        }
      },

      refreshPricing: async () => {
        const state = get();
        await Promise.all([
          state.fetchWorkerPricing(),
          state.fetchNetworkPricingStats(),
          state.fetchPricingAlerts(),
          state.fetchEarningsProjection(),
        ]);
      },

      // =======================================================================
      // Reputation Slice State
      // =======================================================================
      reputationStats: null,
      achievements: [],
      recentFeedback: [],
      publicProfile: null,
      profileShareUrl: null,
      reputationFetchStatus: 'idle',
      reputationErrorMessage: null,
      reputationLastFetchedAt: null,
      reputationIsLoading: false,

      setReputationStats: (stats) => set({ reputationStats: stats }),
      setAchievements: (achievements) => set({ achievements }),
      setRecentFeedback: (feedback) => set({ recentFeedback: feedback }),
      setPublicProfile: (profile) => set({ publicProfile: profile }),
      setProfileShareUrl: (url) => set({ profileShareUrl: url }),
      setReputationLoading: (loading) => set({ reputationIsLoading: loading }),
      setReputationError: (error) =>
        set({
          reputationErrorMessage: error,
          reputationFetchStatus: error ? 'error' : 'success',
          reputationIsLoading: false,
        }),

      fetchReputation: async () => {
        set({ reputationIsLoading: true, reputationFetchStatus: 'loading' });
        try {
          const summary = await invoke<RawReputationSummary>('get_reputation_summary');
          set({
            reputationStats: mapRawStats(summary.stats),
            achievements: summary.achievements.map(mapRawAchievement),
            recentFeedback: summary.recent_feedback.map(mapRawFeedback),
            reputationFetchStatus: summary.fetch_status,
            reputationErrorMessage: summary.error_message,
            reputationLastFetchedAt: summary.last_fetched_at,
            reputationIsLoading: false,
          });
        } catch (error) {
          set({
            reputationErrorMessage: String(error),
            reputationFetchStatus: 'error',
            reputationIsLoading: false,
          });
          throw error;
        }
      },

      fetchPublicProfile: async () => {
        set({ reputationIsLoading: true });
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
          set({ publicProfile: mappedProfile, reputationIsLoading: false });
          return mappedProfile;
        } catch (error) {
          set({
            reputationErrorMessage: String(error),
            reputationIsLoading: false,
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
          set({ reputationErrorMessage: String(error) });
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
          set({ reputationErrorMessage: String(error) });
          throw error;
        }
      },

      fetchProfileShareUrl: async () => {
        try {
          const url = await invoke<string>('get_profile_share_url');
          set({ profileShareUrl: url });
          return url;
        } catch (error) {
          set({ reputationErrorMessage: String(error) });
          throw error;
        }
      },

      setFeaturedAchievements: async (ids) => {
        try {
          const saved = await invoke<string[]>('set_featured_achievements', { ids });
          set((state) => ({
            publicProfile: state.publicProfile
              ? { ...state.publicProfile, featuredAchievementIds: saved }
              : state.publicProfile,
          }));
          return saved;
        } catch (error) {
          set({ reputationErrorMessage: String(error) });
          throw error;
        }
      },

      // =======================================================================
      // Worker Marketplace Slice State
      // =======================================================================
      marketplaceWorkers: [],
      marketplaceStats: null,
      marketplacePage: 1,
      marketplacePageSize: 20,
      marketplaceTotal: 0,
      marketplaceHasMore: false,
      marketplaceSortBy: 'reputation_desc',
      marketplaceFilters: defaultWorkerMarketplaceFilters,
      marketplaceIsLoading: false,
      marketplaceIsLoadingStats: false,
      marketplaceError: null,

      fetchMarketplaceWorkers: async () => {
        const { marketplacePage, marketplacePageSize, marketplaceSortBy, marketplaceFilters } =
          get();

        set({ marketplaceIsLoading: true, marketplaceError: null });

        try {
          const params = new URLSearchParams();
          params.set('page', String(marketplacePage));
          params.set('page_size', String(marketplacePageSize));
          params.set('sort_by', marketplaceSortBy);

          if (marketplaceFilters.model) params.set('model', marketplaceFilters.model);
          if (marketplaceFilters.minReputation !== undefined)
            params.set('min_reputation', String(marketplaceFilters.minReputation));
          if (marketplaceFilters.maxLatencyMs !== undefined)
            params.set('max_latency_ms', String(marketplaceFilters.maxLatencyMs));
          if (marketplaceFilters.minJobsCompleted !== undefined)
            params.set('min_jobs_completed', String(marketplaceFilters.minJobsCompleted));
          if (marketplaceFilters.maxPrice !== undefined)
            params.set('max_price', String(marketplaceFilters.maxPrice));
          if (marketplaceFilters.minVramMb !== undefined)
            params.set('min_vram_mb', String(marketplaceFilters.minVramMb));
          if (marketplaceFilters.gpuVendor) params.set('gpu_vendor', marketplaceFilters.gpuVendor);
          if (marketplaceFilters.region) params.set('region', marketplaceFilters.region);
          if (marketplaceFilters.onlyOnline !== undefined)
            params.set('only_online', String(marketplaceFilters.onlyOnline));
          if (marketplaceFilters.onlyAvailable !== undefined)
            params.set('only_available', String(marketplaceFilters.onlyAvailable));

          const response = await fetch(`${COORDINATOR_URL}/v1/marketplace/workers?${params}`);

          if (!response.ok) {
            throw new Error(`API error: ${response.status}`);
          }

          const data = await response.json();

          const workers: MarketplaceWorker[] = data.workers.map((w: Record<string, unknown>) => ({
            id: w.id,
            nodeId: w.node_id,
            gpuName: w.gpu_name,
            gpuVramMb: w.gpu_vram_mb,
            gpuVendor: w.gpu_vendor,
            supportedModels: w.supported_models || [],
            maxResolution: w.max_resolution,
            region: w.region,
            isOnline: w.is_online,
            isAvailable: w.is_available,
            reputationScore: w.reputation_score,
            totalJobsCompleted: w.total_jobs_completed,
            totalJobsFailed: w.total_jobs_failed,
            avgGenerationTimeMs: w.avg_generation_time_ms,
            pricePerImage: w.price_per_image,
          }));

          set({
            marketplaceWorkers: workers,
            marketplaceTotal: data.total,
            marketplaceHasMore: data.has_more,
            marketplaceIsLoading: false,
          });
        } catch (error) {
          logger.error('Failed to fetch marketplace workers:', error);
          set({
            marketplaceIsLoading: false,
            marketplaceError: error instanceof Error ? error.message : 'Failed to fetch workers',
          });
        }
      },

      fetchMarketplaceStats: async () => {
        set({ marketplaceIsLoadingStats: true });

        try {
          const response = await fetch(`${COORDINATOR_URL}/v1/marketplace/stats`);

          if (!response.ok) {
            throw new Error(`API error: ${response.status}`);
          }

          const data = await response.json();

          const stats: MarketplaceStats = {
            totalWorkers: data.total_workers,
            onlineWorkers: data.online_workers,
            availableWorkers: data.available_workers,
            avgPricePerImage: data.avg_price_per_image,
            totalVramGb: data.total_vram_gb,
            avgLatencyMs: data.avg_latency_ms,
            modelsAvailable: data.models_available || [],
          };

          set({ marketplaceStats: stats, marketplaceIsLoadingStats: false });
        } catch (error) {
          logger.error('Failed to fetch marketplace stats:', error);
          set({ marketplaceIsLoadingStats: false });
        }
      },

      setMarketplacePage: (page) => {
        set({ marketplacePage: page });
        get().fetchMarketplaceWorkers();
      },

      setMarketplaceSortBy: (sortBy) => {
        set({ marketplaceSortBy: sortBy, marketplacePage: 1 });
        get().fetchMarketplaceWorkers();
      },

      setMarketplaceFilters: (filters) => {
        set({
          marketplaceFilters: { ...get().marketplaceFilters, ...filters },
          marketplacePage: 1,
        });
        get().fetchMarketplaceWorkers();
      },

      resetMarketplaceFilters: () => {
        set({ marketplaceFilters: defaultWorkerMarketplaceFilters, marketplacePage: 1 });
        get().fetchMarketplaceWorkers();
      },

      // =======================================================================
      // Model Marketplace Slice State
      // =======================================================================
      marketplaceModels: [],
      selectedMarketplaceModel: null,
      modelFilters: defaultModelFilters,
      modelSortBy: 'popular',
      modelPage: 1,
      modelPageSize: 20,
      modelTotal: 0,
      modelHasMore: false,
      modelIsLoading: false,
      modelError: null,
      myModels: [],
      isLoadingMyModels: false,
      modelAnalytics: null,
      isLoadingAnalytics: false,
      abTests: [],
      isLoadingAbTests: false,
      modelDownloads: {},
      availableUpdates: [],

      fetchMarketplaceModels: async () => {
        const { modelFilters, modelSortBy, modelPage, modelPageSize } = get();
        set({ modelIsLoading: true, modelError: null });

        try {
          const response = await invoke<MarketplaceListResponse>('get_marketplace_models', {
            filters: Object.keys(modelFilters).length > 0 ? modelFilters : null,
            sortBy: modelSortBy,
            page: modelPage,
            pageSize: modelPageSize,
          });

          set({
            marketplaceModels: response.models,
            modelTotal: response.total,
            modelHasMore: response.hasMore,
            modelIsLoading: false,
          });
        } catch (error) {
          set({
            modelError: error instanceof Error ? error.message : 'Failed to fetch models',
            modelIsLoading: false,
          });
        }
      },

      fetchMarketplaceModel: async (modelId: string) => {
        set({ modelIsLoading: true, modelError: null });

        try {
          const model = await invoke<MarketplaceModel>('get_marketplace_model', { modelId });
          set({ selectedMarketplaceModel: model, modelIsLoading: false });
        } catch (error) {
          set({
            modelError: error instanceof Error ? error.message : 'Failed to fetch model',
            modelIsLoading: false,
          });
        }
      },

      setModelFilters: (filters: ModelMarketplaceFilters) => {
        set({ modelFilters: filters, modelPage: 1 });
        get().fetchMarketplaceModels();
      },

      setModelSortBy: (sortBy: MarketplaceSortBy) => {
        set({ modelSortBy: sortBy, modelPage: 1 });
        get().fetchMarketplaceModels();
      },

      setModelPage: (page: number) => {
        set({ modelPage: page });
        get().fetchMarketplaceModels();
      },

      resetModelFilters: () => {
        set({ modelFilters: defaultModelFilters, modelSortBy: 'popular', modelPage: 1 });
        get().fetchMarketplaceModels();
      },

      fetchMyModels: async () => {
        set({ isLoadingMyModels: true });

        try {
          const models = await invoke<MarketplaceModel[]>('get_my_models');
          set({ myModels: models, isLoadingMyModels: false });
        } catch (error) {
          logger.error('Failed to fetch my models:', error);
          set({ isLoadingMyModels: false });
        }
      },

      uploadModel: async (request: UploadModelRequest) => {
        const response = await invoke<UploadModelResponse>('upload_marketplace_model', { request });
        get().fetchMyModels();
        return response;
      },

      updateModelPricing: async (modelId: string, pricing: MarketplaceModelPricing) => {
        await invoke('update_model_pricing', { modelId, pricing });
        get().fetchMyModels();
        if (get().selectedMarketplaceModel?.id === modelId) {
          get().fetchMarketplaceModel(modelId);
        }
      },

      updateModelAccess: async (
        modelId: string,
        accessType: ModelAccessType,
        allowedUsers?: string[]
      ) => {
        await invoke('update_model_access', { modelId, accessType, allowedUsers });
        get().fetchMyModels();
        if (get().selectedMarketplaceModel?.id === modelId) {
          get().fetchMarketplaceModel(modelId);
        }
      },

      fetchModelAnalytics: async (
        modelId: string,
        startTime?: number,
        endTime?: number,
        granularity?: string
      ) => {
        set({ isLoadingAnalytics: true });

        try {
          const analytics = await invoke<ModelAnalytics>('get_model_analytics', {
            modelId,
            startTime,
            endTime,
            granularity,
          });
          set({ modelAnalytics: analytics, isLoadingAnalytics: false });
        } catch (error) {
          logger.error('Failed to fetch analytics:', error);
          set({ isLoadingAnalytics: false });
        }
      },

      fetchAbTests: async (modelId: string) => {
        set({ isLoadingAbTests: true });

        try {
          const tests = await invoke<AbTest[]>('get_ab_tests', { modelId });
          set({ abTests: tests, isLoadingAbTests: false });
        } catch (error) {
          logger.error('Failed to fetch A/B tests:', error);
          set({ isLoadingAbTests: false });
        }
      },

      createAbTest: async (modelId: string, name: string, variants: AbTestVariant[]) => {
        const test = await invoke<AbTest>('create_ab_test', { modelId, name, variants });
        get().fetchAbTests(modelId);
        return test;
      },

      endAbTest: async (testId: string, winnerId: string) => {
        await invoke('end_ab_test', { testId, winnerVariantId: winnerId });
        const currentModel = get().selectedMarketplaceModel;
        if (currentModel) {
          get().fetchAbTests(currentModel.id);
        }
      },

      downloadMarketplaceModel: async (modelId: string) => {
        try {
          const download = await invoke<MarketplaceModelDownload>('download_marketplace_model', {
            modelId,
          });
          set((state) => ({
            modelDownloads: {
              ...state.modelDownloads,
              [modelId]: download,
            },
          }));
        } catch (error) {
          logger.error('Failed to start download:', error);
        }
      },

      setMarketplaceModelEnabled: async (modelId: string, enabled: boolean) => {
        await invoke('set_marketplace_model_enabled', { modelId, enabled });
        get().fetchMarketplaceModels();
      },

      rateModel: async (modelId: string, rating: number, review?: string) => {
        await invoke('rate_model', { modelId, rating, review });
        get().fetchMarketplaceModel(modelId);
      },

      checkForModelUpdates: async () => {
        const { marketplaceModels } = get();
        const installedModels = marketplaceModels
          .filter((m) => m.isInstalled)
          .map((m) => [m.id, m.version] as [string, string]);

        if (installedModels.length === 0) return;

        try {
          const updates = await invoke<Array<[string, ModelVersion]>>('check_model_updates', {
            installedModels,
          });
          set({
            availableUpdates: updates.map(([modelId, version]) => ({ modelId, version })),
          });
        } catch (error) {
          logger.error('Failed to check for updates:', error);
        }
      },

      fetchModelVersions: async (modelId: string) => {
        return await invoke<ModelVersion[]>('get_model_versions', { modelId });
      },

      uploadModelVersion: async (modelId: string, version: string, releaseNotes: string) => {
        const uploadUrl = await invoke<string>('upload_model_version', {
          modelId,
          version,
          releaseNotes,
        });
        return uploadUrl;
      },

      // =======================================================================
      // Pool Slice State
      // =======================================================================
      poolListings: [],
      poolListingsIsLoading: false,
      poolListingsError: null,
      poolSearchQuery: '',
      selectedPoolTags: [],
      poolSortBy: 'reputation',

      myPools: [],
      myPoolsIsLoading: false,
      myPoolsError: null,

      selectedPool: null,
      selectedPoolMembers: [],
      selectedPoolStats: null,
      selectedPoolActivity: [],
      selectedPoolEarnings: [],
      poolIsLoading: false,
      poolError: null,

      pendingJoinRequests: [],
      joinRequestsIsLoading: false,

      myInvitations: [],
      invitationsIsLoading: false,

      fetchPoolListings: async (search, tags, sortBy) => {
        set({ poolListingsIsLoading: true, poolListingsError: null });
        try {
          const listings = await invoke<PoolListing[]>('get_pool_listings', {
            search: search ?? get().poolSearchQuery,
            tags: tags ?? get().selectedPoolTags,
            sortBy: sortBy ?? get().poolSortBy,
            limit: 50,
            offset: 0,
          });
          set({ poolListings: listings, poolListingsIsLoading: false });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          set({ poolListingsError: message, poolListingsIsLoading: false });
        }
      },

      setPoolSearchQuery: (query) => {
        set({ poolSearchQuery: query });
        get().fetchPoolListings(query);
      },

      setSelectedPoolTags: (tags) => {
        set({ selectedPoolTags: tags });
        get().fetchPoolListings(undefined, tags);
      },

      setPoolSortBy: (sort) => {
        set({ poolSortBy: sort });
        get().fetchPoolListings(undefined, undefined, sort);
      },

      fetchMyPools: async () => {
        set({ myPoolsIsLoading: true, myPoolsError: null });
        try {
          const myPools = await invoke<MyPoolMembership[]>('get_my_pools');
          set({ myPools, myPoolsIsLoading: false });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          set({ myPoolsError: message, myPoolsIsLoading: false });
        }
      },

      selectPool: async (poolId) => {
        set({ poolIsLoading: true, poolError: null });
        try {
          const pool = await invoke<Pool>('get_pool', { poolId });
          set({ selectedPool: pool, poolIsLoading: false });

          const state = get();
          await Promise.all([
            state.fetchPoolMembers(poolId),
            state.fetchPoolStats(poolId),
            state.fetchPoolActivity(poolId),
          ]);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          set({ poolError: message, poolIsLoading: false });
        }
      },

      clearSelectedPool: () => {
        set({
          selectedPool: null,
          selectedPoolMembers: [],
          selectedPoolStats: null,
          selectedPoolActivity: [],
          selectedPoolEarnings: [],
          poolError: null,
        });
      },

      fetchPoolMembers: async (poolId) => {
        try {
          const members = await invoke<PoolMember[]>('get_pool_members', { poolId });
          set({ selectedPoolMembers: members });
        } catch (error) {
          logger.error('Failed to fetch pool members:', error);
        }
      },

      fetchPoolStats: async (poolId, period) => {
        try {
          const stats = await invoke<PoolStats>('get_pool_stats', {
            poolId,
            period: period ?? 'week',
          });
          set({ selectedPoolStats: stats });
        } catch (error) {
          logger.error('Failed to fetch pool stats:', error);
        }
      },

      fetchPoolActivity: async (poolId, limit) => {
        try {
          const activity = await invoke<PoolActivity[]>('get_pool_activity', {
            poolId,
            limit: limit ?? 20,
          });
          set({ selectedPoolActivity: activity });
        } catch (error) {
          logger.error('Failed to fetch pool activity:', error);
        }
      },

      fetchPoolEarnings: async (poolId, limit) => {
        try {
          const earnings = await invoke<EarningsDistributionRecord[]>('get_pool_earnings_history', {
            poolId,
            limit: limit ?? 10,
          });
          set({ selectedPoolEarnings: earnings });
        } catch (error) {
          logger.error('Failed to fetch pool earnings:', error);
        }
      },

      createPool: async (request) => {
        const pool = await invoke<Pool>('create_pool', { request });
        get().fetchMyPools();
        return pool;
      },

      updatePool: async (request) => {
        const pool = await invoke<Pool>('update_pool', { request });
        if (get().selectedPool?.id === pool.id) {
          set({ selectedPool: pool });
        }
        get().fetchMyPools();
        return pool;
      },

      deletePool: async (poolId) => {
        const result = await invoke<boolean>('delete_pool', { poolId });
        if (result) {
          if (get().selectedPool?.id === poolId) {
            get().clearSelectedPool();
          }
          get().fetchMyPools();
        }
        return result;
      },

      joinPool: async (poolId, message) => {
        const request = await invoke<PoolJoinRequest>('join_pool', {
          poolId,
          message,
        });
        return request;
      },

      leavePool: async (poolId) => {
        const result = await invoke<boolean>('leave_pool', { poolId });
        if (result) {
          get().fetchMyPools();
          if (get().selectedPool?.id === poolId) {
            get().clearSelectedPool();
          }
        }
        return result;
      },

      removeMember: async (poolId, workerId, reason) => {
        const result = await invoke<boolean>('remove_pool_member', {
          poolId,
          workerId,
          reason,
        });
        if (result) {
          get().fetchPoolMembers(poolId);
        }
        return result;
      },

      updateMemberRole: async (poolId, workerId, newRole) => {
        const member = await invoke<PoolMember>('update_member_role', {
          poolId,
          workerId,
          newRole,
        });
        get().fetchPoolMembers(poolId);
        return member;
      },

      fetchMyInvitations: async () => {
        set({ invitationsIsLoading: true });
        try {
          const invitations = await invoke<PoolInvitation[]>('get_my_pool_invitations');
          set({ myInvitations: invitations, invitationsIsLoading: false });
        } catch (error) {
          logger.error('Failed to fetch invitations:', error);
          set({ invitationsIsLoading: false });
        }
      },

      sendInvitation: async (poolId, invitee, role, message) => {
        const invitation = await invoke<PoolInvitation>('send_pool_invitation', {
          poolId,
          invitee,
          role,
          message,
        });
        return invitation;
      },

      acceptInvitation: async (invitationId) => {
        const member = await invoke<PoolMember>('accept_pool_invitation', {
          invitationId,
        });
        get().fetchMyInvitations();
        get().fetchMyPools();
        return member;
      },

      declineInvitation: async (invitationId) => {
        const result = await invoke<boolean>('decline_pool_invitation', {
          invitationId,
        });
        if (result) {
          get().fetchMyInvitations();
        }
        return result;
      },

      fetchJoinRequests: async (poolId) => {
        set({ joinRequestsIsLoading: true });
        try {
          const requests = await invoke<PoolJoinRequest[]>('get_pool_join_requests', {
            poolId,
          });
          set({ pendingJoinRequests: requests, joinRequestsIsLoading: false });
        } catch (error) {
          logger.error('Failed to fetch join requests:', error);
          set({ joinRequestsIsLoading: false });
        }
      },

      approveJoinRequest: async (requestId, role) => {
        const member = await invoke<PoolMember>('approve_join_request', {
          requestId,
          role,
        });
        const selectedPool = get().selectedPool;
        if (selectedPool) {
          get().fetchJoinRequests(selectedPool.id);
          get().fetchPoolMembers(selectedPool.id);
        }
        return member;
      },

      rejectJoinRequest: async (requestId, reason) => {
        const result = await invoke<boolean>('reject_join_request', {
          requestId,
          reason,
        });
        const selectedPool = get().selectedPool;
        if (selectedPool && result) {
          get().fetchJoinRequests(selectedPool.id);
        }
        return result;
      },

      getMemberPoolEarnings: async (poolId, workerId) => {
        const contribution = await invoke<MemberContribution>('get_member_pool_earnings', {
          poolId,
          workerId,
        });
        return contribution;
      },
    }),
    {
      name: 'gpu-hive-earnings-domain',
      storage: debouncedStorage,
      partialize: (state) => ({
        // Earnings persistence
        todayCents: state.todayCents,
        thisWeekCents: state.thisWeekCents,
        thisMonthCents: state.thisMonthCents,
        allTimeCents: state.allTimeCents,
        pendingPayoutCents: state.pendingPayoutCents,
        dailyHistory: state.dailyHistory,

        // Reputation persistence
        reputationStats: state.reputationStats,
        achievements: state.achievements,
        reputationLastFetchedAt: state.reputationLastFetchedAt,

        // Pool preferences
        poolSortBy: state.poolSortBy,
        selectedPoolTags: state.selectedPoolTags,
      }),
    }
  )
);

// ============================================================================
// Computed Selectors
// ============================================================================

// Reputation selectors
export const selectReputationStats = (state: EarningsDomainState) => state.reputationStats;
export const selectAchievements = (state: EarningsDomainState) => state.achievements;
export const selectUnlockedAchievements = (state: EarningsDomainState) =>
  state.achievements.filter((a) => a.unlocked);
export const selectRecentFeedback = (state: EarningsDomainState) => state.recentFeedback;
export const selectReputationTier = (state: EarningsDomainState) =>
  state.reputationStats?.tier || 'newcomer';
export const selectReputationScore = (state: EarningsDomainState) =>
  state.reputationStats?.score || 0;

// Model marketplace selectors
export const selectInstalledModels = (state: EarningsDomainState): MarketplaceModel[] =>
  state.marketplaceModels.filter((m) => m.isInstalled);

export const selectEnabledModels = (state: EarningsDomainState): MarketplaceModel[] =>
  state.marketplaceModels.filter((m) => m.isInstalled && m.isEnabled);

export const selectModelsByCategory = (
  state: EarningsDomainState,
  category: string
): MarketplaceModel[] => state.marketplaceModels.filter((m) => m.category === category);

export const selectModelTotalEarnings = (state: EarningsDomainState): number =>
  state.myModels.reduce((sum, m) => sum + m.stats.totalRevenue, 0);

export const selectActiveAbTests = (state: EarningsDomainState): AbTest[] =>
  state.abTests.filter((t) => t.isActive);

// Pool selectors
export function hasPoolMemberships(state: EarningsDomainState): boolean {
  return state.myPools.length > 0;
}

export function getPoolTotalPendingEarnings(state: EarningsDomainState): number {
  return state.myPools.reduce((sum, membership) => sum + membership.pending_earnings, 0);
}

export function getAdminPools(state: EarningsDomainState): MyPoolMembership[] {
  return state.myPools.filter((m) => m.role === 'owner' || m.role === 'admin');
}

export function isSelectedPoolAdmin(state: EarningsDomainState): boolean {
  const selectedPool = state.selectedPool;
  if (!isDefined(selectedPool)) return false;

  const membership = state.myPools.find((m) => m.pool.id === selectedPool.id);
  if (!isDefined(membership)) return false;

  return membership.role === 'owner' || membership.role === 'admin';
}

export function isSelectedPoolOwner(state: EarningsDomainState): boolean {
  const selectedPool = state.selectedPool;
  if (!isDefined(selectedPool)) return false;

  const membership = state.myPools.find((m) => m.pool.id === selectedPool.id);
  if (!isDefined(membership)) return false;

  return membership.role === 'owner';
}

export function getSelectedPoolRole(state: EarningsDomainState): PoolRole | null {
  const selectedPool = state.selectedPool;
  if (!isDefined(selectedPool)) return null;

  const membership = state.myPools.find((m) => m.pool.id === selectedPool.id);
  return membership?.role ?? null;
}

export function isMemberOf(state: EarningsDomainState, poolId: string): boolean {
  return state.myPools.some((m) => m.pool.id === poolId);
}

export function getOnlineMemberCount(state: EarningsDomainState): number {
  return state.selectedPoolMembers.filter((m) => m.is_online).length;
}

export function getTotalMemberJobs(state: EarningsDomainState): number {
  return state.selectedPoolMembers.reduce((sum, m) => sum + m.contribution.total_jobs, 0);
}

// ============================================================================
// Selector Hooks
// ============================================================================

export const useReputationStats = () => useEarningsDomainStore(selectReputationStats);
export const useAchievements = () => useEarningsDomainStore(selectAchievements);
export const useUnlockedAchievements = () => useEarningsDomainStore(selectUnlockedAchievements);
export const useRecentFeedback = () => useEarningsDomainStore(selectRecentFeedback);
export const useReputationTier = () => useEarningsDomainStore(selectReputationTier);
export const useReputationScore = () => useEarningsDomainStore(selectReputationScore);

// ============================================================================
// Helper Functions
// ============================================================================

// Re-export formatRate from lib/format for backward compatibility
export { formatRate } from '@/lib/format';

export function formatMultiplier(multiplier: number): string {
  if (multiplier === 1) return '';
  const percent = ((multiplier - 1) * 100).toFixed(0);
  return multiplier > 1 ? `+${percent}%` : `${percent}%`;
}

export function getDemandColor(demand: string): string {
  switch (demand) {
    case 'surge':
      return 'text-red-400';
    case 'high':
      return 'text-orange-400';
    case 'medium':
      return 'text-yellow-400';
    case 'low':
    default:
      return 'text-green-400';
  }
}

export function getTierColor(tier: string): string {
  switch (tier) {
    case 'elite':
      return 'text-purple-400';
    case 'premium':
      return 'text-yellow-400';
    case 'trusted':
      return 'text-blue-400';
    case 'standard':
    default:
      return 'text-gray-400';
  }
}

export function getTierBadgeStyle(tier: string): string {
  switch (tier) {
    case 'elite':
      return 'bg-purple-900/30 border-purple-500/50 text-purple-300';
    case 'premium':
      return 'bg-yellow-900/30 border-yellow-500/50 text-yellow-300';
    case 'trusted':
      return 'bg-blue-900/30 border-blue-500/50 text-blue-300';
    case 'standard':
    default:
      return 'bg-gray-900/30 border-gray-500/50 text-gray-300';
  }
}
