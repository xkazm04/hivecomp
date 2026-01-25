/**
 * Consolidated Alert Store
 *
 * This store provides a generic framework for managing alerts and combines:
 * - availability-mismatch-store.ts (worker availability warnings)
 * - buffer-overflow-store.ts (critical buffer overflow alerts)
 *
 * @see docs/STORE_MIGRATION_PLAN.md
 */
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type {
  WorkerAvailabilityMismatchPayload,
  BufferOverflowPayload,
  ThermalThrottlePayload,
} from '@/types/events';

// ============================================================================
// Alert Types
// ============================================================================

/** Base alert interface that all alert types extend */
export interface BaseAlert {
  /** Unique ID for this alert */
  id: string;
  /** Alert type discriminator */
  type: 'availability-mismatch' | 'buffer-overflow' | 'thermal-throttle';
  /** When this alert was received */
  receivedAt: number;
  /** Whether the user has dismissed this alert */
  dismissed: boolean;
  /** Alert severity level */
  severity: 'warning' | 'critical';
}

/** Availability mismatch alert */
export interface AvailabilityMismatchAlert extends BaseAlert, WorkerAvailabilityMismatchPayload {
  type: 'availability-mismatch';
  severity: 'warning';
}

/** Buffer overflow alert */
export interface BufferOverflowAlert extends BaseAlert, BufferOverflowPayload {
  type: 'buffer-overflow';
  severity: 'critical';
}

/** Thermal throttle alert */
export interface ThermalThrottleAlert extends BaseAlert, ThermalThrottlePayload {
  type: 'thermal-throttle';
  severity: 'warning' | 'critical';
}

/** Union of all alert types */
export type Alert = AvailabilityMismatchAlert | BufferOverflowAlert | ThermalThrottleAlert;

// ============================================================================
// Store Interface
// ============================================================================

interface AlertState {
  // Availability mismatch alerts
  availabilityAlerts: AvailabilityMismatchAlert[];
  showAvailabilityBanner: boolean;
  availabilityOccurrences: number;
  lastAvailabilityOccurrenceAt: number | null;

  // Buffer overflow alerts
  bufferAlerts: BufferOverflowAlert[];
  showBufferBanner: boolean;
  totalDropped: number;
  successfulDropped: number;

  // Thermal throttle alerts
  thermalAlerts: ThermalThrottleAlert[];
  showThermalBanner: boolean;
  thermalThrottleDurationSeconds: number;
  lastThermalOccurrenceAt: number | null;

  // Availability mismatch actions
  addAvailabilityAlert: (payload: WorkerAvailabilityMismatchPayload) => void;
  dismissAvailabilityAlert: (id: string) => void;
  dismissAllAvailabilityAlerts: () => void;
  clearAvailabilityAlerts: () => void;

  // Buffer overflow actions
  addBufferAlert: (payload: BufferOverflowPayload) => void;
  dismissBufferAlert: (id: string) => void;
  dismissAllBufferAlerts: () => void;
  clearBufferAlerts: () => void;

  // Thermal throttle actions
  addThermalAlert: (payload: ThermalThrottlePayload) => void;
  dismissThermalAlert: (id: string) => void;
  dismissAllThermalAlerts: () => void;
  clearThermalAlerts: () => void;

  // Combined actions
  dismissAllAlerts: () => void;
  clearAllAlerts: () => void;

  // Computed getters
  getAllAlerts: () => Alert[];
  hasActiveAlerts: () => boolean;
  getCriticalAlerts: () => Alert[];
}

// ============================================================================
// Store Implementation
// ============================================================================

