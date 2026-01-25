import { create } from 'zustand';
import { invoke } from '@/lib/tauri';
import type {
  NetworkHealthMetrics,
  DiagnosticsReport,
  NetworkDiagnosticsResult,
  SpeedTestResult,
  TroubleshootingStep,
  TroubleshootingWizardState,
  ConnectionQuality,
  DiagnosticStatus,
  WebSocketConnectionQuality,
  ConnectionQualityChangedEvent,
} from '@/types/network-health';
import { createLogger } from '@/lib/logger';
import { createEventListenerManager } from '@/lib/event-listener-manager';

const logger = createLogger('NetworkHealthStore');
const eventManager = createEventListenerManager('NetworkHealthStore');

interface NetworkHealthState {
  // Health metrics
  metrics: NetworkHealthMetrics | null;
  isMonitoring: boolean;
  lastPingMs: number | null;
  pingError: string | null;

  // WebSocket connection quality (based on pong latency)
  wsConnectionQuality: WebSocketConnectionQuality;
  wsAvgLatencyMs: number | null;
  wsConsecutiveFailures: number;
  wsQualityDescription: string | null;
  wsQualityLastUpdated: number | null;

  // Diagnostics
  diagnosticsReport: DiagnosticsReport | null;
  isDiagnosticsRunning: boolean;
  diagnosticsProgress: string | null;

  // Speed test
  speedTestResult: SpeedTestResult | null;
  isSpeedTestRunning: boolean;
  speedTestProgress: string | null;

  // Full diagnostics result
  fullDiagnostics: NetworkDiagnosticsResult | null;

  // Troubleshooting wizard
  troubleshootingWizard: TroubleshootingWizardState;

  // Actions
  setMetrics: (metrics: NetworkHealthMetrics) => void;
  setIsMonitoring: (monitoring: boolean) => void;
  setLastPing: (ms: number | null, error?: string) => void;
  setWsConnectionQuality: (event: ConnectionQualityChangedEvent) => void;
  setDiagnosticsRunning: (running: boolean) => void;
  setDiagnosticsProgress: (progress: string | null) => void;
  setDiagnosticsReport: (report: DiagnosticsReport | null) => void;
  setSpeedTestRunning: (running: boolean) => void;
  setSpeedTestProgress: (progress: string | null) => void;
  setSpeedTestResult: (result: SpeedTestResult | null) => void;
  setFullDiagnostics: (result: NetworkDiagnosticsResult | null) => void;

  // Troubleshooting wizard actions
  openTroubleshootingWizard: (issue?: string) => void;
  closeTroubleshootingWizard: () => void;
  setTroubleshootingStep: (index: number) => void;
  completeTroubleshootingStep: (
    index: number,
    result: 'success' | 'failed' | 'skipped',
    message?: string
  ) => void;
  resetTroubleshooting: () => void;

  // Tauri command wrappers
  fetchHealthMetrics: () => Promise<NetworkHealthMetrics>;
  pingCoordinator: () => Promise<number>;
  runDiagnostics: () => Promise<NetworkDiagnosticsResult>;
  runSpeedTest: () => Promise<SpeedTestResult>;
  startMonitoring: () => Promise<void>;
  recordReconnect: () => Promise<void>;
}

