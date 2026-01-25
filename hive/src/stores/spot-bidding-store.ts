/**
 * Spot Bidding Store
 *
 * Implements AWS Spot-instance inspired bidding system where workers can set
 * maximum rates they are willing to accept and get matched with jobs above their threshold.
 */
import { create } from 'zustand';
import { invoke } from '@/lib/tauri';
import { createLogger } from '@/lib/logger';
import type {
  SpotBid,
  SpotRateHistory,
  SpotMarketStats,
  SpotBiddingConfig,
  BidSuggestion,
  SpotBiddingAnalytics,
  UpdateSpotBidRequest,
  JobType,
  SpotHistoryPeriod,
  SpotRateHistoryPoint,
  MarketCondition,
} from '@/types/spot-bidding';

const logger = createLogger('SpotBiddingStore');

interface SpotBiddingState {
  // Configuration
  config: SpotBiddingConfig | null;

  // Current bid state
  activeBid: SpotBid | null;

  // Market data
  marketStats: SpotMarketStats | null;
  rateHistory: SpotRateHistory[];

  // Bid assistant
  currentSuggestion: BidSuggestion | null;

  // Analytics
  analytics: SpotBiddingAnalytics | null;

  // UI State
  isLoading: boolean;
  isLoadingHistory: boolean;
  isLoadingSuggestion: boolean;
  error: string | null;
  lastUpdatedAt: number | null;

  // Actions
  fetchConfig: () => Promise<SpotBiddingConfig>;
  updateConfig: (config: Partial<SpotBiddingConfig>) => Promise<void>;
  fetchActiveBid: () => Promise<SpotBid | null>;
  createBid: (request: UpdateSpotBidRequest) => Promise<SpotBid>;
  updateBid: (bidId: string, request: UpdateSpotBidRequest) => Promise<SpotBid>;
  cancelBid: (bidId: string) => Promise<void>;
  pauseBid: (bidId: string) => Promise<void>;
  resumeBid: (bidId: string) => Promise<void>;
  fetchMarketStats: () => Promise<SpotMarketStats>;
  fetchRateHistory: (jobType: JobType, period: SpotHistoryPeriod) => Promise<SpotRateHistory>;
  fetchBidSuggestion: (jobTypes: JobType[]) => Promise<BidSuggestion>;
  fetchAnalytics: () => Promise<SpotBiddingAnalytics>;
  applyBidSuggestion: (suggestion: BidSuggestion) => Promise<SpotBid>;
  refreshAll: () => Promise<void>;
}

// Mock data generators for development
function generateMockMarketStats(): SpotMarketStats {
  const conditions: MarketCondition[] = ['buyers_market', 'balanced', 'sellers_market'];
  return {
    clearingPriceCents: 75 + Math.floor(Math.random() * 50),
    avgBidPriceCents: 80 + Math.floor(Math.random() * 40),
    activeBids: 150 + Math.floor(Math.random() * 100),
    pendingJobs: 500 + Math.floor(Math.random() * 1000),
    jobsPerMinute: 20 + Math.floor(Math.random() * 30),
    marketCondition: conditions[Math.floor(Math.random() * conditions.length)],
    volatilityIndex: Math.floor(Math.random() * 40),
    optimalBiddingWindow: Math.random() > 0.7,
    nextPriceChangeSeconds: Math.random() > 0.5 ? 300 + Math.floor(Math.random() * 600) : null,
  };
}

function generateMockRateHistory(jobType: JobType, period: SpotHistoryPeriod): SpotRateHistory {
  const periodHours: Record<SpotHistoryPeriod, number> = {
    '1h': 1,
    '6h': 6,
    '24h': 24,
    '7d': 168,
    '30d': 720,
  };

  const hours = periodHours[period];
  const pointCount = Math.min(hours, 24);
  const now = Date.now();
  const interval = (hours * 60 * 60 * 1000) / pointCount;

  const dataPoints: SpotRateHistoryPoint[] = [];
  let baseRate = 80 + Math.random() * 40;

  for (let i = 0; i < pointCount; i++) {
    const variation = (Math.random() - 0.5) * 20;
    baseRate = Math.max(50, Math.min(150, baseRate + variation));

    dataPoints.push({
      timestamp: now - (pointCount - i) * interval,
      avgRateCents: Math.round(baseRate),
      minRateCents: Math.round(baseRate * 0.7),
      maxRateCents: Math.round(baseRate * 1.3),
      p25RateCents: Math.round(baseRate * 0.85),
      p75RateCents: Math.round(baseRate * 1.15),
      jobCount: 50 + Math.floor(Math.random() * 100),
      activeWorkers: 100 + Math.floor(Math.random() * 50),
    });
  }

  const latestRate = dataPoints[dataPoints.length - 1].avgRateCents;
  const oldestRate = dataPoints[0].avgRateCents;
  const trendPercent = ((latestRate - oldestRate) / oldestRate) * 100;

  const conditions: MarketCondition[] = ['buyers_market', 'balanced', 'sellers_market'];

  return {
    jobType,
    period,
    dataPoints,
    currentAvgRateCents: latestRate,
    trendPercent,
    marketCondition: conditions[Math.floor(Math.random() * conditions.length)],
  };
}

