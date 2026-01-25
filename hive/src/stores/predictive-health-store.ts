/**
 * Predictive Connection Health Store
 *
 * Golem-style predictive alerts that warn users before connection quality degrades.
 * Collects metric samples over time and uses trend detection to predict future issues.
 */

import { create } from 'zustand';
import { createLogger } from '@/lib/logger';
import {
  RollingWindow,
  generatePredictiveAlerts,
  AlertThresholds,
  DEFAULT_THRESHOLDS,
  type PredictiveAlert,
  type MetricSample,
} from '@/lib/predictive-health';
import type { NetworkHealthMetrics } from '@/types/network-health';

const logger = createLogger('PredictiveHealthStore');

/**
 * Check if desktop notifications are supported and permission is granted
 */
async function checkNotificationPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  if (Notification.permission === 'granted') {
    return true;
  }

  if (Notification.permission === 'denied') {
    return false;
  }

  // Request permission
  try {
    const permission = await Notification.requestPermission();
    return permission === 'granted';
  } catch (error) {
    logger.error('Failed to request notification permission:', error);
    return false;
  }
}

/**
 * Show a desktop notification for a predictive alert
 */
async function showDesktopNotification(alert: PredictiveAlert): Promise<boolean> {
  try {
    const hasPermission = await checkNotificationPermission();
    if (!hasPermission) {
      logger.debug('Notification permission not granted');
      return false;
    }

    const notification = new Notification(alert.title, {
      body: alert.message,
      icon: '/icon.png',
      tag: alert.id, // Prevents duplicate notifications
      requireInteraction: alert.severity === 'critical',
      silent: false,
    });

    notification.onclick = () => {
      window.focus();
      notification.close();
    };

    logger.info(`Showed desktop notification for alert: ${alert.type}`);
    return true;
  } catch (error) {
    logger.error('Failed to show desktop notification:', error);
    return false;
  }
}

interface PredictiveHealthState {
  // Metric sample windows
  latencyWindow: RollingWindow;
  packetLossWindow: RollingWindow;
  jitterWindow: RollingWindow;
  stabilityWindow: RollingWindow;

  // Active alerts
  activeAlerts: PredictiveAlert[];

  // Alert history (for deduplication)
  alertHistory: Map<string, number>; // alert type -> last shown timestamp

  // Configuration
  thresholds: AlertThresholds;
  notificationsEnabled: boolean;
  alertCooldownMs: number; // Minimum time between alerts of same type

  // State
  isAnalyzing: boolean;
  lastAnalysisTime: number | null;

  // Actions
  recordMetrics: (metrics: NetworkHealthMetrics) => void;
  analyzeAndGenerateAlerts: () => PredictiveAlert[];
  dismissAlert: (alertId: string) => void;
  dismissAllAlerts: () => void;
  clearAlertHistory: () => void;
  setThresholds: (thresholds: Partial<AlertThresholds>) => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  requestNotificationPermission: () => Promise<boolean>;
  reset: () => void;
}

// Cooldown between showing alerts of the same type (5 minutes)
const DEFAULT_ALERT_COOLDOWN_MS = 5 * 60 * 1000;

