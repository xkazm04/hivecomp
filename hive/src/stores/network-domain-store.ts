import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@/lib/tauri';
import { debouncedStorage } from '@/lib/debounced-storage';
import type { NetworkStatus, WorkerRegistration, JobAssignment } from '@/types/network';
import type {
  NetworkHealthMetrics,
  DiagnosticsReport,
  NetworkDiagnosticsResult,
  SpeedTestResult,
  TroubleshootingStep,
  TroubleshootingWizardState,
  ConnectionQuality,
  DiagnosticStatus,
} from '@/types/network-health';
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
import type {
  QueueStats,
  ModelQueueInfo,
  QueuedJob,
  WorkerPrioritySettings,
  WorkModeType,
  WorkModeConfig,
  PricingFloor,
} from '@/types/job-queue';
import { createLogger } from '@/lib/logger';
import { createEventListenerManager } from '@/lib/event-listener-manager';

const logger = createLogger('NetworkDomainStore');
const eventManager = createEventListenerManager('NetworkDomainStore');

// ============================================================================
// Types
// ============================================================================

type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

// ============================================================================
// Connection Slice Interface
// ============================================================================

interface ConnectionSlice {
  connectionStatus: ConnectionStatus;
  connectionErrorMessage: string | null;
  workerId: string | null;
  isRegistered: boolean;
  lastHeartbeat: number | null;

  setConnectionStatus: (status: ConnectionStatus, error?: string) => void;
  setWorkerId: (id: string | null) => void;
  setIsRegistered: (registered: boolean) => void;
  setLastHeartbeat: (timestamp: number) => void;

  register: (registration: WorkerRegistration) => Promise<void>;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  checkRegistration: () => Promise<boolean>;
  fetchNetworkStatus: () => Promise<NetworkStatus>;
}

// ============================================================================
// Network Health Slice Interface
// ============================================================================

interface NetworkHealthSlice {
  healthMetrics: NetworkHealthMetrics | null;
  healthIsMonitoring: boolean;
  lastPingMs: number | null;
  pingError: string | null;

  diagnosticsReport: DiagnosticsReport | null;
  isDiagnosticsRunning: boolean;
  diagnosticsProgress: string | null;

  speedTestResult: SpeedTestResult | null;
  isSpeedTestRunning: boolean;
  speedTestProgress: string | null;

  fullDiagnostics: NetworkDiagnosticsResult | null;

  troubleshootingWizard: TroubleshootingWizardState;

  setHealthMetrics: (metrics: NetworkHealthMetrics) => void;
  setHealthIsMonitoring: (monitoring: boolean) => void;
  setLastPing: (ms: number | null, error?: string) => void;
  setDiagnosticsRunning: (running: boolean) => void;
  setDiagnosticsProgress: (progress: string | null) => void;
  setDiagnosticsReport: (report: DiagnosticsReport | null) => void;
  setSpeedTestRunning: (running: boolean) => void;
  setSpeedTestProgress: (progress: string | null) => void;
  setSpeedTestResult: (result: SpeedTestResult | null) => void;
  setFullDiagnostics: (result: NetworkDiagnosticsResult | null) => void;

  openTroubleshootingWizard: (issue?: string) => void;
  closeTroubleshootingWizard: () => void;
  setTroubleshootingStep: (index: number) => void;
  completeTroubleshootingStep: (
    index: number,
    result: 'success' | 'failed' | 'skipped',
    message?: string
  ) => void;
  resetTroubleshooting: () => void;

  fetchHealthMetrics: () => Promise<NetworkHealthMetrics>;
  pingCoordinator: () => Promise<number>;
  runDiagnostics: () => Promise<NetworkDiagnosticsResult>;
  runSpeedTest: () => Promise<SpeedTestResult>;
  startHealthMonitoring: () => Promise<void>;
  recordReconnect: () => Promise<void>;
}

// ============================================================================
// Jobs Slice Interface
// ============================================================================

interface JobsSlice {
  currentJob: JobAssignment | null;
  jobStartedAt: number | null;
  isCancelling: boolean;
  cancelError: string | null;

  setCurrentJob: (job: JobAssignment | null) => void;
  clearCurrentJob: () => void;
  setCancelling: (isCancelling: boolean) => void;
  setCancelError: (error: string | null) => void;
}

// ============================================================================
// Job Queue Slice Interface
// ============================================================================

interface JobQueueSlice {
  queueStats: QueueStats | null;
  modelQueues: ModelQueueInfo[];
  visibleJobs: QueuedJob[];
  prioritySettings: WorkerPrioritySettings | null;

