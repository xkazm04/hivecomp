import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@/lib/tauri';
import { debouncedStorage } from '@/lib/debounced-storage';
import type {
  OpportunityAlert,
  OpportunityType,
  OpportunityPriority,
  ModelDemand,
  RegionalPricing,
  EarningWindow,
  SmartSchedulerConfig,
  GamingDetection,
  MarketIntelligence,
  HeatMapData,
  OpportunityPreferences,
  OpportunityToast,
} from '@/types/opportunity';
import { createLogger } from '@/lib/logger';
import { createEventListenerManager } from '@/lib/event-listener-manager';

const logger = createLogger('OpportunityStore');
const eventManager = createEventListenerManager('OpportunityStore');

interface OpportunityState {
  // Opportunity alerts
  alerts: OpportunityAlert[];
  activeToast: OpportunityToast | null;

  // Market intelligence
  marketIntelligence: MarketIntelligence | null;
  modelDemands: ModelDemand[];
  regionalPricing: RegionalPricing[];
  earningWindows: EarningWindow[];
  heatMapData: HeatMapData | null;

  // Smart scheduler
  schedulerConfig: SmartSchedulerConfig;
  gamingDetection: GamingDetection | null;

  // User preferences
  preferences: OpportunityPreferences;

  // UI state
  isLoading: boolean;
  isLoadingHeatMap: boolean;
  error: string | null;
  lastUpdatedAt: number | null;

  // Actions - Alerts
  fetchOpportunityAlerts: () => Promise<OpportunityAlert[]>;
  dismissAlert: (alertId: string) => Promise<void>;
  actOnAlert: (alertId: string) => Promise<void>;
  clearAllAlerts: () => Promise<void>;
  showToast: (alert: OpportunityAlert) => void;
  hideToast: () => void;

  // Actions - Market Intelligence
  fetchMarketIntelligence: () => Promise<MarketIntelligence>;
  fetchModelDemands: () => Promise<ModelDemand[]>;
  fetchRegionalPricing: () => Promise<RegionalPricing[]>;
  fetchEarningWindows: () => Promise<EarningWindow[]>;
  fetchHeatMapData: (dataType: 'demand' | 'pricing' | 'earnings') => Promise<HeatMapData>;

  // Actions - Smart Scheduler
  fetchGamingDetection: () => Promise<GamingDetection>;
  updateSchedulerConfig: (config: Partial<SmartSchedulerConfig>) => Promise<void>;
  scheduleResume: (resumeAt: number) => Promise<void>;
  cancelScheduledResume: () => Promise<void>;

  // Actions - Preferences
  updatePreferences: (prefs: Partial<OpportunityPreferences>) => void;

  // Actions - Refresh
  refreshAll: () => Promise<void>;
}

// Default preferences
const defaultPreferences: OpportunityPreferences = {
  alertsEnabled: true,
  minToastPriority: 'medium',
  soundEnabled: false,
  enabledAlertTypes: [
    'demand_spike',
    'idle_earning',
    'optimal_window',
    'gaming_pause_suggest',
    'model_enable',
    'surge_ending',
  ],
  maxVisibleAlerts: 10,
  showEarningsEstimates: true,
};

// Default scheduler config
const defaultSchedulerConfig: SmartSchedulerConfig = {
  isEnabled: false,
  minRateMultiplier: 1.2,
  autoPauseGaming: false,
  autoResumeAfterGaming: true,
  preferredHours: [18, 19, 20, 21, 22, 23], // Evening hours
  showResumePrompts: true,
  quietHoursStart: null,
  quietHoursEnd: null,
};