export const useAlertStore = create<AlertState>((set, get) => ({
  // Initial state - Availability
  availabilityAlerts: [],
  showAvailabilityBanner: false,
  availabilityOccurrences: 0,
  lastAvailabilityOccurrenceAt: null,

  // Initial state - Buffer
  bufferAlerts: [],
  showBufferBanner: false,
  totalDropped: 0,
  successfulDropped: 0,

  // Initial state - Thermal
  thermalAlerts: [],
  showThermalBanner: false,
  thermalThrottleDurationSeconds: 0,
  lastThermalOccurrenceAt: null,

  // Availability mismatch actions
  addAvailabilityAlert: (payload) => {
    const alert: AvailabilityMismatchAlert = {
      ...payload,
      id: `mismatch-${payload.timestamp}-${payload.occurrence_count}`,
      type: 'availability-mismatch',
      receivedAt: Date.now(),
      dismissed: false,
      severity: 'warning',
    };

    set((state) => ({
      availabilityAlerts: [alert, ...state.availabilityAlerts].slice(0, 20),
      showAvailabilityBanner: true,
      availabilityOccurrences: payload.occurrence_count,
      lastAvailabilityOccurrenceAt: Date.now(),
    }));
  },

  dismissAvailabilityAlert: (id) => {
    set((state) => ({
      availabilityAlerts: state.availabilityAlerts.map((a) =>
        a.id === id ? { ...a, dismissed: true } : a
      ),
    }));

    const { availabilityAlerts } = get();
    if (availabilityAlerts.every((a) => a.dismissed)) {
      set({ showAvailabilityBanner: false });
    }
  },

  dismissAllAvailabilityAlerts: () => {
    set((state) => ({
      availabilityAlerts: state.availabilityAlerts.map((a) => ({ ...a, dismissed: true })),
      showAvailabilityBanner: false,
    }));
  },

  clearAvailabilityAlerts: () => {
    set({
      availabilityAlerts: [],
      showAvailabilityBanner: false,
      availabilityOccurrences: 0,
      lastAvailabilityOccurrenceAt: null,
    });
  },

  // Buffer overflow actions
  addBufferAlert: (payload) => {
    const alert: BufferOverflowAlert = {
      ...payload,
      id: `overflow-${payload.timestamp}-${payload.dropped_job_id}`,
      type: 'buffer-overflow',
      receivedAt: Date.now(),
      dismissed: false,
      severity: 'critical',
    };

    set((state) => ({
      bufferAlerts: [alert, ...state.bufferAlerts].slice(0, 50),
      showBufferBanner: true,
      totalDropped: payload.total_dropped_this_session,
      successfulDropped: payload.was_successful
        ? state.successfulDropped + 1
        : state.successfulDropped,
    }));
  },

  dismissBufferAlert: (id) => {
    set((state) => ({
      bufferAlerts: state.bufferAlerts.map((a) => (a.id === id ? { ...a, dismissed: true } : a)),
    }));

    const { bufferAlerts } = get();
    if (bufferAlerts.every((a) => a.dismissed)) {
      set({ showBufferBanner: false });
    }
  },

  dismissAllBufferAlerts: () => {
    set((state) => ({
      bufferAlerts: state.bufferAlerts.map((a) => ({ ...a, dismissed: true })),
      showBufferBanner: false,
    }));
  },

  clearBufferAlerts: () => {
    set({
      bufferAlerts: [],
      showBufferBanner: false,
      totalDropped: 0,
      successfulDropped: 0,
    });
  },

  // Thermal throttle actions
  addThermalAlert: (payload) => {
    // Determine severity based on throttling state and performance impact
    const severity: 'warning' | 'critical' =
      payload.is_throttling || payload.performance_impact_percent >= 20 ? 'critical' : 'warning';

    const alert: ThermalThrottleAlert = {
      ...payload,
      id: `thermal-${payload.timestamp}-${payload.temperature_celsius}`,
      type: 'thermal-throttle',
      receivedAt: Date.now(),
      dismissed: false,
      severity,
    };

    set((state) => ({
      thermalAlerts: [alert, ...state.thermalAlerts].slice(0, 20),
      showThermalBanner: true,
      thermalThrottleDurationSeconds: payload.duration_seconds,
      lastThermalOccurrenceAt: Date.now(),
    }));
  },

  dismissThermalAlert: (id) => {
    set((state) => ({
      thermalAlerts: state.thermalAlerts.map((a) => (a.id === id ? { ...a, dismissed: true } : a)),
    }));

    const { thermalAlerts } = get();
    if (thermalAlerts.every((a) => a.dismissed)) {
      set({ showThermalBanner: false });
    }
  },

  dismissAllThermalAlerts: () => {
    set((state) => ({
      thermalAlerts: state.thermalAlerts.map((a) => ({ ...a, dismissed: true })),
      showThermalBanner: false,
    }));
  },

  clearThermalAlerts: () => {
    set({
      thermalAlerts: [],
      showThermalBanner: false,
      thermalThrottleDurationSeconds: 0,
      lastThermalOccurrenceAt: null,
    });
  },

  // Combined actions
  dismissAllAlerts: () => {
    get().dismissAllAvailabilityAlerts();
    get().dismissAllBufferAlerts();
    get().dismissAllThermalAlerts();
  },

  clearAllAlerts: () => {
    get().clearAvailabilityAlerts();
    get().clearBufferAlerts();
    get().clearThermalAlerts();
  },

  // Computed getters
  getAllAlerts: () => {
    const { availabilityAlerts, bufferAlerts, thermalAlerts } = get();
    return [...availabilityAlerts, ...bufferAlerts, ...thermalAlerts].sort(
      (a, b) => b.receivedAt - a.receivedAt
    );
  },

  hasActiveAlerts: () => {
    const { availabilityAlerts, bufferAlerts, thermalAlerts } = get();
    return (
      availabilityAlerts.some((a) => !a.dismissed) ||
      bufferAlerts.some((a) => !a.dismissed) ||
      thermalAlerts.some((a) => !a.dismissed)
    );
  },

  getCriticalAlerts: () => {
    const { bufferAlerts, thermalAlerts } = get();
    return [
      ...bufferAlerts.filter((a) => !a.dismissed),
      ...thermalAlerts.filter((a) => !a.dismissed && a.severity === 'critical'),
    ];
  },
}));

