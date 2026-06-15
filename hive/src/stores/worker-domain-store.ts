import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@/lib/tauri';
import type { GpuDevice, GpuStats, GpuCapabilityReport } from '@/types/gpu';
import type {
  WorkerStatus,
  JobProgress,
  PauseReason,
  DailyStatsSnapshot,
  DailyStatsConfig,
  StateInvariantViolation,
} from '@/types/worker';
import type {
  ConstraintViolationStatus,
  ConstraintEnforcementConfig,
  ConstraintCheckResult,
} from '@/types/constraints';
import type { ActivityItem, NewActivityItem } from '@/types/activity';
import type { ModelListing, InstalledModel, DownloadState } from '@/types/models';
import type {
  DetailedBenchmarkResult,
  OptimizationTip,
  NetworkBenchmarkComparison,
  BenchmarkProgress,
} from '@/types/benchmark';
import type { BufferOverflowPayload, WorkerAvailabilityMismatchPayload } from '@/types/events';
import {
  validateWorkerStateInvariants,
  isGamingModeExpired as checkGamingModeExpired,
  getStatusAfterGamingExpires,
} from '@/types/worker';
import { isDefined } from '@/lib/type-guards';
import { createLogger } from '@/lib/logger';
import { safeWriteJsonArray } from '@/lib/safe-storage';
import { nextActivitySeq } from '@/stores/activity-store';

const logger = createLogger('WorkerDomainStore');

// ============================================================================
// Date Utility Functions
// ============================================================================

export function getCurrentLocalDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateString(dateStr: string): Date | null {
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [, year, month, day] = match;
  return new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10), 0, 0, 0, 0);
}

export function compareDateStrings(dateA: string, dateB: string): -1 | 0 | 1 {
  const a = parseDateString(dateA);
  const b = parseDateString(dateB);
  if (!a || !b) return 0;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function getMillisSinceMidnight(dateStr: string, fromTimestamp: number): number {
  const midnight = parseDateString(dateStr);
  if (!midnight) return 0;
  return fromTimestamp - midnight.getTime();
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

export function getUserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return 'UTC';
  }
}

const MAX_HISTORY_DAYS = 30;
const BENCHMARK_HISTORY_KEY = 'hive_benchmark_history';

// ============================================================================
// Types for Slices
// ============================================================================

export type GpuDetectionSource = 'auto' | 'manual' | 'default';

export interface BufferOverflowAlert extends BufferOverflowPayload {
  id: string;
  receivedAt: number;
  dismissed: boolean;
}

export interface AvailabilityMismatchAlert extends WorkerAvailabilityMismatchPayload {
  id: string;
  receivedAt: number;
  dismissed: boolean;
}

// ============================================================================
// Worker Slice Interface
// ============================================================================

interface WorkerSlice {
  // Worker state
  status: WorkerStatus;
  currentJob: JobProgress | null;
  pauseReason: PauseReason | null;
  imagesGeneratedToday: number;
  activeTimeTodaySeconds: number;
  dailyStatsConfig: DailyStatsConfig;
  dailyStatsHistory: DailyStatsSnapshot[];
  isPaused: boolean;
  isGamingMode: boolean;
  gamingModeUntil: number | null;

  // Worker actions
  setStatus: (status: WorkerStatus) => void;
  setCurrentJob: (job: JobProgress | null) => void;
  setPauseReason: (reason: PauseReason | null) => void;
  updateJobProgress: (step: number, totalSteps: number) => void;
  incrementImages: (count?: number) => void;
  incrementActiveTime: (seconds: number) => void;
  pause: () => void;
  resume: () => void;
  enableGamingMode: (durationMinutes: number) => void;
  disableGamingMode: () => void;
  checkGamingModeExpiration: () => boolean;
  validateInvariants: () => StateInvariantViolation[];
  checkAndFixInvariants: () => StateInvariantViolation[];
  resetDailyStats: () => void;
  checkAndResetDailyStats: () => boolean;
  getDailyStatsHistory: () => DailyStatsSnapshot[];
  syncDailyStatsOnStartup: () => boolean;
}

// ============================================================================
// GPU Slice Interface
// ============================================================================

interface GpuSlice {
  // GPU state
  devices: GpuDevice[];
  selectedDevice: GpuDevice | null;
  stats: GpuStats | null;
  capabilities: GpuCapabilityReport | null;
  gpuIsLoading: boolean;
  gpuIsMonitoring: boolean;
  gpuError: string | null;
  gpuLastUpdated: number | null;
  detectionFailed: boolean;
  detectionSource: GpuDetectionSource | null;
  detectionErrorMessage: string | null;

  // GPU actions
  setDevices: (devices: GpuDevice[]) => void;
  selectDevice: (device: GpuDevice) => void;
  updateGpuStats: (stats: GpuStats) => void;
  setCapabilities: (capabilities: GpuCapabilityReport) => void;
  setGpuLoading: (loading: boolean) => void;
  setGpuMonitoring: (monitoring: boolean) => void;
  setGpuError: (error: string | null) => void;
  clearGpuError: () => void;
  setDetectionFailed: (failed: boolean, errorMessage?: string) => void;
  setDetectionSource: (source: GpuDetectionSource) => void;
  clearDetectionFailure: () => void;
}

// ============================================================================
// Constraint Slice Interface
// ============================================================================