export const useOpportunityStore = create<OpportunityState>()(
  persist(
    (set, get) => ({
      // Initial state
      alerts: [],
      activeToast: null,
      marketIntelligence: null,
      modelDemands: [],
      regionalPricing: [],
      earningWindows: [],
      heatMapData: null,
      schedulerConfig: defaultSchedulerConfig,
      gamingDetection: null,
      preferences: defaultPreferences,
      isLoading: false,
      isLoadingHeatMap: false,
      error: null,
      lastUpdatedAt: null,

      // Fetch opportunity alerts
      fetchOpportunityAlerts: async () => {
        set({ isLoading: true, error: null });
        try {
          const alerts = await invoke<OpportunityAlert[]>('get_opportunity_alerts');
          const state = get();

          // Filter by enabled types
          const filteredAlerts = alerts.filter(
            (a) => state.preferences.enabledAlertTypes.includes(a.type) && !a.isDismissed
          );

          // Show toast for new high-priority alerts
          const newHighPriority = filteredAlerts.find(
            (a) =>
              !state.alerts.some((existing) => existing.id === a.id) &&
              getPriorityWeight(a.priority) >= getPriorityWeight(state.preferences.minToastPriority)
          );

          set({
            alerts: filteredAlerts.slice(0, state.preferences.maxVisibleAlerts),
            isLoading: false,
            lastUpdatedAt: Date.now(),
          });

          if (newHighPriority && state.preferences.alertsEnabled) {
            get().showToast(newHighPriority);
          }

          return filteredAlerts;
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          logger.error('Failed to fetch opportunity alerts:', error);
          set({ isLoading: false, error: errorMsg });
          throw error;
        }
      },

      dismissAlert: async (alertId) => {
        try {
          await invoke('dismiss_opportunity_alert', { alertId });
          set((state) => ({
            alerts: state.alerts.filter((a) => a.id !== alertId),
          }));
        } catch (error) {
          logger.error('Failed to dismiss alert:', error);
          throw error;
        }
      },

      actOnAlert: async (alertId) => {
        try {
          await invoke('act_on_opportunity_alert', { alertId });
          set((state) => ({
            alerts: state.alerts.map((a) => (a.id === alertId ? { ...a, isActedOn: true } : a)),
          }));
        } catch (error) {
          logger.error('Failed to act on alert:', error);
          throw error;
        }
      },

      clearAllAlerts: async () => {
        try {
          await invoke('clear_opportunity_alerts');
          set({ alerts: [] });
        } catch (error) {
          logger.error('Failed to clear alerts:', error);
          throw error;
        }
      },

      showToast: (alert) => {
        set({
          activeToast: {
            alert,
            isVisible: true,
            autoHideDelay: alert.priority === 'urgent' ? 10000 : 5000,
            position: 'top-right',
          },
        });

        // Auto-hide after delay
        const delay = alert.priority === 'urgent' ? 10000 : 5000;
        setTimeout(() => {
          get().hideToast();
        }, delay);
      },

      hideToast: () => {
        set({ activeToast: null });
      },

      // Market Intelligence
      fetchMarketIntelligence: async () => {
        try {
          const intelligence = await invoke<MarketIntelligence>('get_market_intelligence');
          set({ marketIntelligence: intelligence });
          return intelligence;
        } catch (error) {
          logger.error('Failed to fetch market intelligence:', error);
          throw error;
        }
      },

      fetchModelDemands: async () => {
        try {
          const demands = await invoke<ModelDemand[]>('get_model_demands');
          set({ modelDemands: demands });
          return demands;
        } catch (error) {
          logger.error('Failed to fetch model demands:', error);
          throw error;
        }
      },

      fetchRegionalPricing: async () => {
        try {
          const pricing = await invoke<RegionalPricing[]>('get_regional_pricing');
          set({ regionalPricing: pricing });
          return pricing;
        } catch (error) {
          logger.error('Failed to fetch regional pricing:', error);
          throw error;
        }
      },

      fetchEarningWindows: async () => {
        try {
          const windows = await invoke<EarningWindow[]>('get_earning_windows');
          set({ earningWindows: windows });
          return windows;
        } catch (error) {
          logger.error('Failed to fetch earning windows:', error);
          throw error;
        }
      },

      fetchHeatMapData: async (dataType) => {
        set({ isLoadingHeatMap: true });
        try {
          const heatMap = await invoke<HeatMapData>('get_heat_map_data', { dataType });
          set({ heatMapData: heatMap, isLoadingHeatMap: false });
          return heatMap;
        } catch (error) {
          logger.error('Failed to fetch heat map data:', error);
          set({ isLoadingHeatMap: false });
          throw error;
        }
      },

      // Smart Scheduler
      fetchGamingDetection: async () => {
        try {
          const detection = await invoke<GamingDetection>('detect_gaming_activity');
          set({ gamingDetection: detection });
          return detection;
        } catch (error) {
          logger.error('Failed to detect gaming:', error);
          throw error;
        }
      },

      updateSchedulerConfig: async (config) => {
        try {
          const newConfig = { ...get().schedulerConfig, ...config };
          await invoke('update_smart_scheduler_config', { config: newConfig });
          set({ schedulerConfig: newConfig });
        } catch (error) {
          logger.error('Failed to update scheduler config:', error);
          throw error;
        }
      },

      scheduleResume: async (resumeAt) => {
        try {
          await invoke('schedule_worker_resume', { resumeAt });
        } catch (error) {
          logger.error('Failed to schedule resume:', error);
          throw error;
        }
      },

      cancelScheduledResume: async () => {
        try {
          await invoke('cancel_scheduled_resume');
        } catch (error) {
          logger.error('Failed to cancel scheduled resume:', error);
          throw error;
        }
      },

      // Preferences
      updatePreferences: (prefs) => {
        set((state) => ({
          preferences: { ...state.preferences, ...prefs },
        }));
      },

      // Refresh all data
      refreshAll: async () => {
        const state = get();
        await Promise.all([
          state.fetchOpportunityAlerts(),
          state.fetchMarketIntelligence(),
          state.fetchModelDemands(),
          state.fetchEarningWindows(),
        ]);
      },
    }),
    {
      name: 'gpu-hive-opportunity',
      storage: debouncedStorage,
      partialize: (state) => ({
        preferences: state.preferences,
        schedulerConfig: state.schedulerConfig,
      }),
    }
  )
);

// Helper function to get priority weight for comparison
function getPriorityWeight(priority: OpportunityPriority): number {
  switch (priority) {
    case 'urgent':
      return 4;
    case 'high':
      return 3;
    case 'medium':
      return 2;
    case 'low':
      return 1;
    default:
      return 0;
  }
}

