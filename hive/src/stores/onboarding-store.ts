import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { GpuDevice } from '@/types/gpu';
import { isDefined } from '@/lib/type-guards';

// Onboarding flow: welcome → gpu → engine setup → models → complete
export type OnboardingStep =
  | 'welcome'
  | 'gpu-detection'
  | 'engine-setup' // NEW: Download and install sd.cpp binary
  | 'model-selection'
  | 'complete';

const STEP_ORDER: OnboardingStep[] = [
  'welcome',
  'gpu-detection',
  'engine-setup', // NEW step
  'model-selection',
  'complete',
];

interface OnboardingState {
  isComplete: boolean;
  currentStep: OnboardingStep;
  detectedGpu: GpuDevice | null;
  estimatedDailyEarnings: { min: number; max: number } | null;
  downloadedModelIds: string[]; // Successfully downloaded models
  engineInstalled: boolean; // sd.cpp binary installed

  // Actions
  setStep: (step: OnboardingStep) => void;
  nextStep: () => void;
  prevStep: () => void;
  setDetectedGpu: (gpu: GpuDevice) => void;
  setEstimatedEarnings: (earnings: { min: number; max: number }) => void;
  addDownloadedModel: (modelId: string) => void;
  removeDownloadedModel: (modelId: string) => void;
  setEngineInstalled: (installed: boolean) => void;
  completeOnboarding: () => void;
  resetOnboarding: () => void;
}

// ============================================================================
// Type-Safe Selectors
// ============================================================================

/**
 * Check if a GPU has been detected during onboarding.
 */
export function hasDetectedGpu(state: OnboardingState): boolean {
  return isDefined(state.detectedGpu);
}

/**
 * Get the detected GPU's name, or null if none detected.
 */
export function getDetectedGpuName(state: OnboardingState): string | null {
  return state.detectedGpu?.name ?? null;
}

/**
 * Get the detected GPU's VRAM in MB, or 0 if none detected.
 */
export function getDetectedGpuVram(state: OnboardingState): number {
  return state.detectedGpu?.vramTotalMb ?? 0;
}

/**
 * Check if earnings estimates are available.
 */
export function hasEarningsEstimate(state: OnboardingState): boolean {
  return isDefined(state.estimatedDailyEarnings);
}

/**
 * Get the minimum estimated daily earnings, or 0 if unavailable.
 */
export function getMinEstimatedEarnings(state: OnboardingState): number {
  return state.estimatedDailyEarnings?.min ?? 0;
}

/**
 * Get the maximum estimated daily earnings, or 0 if unavailable.
 */
export function getMaxEstimatedEarnings(state: OnboardingState): number {
  return state.estimatedDailyEarnings?.max ?? 0;
}

/**
 * Get the current step index (0-based).
 */
export function getCurrentStepIndex(state: OnboardingState): number {
  return STEP_ORDER.indexOf(state.currentStep);
}

/**
 * Get the total number of onboarding steps.
 */
export function getTotalSteps(): number {
  return STEP_ORDER.length;
}

/**
 * Check if onboarding is on the first step.
 */
export function isFirstStep(state: OnboardingState): boolean {
  return state.currentStep === STEP_ORDER[0];
}

/**
 * Check if onboarding is on the last step (complete).
 */
export function isLastStep(state: OnboardingState): boolean {
  return state.currentStep === STEP_ORDER[STEP_ORDER.length - 1];
}

/**
 * Check if a specific model has been downloaded.
 */
export function isModelDownloaded(state: OnboardingState, modelId: string): boolean {
  return state.downloadedModelIds.includes(modelId);
}

/**
 * Get the count of downloaded models.
 */
export function getDownloadedModelCount(state: OnboardingState): number {
  return state.downloadedModelIds.length;
}

/**
 * Check if the system is ready for onboarding completion.
 * Requires GPU detected, engine installed, and at least one model downloaded.
 */
export function isReadyForCompletion(state: OnboardingState): boolean {
  return (
    isDefined(state.detectedGpu) && state.engineInstalled && state.downloadedModelIds.length > 0
  );
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set, get) => ({
      isComplete: false,
      currentStep: 'welcome',
      detectedGpu: null,
      estimatedDailyEarnings: null,
      downloadedModelIds: [],
      engineInstalled: false,

      setStep: (step) => set({ currentStep: step }),

      nextStep: () => {
        const current = get().currentStep;
        const idx = STEP_ORDER.indexOf(current);
        if (idx < STEP_ORDER.length - 1) {
          set({ currentStep: STEP_ORDER[idx + 1] });
        }
      },

      prevStep: () => {
        const current = get().currentStep;
        const idx = STEP_ORDER.indexOf(current);
        if (idx > 0) {
          set({ currentStep: STEP_ORDER[idx - 1] });
        }
      },

      setDetectedGpu: (gpu) => set({ detectedGpu: gpu }),

      setEstimatedEarnings: (earnings) => set({ estimatedDailyEarnings: earnings }),

      addDownloadedModel: (modelId) =>
        set((state) => ({
          downloadedModelIds: state.downloadedModelIds.includes(modelId)
            ? state.downloadedModelIds
            : [...state.downloadedModelIds, modelId],
        })),

      removeDownloadedModel: (modelId) =>
        set((state) => ({
          downloadedModelIds: state.downloadedModelIds.filter((id) => id !== modelId),
        })),

      setEngineInstalled: (installed) => set({ engineInstalled: installed }),

      completeOnboarding: () =>
        set({
          isComplete: true,
          currentStep: 'complete',
        }),

      resetOnboarding: () =>
        set({
          isComplete: false,
          currentStep: 'welcome',
          detectedGpu: null,
          estimatedDailyEarnings: null,
          downloadedModelIds: [],
          engineInstalled: false,
        }),
    }),
    {
      name: 'comqute-onboarding',
      partialize: (state) => ({
        isComplete: state.isComplete,
        detectedGpu: state.detectedGpu,
        downloadedModelIds: state.downloadedModelIds,
        engineInstalled: state.engineInstalled,
      }),
    }
  )
);