interface ConstraintSlice {
  // Constraint state
  violationStatus: ConstraintViolationStatus | null;
  enforcementConfig: ConstraintEnforcementConfig | null;
  constraintIsMonitoringActive: boolean;
  constraintIsLoading: boolean;
  isCheckingConstraints: boolean;
  constraintError: string | null;
  lastCheckResult: ConstraintCheckResult | null;

  // Constraint actions
  fetchViolationStatus: () => Promise<void>;
  fetchEnforcementConfig: () => Promise<void>;
  startConstraintMonitoring: () => Promise<void>;
  stopConstraintMonitoring: () => Promise<void>;
  checkConstraints: () => Promise<ConstraintCheckResult | null>;
  forceClearViolation: () => Promise<void>;
  updateEnforcementConfig: (config: ConstraintEnforcementConfig) => Promise<void>;
  canAcceptJobs: () => Promise<boolean>;
  clearConstraintError: () => void;
}

// ============================================================================
// Activity Slice Interface
// ============================================================================

interface ActivitySlice {
  activities: ActivityItem[];
  maxItems: number;
  addActivity: (activity: NewActivityItem) => void;
  clearActivities: () => void;
}

// ============================================================================
// Models Slice Interface
// ============================================================================

interface ModelsSlice {
  availableModels: ModelListing[];
  installedModels: InstalledModel[];
  downloadState: Record<string, DownloadState>;
  modelsIsLoading: boolean;
  modelsError: string | null;

  setAvailableModels: (models: ModelListing[]) => void;
  setInstalledModels: (models: InstalledModel[]) => void;
  addInstalledModel: (model: InstalledModel) => void;
  removeInstalledModel: (modelId: string) => void;
  setDownloadState: (modelId: string, state: DownloadState) => void;
  clearDownloadState: (modelId: string) => void;
  setModelsLoading: (loading: boolean) => void;
  setModelsError: (error: string | null) => void;
}

// ============================================================================
// Benchmark Slice Interface
// ============================================================================

interface BenchmarkSlice {
  benchmarkIsRunning: boolean;
  benchmarkProgress: BenchmarkProgress;
  currentBenchmarkResult: DetailedBenchmarkResult | null;
  benchmarkError: string | null;
  optimizationTips: OptimizationTip[];
  isLoadingTips: boolean;
  networkComparison: NetworkBenchmarkComparison | null;
  isLoadingComparison: boolean;
  benchmarkHistory: DetailedBenchmarkResult[];

  runBenchmark: (gpuId: string) => Promise<void>;
  loadOptimizationTips: (gpuId: string) => Promise<void>;
  loadNetworkComparison: (gpuId: string, score: number) => Promise<void>;
  loadBenchmarkHistory: () => void;
  clearBenchmarkHistory: () => void;
  dismissTip: (tipId: string) => void;
  resetBenchmark: () => void;
}

// ============================================================================
// Alerts Slice Interface (Buffer Overflow & Availability Mismatch)
// ============================================================================

interface AlertsSlice {
  // Buffer overflow
  bufferOverflowAlerts: BufferOverflowAlert[];
  showBufferOverflowBanner: boolean;
  totalDropped: number;
  successfulDropped: number;
  addBufferOverflowAlert: (payload: BufferOverflowPayload) => void;
  dismissBufferOverflowAlert: (id: string) => void;
  dismissAllBufferOverflowAlerts: () => void;
  clearBufferOverflowAlerts: () => void;

  // Availability mismatch
  availabilityMismatchAlerts: AvailabilityMismatchAlert[];
  showAvailabilityMismatchBanner: boolean;
  totalMismatchOccurrences: number;
  lastMismatchOccurrenceAt: number | null;
  addAvailabilityMismatchAlert: (payload: WorkerAvailabilityMismatchPayload) => void;
  dismissAvailabilityMismatchAlert: (id: string) => void;
  dismissAllAvailabilityMismatchAlerts: () => void;
  clearAvailabilityMismatchAlerts: () => void;
}

// ============================================================================
// Backend Type Mapping for Constraints
// ============================================================================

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

// ============================================================================
// Combined Worker Domain State
// ============================================================================

type WorkerDomainState = WorkerSlice &
  GpuSlice &
  ConstraintSlice &
  ActivitySlice &
  ModelsSlice &
  BenchmarkSlice &
  AlertsSlice;

const initialBenchmarkProgress: BenchmarkProgress = {
  phase: 'idle',
  progress: 0,
  message: 'Ready to benchmark',
};

// ============================================================================
// Worker Domain Store
// ============================================================================