// Event listeners for real-time alerts
export async function setupOpportunityEventListeners(): Promise<void> {
  await eventManager.setup([
    {
      eventName: 'opportunity-alert',
      handler: (event: { payload: OpportunityAlert }) => {
        const store = useOpportunityStore.getState();
        const alert = event.payload;

        // Check if enabled
        if (!store.preferences.alertsEnabled) return;
        if (!store.preferences.enabledAlertTypes.includes(alert.type)) return;

        // Add to alerts list
        useOpportunityStore.setState((state) => ({
          alerts: [alert, ...state.alerts].slice(0, state.preferences.maxVisibleAlerts),
        }));

        // Show toast if priority meets threshold
        if (
          getPriorityWeight(alert.priority) >= getPriorityWeight(store.preferences.minToastPriority)
        ) {
          store.showToast(alert);
        }
      },
    },
    {
      eventName: 'gaming-detected',
      handler: (event: { payload: GamingDetection }) => {
        useOpportunityStore.setState({ gamingDetection: event.payload });
      },
    },
  ]);

  logger.info('Opportunity event listeners set up');
}

export async function cleanupOpportunityEventListeners(): Promise<void> {
  await eventManager.cleanup();
  logger.info('Opportunity event listeners cleaned up');
}

// Selectors
export function selectActiveAlerts(state: OpportunityState): OpportunityAlert[] {
  return state.alerts.filter((a) => !a.isDismissed && !a.isActedOn);
}

export function selectHighPriorityAlerts(state: OpportunityState): OpportunityAlert[] {
  return state.alerts.filter(
    (a) => !a.isDismissed && (a.priority === 'high' || a.priority === 'urgent')
  );
}

export function selectTopOpportunity(state: OpportunityState): OpportunityAlert | null {
  const active = selectActiveAlerts(state);
  if (active.length === 0) return null;

  // Sort by priority then by potential earnings
  return active.sort((a, b) => {
    const priorityDiff = getPriorityWeight(b.priority) - getPriorityWeight(a.priority);
    if (priorityDiff !== 0) return priorityDiff;
    return (b.potentialEarningsCents || 0) - (a.potentialEarningsCents || 0);
  })[0];
}

export function selectTotalPotentialEarnings(state: OpportunityState): number {
  return state.alerts
    .filter((a) => !a.isDismissed && !a.isActedOn)
    .reduce((sum, a) => sum + (a.potentialEarningsCents || 0), 0);
}

export function selectHotModels(state: OpportunityState): ModelDemand[] {
  return state.modelDemands
    .filter((m) => m.demandLevel === 'surge' || m.demandLevel === 'high')
    .sort((a, b) => b.demandScore - a.demandScore);
}

export function selectNextPeakWindow(state: OpportunityState): EarningWindow | null {
  const now = new Date();
  const currentHour = now.getHours();
  const currentDay = now.getDay();

  return (
    state.earningWindows.find(
      (w) =>
        w.isRecommended &&
        (w.dayOfWeek > currentDay || (w.dayOfWeek === currentDay && w.hour > currentHour))
    ) || null
  );
}

// Format helpers
export function formatOpportunityType(type: OpportunityType): string {
  switch (type) {
    case 'demand_spike':
      return 'Demand Spike';
    case 'idle_earning':
      return 'Idle Earning';
    case 'optimal_window':
      return 'Peak Window';
    case 'gaming_pause_suggest':
      return 'Gaming Detected';
    case 'model_enable':
      return 'Enable Model';
    case 'surge_ending':
      return 'Surge Ending';
    case 'tier_upgrade':
      return 'Tier Upgrade';
    case 'regional_premium':
      return 'Regional Premium';
    default:
      return 'Opportunity';
  }
}

export function getOpportunityIcon(type: OpportunityType): string {
  switch (type) {
    case 'demand_spike':
      return 'trending-up';
    case 'idle_earning':
      return 'zap';
    case 'optimal_window':
      return 'clock';
    case 'gaming_pause_suggest':
      return 'gamepad';
    case 'model_enable':
      return 'plus-circle';
    case 'surge_ending':
      return 'alert-triangle';
    case 'tier_upgrade':
      return 'award';
    case 'regional_premium':
      return 'map-pin';
    default:
      return 'bell';
  }
}

export function getPriorityColor(priority: OpportunityPriority): string {
  switch (priority) {
    case 'urgent':
      return 'text-red-400';
    case 'high':
      return 'text-orange-400';
    case 'medium':
      return 'text-yellow-400';
    case 'low':
      return 'text-blue-400';
    default:
      return 'text-gray-400';
  }
}

export function getPriorityBgColor(priority: OpportunityPriority): string {
  switch (priority) {
    case 'urgent':
      return 'bg-red-900/30 border-red-500/50';
    case 'high':
      return 'bg-orange-900/30 border-orange-500/50';
    case 'medium':
      return 'bg-yellow-900/30 border-yellow-500/50';
    case 'low':
      return 'bg-blue-900/30 border-blue-500/50';
    default:
      return 'bg-gray-900/30 border-gray-500/50';
  }
}