function generateMockBidSuggestion(jobTypes: JobType[]): BidSuggestion {
  const baseRate = 85 + Math.floor(Math.random() * 30);
  return {
    suggestedMinRateCents: baseRate - 15,
    suggestedMaxRateCents: baseRate + 25,
    confidence: 0.7 + Math.random() * 0.25,
    expectedMatchRatePercent: 60 + Math.floor(Math.random() * 30),
    estimatedDailyEarningsCents: 5000 + Math.floor(Math.random() * 10000),
    reasons: [
      'Current market conditions favor sellers',
      `High demand for ${jobTypes[0] || 'image_generation'} jobs`,
      'Your GPU tier qualifies for premium rates',
      'Peak usage hours approaching',
    ],
    riskLevel: Math.random() > 0.7 ? 'high' : Math.random() > 0.4 ? 'medium' : 'low',
    alternatives: [
      {
        label: 'Conservative',
        description: 'Lower rate, higher match probability',
        rateCents: baseRate - 25,
        expectedMatchRatePercent: 85,
      },
      {
        label: 'Aggressive',
        description: 'Higher rate, lower match probability',
        rateCents: baseRate + 40,
        expectedMatchRatePercent: 40,
      },
      {
        label: 'Time-Limited',
        description: 'Premium rate during peak hours only',
        rateCents: baseRate + 20,
        expectedMatchRatePercent: 55,
      },
    ],
  };
}

function generateMockAnalytics(): SpotBiddingAnalytics {
  const jobTypes: JobType[] = [
    'image_generation',
    'image_upscaling',
    'image_inpainting',
    'controlnet',
    'lora_training',
    'img2img',
    'txt2img',
  ];

  const earningsByJobType: Record<JobType, number> = {} as Record<JobType, number>;
  const jobsByJobType: Record<JobType, number> = {} as Record<JobType, number>;

  for (const jobType of jobTypes) {
    earningsByJobType[jobType] = Math.floor(Math.random() * 50000);
    jobsByJobType[jobType] = Math.floor(Math.random() * 500);
  }

  return {
    totalJobsMatched: 1234 + Math.floor(Math.random() * 1000),
    totalEarningsCents: 150000 + Math.floor(Math.random() * 100000),
    avgMatchRateCents: 90 + Math.floor(Math.random() * 20),
    bestRateCents: 180 + Math.floor(Math.random() * 50),
    winRatePercent: 65 + Math.floor(Math.random() * 25),
    avgTimeToMatchSeconds: 5 + Math.floor(Math.random() * 30),
    earningsByJobType,
    jobsByJobType,
    hourlyPerformance: Array.from({ length: 24 }, (_, hour) => ({
      hour,
      dayOfWeek: 0,
      avgRateCents: 80 + Math.floor(Math.random() * 40),
      jobCount: 10 + Math.floor(Math.random() * 50),
      earningsCents: 1000 + Math.floor(Math.random() * 5000),
    })),
  };
}

function generateMockConfig(): SpotBiddingConfig {
  return {
    enabled: true,
    activeBid: null,
    autoAdjust: false,
    rateFloorCents: 50,
    rateCeilingCents: 200,
    preferredJobTypes: ['image_generation', 'txt2img'],
    autoPauseOnThermal: true,
    thermalThresholdCelsius: 80,
  };
}

function generateMockBid(request: UpdateSpotBidRequest): SpotBid {
  const now = Date.now();
  return {
    id: 'bid-' + Math.random().toString(36).substring(2, 10),
    workerId: 'worker-mock',
    minRateCents: request.minRateCents ?? 70,
    maxRateCents: request.maxRateCents ?? 120,
    jobTypes: request.jobTypes ?? ['image_generation'],
    status: 'active',
    createdAt: now,
    updatedAt: now,
    expiresAt: request.expiresAt ?? null,
    jobsMatched: 0,
    totalEarningsCents: 0,
  };
}