// Default troubleshooting steps
const createTroubleshootingSteps = (_issue?: string): TroubleshootingStep[] => {
  const baseSteps: TroubleshootingStep[] = [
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

  return baseSteps;
};

export const useNetworkHealthStore = create<NetworkHealthState>()((set) => ({
  // Initial state
  metrics: null,
  isMonitoring: false,
  lastPingMs: null,
  pingError: null,

  // WebSocket connection quality initial state
  wsConnectionQuality: 'good' as WebSocketConnectionQuality,
  wsAvgLatencyMs: null,
  wsConsecutiveFailures: 0,
  wsQualityDescription: null,
  wsQualityLastUpdated: null,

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

  // State setters
  setMetrics: (metrics) => set({ metrics }),
  setIsMonitoring: (monitoring) => set({ isMonitoring: monitoring }),
  setLastPing: (ms, error) => set({ lastPingMs: ms, pingError: error || null }),
  setWsConnectionQuality: (event) =>
    set({
      wsConnectionQuality: event.new_quality,
      wsAvgLatencyMs: event.avg_latency_ms,
      wsConsecutiveFailures: event.consecutive_failures,
      wsQualityDescription: event.description,
      wsQualityLastUpdated: event.timestamp,
    }),
  setDiagnosticsRunning: (running) => set({ isDiagnosticsRunning: running }),
  setDiagnosticsProgress: (progress) => set({ diagnosticsProgress: progress }),
  setDiagnosticsReport: (report) => set({ diagnosticsReport: report }),
  setSpeedTestRunning: (running) => set({ isSpeedTestRunning: running }),
  setSpeedTestProgress: (progress) => set({ speedTestProgress: progress }),
  setSpeedTestResult: (result) => set({ speedTestResult: result }),
  setFullDiagnostics: (result) => set({ fullDiagnostics: result }),

  // Troubleshooting wizard actions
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

  // Tauri command wrappers
  fetchHealthMetrics: async () => {
    try {
      const metrics = await invoke<NetworkHealthMetrics>('get_network_health_metrics');
      set({ metrics });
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
        metrics: result.metrics,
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

  startMonitoring: async () => {
    try {
      await invoke('start_network_health_monitoring');
      set({ isMonitoring: true });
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
}));

// Event listener setup for Tauri events
export async function setupNetworkHealthEventListeners(): Promise<void> {
  const store = useNetworkHealthStore.getState();

  // Dynamically import connection history store to avoid circular dependencies
  const { useConnectionHistoryStore } = await import('./connection-history-store');

  await eventManager.setup([
    {
      eventName: 'network_health:update',
      handler: (event: { payload: NetworkHealthMetrics }) => {
        store.setMetrics(event.payload);

        // Record quality change to history store
        const historyStore = useConnectionHistoryStore.getState();
        if (historyStore.isRecording) {
          historyStore.recordQualityChange(
            event.payload.quality,
            event.payload.latencyMs,
            event.payload.stabilityScore
          );
        }
      },
    },
    {
      eventName: 'connection:quality_changed',
      handler: (event: { payload: ConnectionQualityChangedEvent }) => {
        logger.info(
          `WebSocket connection quality changed: ${event.payload.previous_quality} -> ${event.payload.new_quality} (latency: ${event.payload.avg_latency_ms}ms)`
        );
        store.setWsConnectionQuality(event.payload);

        // Record quality change to history store
        const historyStore = useConnectionHistoryStore.getState();
        if (historyStore.isRecording) {
          // Map WebSocket quality to connection quality
          const quality =
            event.payload.new_quality === 'good'
              ? 'good'
              : event.payload.new_quality === 'degraded'
                ? 'fair'
                : 'poor';
          historyStore.recordQualityChange(
            quality,
            event.payload.avg_latency_ms,
            quality === 'good' ? 90 : quality === 'fair' ? 60 : 30
          );
        }
      },
    },
    {
      eventName: 'job:missed_due_to_connection',
      handler: (event: { payload: { estimatedEarningsCents: number; reason: string } }) => {
        logger.warn(`Job missed due to connection issues: ${event.payload.reason}`);

        // Record missed opportunity to history store
        const historyStore = useConnectionHistoryStore.getState();
        if (historyStore.isRecording) {
          historyStore.recordMissedOpportunity(
            event.payload.estimatedEarningsCents,
            event.payload.reason
          );
        }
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
  ]);
}

export async function cleanupNetworkHealthEventListeners(): Promise<void> {
  await eventManager.cleanup();
}

// Helper functions for UI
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

// Helper functions for WebSocket connection quality UI
export function getWsQualityColor(quality: WebSocketConnectionQuality): string {
  switch (quality) {
    case 'good':
      return 'text-green-400';
    case 'degraded':
      return 'text-yellow-400';
    case 'poor':
      return 'text-red-400';
    default:
      return 'text-gray-400';
  }
}

export function getWsQualityBgColor(quality: WebSocketConnectionQuality): string {
  switch (quality) {
    case 'good':
      return 'bg-green-500/20';
    case 'degraded':
      return 'bg-yellow-500/20';
    case 'poor':
      return 'bg-red-500/20';
    default:
      return 'bg-gray-500/20';
  }
}

export function getWsQualityLabel(quality: WebSocketConnectionQuality): string {
  switch (quality) {
    case 'good':
      return 'Good';
    case 'degraded':
      return 'Degraded';
    case 'poor':
      return 'Poor';
    default:
      return 'Unknown';
  }
}

export function getWsQualityIcon(quality: WebSocketConnectionQuality): string {
  switch (quality) {
    case 'good':
      return '●';
    case 'degraded':
      return '◐';
    case 'poor':
      return '○';
    default:
      return '?';
  }
}
