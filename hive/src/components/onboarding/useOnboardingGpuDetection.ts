import { useCallback } from 'react';
import { useOnboardingStore, useGpuStore, type GpuDetectionSource } from '@/stores';
import {
  getCompatibleModels,
  estimateEarnings,
  type ModelWithCompatibility,
} from '@/lib/gpu-compatibility';
import type { GpuDevice } from '@/types/gpu';

/**
 * Facade hook that coordinates GPU detection state between
 * useOnboardingStore and useGpuStore during the onboarding flow.
 *
 * This eliminates the dual state management in StepGpuDetection
 * by providing a single interface that handles syncing both stores.
 */
export function useOnboardingGpuDetection() {
  // Onboarding store selectors
  const nextStep = useOnboardingStore((s) => s.nextStep);
  const setDetectedGpu = useOnboardingStore((s) => s.setDetectedGpu);
  const setEstimatedEarnings = useOnboardingStore((s) => s.setEstimatedEarnings);

  // GPU store selectors
  const selectedDevice = useGpuStore((s) => s.selectedDevice);
  const error = useGpuStore((s) => s.error);
  const detectionErrorMessage = useGpuStore((s) => s.detectionErrorMessage);
  const detectionSource = useGpuStore((s) => s.detectionSource);

  // GPU store actions
  const setDevices = useGpuStore((s) => s.setDevices);
  const selectDevice = useGpuStore((s) => s.selectDevice);
  const setLoading = useGpuStore((s) => s.setLoading);
  const setDetectionFailed = useGpuStore((s) => s.setDetectionFailed);
  const setDetectionSource = useGpuStore((s) => s.setDetectionSource);
  const clearDetectionFailure = useGpuStore((s) => s.clearDetectionFailure);

  /**
   * Process a detected GPU device and sync state to both stores.
   * Returns compatibility models and earnings estimates for UI display.
   */
  const processGpuDevice = useCallback(
    (
      gpu: GpuDevice,
      source: GpuDetectionSource
    ): {
      compatibleModels: ModelWithCompatibility[];
      earnings: { min: number; max: number };
    } => {
      // Update GPU store
      setDevices([gpu]);
      selectDevice(gpu);
      setDetectionSource(source);
      clearDetectionFailure();

      // Update onboarding store
      setDetectedGpu(gpu);

      // Calculate model compatibility
      const compatibleModels = getCompatibleModels(gpu.vramTotalMb);

      // Calculate estimated earnings
      const earnings = estimateEarnings(gpu.vramTotalMb);
      setEstimatedEarnings(earnings);

      return { compatibleModels, earnings };
    },
    [
      setDevices,
      selectDevice,
      setDetectionSource,
      clearDetectionFailure,
      setDetectedGpu,
      setEstimatedEarnings,
    ]
  );

  /**
   * Mark detection as failed with optional error message.
   */
  const markDetectionFailed = useCallback(
    (errorMessage?: string) => {
      setDetectionFailed(true, errorMessage);
    },
    [setDetectionFailed]
  );

  /**
   * Set loading state during detection.
   */
  const setDetectionLoading = useCallback(
    (loading: boolean) => {
      setLoading(loading);
    },
    [setLoading]
  );

  return {
    // State from GPU store
    selectedDevice,
    error,
    detectionErrorMessage,
    detectionSource,

    // Navigation from onboarding store
    nextStep,

    // Unified actions
    processGpuDevice,
    markDetectionFailed,
    setDetectionLoading,
  };
}