export const useSpotBiddingStore = create<SpotBiddingState>()((set, get) => ({
  // Initial state
  config: null,
  activeBid: null,
  marketStats: null,
  rateHistory: [],
  currentSuggestion: null,
  analytics: null,
  isLoading: false,
  isLoadingHistory: false,
  isLoadingSuggestion: false,
  error: null,
  lastUpdatedAt: null,

  fetchConfig: async () => {
    set({ isLoading: true, error: null });
    try {
      // Try to invoke backend command, fall back to mock
      let config: SpotBiddingConfig;
      try {
        config = await invoke<SpotBiddingConfig>('get_spot_bidding_config');
      } catch {
        logger.warn('Using mock spot bidding config');
        config = generateMockConfig();
      }
      set({
        config,
        isLoading: false,
        lastUpdatedAt: Date.now(),
      });
      return config;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoading: false, error: errorMsg });
      throw error;
    }
  },

  updateConfig: async (configUpdate) => {
    const currentConfig = get().config;
    if (!currentConfig) {
      throw new Error('Config not loaded');
    }

    set({ isLoading: true, error: null });
    try {
      const newConfig = { ...currentConfig, ...configUpdate };
      try {
        await invoke('update_spot_bidding_config', { config: newConfig });
      } catch {
        logger.warn('Using mock config update');
      }
      set({
        config: newConfig,
        isLoading: false,
        lastUpdatedAt: Date.now(),
      });
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoading: false, error: errorMsg });
      throw error;
    }
  },

  fetchActiveBid: async () => {
    set({ isLoading: true, error: null });
    try {
      let bid: SpotBid | null;
      try {
        bid = await invoke<SpotBid | null>('get_active_spot_bid');
      } catch {
        logger.warn('Using mock active bid');
        bid = null;
      }
      set({
        activeBid: bid,
        isLoading: false,
        lastUpdatedAt: Date.now(),
      });
      return bid;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoading: false, error: errorMsg });
      throw error;
    }
  },

  createBid: async (request) => {
    set({ isLoading: true, error: null });
    try {
      let bid: SpotBid;
      try {
        bid = await invoke<SpotBid>('create_spot_bid', { request });
      } catch {
        logger.warn('Using mock bid creation');
        bid = generateMockBid(request);
      }
      set({
        activeBid: bid,
        isLoading: false,
        lastUpdatedAt: Date.now(),
      });
      return bid;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoading: false, error: errorMsg });
      throw error;
    }
  },

  updateBid: async (bidId, request) => {
    set({ isLoading: true, error: null });
    try {
      let bid: SpotBid;
      try {
        bid = await invoke<SpotBid>('update_spot_bid', { bidId, request });
      } catch {
        logger.warn('Using mock bid update');
        const currentBid = get().activeBid;
        bid = {
          ...(currentBid || generateMockBid(request)),
          ...request,
          id: bidId,
          updatedAt: Date.now(),
        } as SpotBid;
      }
      set({
        activeBid: bid,
        isLoading: false,
        lastUpdatedAt: Date.now(),
      });
      return bid;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoading: false, error: errorMsg });
      throw error;
    }
  },

  cancelBid: async (bidId) => {
    set({ isLoading: true, error: null });
    try {
      try {
        await invoke('cancel_spot_bid', { bidId });
      } catch {
        logger.warn('Using mock bid cancellation');
      }
      set({
        activeBid: null,
        isLoading: false,
        lastUpdatedAt: Date.now(),
      });
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoading: false, error: errorMsg });
      throw error;
    }
  },

  pauseBid: async (bidId) => {
    set({ isLoading: true, error: null });
    try {
      let bid: SpotBid;
      try {
        bid = await invoke<SpotBid>('pause_spot_bid', { bidId });
      } catch {
        logger.warn('Using mock bid pause');
        const currentBid = get().activeBid;
        if (!currentBid) throw new Error('No active bid');
        bid = { ...currentBid, status: 'paused', updatedAt: Date.now() };
      }
      set({
        activeBid: bid,
        isLoading: false,
        lastUpdatedAt: Date.now(),
      });
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoading: false, error: errorMsg });
      throw error;
    }
  },

  resumeBid: async (bidId) => {
    set({ isLoading: true, error: null });
    try {
      let bid: SpotBid;
      try {
        bid = await invoke<SpotBid>('resume_spot_bid', { bidId });
      } catch {
        logger.warn('Using mock bid resume');
        const currentBid = get().activeBid;
        if (!currentBid) throw new Error('No active bid');
        bid = { ...currentBid, status: 'active', updatedAt: Date.now() };
      }
      set({
        activeBid: bid,
        isLoading: false,
        lastUpdatedAt: Date.now(),
      });
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoading: false, error: errorMsg });
      throw error;
    }
  },

  fetchMarketStats: async () => {
    set({ isLoading: true, error: null });
    try {
      let stats: SpotMarketStats;
      try {
        stats = await invoke<SpotMarketStats>('get_spot_market_stats');
      } catch {
        logger.warn('Using mock market stats');
        stats = generateMockMarketStats();
      }
      set({
        marketStats: stats,
        isLoading: false,
        lastUpdatedAt: Date.now(),
      });
      return stats;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoading: false, error: errorMsg });
      throw error;
    }
  },

  fetchRateHistory: async (jobType, period) => {
    set({ isLoadingHistory: true, error: null });
    try {
      let history: SpotRateHistory;
      try {
        history = await invoke<SpotRateHistory>('get_spot_rate_history', {
          jobType,
          period,
        });
      } catch {
        logger.warn('Using mock rate history');
        history = generateMockRateHistory(jobType, period);
      }

      // Update or add to history array
      set((state) => {
        const existingIndex = state.rateHistory.findIndex(
          (h) => h.jobType === jobType && h.period === period
        );
        const newHistory =
          existingIndex >= 0
            ? state.rateHistory.map((h, i) => (i === existingIndex ? history : h))
            : [...state.rateHistory, history];

        return {
          rateHistory: newHistory,
          isLoadingHistory: false,
          lastUpdatedAt: Date.now(),
        };
      });

      return history;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoadingHistory: false, error: errorMsg });
      throw error;
    }
  },

  fetchBidSuggestion: async (jobTypes) => {
    set({ isLoadingSuggestion: true, error: null });
    try {
      let suggestion: BidSuggestion;
      try {
        suggestion = await invoke<BidSuggestion>('get_bid_suggestion', { jobTypes });
      } catch {
        logger.warn('Using mock bid suggestion');
        suggestion = generateMockBidSuggestion(jobTypes);
      }
      set({
        currentSuggestion: suggestion,
        isLoadingSuggestion: false,
        lastUpdatedAt: Date.now(),
      });
      return suggestion;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoadingSuggestion: false, error: errorMsg });
      throw error;
    }
  },

  fetchAnalytics: async () => {
    set({ isLoading: true, error: null });
    try {
      let analytics: SpotBiddingAnalytics;
      try {
        analytics = await invoke<SpotBiddingAnalytics>('get_spot_bidding_analytics');
      } catch {
        logger.warn('Using mock analytics');
        analytics = generateMockAnalytics();
      }
      set({
        analytics,
        isLoading: false,
        lastUpdatedAt: Date.now(),
      });
      return analytics;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoading: false, error: errorMsg });
      throw error;
    }
  },

  applyBidSuggestion: async (suggestion) => {
    const state = get();
    const request: UpdateSpotBidRequest = {
      minRateCents: suggestion.suggestedMinRateCents,
      maxRateCents: suggestion.suggestedMaxRateCents,
    };

    if (state.activeBid) {
      return state.updateBid(state.activeBid.id, request);
    } else {
      return state.createBid(request);
    }
  },

  refreshAll: async () => {
    const state = get();
    await Promise.all([
      state.fetchConfig(),
      state.fetchActiveBid(),
      state.fetchMarketStats(),
      state.fetchAnalytics(),
    ]);
  },
}));

