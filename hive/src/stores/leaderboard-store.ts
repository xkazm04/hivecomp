/**
 * Leaderboard Store - Zustand Store for Folding@Home-style Contribution Leaderboards
 *
 * Manages:
 * - Individual leaderboard rankings
 * - Team leaderboard rankings
 * - Personal contribution history
 * - User leaderboard settings (privacy mode, team membership, etc.)
 * - Milestone badge progress
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@/lib/tauri';
import type {
  LeaderboardPeriod,
  LeaderboardCategory,
  LeaderboardEntry,
  TeamLeaderboardEntry,
  LeaderboardData,
  TeamLeaderboardData,
  ContributionHistory,
  ContributionHistoryEntry,
  LeaderboardSettings,
  MilestoneBadge,
  LeaderboardFetchStatus,
  PrivacyMode,
} from '@/types/leaderboard';

// ============================================================================
// Raw types from Rust backend (snake_case)
// ============================================================================

interface RawLeaderboardEntry {
  worker_id: string;
  display_name: string;
  is_anonymous: boolean;
  rank: number;
  previous_rank: number | null;
  contribution_value: number;
  contribution_display: string;
  total_earnings: number;
  gpu_model: string | null;
  uptime_percent: number;
  jobs_completed: number;
  average_rating: number;
  badges: RawMilestoneBadge[];
  is_current_user: boolean;
  team_id: string | null;
  team_name: string | null;
  member_since: number;
  last_active: number;
  country_code: string | null;
}

interface RawTeamLeaderboardEntry {
  team_id: string;
  team_name: string;
  description: string | null;
  rank: number;
  previous_rank: number | null;
  total_contribution: number;
  member_count: number;
  avg_contribution_per_member: number;
  total_earnings: number;
  created_at: number;
  badges: RawMilestoneBadge[];
  top_contributors: { worker_id: string; display_name: string; contribution_value: number }[];
  is_current_user_member: boolean;
}

interface RawMilestoneBadge {
  id: string;
  type: string;
  tier: string;
  name: string;
  description: string;
  icon: string;
  unlocked: boolean;
  unlocked_at: number | null;
  progress: number;
  requirement: number;
  current_value: number;
}

interface RawContributionHistoryEntry {
  date: number;
  images_processed: number;
  jobs_completed: number;
  earnings: number;
  uptime_hours: number;
  compute_hours: number;
}

interface RawContributionHistory {
  daily_history: RawContributionHistoryEntry[];
  total_images_all_time: number;
  total_jobs_all_time: number;
  total_earnings_all_time: number;
  total_compute_hours_all_time: number;
  longest_uptime_streak: number;
  current_uptime_streak: number;
  best_day_images: number;
  best_day_date: number;
  badges: RawMilestoneBadge[];
}

interface RawLeaderboardData {
  period: LeaderboardPeriod;
  category: LeaderboardCategory;
  entries: RawLeaderboardEntry[];
  total_entries: number;
  current_user_entry: RawLeaderboardEntry | null;
  last_updated: number;
}

interface RawTeamLeaderboardData {
  period: LeaderboardPeriod;
  entries: RawTeamLeaderboardEntry[];
  total_teams: number;
  current_user_team: RawTeamLeaderboardEntry | null;
  last_updated: number;
}

interface RawLeaderboardSettings {
  privacy_mode: PrivacyMode;
  show_on_leaderboard: boolean;
  display_name: string | null;
  team_id: string | null;
  show_country: boolean;
  show_gpu_model: boolean;
}

// ============================================================================
// Mapping functions
// ============================================================================

function mapRawBadge(raw: RawMilestoneBadge): MilestoneBadge {
  return {
    id: raw.id,
    type: raw.type as MilestoneBadge['type'],
    tier: raw.tier as MilestoneBadge['tier'],
    name: raw.name,
    description: raw.description,
    icon: raw.icon,
    unlocked: raw.unlocked,
    unlockedAt: raw.unlocked_at,
    progress: raw.progress,
    requirement: raw.requirement,
    currentValue: raw.current_value,
  };
}

function mapRawEntry(raw: RawLeaderboardEntry): LeaderboardEntry {
  return {
    workerId: raw.worker_id,
    displayName: raw.display_name,
    isAnonymous: raw.is_anonymous,
    rank: raw.rank,
    previousRank: raw.previous_rank,
    contributionValue: raw.contribution_value,
    contributionDisplay: raw.contribution_display,
    totalEarnings: raw.total_earnings,
    gpuModel: raw.gpu_model,
    uptimePercent: raw.uptime_percent,
    jobsCompleted: raw.jobs_completed,
    averageRating: raw.average_rating,
    badges: raw.badges.map(mapRawBadge),
    isCurrentUser: raw.is_current_user,
    teamId: raw.team_id,
    teamName: raw.team_name,
    memberSince: raw.member_since,
    lastActive: raw.last_active,
    countryCode: raw.country_code,
  };
}

function mapRawTeamEntry(raw: RawTeamLeaderboardEntry): TeamLeaderboardEntry {
  return {
    teamId: raw.team_id,
    teamName: raw.team_name,
    description: raw.description,
    rank: raw.rank,
    previousRank: raw.previous_rank,
    totalContribution: raw.total_contribution,
    memberCount: raw.member_count,
    avgContributionPerMember: raw.avg_contribution_per_member,
    totalEarnings: raw.total_earnings,
    createdAt: raw.created_at,
    badges: raw.badges.map(mapRawBadge),
    topContributors: raw.top_contributors.map((c) => ({
      workerId: c.worker_id,
      displayName: c.display_name,
      contributionValue: c.contribution_value,
    })),
    isCurrentUserMember: raw.is_current_user_member,
  };
}

function mapRawHistoryEntry(raw: RawContributionHistoryEntry): ContributionHistoryEntry {
  return {
    date: raw.date,
    imagesProcessed: raw.images_processed,
    jobsCompleted: raw.jobs_completed,
    earnings: raw.earnings,
    uptimeHours: raw.uptime_hours,
    computeHours: raw.compute_hours,
  };
}

function mapRawHistory(raw: RawContributionHistory): ContributionHistory {
  return {
    dailyHistory: raw.daily_history.map(mapRawHistoryEntry),
    totalImagesAllTime: raw.total_images_all_time,
    totalJobsAllTime: raw.total_jobs_all_time,
    totalEarningsAllTime: raw.total_earnings_all_time,
    totalComputeHoursAllTime: raw.total_compute_hours_all_time,
    longestUptimeStreak: raw.longest_uptime_streak,
    currentUptimeStreak: raw.current_uptime_streak,
    bestDayImages: raw.best_day_images,
    bestDayDate: raw.best_day_date,
    badges: raw.badges.map(mapRawBadge),
  };
}

function mapRawSettings(raw: RawLeaderboardSettings): LeaderboardSettings {
  return {
    privacyMode: raw.privacy_mode,
    showOnLeaderboard: raw.show_on_leaderboard,
    displayName: raw.display_name,
    teamId: raw.team_id,
    showCountry: raw.show_country,
    showGpuModel: raw.show_gpu_model,
  };
}

// ============================================================================
// Store State Interface
// ============================================================================

interface LeaderboardState {
  // Current view settings
  currentPeriod: LeaderboardPeriod;
  // Team rankings have an independent period so switching team-tab filters
  // doesn't lie about which period the highlighted pill belongs to.
  currentTeamPeriod: LeaderboardPeriod;
  currentCategory: LeaderboardCategory;
  currentPage: number;
  pageSize: number;

  // Individual leaderboard data
  leaderboardData: LeaderboardData | null;
  currentUserEntry: LeaderboardEntry | null;

  // Team leaderboard data
  teamLeaderboardData: TeamLeaderboardData | null;
  currentUserTeam: TeamLeaderboardEntry | null;

  // Personal contribution history
  contributionHistory: ContributionHistory | null;

  // User settings
  settings: LeaderboardSettings;

  // Milestone badges
  milestoneBadges: MilestoneBadge[];

  // Fetch status
  fetchStatus: LeaderboardFetchStatus;
  teamFetchStatus: LeaderboardFetchStatus;
  historyFetchStatus: LeaderboardFetchStatus;
  errorMessage: string | null;
  lastUpdated: number | null;
  isLoading: boolean;

  // Actions - View Settings
  setPeriod: (period: LeaderboardPeriod) => void;
  setCategory: (category: LeaderboardCategory) => void;
  setPage: (page: number) => void;

  // Actions - Settings
  setPrivacyMode: (mode: PrivacyMode) => void;
  setShowOnLeaderboard: (show: boolean) => void;
  setDisplayName: (name: string | null) => void;
  setTeamId: (teamId: string | null) => void;
  updateSettings: (settings: Partial<LeaderboardSettings>) => Promise<void>;

  // Async Actions - Data Fetching
  fetchLeaderboard: (
    period?: LeaderboardPeriod,
    category?: LeaderboardCategory,
    page?: number
  ) => Promise<void>;
  fetchTeamLeaderboard: (period?: LeaderboardPeriod, page?: number) => Promise<void>;
  fetchContributionHistory: (days?: number) => Promise<void>;
  fetchMilestoneBadges: () => Promise<void>;
  fetchSettings: () => Promise<void>;

  // Team Actions
  joinTeam: (teamId: string) => Promise<void>;
  leaveTeam: () => Promise<void>;
  createTeam: (name: string, description?: string) => Promise<string>;

  // Reset
  reset: () => void;
}

// ============================================================================
// Default Values
// ============================================================================

const DEFAULT_SETTINGS: LeaderboardSettings = {
  privacyMode: 'public',
  showOnLeaderboard: true,
  displayName: null,
  teamId: null,
  showCountry: true,
  showGpuModel: true,
};

// ============================================================================
// Mock Data Generator (for development/demo)
// ============================================================================

function generateMockLeaderboardData(
  period: LeaderboardPeriod,
  category: LeaderboardCategory,
  page: number,
  pageSize: number
): LeaderboardData {
  const totalEntries = 1000;
  const startRank = (page - 1) * pageSize + 1;

  const mockGpus = ['RTX 4090', 'RTX 4080', 'RTX 3090', 'RTX 3080', 'A100', 'H100'];
  const mockNames = [
    'CryptoMiner_Pro',
    'GPULord',
    'AIWizard',
    'ComputeKing',
    'NeuralNinja',
    'TensorTitan',
    'MatrixMaster',
    'VectorViking',
    'PixelPioneer',
    'DataDragon',
  ];

  const entries: LeaderboardEntry[] = Array.from(
    { length: Math.min(pageSize, totalEntries - startRank + 1) },
    (_, i) => {
      const rank = startRank + i;
      const baseValue = 100000 - rank * 50 + Math.random() * 500;
      const isCurrentUser = rank === 42; // Mock current user at rank 42

      return {
        workerId: `worker-${rank}`,
        displayName: isCurrentUser ? 'You' : mockNames[i % mockNames.length] + rank,
        isAnonymous: Math.random() > 0.9,
        rank,
        previousRank: rank + Math.floor(Math.random() * 10) - 5,
        contributionValue: Math.max(0, Math.floor(baseValue)),
        contributionDisplay: `${Math.floor(baseValue).toLocaleString()} images`,
        totalEarnings: baseValue * 0.001,
        gpuModel: mockGpus[i % mockGpus.length],
        uptimePercent: 85 + Math.random() * 15,
        jobsCompleted: Math.floor(baseValue / 10),
        averageRating: 4 + Math.random(),
        badges: [],
        isCurrentUser,
        teamId: Math.random() > 0.5 ? `team-${Math.floor(rank / 10)}` : null,
        teamName: Math.random() > 0.5 ? `Team ${Math.floor(rank / 10)}` : null,
        memberSince: Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000,
        lastActive: Date.now() - Math.random() * 24 * 60 * 60 * 1000,
        countryCode: ['US', 'DE', 'UK', 'JP', 'CA'][Math.floor(Math.random() * 5)],
      };
    }
  );

  const currentUserEntry = entries.find((e) => e.isCurrentUser) || null;

  return {
    period,
    category,
    entries,
    totalEntries,
    currentUserEntry,
    lastUpdated: Date.now(),
  };
}

function generateMockTeamLeaderboardData(
  period: LeaderboardPeriod,
  page: number
): TeamLeaderboardData {
  const totalTeams = 200;
  const startRank = (page - 1) * 20 + 1;

  const teamNames = [
    'GPU Legends',
    'Compute Crusaders',
    'Neural Network Ninjas',
    'Matrix Masters',
    'Tensor Team',
    'AI Alliance',
    'Deep Learning Dragons',
    'Pixel Pioneers',
    'Vector Vikings',
    'Data Demons',
  ];

  const entries: TeamLeaderboardEntry[] = Array.from(
    { length: Math.min(20, totalTeams - startRank + 1) },
    (_, i) => {
      const rank = startRank + i;
      const baseValue = 1000000 - rank * 5000 + Math.random() * 10000;
      const memberCount = 10 + Math.floor(Math.random() * 90);
      const isCurrentUserMember = rank === 5; // Mock current user's team at rank 5

      return {
        teamId: `team-${rank}`,
        teamName: teamNames[i % teamNames.length],
        description: `Elite GPU computing team #${rank}`,
        rank,
        previousRank: rank + Math.floor(Math.random() * 5) - 2,
        totalContribution: Math.floor(baseValue),
        memberCount,
        avgContributionPerMember: Math.floor(baseValue / memberCount),
        totalEarnings: baseValue * 0.001,
        createdAt: Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000,
        badges: [],
        topContributors: [
          {
            workerId: `worker-${rank}-1`,
            displayName: 'TopGPU',
            contributionValue: Math.floor(baseValue * 0.15),
          },
          {
            workerId: `worker-${rank}-2`,
            displayName: 'GPUKing',
            contributionValue: Math.floor(baseValue * 0.12),
          },
          {
            workerId: `worker-${rank}-3`,
            displayName: 'ComputeAce',
            contributionValue: Math.floor(baseValue * 0.1),
          },
        ],
        isCurrentUserMember,
      };
    }
  );

  return {
    period,
    entries,
    totalTeams,
    currentUserTeam: entries.find((e) => e.isCurrentUserMember) || null,
    lastUpdated: Date.now(),
  };
}

function generateMockContributionHistory(days: number): ContributionHistory {
  const safeDays = Math.max(0, Math.floor(days));
  const dailyHistory: ContributionHistoryEntry[] = Array.from({ length: safeDays }, (_, i) => {
    const date = Date.now() - (safeDays - i - 1) * 24 * 60 * 60 * 1000;
    const baseImages = 500 + Math.random() * 500;
    return {
      date,
      imagesProcessed: Math.floor(baseImages),
      jobsCompleted: Math.floor(baseImages / 10),
      earnings: baseImages * 0.001,
      uptimeHours: 20 + Math.random() * 4,
      computeHours: 18 + Math.random() * 6,
    };
  });

  const totalImages = dailyHistory.reduce((sum, d) => sum + d.imagesProcessed, 0);
  const totalJobs = dailyHistory.reduce((sum, d) => sum + d.jobsCompleted, 0);
  const totalEarnings = dailyHistory.reduce((sum, d) => sum + d.earnings, 0);
  const totalHours = dailyHistory.reduce((sum, d) => sum + d.computeHours, 0);

  // Use a sentinel best-day when dailyHistory is empty — reducing an empty array
  // without an initial value throws "Reduce of empty array with no initial value",
  // which crashes the history chart for new workers (their most common state).
  const bestDay =
    dailyHistory.length > 0
      ? dailyHistory.reduce((best, d) => (d.imagesProcessed > best.imagesProcessed ? d : best))
      : { date: Date.now(), imagesProcessed: 0 };

  return {
    dailyHistory,
    totalImagesAllTime: totalImages * 12, // Simulate all-time being ~12 months
    totalJobsAllTime: totalJobs * 12,
    totalEarningsAllTime: totalEarnings * 12,
    totalComputeHoursAllTime: totalHours * 12,
    longestUptimeStreak: 45,
    currentUptimeStreak: 12,
    bestDayImages: bestDay.imagesProcessed,
    bestDayDate: bestDay.date,
    badges: [],
  };
}

function generateMockMilestoneBadges(): MilestoneBadge[] {
  return [
    {
      id: 'images_1000',
      type: 'images_processed',
      tier: 'silver',
      name: 'Thousand Strong',
      description: 'Process 1,000 images',
      icon: 'image',
      unlocked: true,
      unlockedAt: Date.now() - 30 * 24 * 60 * 60 * 1000,
      progress: 100,
      requirement: 1000,
      currentValue: 12450,
    },
    {
      id: 'images_10000',
      type: 'images_processed',
      tier: 'gold',
      name: 'Ten Thousand',
      description: 'Process 10,000 images',
      icon: 'images',
      unlocked: true,
      unlockedAt: Date.now() - 5 * 24 * 60 * 60 * 1000,
      progress: 100,
      requirement: 10000,
      currentValue: 12450,
    },
    {
      id: 'images_100000',
      type: 'images_processed',
      tier: 'platinum',
      name: 'Centurion',
      description: 'Process 100,000 images',
      icon: 'images',
      unlocked: false,
      unlockedAt: null,
      progress: 12.45,
      requirement: 100000,
      currentValue: 12450,
    },
    {
      id: 'uptime_7d',
      type: 'uptime_streak',
      tier: 'silver',
      name: 'Week Warrior',
      description: 'Maintain 7 days continuous uptime',
      icon: 'calendar',
      unlocked: true,
      unlockedAt: Date.now() - 20 * 24 * 60 * 60 * 1000,
      progress: 100,
      requirement: 168,
      currentValue: 288,
    },
    {
      id: 'days_30',
      type: 'consecutive_days',
      tier: 'silver',
      name: 'Month Streak',
      description: 'Contribute for 30 consecutive days',
      icon: 'flame',
      unlocked: false,
      unlockedAt: null,
      progress: 40,
      requirement: 30,
      currentValue: 12,
    },
  ];
}

// ============================================================================
// Store Creation
// ============================================================================

export const useLeaderboardStore = create<LeaderboardState>()(
  persist(
    (set, get) => ({
      // Initial state
      currentPeriod: 'week',
      currentTeamPeriod: 'week',
      currentCategory: 'contributions',
      currentPage: 1,
      pageSize: 50,

      leaderboardData: null,
      currentUserEntry: null,

      teamLeaderboardData: null,
      currentUserTeam: null,

      contributionHistory: null,

      settings: DEFAULT_SETTINGS,

      milestoneBadges: [],

      fetchStatus: 'idle',
      teamFetchStatus: 'idle',
      historyFetchStatus: 'idle',
      errorMessage: null,
      lastUpdated: null,
      isLoading: false,

      // View settings actions
      setPeriod: (period) => {
        set({ currentPeriod: period, currentPage: 1 });
        get().fetchLeaderboard(period);
      },

      setCategory: (category) => {
        set({ currentCategory: category, currentPage: 1 });
        get().fetchLeaderboard(undefined, category);
      },

      setPage: (page) => {
        set({ currentPage: page });
        get().fetchLeaderboard(undefined, undefined, page);
      },

      // Settings actions
      setPrivacyMode: (mode) => {
        set((state) => ({
          settings: { ...state.settings, privacyMode: mode },
        }));
      },

      setShowOnLeaderboard: (show) => {
        set((state) => ({
          settings: { ...state.settings, showOnLeaderboard: show },
        }));
      },

      setDisplayName: (name) => {
        set((state) => ({
          settings: { ...state.settings, displayName: name },
        }));
      },

      setTeamId: (teamId) => {
        set((state) => ({
          settings: { ...state.settings, teamId },
        }));
      },

      updateSettings: async (newSettings) => {
        const currentSettings = get().settings;
        const updatedSettings = { ...currentSettings, ...newSettings };

        // Capture per-field originals + the values we're about to apply.
        // On revert we only touch fields whose current value still equals
        // what we optimistically set — so a concurrent edit (whether from
        // another updateSettings call or a direct setter) is preserved
        // instead of being silently overwritten by a stale snapshot.
        const inFlightKeys = Object.keys(newSettings) as Array<keyof LeaderboardSettings>;
        const originalValues = {} as Pick<LeaderboardSettings, keyof LeaderboardSettings>;
        const optimisticValues = {} as Pick<LeaderboardSettings, keyof LeaderboardSettings>;
        for (const key of inFlightKeys) {
          (originalValues[key] as LeaderboardSettings[typeof key]) = currentSettings[key];
          (optimisticValues[key] as LeaderboardSettings[typeof key]) = updatedSettings[key];
        }

        set({ settings: updatedSettings });

        try {
          await invoke('update_leaderboard_settings', {
            settings: {
              privacy_mode: updatedSettings.privacyMode,
              show_on_leaderboard: updatedSettings.showOnLeaderboard,
              display_name: updatedSettings.displayName,
              team_id: updatedSettings.teamId,
              show_country: updatedSettings.showCountry,
              show_gpu_model: updatedSettings.showGpuModel,
            },
          });
        } catch (error) {
          set((state) => {
            const reverted = { ...state.settings };
            for (const key of inFlightKeys) {
              if (reverted[key] === optimisticValues[key]) {
                (reverted[key] as LeaderboardSettings[typeof key]) = originalValues[key];
              }
            }
            return { settings: reverted, errorMessage: String(error) };
          });
          throw error;
        }
      },

      // Data fetching actions
      fetchLeaderboard: async (period, category, page) => {
        const state = get();
        const usePeriod = period ?? state.currentPeriod;
        const useCategory = category ?? state.currentCategory;
        const usePage = page ?? state.currentPage;

        set({
          isLoading: true,
          fetchStatus: 'loading',
          currentPeriod: usePeriod,
          currentCategory: useCategory,
          currentPage: usePage,
        });

        try {
          // Try to fetch from backend, fall back to mock data
          let data: LeaderboardData;
          try {
            const rawData = await invoke<RawLeaderboardData>('get_leaderboard', {
              period: usePeriod,
              category: useCategory,
              page: usePage,
              pageSize: state.pageSize,
            });
            data = {
              period: rawData.period,
              category: rawData.category,
              entries: rawData.entries.map(mapRawEntry),
              totalEntries: rawData.total_entries,
              currentUserEntry: rawData.current_user_entry
                ? mapRawEntry(rawData.current_user_entry)
                : null,
              lastUpdated: rawData.last_updated,
            };
          } catch {
            // Use mock data if backend not available
            data = generateMockLeaderboardData(usePeriod, useCategory, usePage, state.pageSize);
          }

          set({
            leaderboardData: data,
            currentUserEntry: data.currentUserEntry,
            fetchStatus: 'success',
            lastUpdated: data.lastUpdated,
            isLoading: false,
            errorMessage: null,
          });
        } catch (error) {
          set({
            fetchStatus: 'error',
            errorMessage: String(error),
            isLoading: false,
          });
          throw error;
        }
      },

      fetchTeamLeaderboard: async (period, page) => {
        const state = get();
        const usePeriod = period ?? state.currentTeamPeriod;
        const usePage = page ?? 1;

        // Track team-period independently so the highlighted pill always
        // matches the data being fetched, even if the individual tab
        // changed period.
        set({ teamFetchStatus: 'loading', currentTeamPeriod: usePeriod });

        try {
          let data: TeamLeaderboardData;
          try {
            const rawData = await invoke<RawTeamLeaderboardData>('get_team_leaderboard', {
              period: usePeriod,
              page: usePage,
            });
            data = {
              period: rawData.period,
              entries: rawData.entries.map(mapRawTeamEntry),
              totalTeams: rawData.total_teams,
              currentUserTeam: rawData.current_user_team
                ? mapRawTeamEntry(rawData.current_user_team)
                : null,
              lastUpdated: rawData.last_updated,
            };
          } catch {
            // Use mock data if backend not available
            data = generateMockTeamLeaderboardData(usePeriod, usePage);
          }

          set({
            teamLeaderboardData: data,
            currentUserTeam: data.currentUserTeam,
            teamFetchStatus: 'success',
          });
        } catch (error) {
          set({
            teamFetchStatus: 'error',
            errorMessage: String(error),
          });
          throw error;
        }
      },

      fetchContributionHistory: async (days = 30) => {
        set({ historyFetchStatus: 'loading' });

        try {
          let data: ContributionHistory;
          try {
            const rawData = await invoke<RawContributionHistory>('get_contribution_history', {
              days,
            });
            data = mapRawHistory(rawData);
          } catch {
            // Use mock data if backend not available
            data = generateMockContributionHistory(days);
          }

          set({
            contributionHistory: data,
            historyFetchStatus: 'success',
          });
        } catch (error) {
          set({
            historyFetchStatus: 'error',
            errorMessage: String(error),
          });
          throw error;
        }
      },

      fetchMilestoneBadges: async () => {
        try {
          let badges: MilestoneBadge[];
          try {
            const rawBadges = await invoke<RawMilestoneBadge[]>('get_milestone_badges');
            badges = rawBadges.map(mapRawBadge);
          } catch {
            // Use mock data if backend not available
            badges = generateMockMilestoneBadges();
          }

          set({ milestoneBadges: badges });
        } catch (error) {
          set({ errorMessage: String(error) });
          throw error;
        }
      },

      fetchSettings: async () => {
        try {
          const rawSettings = await invoke<RawLeaderboardSettings>('get_leaderboard_settings');
          set({ settings: mapRawSettings(rawSettings) });
        } catch {
          // Use default settings if backend not available
          set({ settings: DEFAULT_SETTINGS });
        }
      },

      // Team actions
      joinTeam: async (teamId) => {
        try {
          await invoke('join_team', { teamId });
          set((state) => ({
            settings: { ...state.settings, teamId },
          }));
          // Refresh team leaderboard
          get().fetchTeamLeaderboard();
        } catch (error) {
          set({ errorMessage: String(error) });
          throw error;
        }
      },

      leaveTeam: async () => {
        try {
          await invoke('leave_team');
          set((state) => ({
            settings: { ...state.settings, teamId: null },
            currentUserTeam: null,
          }));
        } catch (error) {
          set({ errorMessage: String(error) });
          throw error;
        }
      },

      createTeam: async (name, description) => {
        try {
          const teamId = await invoke<string>('create_team', { name, description });
          set((state) => ({
            settings: { ...state.settings, teamId },
          }));
          // Refresh team leaderboard
          get().fetchTeamLeaderboard();
          return teamId;
        } catch (error) {
          set({ errorMessage: String(error) });
          throw error;
        }
      },

      reset: () => {
        set({
          currentPeriod: 'week',
          currentTeamPeriod: 'week',
          currentCategory: 'contributions',
          currentPage: 1,
          leaderboardData: null,
          currentUserEntry: null,
          teamLeaderboardData: null,
          currentUserTeam: null,
          contributionHistory: null,
          settings: DEFAULT_SETTINGS,
          milestoneBadges: [],
          fetchStatus: 'idle',
          teamFetchStatus: 'idle',
          historyFetchStatus: 'idle',
          errorMessage: null,
          lastUpdated: null,
          isLoading: false,
        });
      },
    }),
    {
      name: 'gpu-hive-leaderboard',
      partialize: (state) => ({
        settings: state.settings,
        currentPeriod: state.currentPeriod,
        currentTeamPeriod: state.currentTeamPeriod,
        currentCategory: state.currentCategory,
      }),
    }
  )
);

// ============================================================================
// Selector Hooks
// ============================================================================

export const useLeaderboardEntries = () =>
  useLeaderboardStore((state) => state.leaderboardData?.entries ?? []);

export const useCurrentUserRank = () =>
  useLeaderboardStore((state) => state.currentUserEntry?.rank ?? null);

export const useTeamLeaderboardEntries = () =>
  useLeaderboardStore((state) => state.teamLeaderboardData?.entries ?? []);

export const useContributionHistory = () =>
  useLeaderboardStore((state) => state.contributionHistory);

export const useMilestoneBadges = () => useLeaderboardStore((state) => state.milestoneBadges);

export const useUnlockedMilestoneBadges = () =>
  useLeaderboardStore((state) => state.milestoneBadges.filter((b) => b.unlocked));

export const useLeaderboardSettings = () => useLeaderboardStore((state) => state.settings);

export const useLeaderboardPeriod = () => useLeaderboardStore((state) => state.currentPeriod);

export const useLeaderboardCategory = () => useLeaderboardStore((state) => state.currentCategory);

export const useIsAnonymousMode = () =>
  useLeaderboardStore((state) => state.settings.privacyMode === 'anonymous');