export const useWorkerDomainStore = create<WorkerDomainState>()(
  persist(
    (set, get) => ({
      // =======================================================================
      // Worker Slice State
      // =======================================================================
      status: 'idle',
      currentJob: null,
      pauseReason: null,
      imagesGeneratedToday: 0,
      activeTimeTodaySeconds: 0,
      isPaused: false,
      isGamingMode: false,
      gamingModeUntil: null,
      dailyStatsConfig: {
        timezone: getUserTimezone(),
        lastResetDate: getCurrentLocalDateString(),
        lastResetCheckTimestamp: Date.now(),
      },
      dailyStatsHistory: [],

      // Worker actions
      setStatus: (status) => set({ status }),

      setCurrentJob: (job) =>
        set({
          currentJob: job,
          status: job ? 'working' : get().isPaused ? 'paused' : 'idle',
        }),

      setPauseReason: (reason) => set({ pauseReason: reason }),

      updateJobProgress: (step, totalSteps) => {
        const job = get().currentJob;
        if (job) {
          set({ currentJob: { ...job, step, totalSteps } });
        }
      },

      incrementImages: (count = 1) =>
        set((state) => ({
          imagesGeneratedToday: state.imagesGeneratedToday + count,
        })),

      incrementActiveTime: (seconds) =>
        set((state) => ({
          activeTimeTodaySeconds: state.activeTimeTodaySeconds + seconds,
        })),

      pause: () => {
        const state = get();
        if (state.status === 'gaming') {
          set({ isPaused: true, pauseReason: { type: 'userManualPause' } });
        } else {
          set({
            isPaused: true,
            status: 'paused',
            pauseReason: { type: 'userManualPause' },
          });
        }
      },

      resume: () => {
        const state = get();
        if (state.status === 'gaming') {
          set({ isPaused: false, pauseReason: null });
        } else {
          set({ isPaused: false, status: 'idle', pauseReason: null });
        }
      },

      enableGamingMode: (durationMinutes) => {
        set({
          isGamingMode: true,
          gamingModeUntil: Date.now() + durationMinutes * 60 * 1000,
          status: 'gaming',
        });
      },

      disableGamingMode: () => {
        const state = get();
        const nextStatus = getStatusAfterGamingExpires(state.isPaused);
        set({
          isGamingMode: false,
          gamingModeUntil: null,
          status: nextStatus,
          pauseReason: state.isPaused ? { type: 'userManualPause' } : null,
        });
      },

      checkGamingModeExpiration: () => {
        const state = get();
        if (!checkGamingModeExpired(state.isGamingMode, state.gamingModeUntil)) {
          return false;
        }
        const nextStatus = getStatusAfterGamingExpires(state.isPaused);
        set({
          isGamingMode: false,
          gamingModeUntil: null,
          status: nextStatus,
          pauseReason: state.isPaused ? { type: 'userManualPause' } : null,
        });
        return true;
      },

      validateInvariants: () => {
        const state = get();
        return validateWorkerStateInvariants(
          state.status,
          state.isPaused,
          state.isGamingMode,
          state.gamingModeUntil,
          state.currentJob
        );
      },

      checkAndFixInvariants: () => {
        const state = get();
        const violations = validateWorkerStateInvariants(
          state.status,
          state.isPaused,
          state.isGamingMode,
          state.gamingModeUntil,
          state.currentJob
        );

        if (violations.length === 0) return [];

        const updates: Partial<WorkerDomainState> = {};
        for (const violation of violations) {
          switch (violation) {
            case 'gamingStatusWithoutFlag':
              updates.status = state.isPaused ? 'paused' : 'idle';
              break;
            case 'gamingModeWithoutExpiration':
              updates.isGamingMode = false;
              updates.gamingModeUntil = null;
              if (state.status === 'gaming') {
                updates.status = state.isPaused ? 'paused' : 'idle';
              }
              break;
            case 'pausedStatusWithoutFlag':
              updates.isPaused = true;
              updates.pauseReason = { type: 'userManualPause' };
              break;
            case 'workingStatusWithoutJob':
              updates.status = state.isPaused ? 'paused' : state.isGamingMode ? 'gaming' : 'idle';
              break;
            case 'idleStatusWithPausedFlag':
              updates.status = 'paused';
              break;
          }
        }
        set(updates);
        return violations;
      },

      resetDailyStats: () => {
        const state = get();
        const currentDate = getCurrentLocalDateString();

        if (state.imagesGeneratedToday > 0 || state.activeTimeTodaySeconds > 0) {
          const snapshot: DailyStatsSnapshot = {
            date: state.dailyStatsConfig.lastResetDate,
            imagesGenerated: state.imagesGeneratedToday,
            activeTimeSeconds: state.activeTimeTodaySeconds,
            finalizedAt: Date.now(),
          };

          const updatedHistory = [snapshot, ...state.dailyStatsHistory].slice(0, MAX_HISTORY_DAYS);

          set({
            imagesGeneratedToday: 0,
            activeTimeTodaySeconds: 0,
            dailyStatsHistory: updatedHistory,
            dailyStatsConfig: {
              ...state.dailyStatsConfig,
              lastResetDate: currentDate,
              lastResetCheckTimestamp: Date.now(),
            },
          });
        } else {
          set({
            imagesGeneratedToday: 0,
            activeTimeTodaySeconds: 0,
            dailyStatsConfig: {
              ...state.dailyStatsConfig,
              lastResetDate: currentDate,
              lastResetCheckTimestamp: Date.now(),
            },
          });
        }
      },

      checkAndResetDailyStats: () => {
        const state = get();
        const currentDate = getCurrentLocalDateString();
        const currentTimestamp = Date.now();
        const lastResetDate = state.dailyStatsConfig.lastResetDate;
        const lastResetCheckTimestamp = state.dailyStatsConfig.lastResetCheckTimestamp;
        const dateComparison = compareDateStrings(currentDate, lastResetDate);
        const timeSinceLastCheck = currentTimestamp - lastResetCheckTimestamp;
        const timeSinceLastResetMidnight = getMillisSinceMidnight(lastResetDate, currentTimestamp);

        const archiveAndReset = (archiveDate: string) => {
          if (state.imagesGeneratedToday > 0 || state.activeTimeTodaySeconds > 0) {
            const snapshot: DailyStatsSnapshot = {
              date: archiveDate,
              imagesGenerated: state.imagesGeneratedToday,
              activeTimeSeconds: state.activeTimeTodaySeconds,
              finalizedAt: currentTimestamp,
            };
            const updatedHistory = [snapshot, ...state.dailyStatsHistory].slice(
              0,
              MAX_HISTORY_DAYS
            );
            set({
              imagesGeneratedToday: 0,
              activeTimeTodaySeconds: 0,
              dailyStatsHistory: updatedHistory,
              dailyStatsConfig: {
                timezone: getUserTimezone(),
                lastResetDate: currentDate,
                lastResetCheckTimestamp: currentTimestamp,
              },
            });
          } else {
            set({
              imagesGeneratedToday: 0,
              activeTimeTodaySeconds: 0,
              dailyStatsConfig: {
                timezone: getUserTimezone(),
                lastResetDate: currentDate,
                lastResetCheckTimestamp: currentTimestamp,
              },
            });
          }
        };

        if (dateComparison === 1) {
          archiveAndReset(lastResetDate);
          return true;
        }

        if (dateComparison === -1) {
          archiveAndReset(currentDate);
          return true;
        }

        if (timeSinceLastResetMidnight >= TWENTY_FOUR_HOURS_MS) {
          archiveAndReset(lastResetDate);
          return true;
        }

        if (timeSinceLastCheck < -ONE_HOUR_MS) {
          set({
            dailyStatsConfig: {
              ...state.dailyStatsConfig,
              timezone: getUserTimezone(),
              lastResetCheckTimestamp: currentTimestamp,
            },
          });
          return false;
        }

        set({
          dailyStatsConfig: {
            ...state.dailyStatsConfig,
            lastResetCheckTimestamp: currentTimestamp,
          },
        });

        return false;
      },

      getDailyStatsHistory: () => get().dailyStatsHistory,

      syncDailyStatsOnStartup: () => {
        const state = get();
        const currentDate = getCurrentLocalDateString();
        const currentTimestamp = Date.now();
        const currentTimezone = getUserTimezone();
        const lastResetDate = state.dailyStatsConfig.lastResetDate;
        const storedTimezone = state.dailyStatsConfig.timezone;
        const timezoneChanged = currentTimezone !== storedTimezone;
        const dateComparison = compareDateStrings(currentDate, lastResetDate);
        const timeSinceLastResetMidnight = getMillisSinceMidnight(lastResetDate, currentTimestamp);

        const archiveAndReset = (archiveDate: string) => {
          if (state.imagesGeneratedToday > 0 || state.activeTimeTodaySeconds > 0) {
            const snapshot: DailyStatsSnapshot = {
              date: archiveDate,
              imagesGenerated: state.imagesGeneratedToday,
              activeTimeSeconds: state.activeTimeTodaySeconds,
              finalizedAt: currentTimestamp,
            };
            const updatedHistory = [snapshot, ...state.dailyStatsHistory].slice(
              0,
              MAX_HISTORY_DAYS
            );
            set({
              imagesGeneratedToday: 0,
              activeTimeTodaySeconds: 0,
              dailyStatsHistory: updatedHistory,
              dailyStatsConfig: {
                timezone: currentTimezone,
                lastResetDate: currentDate,
                lastResetCheckTimestamp: currentTimestamp,
              },
            });
          } else {
            set({
              imagesGeneratedToday: 0,
              activeTimeTodaySeconds: 0,
              dailyStatsConfig: {
                timezone: currentTimezone,
                lastResetDate: currentDate,
                lastResetCheckTimestamp: currentTimestamp,
              },
            });
          }
        };

        if (dateComparison === 1) {
          archiveAndReset(lastResetDate);
          return true;
        }

        if (dateComparison === -1) {
          archiveAndReset(currentDate);
          return true;
        }

        if (timeSinceLastResetMidnight >= TWENTY_FOUR_HOURS_MS) {
          archiveAndReset(lastResetDate);
          return true;
        }

        if (timezoneChanged) {
          set({
            dailyStatsConfig: {
              ...state.dailyStatsConfig,
              timezone: currentTimezone,
              lastResetCheckTimestamp: currentTimestamp,
            },
          });
        } else {
          set({
            dailyStatsConfig: {
              ...state.dailyStatsConfig,
              lastResetCheckTimestamp: currentTimestamp,
            },
          });
        }

        return false;
      },

      // =======================================================================
      // GPU Slice State
      // =======================================================================
      devices: [],
      selectedDevice: null,
      stats: null,
      capabilities: null,
      gpuIsLoading: false,
      gpuIsMonitoring: false,
      gpuError: null,
      gpuLastUpdated: null,
      detectionFailed: false,
      detectionSource: null,
      detectionErrorMessage: null,

      // GPU actions
      setDevices: (devices) => set({ devices, gpuError: null }),
      selectDevice: (device) => set({ selectedDevice: device, gpuError: null }),
      updateGpuStats: (stats) => set({ stats, gpuLastUpdated: Date.now() }),
      setCapabilities: (capabilities) => set({ capabilities }),
      setGpuLoading: (gpuIsLoading) => set({ gpuIsLoading }),
      setGpuMonitoring: (gpuIsMonitoring) => set({ gpuIsMonitoring }),
      setGpuError: (error) => set({ gpuError: error, gpuIsLoading: false }),
      clearGpuError: () => set({ gpuError: null }),
      setDetectionFailed: (failed, errorMessage) =>
        set({
          detectionFailed: failed,
          detectionErrorMessage: errorMessage ?? null,
        }),
      setDetectionSource: (source) => set({ detectionSource: source }),
      clearDetectionFailure: () =>
        set({
          detectionFailed: false,
          detectionErrorMessage: null,
        }),

      // =======================================================================
      // Constraint Slice State
      // =======================================================================
      violationStatus: null,
      enforcementConfig: null,
      constraintIsMonitoringActive: false,
      constraintIsLoading: false,
      isCheckingConstraints: false,
      constraintError: null,
      lastCheckResult: null,

      // Constraint actions
      fetchViolationStatus: async () => {
        try {
          const status = await invoke<BackendViolationStatus>('get_constraint_violation_status');
          set({ violationStatus: mapViolationStatus(status), constraintError: null });
        } catch (err) {
          set({ constraintError: err instanceof Error ? err.message : String(err) });
        }
      },

      fetchEnforcementConfig: async () => {
        try {
          const config = await invoke<BackendEnforcementConfig>(
            'get_constraint_enforcement_config'
          );
          set({ enforcementConfig: mapEnforcementConfig(config), constraintError: null });
        } catch (err) {
          set({ constraintError: err instanceof Error ? err.message : String(err) });
        }
      },

      startConstraintMonitoring: async () => {
        set({ constraintIsLoading: true, constraintError: null });
        try {
          await invoke('start_constraint_monitoring');
          set({ constraintIsMonitoringActive: true, constraintIsLoading: false });
        } catch (err) {
          set({
            constraintIsLoading: false,
            constraintError: err instanceof Error ? err.message : String(err),
          });
        }
      },

      stopConstraintMonitoring: async () => {
        set({ constraintIsLoading: true, constraintError: null });
        try {
          await invoke('stop_constraint_monitoring');
          set({
            constraintIsMonitoringActive: false,
            constraintIsLoading: false,
            violationStatus: null,
            lastCheckResult: null,
          });
        } catch (err) {
          set({
            constraintIsLoading: false,
            constraintError: err instanceof Error ? err.message : String(err),
          });
        }
      },

      checkConstraints: async () => {
        set({ isCheckingConstraints: true, constraintError: null });
        try {
          const result = await invoke<BackendCheckResult>('check_constraints');
          const mappedResult = mapCheckResult(result);
          set({ isCheckingConstraints: false, lastCheckResult: mappedResult });
          await get().fetchViolationStatus();
          return mappedResult;
        } catch (err) {
          set({
            isCheckingConstraints: false,
            constraintError: err instanceof Error ? err.message : String(err),
          });
          return null;
        }
      },

      forceClearViolation: async () => {
        set({ constraintIsLoading: true, constraintError: null });
        try {
          await invoke('force_clear_constraint_violation');
          set({
            constraintIsLoading: false,
            violationStatus: null,
            lastCheckResult: null,
          });
        } catch (err) {
          set({
            constraintIsLoading: false,
            constraintError: err instanceof Error ? err.message : String(err),
          });
        }
      },

      updateEnforcementConfig: async (config: ConstraintEnforcementConfig) => {
        set({ constraintIsLoading: true, constraintError: null });
        try {
          const backendConfig = mapConfigToBackend(config);
          await invoke('update_constraint_enforcement_config', { config: backendConfig });
          set({ enforcementConfig: config, constraintIsLoading: false });
        } catch (err) {
          set({
            constraintIsLoading: false,
            constraintError: err instanceof Error ? err.message : String(err),
          });
        }
      },

      canAcceptJobs: async () => {
        try {
          return await invoke<boolean>('can_accept_jobs');
        } catch (err) {
          set({ constraintError: err instanceof Error ? err.message : String(err) });
          return true;
        }
      },

      clearConstraintError: () => set({ constraintError: null }),

      // =======================================================================
      // Activity Slice State
      // =======================================================================
      activities: [],
      maxItems: 50,

      addActivity: (activity) =>
        set((state) => {
          const seq = nextActivitySeq();
          const next: ActivityItem = {
            id: `${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 11)}`,
            timestamp: Date.now(),
            seq,
            ...activity,
          };
          const sorted = [next, ...state.activities].sort((a, b) =>
            b.timestamp !== a.timestamp ? b.timestamp - a.timestamp : b.seq - a.seq
          );
          return { activities: sorted.slice(0, state.maxItems) };
        }),

      clearActivities: () => set({ activities: [] }),

      // =======================================================================
      // Models Slice State
      // =======================================================================
      availableModels: [],
      installedModels: [],
      downloadState: {},
      modelsIsLoading: false,
      modelsError: null,

      setAvailableModels: (models) => set({ availableModels: models }),
      setInstalledModels: (models) => set({ installedModels: models }),
      addInstalledModel: (model) =>
        set((state) => ({
          installedModels: [...state.installedModels, model],
        })),
      removeInstalledModel: (modelId) =>
        set((state) => ({
          installedModels: state.installedModels.filter((m) => m.listing.id !== modelId),
        })),
      setDownloadState: (modelId, downloadState) =>
        set((state) => ({
          downloadState: {
            ...state.downloadState,
            [modelId]: downloadState,
          },
        })),
      clearDownloadState: (modelId) =>
        set((state) => {
          const { [modelId]: _, ...rest } = state.downloadState;
          return { downloadState: rest };
        }),
      setModelsLoading: (modelsIsLoading) => set({ modelsIsLoading }),
      setModelsError: (modelsError) => set({ modelsError }),

      // =======================================================================
      // Benchmark Slice State
      // =======================================================================
      benchmarkIsRunning: false,
      benchmarkProgress: initialBenchmarkProgress,
      currentBenchmarkResult: null,
      benchmarkError: null,
      optimizationTips: [],
      isLoadingTips: false,
      networkComparison: null,
      isLoadingComparison: false,
      benchmarkHistory: [],

      runBenchmark: async (gpuId: string) => {
        // Guard against double-starting: avoids stacking intervals if a caller
        // fires runBenchmark again before a prior run resolves.
        if (get().benchmarkIsRunning) return;

        set({
          benchmarkIsRunning: true,
          benchmarkError: null,
          currentBenchmarkResult: null,
          benchmarkProgress: { phase: 'preparing', progress: 5, message: 'Preparing benchmark...' },
        });

        const progressSteps: BenchmarkProgress[] = [
          { phase: 'preparing', progress: 10, message: 'Initializing GPU...' },
          {
            phase: 'testing_512',
            progress: 25,
            message: 'Testing 512x512 resolution...',
            currentResolution: '512x512',
          },
          {
            phase: 'testing_768',
            progress: 50,
            message: 'Testing 768x768 resolution...',
            currentResolution: '768x768',
          },
          {
            phase: 'testing_1024',
            progress: 75,
            message: 'Testing 1024x1024 resolution...',
            currentResolution: '1024x1024',
          },
          { phase: 'analyzing', progress: 90, message: 'Analyzing results...' },
        ];

        let stepIndex = 0;
        const progressInterval = setInterval(() => {
          if (stepIndex < progressSteps.length) {
            set({ benchmarkProgress: progressSteps[stepIndex] });
            stepIndex++;
          }
        }, 800);

        try {
          let result: DetailedBenchmarkResult;
          try {
            result = await invoke<DetailedBenchmarkResult>('run_performance_benchmark', {
              gpuId,
            });
          } finally {
            // Always clear the progress interval — if invoke rejects this is
            // the only path that prevents the timer leaking and stacking on
            // retries (escalating re-renders / frozen dashboard).
            clearInterval(progressInterval);
          }

          const history = get().benchmarkHistory;
          const newHistory = [result, ...history].slice(0, 10);
          // Mirror whatever actually persisted into state so the in-memory
          // list never claims more entries than disk holds after a quota trim.
          const persisted = safeWriteJsonArray(BENCHMARK_HISTORY_KEY, newHistory) ?? newHistory;

          set({
            currentBenchmarkResult: result,
            benchmarkHistory: persisted,
            benchmarkProgress: { phase: 'complete', progress: 100, message: 'Benchmark complete!' },
            benchmarkIsRunning: false,
          });

          get().loadOptimizationTips(gpuId);
          get().loadNetworkComparison(gpuId, result.score);

          logger.info('Benchmark completed:', result);
        } catch (err) {
          const errorMessage = err instanceof Error ? err.message : 'Benchmark failed';
          logger.error('Benchmark failed:', err);
          set({
            benchmarkError: errorMessage,
            benchmarkProgress: { phase: 'error', progress: 0, message: errorMessage },
            benchmarkIsRunning: false,
          });
        }
      },

      loadOptimizationTips: async (gpuId: string) => {
        set({ isLoadingTips: true });
        try {
          const tips = await invoke<OptimizationTip[]>('get_optimization_tips', { gpuId });
          set({ optimizationTips: tips, isLoadingTips: false });
          logger.info('Loaded optimization tips:', tips.length);
        } catch (err) {
          logger.error('Failed to load optimization tips:', err);
          set({ isLoadingTips: false });
        }
      },

      loadNetworkComparison: async (gpuId: string, userScore: number) => {
        set({ isLoadingComparison: true });
        try {
          const comparison = await invoke<NetworkBenchmarkComparison>(
            'get_network_benchmark_comparison',
            { gpuId, userScore }
          );
          set({ networkComparison: comparison, isLoadingComparison: false });
          logger.info('Loaded network comparison:', comparison);
        } catch (err) {
          logger.error('Failed to load network comparison:', err);
          set({ isLoadingComparison: false });
        }
      },

      loadBenchmarkHistory: () => {
        try {
          const stored = localStorage.getItem(BENCHMARK_HISTORY_KEY);
          if (stored) {
            const history = JSON.parse(stored) as DetailedBenchmarkResult[];
            set({ benchmarkHistory: history });
            logger.info('Loaded benchmark history:', history.length);
          }
        } catch (err) {
          logger.error('Failed to load benchmark history:', err);
        }
      },

      clearBenchmarkHistory: () => {
        localStorage.removeItem(BENCHMARK_HISTORY_KEY);
        set({ benchmarkHistory: [] });
      },

      dismissTip: (tipId: string) => {
        const tips = get().optimizationTips.map((tip) =>
          tip.id === tipId ? { ...tip, is_addressed: true } : tip
        );
        set({ optimizationTips: tips });
      },

      resetBenchmark: () => {
        set({
          benchmarkIsRunning: false,
          benchmarkProgress: initialBenchmarkProgress,
          currentBenchmarkResult: null,
          benchmarkError: null,
          networkComparison: null,
        });
      },

      // =======================================================================
      // Alerts Slice State (Buffer Overflow & Availability Mismatch)
      // =======================================================================
      bufferOverflowAlerts: [],
      showBufferOverflowBanner: false,
      totalDropped: 0,
      successfulDropped: 0,

      addBufferOverflowAlert: (payload: BufferOverflowPayload) => {
        const alert: BufferOverflowAlert = {
          ...payload,
          id: `overflow-${payload.timestamp}-${payload.dropped_job_id}`,
          receivedAt: Date.now(),
          dismissed: false,
        };

        set((state) => ({
          bufferOverflowAlerts: [alert, ...state.bufferOverflowAlerts].slice(0, 50),
          showBufferOverflowBanner: true,
          totalDropped: payload.total_dropped_this_session,
          successfulDropped: payload.was_successful
            ? state.successfulDropped + 1
            : state.successfulDropped,
        }));
      },

      dismissBufferOverflowAlert: (id: string) => {
        set((state) => ({
          bufferOverflowAlerts: state.bufferOverflowAlerts.map((a) =>
            a.id === id ? { ...a, dismissed: true } : a
          ),
        }));

        const { bufferOverflowAlerts } = get();
        if (bufferOverflowAlerts.every((a) => a.dismissed)) {
          set({ showBufferOverflowBanner: false });
        }
      },

      dismissAllBufferOverflowAlerts: () => {
        set((state) => ({
          bufferOverflowAlerts: state.bufferOverflowAlerts.map((a) => ({
            ...a,
            dismissed: true,
          })),
          showBufferOverflowBanner: false,
        }));
      },

      clearBufferOverflowAlerts: () => {
        set({
          bufferOverflowAlerts: [],
          showBufferOverflowBanner: false,
          totalDropped: 0,
          successfulDropped: 0,
        });
      },

      // Availability mismatch
      availabilityMismatchAlerts: [],
      showAvailabilityMismatchBanner: false,
      totalMismatchOccurrences: 0,
      lastMismatchOccurrenceAt: null,

      addAvailabilityMismatchAlert: (payload: WorkerAvailabilityMismatchPayload) => {
        const alert: AvailabilityMismatchAlert = {
          ...payload,
          id: `mismatch-${payload.timestamp}-${payload.occurrence_count}`,
          receivedAt: Date.now(),
          dismissed: false,
        };

        set((state) => ({
          availabilityMismatchAlerts: [alert, ...state.availabilityMismatchAlerts].slice(0, 20),
          showAvailabilityMismatchBanner: true,
          totalMismatchOccurrences: payload.occurrence_count,
          lastMismatchOccurrenceAt: Date.now(),
        }));
      },

      dismissAvailabilityMismatchAlert: (id: string) => {
        set((state) => ({
          availabilityMismatchAlerts: state.availabilityMismatchAlerts.map((a) =>
            a.id === id ? { ...a, dismissed: true } : a
          ),
        }));

        const { availabilityMismatchAlerts } = get();
        if (availabilityMismatchAlerts.every((a) => a.dismissed)) {
          set({ showAvailabilityMismatchBanner: false });
        }
      },

      dismissAllAvailabilityMismatchAlerts: () => {
        set((state) => ({
          availabilityMismatchAlerts: state.availabilityMismatchAlerts.map((a) => ({
            ...a,
            dismissed: true,
          })),
          showAvailabilityMismatchBanner: false,
        }));
      },

      clearAvailabilityMismatchAlerts: () => {
        set({
          availabilityMismatchAlerts: [],
          showAvailabilityMismatchBanner: false,
          totalMismatchOccurrences: 0,
          lastMismatchOccurrenceAt: null,
        });
      },
    }),
    {
      name: 'gpu-hive-worker-domain',
      partialize: (state) => ({
        // Worker persistence
        isPaused: state.isPaused,
        isGamingMode: state.isGamingMode,
        gamingModeUntil: state.gamingModeUntil,
        imagesGeneratedToday: state.imagesGeneratedToday,
        activeTimeTodaySeconds: state.activeTimeTodaySeconds,
        dailyStatsConfig: state.dailyStatsConfig,
        dailyStatsHistory: state.dailyStatsHistory,
      }),
    }
  )
);