export const usePredictiveHealthStore = create<PredictiveHealthState>()((set, get) => ({
  // Initialize rolling windows (60 samples, 15 minutes max age)
  latencyWindow: new RollingWindow(60, 15 * 60 * 1000),
  packetLossWindow: new RollingWindow(60, 15 * 60 * 1000),
  jitterWindow: new RollingWindow(60, 15 * 60 * 1000),
  stabilityWindow: new RollingWindow(60, 15 * 60 * 1000),

  activeAlerts: [],
  alertHistory: new Map(),

  thresholds: { ...DEFAULT_THRESHOLDS },
  notificationsEnabled: true,
  alertCooldownMs: DEFAULT_ALERT_COOLDOWN_MS,

  isAnalyzing: false,
  lastAnalysisTime: null,

  /**
   * Record new metrics into the rolling windows
   */
  recordMetrics: (metrics: NetworkHealthMetrics) => {
    const { latencyWindow, packetLossWindow, jitterWindow, stabilityWindow } = get();
    const now = Date.now();

    // Add samples to each window
    latencyWindow.push(metrics.latencyMs, now);
    packetLossWindow.push(metrics.packetLossPercent, now);
    jitterWindow.push(metrics.jitterMs, now);
    stabilityWindow.push(metrics.stabilityScore, now);

    logger.debug('Recorded metrics for predictive analysis', {
      latency: metrics.latencyMs,
      packetLoss: metrics.packetLossPercent,
      jitter: metrics.jitterMs,
      stability: metrics.stabilityScore,
    });
  },

  /**
   * Analyze trends and generate predictive alerts
   */
  analyzeAndGenerateAlerts: () => {
    const state = get();
    const now = Date.now();

    set({ isAnalyzing: true });

    try {
      // Get samples from each window
      const latencySamples = state.latencyWindow.getSamples();
      const packetLossSamples = state.packetLossWindow.getSamples();
      const jitterSamples = state.jitterWindow.getSamples();
      const stabilitySamples = state.stabilityWindow.getSamples();

      // Generate new alerts
      const newAlerts = generatePredictiveAlerts(
        latencySamples,
        packetLossSamples,
        jitterSamples,
        stabilitySamples,
        state.thresholds
      );

      // Filter out alerts that are on cooldown
      const alertHistory = new Map(state.alertHistory);
      const filteredAlerts = newAlerts.filter((alert) => {
        const lastShown = alertHistory.get(alert.type);
        if (lastShown && now - lastShown < state.alertCooldownMs) {
          return false;
        }
        return true;
      });

      // Update alert history for new alerts
      for (const alert of filteredAlerts) {
        alertHistory.set(alert.type, now);
      }

      // Show desktop notifications for new critical/warning alerts
      if (state.notificationsEnabled) {
        for (const alert of filteredAlerts) {
          showDesktopNotification(alert).then((shown) => {
            if (shown) {
              set((s) => ({
                activeAlerts: s.activeAlerts.map((a) =>
                  a.id === alert.id ? { ...a, notificationShown: true } : a
                ),
              }));
            }
          });
        }
      }

      // Merge with existing non-dismissed alerts
      const existingAlerts = state.activeAlerts.filter((a) => !a.dismissed);

      // Deduplicate by type (keep the newer one)
      const alertsByType = new Map<string, PredictiveAlert>();
      for (const alert of [...existingAlerts, ...filteredAlerts]) {
        const existing = alertsByType.get(alert.type);
        if (!existing || alert.timestamp > existing.timestamp) {
          alertsByType.set(alert.type, alert);
        }
      }

      const mergedAlerts = Array.from(alertsByType.values()).sort(
        (a, b) => b.timestamp - a.timestamp
      );

      set({
        activeAlerts: mergedAlerts,
        alertHistory,
        isAnalyzing: false,
        lastAnalysisTime: now,
      });

      if (filteredAlerts.length > 0) {
        logger.info(`Generated ${filteredAlerts.length} new predictive alerts`, {
          types: filteredAlerts.map((a) => a.type),
        });
      }

      return filteredAlerts;
    } catch (error) {
      logger.error('Failed to analyze metrics:', error);
      set({ isAnalyzing: false });
      return [];
    }
  },

  /**
   * Dismiss a specific alert
   */
  dismissAlert: (alertId: string) => {
    set((state) => ({
      activeAlerts: state.activeAlerts.map((a) =>
        a.id === alertId ? { ...a, dismissed: true } : a
      ),
    }));
  },

  /**
   * Dismiss all active alerts
   */
  dismissAllAlerts: () => {
    set((state) => ({
      activeAlerts: state.activeAlerts.map((a) => ({ ...a, dismissed: true })),
    }));
  },

  /**
   * Clear alert history (allows all alert types to show again immediately)
   */
  clearAlertHistory: () => {
    set({ alertHistory: new Map() });
  },

  /**
   * Update alert thresholds
   */
  setThresholds: (thresholds: Partial<AlertThresholds>) => {
    set((state) => ({
      thresholds: { ...state.thresholds, ...thresholds },
    }));
  },

  /**
   * Enable or disable desktop notifications
   */
  setNotificationsEnabled: (enabled: boolean) => {
    set({ notificationsEnabled: enabled });
  },

  /**
   * Request permission for desktop notifications
   */
  requestNotificationPermission: async () => {
    const hasPermission = await checkNotificationPermission();
    if (hasPermission) {
      set({ notificationsEnabled: true });
    }
    return hasPermission;
  },

  /**
   * Reset all state
   */
  reset: () => {
    set({
      latencyWindow: new RollingWindow(60, 15 * 60 * 1000),
      packetLossWindow: new RollingWindow(60, 15 * 60 * 1000),
      jitterWindow: new RollingWindow(60, 15 * 60 * 1000),
      stabilityWindow: new RollingWindow(60, 15 * 60 * 1000),
      activeAlerts: [],
      alertHistory: new Map(),
      isAnalyzing: false,
      lastAnalysisTime: null,
    });
  },
}));

// Selectors
export const selectActiveAlerts = (state: PredictiveHealthState) =>
  state.activeAlerts.filter((a) => !a.dismissed);

export const selectCriticalAlerts = (state: PredictiveHealthState) =>
  state.activeAlerts.filter((a) => !a.dismissed && a.severity === 'critical');

export const selectWarningAlerts = (state: PredictiveHealthState) =>
  state.activeAlerts.filter((a) => !a.dismissed && a.severity === 'warning');

export const selectHasActiveAlerts = (state: PredictiveHealthState) =>
  state.activeAlerts.some((a) => !a.dismissed);

export const selectAlertCount = (state: PredictiveHealthState) =>
  state.activeAlerts.filter((a) => !a.dismissed).length;