// ============================================================================
// Selector Hooks (for convenience)
// ============================================================================

/** Get availability mismatch alert state and actions */
export const useAvailabilityAlerts = () =>
  useAlertStore(
    useShallow((state) => ({
      alerts: state.availabilityAlerts,
      showBanner: state.showAvailabilityBanner,
      totalOccurrences: state.availabilityOccurrences,
      lastOccurrenceAt: state.lastAvailabilityOccurrenceAt,
      addAlert: state.addAvailabilityAlert,
      dismissAlert: state.dismissAvailabilityAlert,
      dismissAll: state.dismissAllAvailabilityAlerts,
      clearAlerts: state.clearAvailabilityAlerts,
    }))
  );

/** Get buffer overflow alert state and actions */
export const useBufferOverflowAlerts = () =>
  useAlertStore(
    useShallow((state) => ({
      alerts: state.bufferAlerts,
      showBanner: state.showBufferBanner,
      totalDropped: state.totalDropped,
      successfulDropped: state.successfulDropped,
      addAlert: state.addBufferAlert,
      dismissAlert: state.dismissBufferAlert,
      dismissAll: state.dismissAllBufferAlerts,
      clearAlerts: state.clearBufferAlerts,
    }))
  );

/** Get thermal throttle alert state and actions */
export const useThermalThrottleAlerts = () =>
  useAlertStore(
    useShallow((state) => ({
      alerts: state.thermalAlerts,
      showBanner: state.showThermalBanner,
      throttleDuration: state.thermalThrottleDurationSeconds,
      lastOccurrenceAt: state.lastThermalOccurrenceAt,
      addAlert: state.addThermalAlert,
      dismissAlert: state.dismissThermalAlert,
      dismissAll: state.dismissAllThermalAlerts,
      clearAlerts: state.clearThermalAlerts,
    }))
  );

/** Get combined alert state */
export const useCombinedAlerts = () =>
  useAlertStore(
    useShallow((state) => ({
      allAlerts: state.getAllAlerts(),
      hasActiveAlerts: state.hasActiveAlerts(),
      criticalAlerts: state.getCriticalAlerts(),
      dismissAll: state.dismissAllAlerts,
      clearAll: state.clearAllAlerts,
    }))
  );