// ============================================================================
// Computed Selectors
// ============================================================================

// Worker selectors
export function hasActiveJob(state: WorkerDomainState): boolean {
  return isDefined(state.currentJob);
}

export function getJobProgressPercent(state: WorkerDomainState): number {
  const job = state.currentJob;
  if (!isDefined(job) || job.totalSteps === 0) return 0;
  return Math.round((job.step / job.totalSteps) * 100);
}

export function getCurrentJobId(state: WorkerDomainState): string | null {
  return state.currentJob?.jobId ?? null;
}

export function getCurrentJobModelId(state: WorkerDomainState): string | null {
  return state.currentJob?.modelId ?? null;
}

export function isWorkerPaused(state: WorkerDomainState): boolean {
  return state.isPaused || state.status === 'paused';
}

export function isGamingModeActive(state: WorkerDomainState): boolean {
  if (!state.isGamingMode) return false;
  const until = state.gamingModeUntil;
  if (!isDefined(until)) return state.isGamingMode;
  return Date.now() < until;
}

export function getGamingModeRemainingMinutes(state: WorkerDomainState): number {
  if (!state.isGamingMode) return 0;
  const until = state.gamingModeUntil;
  if (!isDefined(until)) return 0;
  const remaining = until - Date.now();
  return Math.max(0, Math.ceil(remaining / 60000));
}