  queueDepthAnalysis: {
    queueDepth: number;
    recommendation: string;
    suggestedAction: string;
    estimatedJobsPerHour: number;
  } | null;

  queueIsLoading: boolean;
  isLoadingSettings: boolean;
  queueError: string | null;
  queueLastRefreshedAt: number | null;

  fetchQueueStats: () => Promise<QueueStats>;
  fetchModelQueues: () => Promise<ModelQueueInfo[]>;
  fetchVisibleJobs: () => Promise<QueuedJob[]>;
  fetchPrioritySettings: () => Promise<WorkerPrioritySettings>;
  fetchQueueDepthAnalysis: () => Promise<void>;
  updatePrioritySettings: (settings: WorkerPrioritySettings) => Promise<void>;
  setWorkMode: (mode: WorkModeType) => Promise<WorkModeConfig>;
  updatePricingFloor: (floor: PricingFloor) => Promise<void>;
  updateModelPreference: (
    modelId: string,
    enabled: boolean,
    priorityWeight: number,
    minReward: number | null
  ) => Promise<void>;
  refreshQueue: () => Promise<void>;
}

// ============================================================================
// Opportunity Slice Interface
// ============================================================================

interface OpportunitySlice {
  opportunityAlerts: OpportunityAlert[];
  activeToast: OpportunityToast | null;

  marketIntelligence: MarketIntelligence | null;
  modelDemands: ModelDemand[];
  regionalPricing: RegionalPricing[];
  earningWindows: EarningWindow[];
  heatMapData: HeatMapData | null;

  schedulerConfig: SmartSchedulerConfig;
  gamingDetection: GamingDetection | null;

  opportunityPreferences: OpportunityPreferences;

  opportunityIsLoading: boolean;
  isLoadingHeatMap: boolean;
  opportunityError: string | null;
  opportunityLastUpdatedAt: number | null;

  fetchOpportunityAlerts: () => Promise<OpportunityAlert[]>;
  dismissOpportunityAlert: (alertId: string) => Promise<void>;
  actOnAlert: (alertId: string) => Promise<void>;
  clearAllOpportunityAlerts: () => Promise<void>;
  showToast: (alert: OpportunityAlert) => void;
  hideToast: () => void;

  fetchMarketIntelligence: () => Promise<MarketIntelligence>;
  fetchModelDemands: () => Promise<ModelDemand[]>;
  fetchRegionalPricing: () => Promise<RegionalPricing[]>;
  fetchEarningWindows: () => Promise<EarningWindow[]>;
  fetchHeatMapData: (dataType: 'demand' | 'pricing' | 'earnings') => Promise<HeatMapData>;

  fetchGamingDetection: () => Promise<GamingDetection>;
  updateSchedulerConfig: (config: Partial<SmartSchedulerConfig>) => Promise<void>;
  scheduleResume: (resumeAt: number) => Promise<void>;
  cancelScheduledResume: () => Promise<void>;

  updateOpportunityPreferences: (prefs: Partial<OpportunityPreferences>) => void;

  refreshOpportunityData: () => Promise<void>;
}

// ============================================================================
// Combined Network Domain State
// ============================================================================

type NetworkDomainState = ConnectionSlice &
  NetworkHealthSlice &
  JobsSlice &
  JobQueueSlice &
  OpportunitySlice;

// ============================================================================
// Default Values
// ============================================================================

const createTroubleshootingSteps = (_issue?: string): TroubleshootingStep[] => {
  return [
    {
      id: 'check-internet',
      title: 'Check Internet Connection',
      description: 'Verify that your computer is connected to the internet.',
      actionType: 'automatic',
      actionLabel: 'Run Test',
      completed: false,
      result: 'pending',
      resultMessage: null,
    },
    {
      id: 'dns-resolution',
      title: 'Test DNS Resolution',
      description: 'Check if domain names can be resolved correctly.',
      actionType: 'automatic',
      actionLabel: 'Test DNS',
      completed: false,
      result: 'pending',
      resultMessage: null,
    },
    {
      id: 'coordinator-reachability',
      title: 'Test Coordinator Connection',
      description: 'Verify connection to the Comqute coordinator server.',
      actionType: 'automatic',
      actionLabel: 'Test Connection',
      completed: false,
      result: 'pending',
      resultMessage: null,
    },
    {
      id: 'firewall-check',
      title: 'Check Firewall Settings',
      description: 'Ensure the application is allowed through your firewall.',
      actionType: 'manual',
      actionLabel: 'View Instructions',
      completed: false,
      result: 'pending',
      resultMessage: null,
    },
    {
      id: 'port-check',
      title: 'Verify Required Ports',
      description: 'Check that required network ports are accessible.',
      actionType: 'automatic',
      actionLabel: 'Check Ports',
      completed: false,
      result: 'pending',
      resultMessage: null,
    },
    {
      id: 'speed-test',
      title: 'Test Network Speed',
      description: 'Measure your upload and download speeds.',
      actionType: 'automatic',
      actionLabel: 'Run Speed Test',
      completed: false,
      result: 'pending',
      resultMessage: null,
    },
  ];
};

