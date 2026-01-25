import { create } from 'zustand';
import type { GpuDevice, GpuStats, GpuCapabilityReport } from '@/types/gpu';
import { isDefined } from '@/lib/type-guards';

export type GpuDetectionSource = 'auto' | 'manual' | 'default';

interface GpuState {
  devices: GpuDevice[];
  selectedDevice: GpuDevice | null;
  stats: GpuStats | null;
  capabilities: GpuCapabilityReport | null;
  isLoading: boolean;
  isMonitoring: boolean;
  error: string | null;
  lastUpdated: number | null;

  // Detection failure tracking
  detectionFailed: boolean;
  detectionSource: GpuDetectionSource | null;
  detectionErrorMessage: string | null;

  // Actions
  setDevices: (devices: GpuDevice[]) => void;
  selectDevice: (device: GpuDevice) => void;
  updateStats: (stats: GpuStats) => void;
  setCapabilities: (capabilities: GpuCapabilityReport) => void;
  setLoading: (loading: boolean) => void;
  setMonitoring: (monitoring: boolean) => void;
  setError: (error: string | null) => void;
  clearError: () => void;

  // Detection failure actions
  setDetectionFailed: (failed: boolean, errorMessage?: string) => void;
  setDetectionSource: (source: GpuDetectionSource) => void;
  clearDetectionFailure: () => void;
}

// ============================================================================
// Type-Safe Selectors
// ============================================================================

/**
 * Check if a GPU device is currently selected.
 */
export function hasSelectedDevice(state: GpuState): boolean {
  return isDefined(state.selectedDevice);
}

/**
 * Get the selected device's ID, or null if none selected.
 */
export function getSelectedDeviceId(state: GpuState): string | null {
  return state.selectedDevice?.id ?? null;
}

/**
 * Get the selected device's VRAM in MB, or 0 if none selected.
 */
export function getSelectedDeviceVram(state: GpuState): number {
  return state.selectedDevice?.vramTotalMb ?? 0;
}

/**
 * Get the current GPU temperature, or null if stats unavailable.
 */
export function getGpuTemperature(state: GpuState): number | null {
  return state.stats?.temperatureCelsius ?? null;
}

/**
 * Get the current GPU utilization percentage, or 0 if stats unavailable.
 */
export function getGpuUtilization(state: GpuState): number {
  return state.stats?.utilizationPercent ?? 0;
}

/**
 * Get the current VRAM usage percentage, or 0 if stats unavailable.
 */
export function getVramUtilization(state: GpuState): number {
  return state.stats?.memoryUtilizationPercent ?? 0;
}

/**
 * Check if GPU stats are available (not null).
 */
export function hasGpuStats(state: GpuState): boolean {
  return isDefined(state.stats);
}

/**
 * Check if GPU capabilities report is available.
 */
export function hasCapabilities(state: GpuState): boolean {
  return isDefined(state.capabilities);
}

/**
 * Get recommended models from capabilities, or empty array if unavailable.
 */
export function getRecommendedModels(state: GpuState): string[] {
  return state.capabilities?.recommendedModels ?? [];
}

/**
 * Check if the GPU can run a specific model type.
 */
export function canRunModel(state: GpuState, modelType: 'sd15' | 'sdxl' | 'flux'): boolean {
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

/**
 * Get estimated daily earnings from capabilities, or null if unavailable.
 */
export function getEstimatedDailyEarnings(state: GpuState): number | null {
  return state.capabilities?.estimatedEarningsDaily ?? null;
}

/**
 * Check if detection failed and user needs to take action.
 */
export function needsDetectionRecovery(state: GpuState): boolean {
  return state.detectionFailed && !isDefined(state.selectedDevice);
}

/**
 * Check if GPU was manually configured (not auto-detected).
 */
export function isManuallyConfigured(state: GpuState): boolean {
  return state.detectionSource === 'manual' || state.detectionSource === 'default';
}

export const useGpuStore = create<GpuState>((set) => ({
  devices: [],
  selectedDevice: null,
  stats: null,
  capabilities: null,
  isLoading: false,
  isMonitoring: false,
  error: null,
  lastUpdated: null,

  // Detection failure tracking
  detectionFailed: false,
  detectionSource: null,
  detectionErrorMessage: null,

  setDevices: (devices) => set({ devices, error: null }),

  selectDevice: (device) => set({ selectedDevice: device, error: null }),

  updateStats: (stats) => set({ stats, lastUpdated: Date.now() }),

  setCapabilities: (capabilities) => set({ capabilities }),

  setLoading: (isLoading) => set({ isLoading }),

  setMonitoring: (isMonitoring) => set({ isMonitoring }),

  setError: (error) => set({ error, isLoading: false }),

  clearError: () => set({ error: null }),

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
}));