export function getPauseReasonType(state: WorkerDomainState): string | null {
  return state.pauseReason?.type ?? null;
}

export function hasDailyWork(state: WorkerDomainState): boolean {
  return state.imagesGeneratedToday > 0 || state.activeTimeTodaySeconds > 0;
}

export function getActiveTimeFormatted(state: WorkerDomainState): string {
  const totalSeconds = state.activeTimeTodaySeconds;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

// GPU selectors
export function hasSelectedDevice(state: WorkerDomainState): boolean {
  return isDefined(state.selectedDevice);
}

export function getSelectedDeviceId(state: WorkerDomainState): string | null {
  return state.selectedDevice?.id ?? null;
}

export function getSelectedDeviceVram(state: WorkerDomainState): number {
  return state.selectedDevice?.vramTotalMb ?? 0;
}

export function getGpuTemperature(state: WorkerDomainState): number | null {
  return state.stats?.temperatureCelsius ?? null;
}

export function getGpuUtilization(state: WorkerDomainState): number {
  return state.stats?.utilizationPercent ?? 0;
}

export function getVramUtilization(state: WorkerDomainState): number {
  return state.stats?.memoryUtilizationPercent ?? 0;
}

export function hasGpuStats(state: WorkerDomainState): boolean {
  return isDefined(state.stats);
}

export function hasCapabilities(state: WorkerDomainState): boolean {
  return isDefined(state.capabilities);
}

export function getRecommendedModels(state: WorkerDomainState): string[] {
  return state.capabilities?.recommendedModels ?? [];
}

export function canRunModel(
  state: WorkerDomainState,
  modelType: 'sd15' | 'sdxl' | 'flux'
): boolean {
  const capabilities = state.capabilities;
  if (!isDefined(capabilities)) return false;

  switch (modelType) {
    case 'sd15':
      return capabilities.canRunSd15;
    case 'sdxl':
      return capabilities.canRunSdxl;
    case 'flux':
      return capabilities.canRunFlux;
    default:
      return false;
  }
}

export function getEstimatedDailyEarnings(state: WorkerDomainState): number | null {
  return state.capabilities?.estimatedEarningsDaily ?? null;
}

export function needsDetectionRecovery(state: WorkerDomainState): boolean {
  return state.detectionFailed && !isDefined(state.selectedDevice);
}

export function isManuallyConfigured(state: WorkerDomainState): boolean {
  return state.detectionSource === 'manual' || state.detectionSource === 'default';
}

// Constraint selectors
export const selectIsViolated = (state: WorkerDomainState) =>
  state.violationStatus?.isViolated ?? false;
export const selectViolationType = (state: WorkerDomainState) =>
  state.violationStatus?.violationType ?? null;
export const selectEnforcementAction = (state: WorkerDomainState) =>
  state.violationStatus?.enforcementAction ?? 'none';
export const selectGracePeriodRemaining = (state: WorkerDomainState) =>
  state.violationStatus?.gracePeriodRemainingSeconds ?? 0;
export const selectConstraintStatusMessage = (state: WorkerDomainState) =>
  state.violationStatus?.statusMessage ?? 'Operating within constraints';

// Benchmark selectors
export function getBenchmarkPercentile(state: WorkerDomainState): number {
  return state.currentBenchmarkResult?.percentile ?? 0;
}

export function getUnaddressedTipsCount(state: WorkerDomainState): number {
  return state.optimizationTips.filter((tip) => !tip.is_addressed).length;
}

export function getCriticalTips(state: WorkerDomainState): OptimizationTip[] {
  return state.optimizationTips.filter((tip) => tip.severity === 'critical' && !tip.is_addressed);
}

export function getEstimatedImprovement(state: WorkerDomainState): number {
  return state.optimizationTips
    .filter((tip) => !tip.is_addressed && tip.estimated_improvement_percent)
    .reduce((sum, tip) => sum + (tip.estimated_improvement_percent ?? 0), 0);
}

// ============================================================================
// Selector Hooks (Convenience wrappers)
// ============================================================================

export const useIsViolated = () => useWorkerDomainStore(selectIsViolated);
export const useViolationType = () => useWorkerDomainStore(selectViolationType);
export const useEnforcementAction = () => useWorkerDomainStore(selectEnforcementAction);
export const useGracePeriodRemaining = () => useWorkerDomainStore(selectGracePeriodRemaining);
export const useConstraintStatusMessage = () => useWorkerDomainStore(selectConstraintStatusMessage);