const defaultOpportunityPreferences: OpportunityPreferences = {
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

const defaultSchedulerConfig: SmartSchedulerConfig = {
  isEnabled: false,
  minRateMultiplier: 1.2,
  autoPauseGaming: false,
  autoResumeAfterGaming: true,
  preferredHours: [18, 19, 20, 21, 22, 23],
  showResumePrompts: true,
  quietHoursStart: null,
  quietHoursEnd: null,
};

// Helper function to get priority weight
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

// ============================================================================
// Network Domain Store
// ============================================================================

export const useNetworkDomainStore = create<NetworkDomainState>()(
  persist(
    (set, get) => ({
      // =======================================================================
      // Connection Slice State
      // =======================================================================
      connectionStatus: 'disconnected',
      connectionErrorMessage: null,
      workerId: null,
      isRegistered: false,
      lastHeartbeat: null,

      setConnectionStatus: (status, error) =>
        set({
          connectionStatus: status,
          connectionErrorMessage: error || null,
        }),

      setWorkerId: (id) => set({ workerId: id }),
      setIsRegistered: (registered) => set({ isRegistered: registered }),
      setLastHeartbeat: (timestamp) => set({ lastHeartbeat: timestamp }),

      register: async (registration) => {
        set({ connectionStatus: 'connecting', connectionErrorMessage: null });
        try {
          await invoke('register_worker', {
            gpuModel: registration.gpuModel,
            vramMb: registration.vramMb,
            supportedModels: registration.supportedModels,
            maxConcurrentJobs: registration.maxConcurrentJobs,
          });
          set({ isRegistered: true });
        } catch (error) {
          set({
            connectionStatus: 'error',
            connectionErrorMessage: String(error),
            isRegistered: false,
          });
          throw error;
        }
      },

      connect: async () => {
        set({ connectionStatus: 'connecting', connectionErrorMessage: null });
        try {
          await invoke('connect_to_network');
          set({ connectionStatus: 'connected' });
        } catch (error) {
          set({
            connectionStatus: 'error',
            connectionErrorMessage: String(error),
          });
          throw error;
        }
      },

      disconnect: async () => {
        try {
          await invoke('disconnect_from_network');
          set({
            connectionStatus: 'disconnected',
            connectionErrorMessage: null,
          });
        } catch (error) {
          logger.error('Failed to disconnect:', error);
          throw error;
        }
      },

      checkRegistration: async () => {
        try {
          const registered = await invoke<boolean>('is_worker_registered');
          set({ isRegistered: registered });
          return registered;
        } catch (error) {
          logger.error('Failed to check registration:', error);
          return false;
        }
      },

      fetchNetworkStatus: async () => {
        try {
          const status = await invoke<NetworkStatus>('get_network_status');
          set({
            connectionStatus: status.connectionStatus,
            connectionErrorMessage: status.errorMessage,
            workerId: status.workerId,
            lastHeartbeat: status.lastHeartbeat,
          });
          return status;
        } catch (error) {
          logger.error('Failed to fetch network status:', error);
          throw error;
        }
      },

      // =======================================================================
      // Network Health Slice State
      // =======================================================================
      healthMetrics: null,
      healthIsMonitoring: false,
      lastPingMs: null,
      pingError: null,
      diagnosticsReport: null,
      isDiagnosticsRunning: false,
      diagnosticsProgress: null,
      speedTestResult: null,
      isSpeedTestRunning: false,
      speedTestProgress: null,
      fullDiagnostics: null,
      troubleshootingWizard: {
        isOpen: false,
        currentStepIndex: 0,
        steps: [],
        issue: null,
        isRunning: false,
      },

      setHealthMetrics: (metrics) => set({ healthMetrics: metrics }),
      setHealthIsMonitoring: (monitoring) => set({ healthIsMonitoring: monitoring }),
      setLastPing: (ms, error) => set({ lastPingMs: ms, pingError: error || null }),
      setDiagnosticsRunning: (running) => set({ isDiagnosticsRunning: running }),
      setDiagnosticsProgress: (progress) => set({ diagnosticsProgress: progress }),
      setDiagnosticsReport: (report) => set({ diagnosticsReport: report }),
      setSpeedTestRunning: (running) => set({ isSpeedTestRunning: running }),
      setSpeedTestProgress: (progress) => set({ speedTestProgress: progress }),
      setSpeedTestResult: (result) => set({ speedTestResult: result }),
      setFullDiagnostics: (result) => set({ fullDiagnostics: result }),

      openTroubleshootingWizard: (issue) =>
        set({
          troubleshootingWizard: {
            isOpen: true,
            currentStepIndex: 0,
            steps: createTroubleshootingSteps(issue),
            issue: issue || null,
            isRunning: false,
          },
        }),

      closeTroubleshootingWizard: () =>
        set((state) => ({
          troubleshootingWizard: {
            ...state.troubleshootingWizard,
            isOpen: false,
          },
        })),

      setTroubleshootingStep: (index) =>
        set((state) => ({
          troubleshootingWizard: {
            ...state.troubleshootingWizard,
            currentStepIndex: index,
          },
        })),

      completeTroubleshootingStep: (index, result, message) =>
        set((state) => {
          const steps = [...state.troubleshootingWizard.steps];
          if (steps[index]) {
            steps[index] = {
              ...steps[index],
              completed: true,
              result,
              resultMessage: message || null,
            };
          }
          return {
            troubleshootingWizard: {
              ...state.troubleshootingWizard,
              steps,
            },
          };
        }),

      resetTroubleshooting: () =>
        set((state) => ({
          troubleshootingWizard: {
            ...state.troubleshootingWizard,
            currentStepIndex: 0,
            steps: createTroubleshootingSteps(state.troubleshootingWizard.issue || undefined),
            isRunning: false,
          },
        })),

      fetchHealthMetrics: async () => {
        try {
          const metrics = await invoke<NetworkHealthMetrics>('get_network_health_metrics');
          set({ healthMetrics: metrics });
          return metrics;
        } catch (error) {
          logger.error('Failed to fetch network health metrics:', error);
          throw error;
        }
      },

      pingCoordinator: async () => {
        try {
          const latency = await invoke<number>('ping_coordinator');
          set({ lastPingMs: latency, pingError: null });
          return latency;
        } catch (error) {
          const errorMsg = String(error);
          set({ pingError: errorMsg });
          throw error;
        }
      },

      runDiagnostics: async () => {
        set({ isDiagnosticsRunning: true, diagnosticsProgress: 'Starting diagnostics...' });
        try {
          const result = await invoke<NetworkDiagnosticsResult>('run_network_diagnostics');
          set({
            fullDiagnostics: result,
            healthMetrics: result.metrics,
            isDiagnosticsRunning: false,
            diagnosticsProgress: null,
          });
          return result;
        } catch (error) {
          set({ isDiagnosticsRunning: false, diagnosticsProgress: null });
          logger.error('Failed to run diagnostics:', error);
          throw error;
        }
      },

      runSpeedTest: async () => {
        set({ isSpeedTestRunning: true, speedTestProgress: 'Starting speed test...' });
        try {
          const result = await invoke<SpeedTestResult>('run_speed_test');
          set({
            speedTestResult: result,
            isSpeedTestRunning: false,
            speedTestProgress: null,
          });
          return result;
        } catch (error) {
          set({ isSpeedTestRunning: false, speedTestProgress: null });
          logger.error('Failed to run speed test:', error);
          throw error;
        }
      },

      startHealthMonitoring: async () => {
        try {
          await invoke('start_network_health_monitoring');
          set({ healthIsMonitoring: true });
        } catch (error) {
          logger.error('Failed to start network health monitoring:', error);
          throw error;
        }
      },

      recordReconnect: async () => {
        try {
          await invoke('record_network_reconnect');
        } catch (error) {
          logger.error('Failed to record reconnect:', error);
        }
      },

      // =======================================================================
      // Jobs Slice State
      // =======================================================================
      currentJob: null,
      jobStartedAt: null,
      isCancelling: false,
      cancelError: null,

      setCurrentJob: (job) =>
        set({
          currentJob: job,
          jobStartedAt: job ? Date.now() : null,
          isCancelling: false,
          cancelError: null,
        }),

      clearCurrentJob: () =>
        set({
          currentJob: null,
          jobStartedAt: null,
          isCancelling: false,
          cancelError: null,
        }),

      setCancelling: (isCancelling) => set({ isCancelling }),
      setCancelError: (error) => set({ cancelError: error }),

      // =======================================================================
      // Job Queue Slice State
      // =======================================================================
      queueStats: null,
      modelQueues: [],
      visibleJobs: [],
      prioritySettings: null,
      queueDepthAnalysis: null,
      queueIsLoading: false,
      isLoadingSettings: false,
      queueError: null,
      queueLastRefreshedAt: null,

      fetchQueueStats: async () => {
        set({ queueIsLoading: true, queueError: null });
        try {
          const stats = await invoke<QueueStats>('get_queue_stats');
          set({
            queueStats: stats,
            queueIsLoading: false,
            queueLastRefreshedAt: Date.now(),
          });
          return stats;
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          logger.error('Failed to fetch queue stats:', error);
          set({ queueIsLoading: false, queueError: errorMsg });
          throw error;
        }
      },

      fetchModelQueues: async () => {
        try {
          const queues = await invoke<ModelQueueInfo[]>('get_model_queues');
          set({ modelQueues: queues });
          return queues;
        } catch (error) {
          logger.error('Failed to fetch model queues:', error);
          throw error;
        }
      },

      fetchVisibleJobs: async () => {
        try {
          const jobs = await invoke<QueuedJob[]>('get_visible_jobs');
          set({ visibleJobs: jobs });
          return jobs;
        } catch (error) {
          logger.error('Failed to fetch visible jobs:', error);
          throw error;
        }
      },

      fetchPrioritySettings: async () => {
        set({ isLoadingSettings: true });
        try {
          const settings = await invoke<WorkerPrioritySettings>('get_priority_settings');
          set({ prioritySettings: settings, isLoadingSettings: false });
          return settings;
        } catch (error) {
          logger.error('Failed to fetch priority settings:', error);
          set({ isLoadingSettings: false });
          throw error;
        }
      },

      fetchQueueDepthAnalysis: async () => {
        try {
          const analysis = await invoke<{
            queueDepth: number;
            recommendation: string;
            suggestedAction: string;
            estimatedJobsPerHour: number;
          }>('get_queue_depth_analysis');
          set({ queueDepthAnalysis: analysis });
        } catch (error) {
          logger.error('Failed to fetch queue depth analysis:', error);
        }
      },

      updatePrioritySettings: async (settings) => {
        try {
          await invoke('update_priority_settings', { settings });
          set({ prioritySettings: settings });
        } catch (error) {
          logger.error('Failed to update priority settings:', error);
          throw error;
        }
      },

      setWorkMode: async (mode) => {
        try {
          const workModeConfig = await invoke<WorkModeConfig>('set_work_mode', { mode });
          set((state) => ({
            prioritySettings: state.prioritySettings
              ? { ...state.prioritySettings, workMode: workModeConfig }
              : null,
          }));
          return workModeConfig;
        } catch (error) {
          logger.error('Failed to set work mode:', error);
          throw error;
        }
      },

      updatePricingFloor: async (pricingFloor) => {
        try {
          await invoke('update_pricing_floor', { pricingFloor });
          set((state) => ({
            prioritySettings: state.prioritySettings
              ? { ...state.prioritySettings, pricingFloor }
              : null,
          }));
        } catch (error) {
          logger.error('Failed to update pricing floor:', error);
          throw error;
        }
      },

      updateModelPreference: async (modelId, enabled, priorityWeight, minReward) => {
        try {
          await invoke('update_model_preference', {
            modelId,
            enabled,
            priorityWeight,
            minReward,
          });
          await get().fetchPrioritySettings();
        } catch (error) {
          logger.error('Failed to update model preference:', error);
          throw error;
        }
      },

      refreshQueue: async () => {
        const state = get();
        await Promise.all([
          state.fetchQueueStats(),
          state.fetchModelQueues(),
          state.fetchVisibleJobs(),
          state.fetchQueueDepthAnalysis(),
        ]);
      },

      // =======================================================================
      // Opportunity Slice State
      // =======================================================================
      opportunityAlerts: [],
      activeToast: null,
      marketIntelligence: null,
      modelDemands: [],
      regionalPricing: [],
      earningWindows: [],
      heatMapData: null,
      schedulerConfig: defaultSchedulerConfig,
      gamingDetection: null,
      opportunityPreferences: defaultOpportunityPreferences,
      opportunityIsLoading: false,
      isLoadingHeatMap: false,
      opportunityError: null,
      opportunityLastUpdatedAt: null,

      fetchOpportunityAlerts: async () => {
        set({ opportunityIsLoading: true, opportunityError: null });
        try {
          const alerts = await invoke<OpportunityAlert[]>('get_opportunity_alerts');
          const state = get();

          const filteredAlerts = alerts.filter(
            (a) => state.opportunityPreferences.enabledAlertTypes.includes(a.type) && !a.isDismissed
          );

          const newHighPriority = filteredAlerts.find(
            (a) =>
              !state.opportunityAlerts.some((existing) => existing.id === a.id) &&
              getPriorityWeight(a.priority) >=
                getPriorityWeight(state.opportunityPreferences.minToastPriority)
          );

          set({
            opportunityAlerts: filteredAlerts.slice(
              0,
              state.opportunityPreferences.maxVisibleAlerts
            ),
            opportunityIsLoading: false,
            opportunityLastUpdatedAt: Date.now(),
          });

          if (newHighPriority && state.opportunityPreferences.alertsEnabled) {
            get().showToast(newHighPriority);
          }

          return filteredAlerts;
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          logger.error('Failed to fetch opportunity alerts:', error);
          set({ opportunityIsLoading: false, opportunityError: errorMsg });
          throw error;
        }
      },

      dismissOpportunityAlert: async (alertId) => {
        try {
          await invoke('dismiss_opportunity_alert', { alertId });
          set((state) => ({
            opportunityAlerts: state.opportunityAlerts.filter((a) => a.id !== alertId),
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
            opportunityAlerts: state.opportunityAlerts.map((a) =>
              a.id === alertId ? { ...a, isActedOn: true } : a
            ),
          }));
        } catch (error) {
          logger.error('Failed to act on alert:', error);
          throw error;
        }
      },

      clearAllOpportunityAlerts: async () => {
        try {
          await invoke('clear_opportunity_alerts');
          set({ opportunityAlerts: [] });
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

        const delay = alert.priority === 'urgent' ? 10000 : 5000;
        setTimeout(() => {
          get().hideToast();
        }, delay);
      },

      hideToast: () => {
        set({ activeToast: null });
      },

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

      updateOpportunityPreferences: (prefs) => {
        set((state) => ({
          opportunityPreferences: { ...state.opportunityPreferences, ...prefs },
        }));
      },

      refreshOpportunityData: async () => {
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
      name: 'gpu-hive-network-domain',
      storage: debouncedStorage,
      partialize: (state) => ({
        opportunityPreferences: state.opportunityPreferences,
        schedulerConfig: state.schedulerConfig,
        prioritySettings: state.prioritySettings,
      }),
    }
  )
);

// ============================================================================
// Cancel Job Function
// ============================================================================

export async function cancelCurrentJob(): Promise<void> {
  const store = useNetworkDomainStore.getState();
  const { currentJob } = store;

  if (!currentJob) {
    logger.warn('No current job to cancel');
    return;
  }

  store.setCancelling(true);
  store.setCancelError(null);

  try {
    logger.info('Cancelling job:', currentJob.job_id);
    await invoke('cancel_current_job', { jobId: currentJob.job_id });
    logger.info('Job cancellation requested:', currentJob.job_id);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Failed to cancel job:', errorMessage);
    store.setCancelError(errorMessage);
    store.setCancelling(false);
  }
}

// ============================================================================
// Event Listeners Setup
// ============================================================================

export async function setupNetworkDomainEventListeners(): Promise<void> {
  const store = useNetworkDomainStore.getState();

  await eventManager.setup([
    // Connection events
    {
      eventName: 'connection_status',
      handler: (event: { payload: { status: ConnectionStatus; error?: string } }) => {
        logger.info('Connection status changed:', event.payload);
        store.setConnectionStatus(event.payload.status, event.payload.error);
      },
    },
    {
      eventName: 'heartbeat_ack',
      handler: (event: { payload: { timestamp: number } }) => {
        store.setLastHeartbeat(event.payload.timestamp);
      },
    },

    // Job events (using 'network:' prefix from Tauri backend)
    {
      eventName: 'network:job_assigned',
      handler: (event: { payload: JobAssignment }) => {
        logger.info('Job assigned:', event.payload);
        store.setCurrentJob(event.payload);
      },
    },
    {
      eventName: 'network:job_completed',
      handler: (event: { payload: unknown }) => {
        logger.info('Job completed:', event.payload);
        store.setCurrentJob(null);
      },
    },
    {
      eventName: 'network:job_failed',
      handler: (event: { payload: unknown }) => {
        logger.info('Job failed:', event.payload);
        store.setCurrentJob(null);
      },
    },
    {
      eventName: 'network:job_cancelled',
      handler: (event: { payload: unknown }) => {
        logger.info('Job cancelled:', event.payload);
        store.setCurrentJob(null);
      },
    },

    // Network health events
    {
      eventName: 'network_health:update',
      handler: (event: { payload: NetworkHealthMetrics }) => {
        store.setHealthMetrics(event.payload);
      },
    },
    {
      eventName: 'network_diagnostics:progress',
      handler: (event: { payload: string }) => {
        store.setDiagnosticsProgress(event.payload);
      },
    },
    {
      eventName: 'network_diagnostics:start',
      handler: () => {
        store.setDiagnosticsRunning(true);
      },
    },
    {
      eventName: 'network_diagnostics:complete',
      handler: (event: { payload: NetworkDiagnosticsResult }) => {
        store.setFullDiagnostics(event.payload);
        store.setDiagnosticsRunning(false);
      },
    },
    {
      eventName: 'speed_test:progress',
      handler: (event: { payload: string }) => {
        store.setSpeedTestProgress(event.payload);
      },
    },
    {
      eventName: 'speed_test:start',
      handler: () => {
        store.setSpeedTestRunning(true);
      },
    },
    {
      eventName: 'speed_test:complete',
      handler: (event: { payload: SpeedTestResult }) => {
        store.setSpeedTestResult(event.payload);
        store.setSpeedTestRunning(false);
      },
    },

    // Queue events
    {
      eventName: 'queue_stats_update',
      handler: (event: { payload: QueueStats }) => {
        logger.info('Queue stats updated:', event.payload);
        useNetworkDomainStore.setState({
          queueStats: event.payload,
          queueLastRefreshedAt: Date.now(),
        });
      },
    },
    {
      eventName: 'job_available',
      handler: (event: { payload: QueuedJob }) => {
        logger.info('New job available:', event.payload);
        useNetworkDomainStore.setState((state) => ({
          visibleJobs: [event.payload, ...state.visibleJobs].slice(0, 10),
        }));
      },
    },

    // Opportunity events
    {
      eventName: 'opportunity-alert',
      handler: (event: { payload: OpportunityAlert }) => {
        const state = useNetworkDomainStore.getState();
        const alert = event.payload;

        if (!state.opportunityPreferences.alertsEnabled) return;
        if (!state.opportunityPreferences.enabledAlertTypes.includes(alert.type)) return;

        useNetworkDomainStore.setState((currentState) => ({
          opportunityAlerts: [alert, ...currentState.opportunityAlerts].slice(
            0,
            currentState.opportunityPreferences.maxVisibleAlerts
          ),
        }));

        if (
          getPriorityWeight(alert.priority) >=
          getPriorityWeight(state.opportunityPreferences.minToastPriority)
        ) {
          state.showToast(alert);
        }
      },
    },
    {
      eventName: 'gaming-detected',
      handler: (event: { payload: GamingDetection }) => {
        useNetworkDomainStore.setState({ gamingDetection: event.payload });
      },
    },
  ]);

  logger.info('Network domain event listeners set up');
}

export async function cleanupNetworkDomainEventListeners(): Promise<void> {
  await eventManager.cleanup();
  logger.info('Network domain event listeners cleaned up');
}

// ============================================================================
// Computed Selectors
// ============================================================================

// Opportunity selectors
export function selectActiveOpportunityAlerts(state: NetworkDomainState): OpportunityAlert[] {
  return state.opportunityAlerts.filter((a) => !a.isDismissed && !a.isActedOn);
}

export function selectHighPriorityAlerts(state: NetworkDomainState): OpportunityAlert[] {
  return state.opportunityAlerts.filter(
    (a) => !a.isDismissed && (a.priority === 'high' || a.priority === 'urgent')
  );
}

export function selectTopOpportunity(state: NetworkDomainState): OpportunityAlert | null {
  const active = selectActiveOpportunityAlerts(state);
  if (active.length === 0) return null;

  return active.sort((a, b) => {
    const priorityDiff = getPriorityWeight(b.priority) - getPriorityWeight(a.priority);
    if (priorityDiff !== 0) return priorityDiff;
    return (b.potentialEarningsCents || 0) - (a.potentialEarningsCents || 0);
  })[0];
}

export function selectTotalPotentialEarnings(state: NetworkDomainState): number {
  return state.opportunityAlerts
    .filter((a) => !a.isDismissed && !a.isActedOn)
    .reduce((sum, a) => sum + (a.potentialEarningsCents || 0), 0);
}

export function selectHotModels(state: NetworkDomainState): ModelDemand[] {
  return state.modelDemands
    .filter((m) => m.demandLevel === 'surge' || m.demandLevel === 'high')
    .sort((a, b) => b.demandScore - a.demandScore);
}

export function selectNextPeakWindow(state: NetworkDomainState): EarningWindow | null {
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

// ============================================================================
// Helper Functions
// ============================================================================

export function getQualityColor(quality: ConnectionQuality): string {
  switch (quality) {
    case 'excellent':
      return 'text-emerald-400';
    case 'good':
      return 'text-green-400';
    case 'fair':
      return 'text-yellow-400';
    case 'poor':
      return 'text-orange-400';
    case 'offline':
      return 'text-red-400';
    default:
      return 'text-gray-400';
  }
}

export function getQualityBgColor(quality: ConnectionQuality): string {
  switch (quality) {
    case 'excellent':
      return 'bg-emerald-500/20';
    case 'good':
      return 'bg-green-500/20';
    case 'fair':
      return 'bg-yellow-500/20';
    case 'poor':
      return 'bg-orange-500/20';
    case 'offline':
      return 'bg-red-500/20';
    default:
      return 'bg-gray-500/20';
  }
}

export function getQualityLabel(quality: ConnectionQuality): string {
  switch (quality) {
    case 'excellent':
      return 'Excellent';
    case 'good':
      return 'Good';
    case 'fair':
      return 'Fair';
    case 'poor':
      return 'Poor';
    case 'offline':
      return 'Offline';
    default:
      return 'Unknown';
  }
}

export function getStatusColor(status: DiagnosticStatus): string {
  switch (status) {
    case 'passed':
      return 'text-green-400';
    case 'failed':
      return 'text-red-400';
    case 'warning':
      return 'text-yellow-400';
    case 'running':
      return 'text-blue-400';
    case 'pending':
      return 'text-gray-400';
    case 'skipped':
      return 'text-gray-500';
    default:
      return 'text-gray-400';
  }
}

export function getStatusIcon(status: DiagnosticStatus): string {
  switch (status) {
    case 'passed':
      return '✓';
    case 'failed':
      return '✗';
    case 'warning':
      return '⚠';
    case 'running':
      return '◌';
    case 'pending':
      return '○';
    case 'skipped':
      return '—';
    default:
      return '?';
  }
}

export function formatLatency(ms: number): string {
  if (ms < 1) return '<1ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatSpeed(mbps: number): string {
  if (mbps < 1) return `${Math.round(mbps * 1000)} Kbps`;
  if (mbps >= 1000) return `${(mbps / 1000).toFixed(1)} Gbps`;
  return `${mbps.toFixed(1)} Mbps`;
}

export function formatQueueDepth(depth: number): string {
  if (depth > 5) return 'Very High';
  if (depth > 3) return 'High';
  if (depth > 1.5) return 'Moderate';
  if (depth > 0.5) return 'Low';
  return 'Very Low';
}

export function formatWaitTime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  return `${Math.round(seconds / 3600)}h`;
}

export function getQueueDepthColor(depth: number): string {
  if (depth > 5) return 'text-red-400';
  if (depth > 3) return 'text-orange-400';
  if (depth > 1.5) return 'text-yellow-400';
  if (depth > 0.5) return 'text-green-400';
  return 'text-blue-400';
}

export function getWorkModeLabel(mode: WorkModeType): string {
  switch (mode) {
    case 'turbo':
      return 'Turbo Mode';
    case 'selective':
      return 'Selective Mode';
    case 'balanced':
      return 'Balanced Mode';
  }
}

export function getWorkModeDescription(mode: WorkModeType): string {
  switch (mode) {
    case 'turbo':
      return 'Accept lower-paying jobs to keep GPU busy during slow periods';
    case 'selective':
      return 'Wait for premium, high-paying jobs only';
    case 'balanced':
      return 'Auto-adjust based on demand (recommended)';
  }
}

export function getPriorityColor(priority: string): string {
  switch (priority) {
    case 'premium':
      return 'text-purple-400';
    case 'high':
      return 'text-yellow-400';
    case 'normal':
      return 'text-gray-300';
    case 'low':
      return 'text-gray-500';
    default:
      return 'text-gray-400';
  }
}

export function getPriorityBadgeStyle(priority: string): string {
  switch (priority) {
    case 'premium':
      return 'bg-purple-900/30 border-purple-500/50 text-purple-300';
    case 'high':
      return 'bg-yellow-900/30 border-yellow-500/50 text-yellow-300';
    case 'normal':
      return 'bg-gray-900/30 border-gray-500/50 text-gray-300';
    case 'low':
      return 'bg-gray-900/30 border-gray-600/50 text-gray-400';
    default:
      return 'bg-gray-900/30 border-gray-500/50 text-gray-300';
  }
}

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

export function getOpportunityPriorityColor(priority: OpportunityPriority): string {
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

export function getOpportunityPriorityBgColor(priority: OpportunityPriority): string {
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
