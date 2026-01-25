/**
 * @deprecated This store is deprecated. Use `useEarningsDomainStore` from '@/stores/earnings-domain-store' instead.
 * The pricing functionality is included in the PricingSlice of the earnings domain store.
 * This file will be removed in a future version.
 *
 * Migration:
 * ```typescript
 * // Old usage:
 * import { usePricingStore } from '@/stores/pricing-store';
 *
 * // New usage:
 * import { useEarningsDomainStore } from '@/stores/earnings-domain-store';
 * // Access pricing via: useEarningsDomainStore(state => state.workerPricing)
 * ```
 */
import { create } from 'zustand';
import { invoke } from '@/lib/tauri';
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
import { createLogger } from '@/lib/logger';

const logger = createLogger('PricingStore');

interface PricingState {
  // Worker pricing data
  workerPricing: WorkerPricing | null;
  networkStats: NetworkPricingStats | null;
  predictions: PricePrediction[];
  hourlyForecast: HourlyForecast[];
  alerts: PricingAlert[];
  earningsProjection: EarningsProjection | null;

  // UI State
  isLoading: boolean;
  isLoadingPredictions: boolean;
  isLoadingForecast: boolean;
  error: string | null;
  lastUpdatedAt: number | null;

  // Actions
  fetchWorkerPricing: () => Promise<WorkerPricing>;
  fetchNetworkStats: () => Promise<NetworkPricingStats>;
  fetchPredictions: (hoursAhead?: number) => Promise<PricePrediction[]>;
  fetchHourlyForecast: () => Promise<HourlyForecast[]>;
  fetchAlerts: () => Promise<PricingAlert[]>;
  fetchEarningsProjection: (periodHours?: number) => Promise<EarningsProjection>;
  estimateBudget: (request: BudgetEstimationRequest) => Promise<BudgetEstimation>;
  markAlertRead: (alertId: string) => Promise<void>;
  clearAlerts: () => Promise<void>;
  refreshAll: () => Promise<void>;
}

export const usePricingStore = create<PricingState>()((set, get) => ({
  // Initial state
  workerPricing: null,
  networkStats: null,
  predictions: [],
  hourlyForecast: [],
  alerts: [],
  earningsProjection: null,
  isLoading: false,
  isLoadingPredictions: false,
  isLoadingForecast: false,
  error: null,
  lastUpdatedAt: null,

  fetchWorkerPricing: async () => {
    set({ isLoading: true, error: null });
    try {
      const pricing = await invoke<WorkerPricing>('get_worker_pricing');
      set({
        workerPricing: pricing,
        isLoading: false,
        lastUpdatedAt: Date.now(),
      });
      return pricing;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      set({ isLoading: false, error: errorMsg });
      throw error;
    }
  },

  fetchNetworkStats: async () => {
    try {
      const stats = await invoke<NetworkPricingStats>('get_network_pricing_stats');
      set({ networkStats: stats });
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

  fetchAlerts: async () => {
    try {
      const alerts = await invoke<PricingAlert[]>('get_pricing_alerts');
      set({ alerts });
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

  markAlertRead: async (alertId) => {
    try {
      await invoke('mark_alert_read', { alertId });
      // Update local state
      set((state) => ({
        alerts: state.alerts.map((a) => (a.id === alertId ? { ...a, isRead: true } : a)),
      }));
    } catch (error) {
      logger.error('Failed to mark alert as read:', error);
      throw error;
    }
  },

  clearAlerts: async () => {
    try {
      await invoke('clear_pricing_alerts');
      set({ alerts: [] });
    } catch (error) {
      logger.error('Failed to clear alerts:', error);
      throw error;
    }
  },

  refreshAll: async () => {
    const state = get();
    await Promise.all([
      state.fetchWorkerPricing(),
      state.fetchNetworkStats(),
      state.fetchAlerts(),
      state.fetchEarningsProjection(),
    ]);
  },
}));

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
