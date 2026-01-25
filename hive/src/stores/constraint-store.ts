import { create } from 'zustand';
import { invoke } from '@/lib/tauri';
import type {
  ConstraintViolationStatus,
  ConstraintEnforcementConfig,
  ConstraintCheckResult,
} from '@/types/constraints';

interface ConstraintState {
  // Current violation status
  violationStatus: ConstraintViolationStatus | null;
  // Enforcement configuration
  enforcementConfig: ConstraintEnforcementConfig | null;
  // Whether monitoring is active
  isMonitoringActive: boolean;
  // Loading states
  isLoading: boolean;
  isCheckingConstraints: boolean;
  // Error state
  error: string | null;
  // Last check result
  lastCheckResult: ConstraintCheckResult | null;
  // Actions
  fetchViolationStatus: () => Promise<void>;
  fetchEnforcementConfig: () => Promise<void>;
  startMonitoring: () => Promise<void>;
  stopMonitoring: () => Promise<void>;
  checkConstraints: () => Promise<ConstraintCheckResult | null>;
  forceClearViolation: () => Promise<void>;
  updateEnforcementConfig: (config: ConstraintEnforcementConfig) => Promise<void>;
  canAcceptJobs: () => Promise<boolean>;
  clearError: () => void;
}

// Backend to frontend type mapping (snake_case to camelCase)
interface BackendViolationStatus {
  is_violated: boolean;
  violation_type: string | null;
  enforcement_action: string;
  current_value: number | null;
  threshold_value: number | null;
  resume_threshold: number | null;
  violation_started_at: number | null;
  grace_period_remaining_seconds: number;
  status_message: string;
}

interface BackendEnforcementConfig {
  grace_period_seconds: number;
  temperature_hysteresis_celsius: number;
  gpu_utilization_hysteresis_percent: number;
  warning_threshold_percent: number;
  abort_current_job_on_violation: boolean;
  check_interval_seconds: number;
}

interface BackendCheckResult {
  constraints_satisfied: boolean;
  violation_type: string | null;
  recommended_action: string;
  current_temperature: number | null;
  current_gpu_utilization: number | null;
  is_new_violation: boolean;
  can_resume: boolean;
}

function mapViolationStatus(backend: BackendViolationStatus): ConstraintViolationStatus {
  return {
    isViolated: backend.is_violated,
    violationType: backend.violation_type as ConstraintViolationStatus['violationType'],
    enforcementAction: backend.enforcement_action as ConstraintViolationStatus['enforcementAction'],
    currentValue: backend.current_value,
    thresholdValue: backend.threshold_value,
    resumeThreshold: backend.resume_threshold,
    violationStartedAt: backend.violation_started_at,
    gracePeriodRemainingSeconds: backend.grace_period_remaining_seconds,
    statusMessage: backend.status_message,
  };
}

function mapEnforcementConfig(backend: BackendEnforcementConfig): ConstraintEnforcementConfig {
  return {
    gracePeriodSeconds: backend.grace_period_seconds,
    temperatureHysteresisCelsius: backend.temperature_hysteresis_celsius,
    gpuUtilizationHysteresisPercent: backend.gpu_utilization_hysteresis_percent,
    warningThresholdPercent: backend.warning_threshold_percent,
    abortCurrentJobOnViolation: backend.abort_current_job_on_violation,
    checkIntervalSeconds: backend.check_interval_seconds,
  };
}

function mapCheckResult(backend: BackendCheckResult): ConstraintCheckResult {
  return {
    constraintsSatisfied: backend.constraints_satisfied,
    violationType: backend.violation_type as ConstraintCheckResult['violationType'],
    recommendedAction: backend.recommended_action as ConstraintCheckResult['recommendedAction'],
    currentTemperature: backend.current_temperature,
    currentGpuUtilization: backend.current_gpu_utilization,
    isNewViolation: backend.is_new_violation,
    canResume: backend.can_resume,
  };
}

function mapConfigToBackend(config: ConstraintEnforcementConfig): BackendEnforcementConfig {
  return {
    grace_period_seconds: config.gracePeriodSeconds,
    temperature_hysteresis_celsius: config.temperatureHysteresisCelsius,
    gpu_utilization_hysteresis_percent: config.gpuUtilizationHysteresisPercent,
    warning_threshold_percent: config.warningThresholdPercent,
    abort_current_job_on_violation: config.abortCurrentJobOnViolation,
    check_interval_seconds: config.checkIntervalSeconds,
  };
}

export const useConstraintStore = create<ConstraintState>((set, get) => ({
  violationStatus: null,
  enforcementConfig: null,
  isMonitoringActive: false,
  isLoading: false,
  isCheckingConstraints: false,
  error: null,
  lastCheckResult: null,

  fetchViolationStatus: async () => {
    try {
      const status = await invoke<BackendViolationStatus>('get_constraint_violation_status');
      set({ violationStatus: mapViolationStatus(status), error: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  fetchEnforcementConfig: async () => {
    try {
      const config = await invoke<BackendEnforcementConfig>('get_constraint_enforcement_config');
      set({ enforcementConfig: mapEnforcementConfig(config), error: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  startMonitoring: async () => {
    set({ isLoading: true, error: null });
    try {
      await invoke('start_constraint_monitoring');
      set({ isMonitoringActive: true, isLoading: false });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  stopMonitoring: async () => {
    set({ isLoading: true, error: null });
    try {
      await invoke('stop_constraint_monitoring');
      set({
        isMonitoringActive: false,
        isLoading: false,
        violationStatus: null,
        lastCheckResult: null,
      });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  checkConstraints: async () => {
    set({ isCheckingConstraints: true, error: null });
    try {
      const result = await invoke<BackendCheckResult>('check_constraints');
      const mappedResult = mapCheckResult(result);
      set({
        isCheckingConstraints: false,
        lastCheckResult: mappedResult,
      });
      // Also refresh violation status
      await get().fetchViolationStatus();
      return mappedResult;
    } catch (err) {
      set({
        isCheckingConstraints: false,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  },

  forceClearViolation: async () => {
    set({ isLoading: true, error: null });
    try {
      await invoke('force_clear_constraint_violation');
      set({
        isLoading: false,
        violationStatus: null,
        lastCheckResult: null,
      });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  updateEnforcementConfig: async (config: ConstraintEnforcementConfig) => {
    set({ isLoading: true, error: null });
    try {
      const backendConfig = mapConfigToBackend(config);
      await invoke('update_constraint_enforcement_config', { config: backendConfig });
      set({ enforcementConfig: config, isLoading: false });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  canAcceptJobs: async () => {
    try {
      return await invoke<boolean>('can_accept_jobs');
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
      return true; // Default to accepting jobs on error
    }
  },

  clearError: () => set({ error: null }),
}));

// Selector hooks for common patterns
export const useIsViolated = () =>
  useConstraintStore((state) => state.violationStatus?.isViolated ?? false);

export const useViolationType = () =>
  useConstraintStore((state) => state.violationStatus?.violationType ?? null);

export const useEnforcementAction = () =>
  useConstraintStore((state) => state.violationStatus?.enforcementAction ?? 'none');

export const useGracePeriodRemaining = () =>
  useConstraintStore((state) => state.violationStatus?.gracePeriodRemainingSeconds ?? 0);

export const useConstraintStatusMessage = () =>
  useConstraintStore(
    (state) => state.violationStatus?.statusMessage ?? 'Operating within constraints'
  );
