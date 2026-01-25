/**
 * @deprecated This store is deprecated. Use `useAlertStore` from '@/stores/alert-store' instead.
 * This file will be removed in a future version.
 *
 * Migration:
 * ```typescript
 * // Old usage:
 * import { useAvailabilityMismatchStore } from '@/stores/availability-mismatch-store';
 *
 * // New usage:
 * import { useAlertStore, useAvailabilityAlerts } from '@/stores/alert-store';
 * ```
 */
import { create } from 'zustand';
import type { WorkerAvailabilityMismatchPayload } from '@/types/events';

/**
 * @deprecated Use AvailabilityMismatchAlert from '@/stores/alert-store' instead
 * Availability mismatch alert with display metadata
 */
export interface AvailabilityMismatchAlert extends WorkerAvailabilityMismatchPayload {
  /** Unique ID for this alert */
  id: string;
  /** When this alert was received */
  receivedAt: number;
  /** Whether the user has dismissed this alert */
  dismissed: boolean;
}

interface AvailabilityMismatchState {
  /** List of mismatch alerts (most recent first) */
  alerts: AvailabilityMismatchAlert[];
  /** Whether to show the warning banner */
  showBanner: boolean;
  /** Total mismatch occurrences in this session */
  totalOccurrences: number;
  /** Timestamp of last occurrence */
  lastOccurrenceAt: number | null;

  /** Add a new mismatch alert */
  addAlert: (payload: WorkerAvailabilityMismatchPayload) => void;
  /** Dismiss a specific alert */
  dismissAlert: (id: string) => void;
  /** Dismiss all alerts and hide banner */
  dismissAll: () => void;
  /** Clear all alerts */
  clearAlerts: () => void;
}

/**
 * Store for managing worker availability mismatch warnings
 *
 * Availability mismatch occurs when heartbeat state validation fails
 * and the worker silently reports as unavailable to the coordinator.
 * This can cause workers to sit idle without receiving jobs.
 */
export const useAvailabilityMismatchStore = create<AvailabilityMismatchState>((set, get) => ({
  alerts: [],
  showBanner: false,
  totalOccurrences: 0,
  lastOccurrenceAt: null,

  addAlert: (payload: WorkerAvailabilityMismatchPayload) => {
    const alert: AvailabilityMismatchAlert = {
      ...payload,
      id: `mismatch-${payload.timestamp}-${payload.occurrence_count}`,
      receivedAt: Date.now(),
      dismissed: false,
    };

    set((state) => ({
      alerts: [alert, ...state.alerts].slice(0, 20), // Keep last 20 alerts
      showBanner: true,
      totalOccurrences: payload.occurrence_count,
      lastOccurrenceAt: Date.now(),
    }));
  },

  dismissAlert: (id: string) => {
    set((state) => ({
      alerts: state.alerts.map((a) => (a.id === id ? { ...a, dismissed: true } : a)),
    }));

    // Hide banner if all alerts are dismissed
    const { alerts } = get();
    if (alerts.every((a) => a.dismissed)) {
      set({ showBanner: false });
    }
  },

  dismissAll: () => {
    set((state) => ({
      alerts: state.alerts.map((a) => ({ ...a, dismissed: true })),
      showBanner: false,
    }));
  },

  clearAlerts: () => {
    set({
      alerts: [],
      showBanner: false,
      totalOccurrences: 0,
      lastOccurrenceAt: null,
    });
  },
}));