// Selector hooks for common state access patterns
export const useSpotBidEnabled = () =>
  useSpotBiddingStore((state) => state.config?.enabled ?? false);

export const useActiveBid = () => useSpotBiddingStore((state) => state.activeBid);

export const useMarketStats = () => useSpotBiddingStore((state) => state.marketStats);

export const useBidSuggestion = () => useSpotBiddingStore((state) => state.currentSuggestion);

export const useSpotAnalytics = () => useSpotBiddingStore((state) => state.analytics);

// Utility functions
export function getMarketConditionColor(condition: MarketCondition): string {
  switch (condition) {
    case 'sellers_market':
      return 'text-green-400';
    case 'buyers_market':
      return 'text-red-400';
    case 'balanced':
    default:
      return 'text-yellow-400';
  }
}

export function getMarketConditionLabel(condition: MarketCondition): string {
  switch (condition) {
    case 'sellers_market':
      return "Seller's Market";
    case 'buyers_market':
      return "Buyer's Market";
    case 'balanced':
    default:
      return 'Balanced Market';
  }
}

export function getRiskLevelColor(risk: 'low' | 'medium' | 'high'): string {
  switch (risk) {
    case 'low':
      return 'text-green-400';
    case 'medium':
      return 'text-yellow-400';
    case 'high':
      return 'text-red-400';
  }
}

export function formatJobType(jobType: JobType): string {
  const labels: Record<JobType, string> = {
    image_generation: 'Image Generation',
    image_upscaling: 'Upscaling',
    image_inpainting: 'Inpainting',
    controlnet: 'ControlNet',
    lora_training: 'LoRA Training',
    img2img: 'Img2Img',
    txt2img: 'Txt2Img',
  };
  return labels[jobType] || jobType;
}
