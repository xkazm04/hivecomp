/**
 * @deprecated This store is deprecated. Use `useAlertStore` from '@/stores/alert-store' instead.
 * This file will be removed in a future version.
 *
 * Migration:
 * ```typescript
 * // Old usage:
 * import { useBufferOverflowStore } from '@/stores/buffer-overflow-store';
 *
 * // New usage:
 * import { useAlertStore, useBufferOverflowAlerts } from '@/stores/alert-store';
 * ```
 */
import { create } from 'zustand';
import type { BufferOverflowPayload } from '@/types/events';

/**
 * @deprecated Use BufferOverflowAlert from '@/stores/alert-store' instead
 * Buffer overflow alert with display metadata
 */
export interface BufferOverflowAlert extends BufferOverflowPayload {
  /** Unique ID for this alert */
  id: string;
  /** When this alert was received */
  receivedAt: number;
  /** Whether the user has dismissed this alert */
  dismissed: boolean;
}

interface BufferOverflowState {
  /** List of overflow alerts (most recent first) */
  alerts: BufferOverflowAlert[];
  /** Whether to show the critical banner */
  showBanner: boolean;
  /** Total jobs dropped in this session */
  totalDropped: number;
  /** Total successful jobs dropped (lost earnings) */
  successfulDropped: number;

  /** Add a new overflow alert */
  addAlert: (payload: BufferOverflowPayload) => void;
  /** Dismiss a specific alert */
  dismissAlert: (id: string) => void;
  /** Dismiss all alerts and hide banner */
  dismissAll: () => void;
  /** Clear all alerts */
  clearAlerts: () => void;
}

/**
 * Store for managing buffer overflow critical alerts
 *
 * Buffer overflow occurs when the result queue exceeds capacity during
 * extended network outages. Dropped successful jobs represent lost earnings.
 */
export const useBufferOverflowStore = create<BufferOverflowState>((set, get) => ({
  alerts: [],
  showBanner: false,
  totalDropped: 0,
  successfulDropped: 0,

  addAlert: (payload: BufferOverflowPayload) => {
    const alert: BufferOverflowAlert = {
      ...payload,
      id: `overflow-${payload.timestamp}-${payload.dropped_job_id}`,
      receivedAt: Date.now(),
      dismissed: false,
    };

    set((state) => ({
      alerts: [alert, ...state.alerts].slice(0, 50), // Keep last 50 alerts
      showBanner: true,
      totalDropped: payload.total_dropped_this_session,
      successfulDropped: payload.was_successful
        ? state.successfulDropped + 1
        : state.successfulDropped,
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
      totalDropped: 0,
      successfulDropped: 0,
    });
  },
}));
