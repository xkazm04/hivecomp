import { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { useOnboardingStore } from '@/stores';
import { invoke } from '@/lib/tauri';
import { OnboardingProgress } from './OnboardingProgress';
import { StepWelcome } from './StepWelcome';
import { StepGpuDetection } from './StepGpuDetection';
import { StepEngineSetup } from './StepEngineSetup';
import { StepModelSelection } from './StepModelSelection';
import { StepComplete } from './StepComplete';

interface EngineStatus {
  installed: boolean;
  version: string | null;
  backend: string | null;
  binary_path: string | null;
  bin_dir: string;
}

export function OnboardingWizard() {
  const currentStep = useOnboardingStore((s) => s.currentStep);
  const engineInstalled = useOnboardingStore((s) => s.engineInstalled);
  const setEngineInstalled = useOnboardingStore((s) => s.setEngineInstalled);
  const nextStep = useOnboardingStore((s) => s.nextStep);
  const hasAutoSkippedRef = useRef(false);
  const [hasReconciled, setHasReconciled] = useState(false);

  // Reconcile persisted engineInstalled flag with disk reality on mount.
  // Why: the flag can drift from reality if sd.exe is deleted out-of-band
  // (AV removal, manual cleanup, profile swap). Without this, auto-skip
  // below would bypass engine-setup forever and the worker would fail on
  // first inference with a cryptic missing-binary error.
  useEffect(() => {
    let cancelled = false;
    const reconcile = async () => {
      try {
        const status = await invoke<EngineStatus>('check_engine_installed');
        if (!cancelled) {
          setEngineInstalled(status.installed);
        }
      } catch {
        // If reconciliation fails (e.g. non-Tauri context), leave the
        // persisted flag as-is; user can still navigate manually.
      } finally {
        if (!cancelled) {
          setHasReconciled(true);
        }
      }
    };
    reconcile();
    return () => {
      cancelled = true;
    };
  }, [setEngineInstalled]);

  // Auto-skip engine-setup step if engine is already installed
  useEffect(() => {
    // Wait for disk reconciliation before trusting the flag
    if (!hasReconciled) {
      return;
    }

    // Only run when we're on the engine-setup step
    if (currentStep !== 'engine-setup') {
      hasAutoSkippedRef.current = false;
      return;
    }

    // Prevent double-skipping
    if (hasAutoSkippedRef.current) {
      return;
    }

    if (engineInstalled) {
      hasAutoSkippedRef.current = true;
      nextStep();
    }
  }, [currentStep, engineInstalled, nextStep, hasReconciled]);

  const renderStep = () => {
    switch (currentStep) {
      case 'welcome':
        return <StepWelcome />;
      case 'gpu-detection':
        return <StepGpuDetection />;
      case 'engine-setup':
        return <StepEngineSetup />;
      case 'model-selection':
        return <StepModelSelection />;
      case 'complete':
        return <StepComplete />;
      default:
        return <StepWelcome />;
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto px-6 py-8" data-testid="onboarding-wizard">
      {/* Progress indicator */}
      <OnboardingProgress currentStep={currentStep} />

      {/* Step content with animations */}
      <AnimatePresence mode="wait">
        <div key={currentStep} data-testid={`onboarding-step-${currentStep}`}>
          {renderStep()}
        </div>
      </AnimatePresence>
    </div>
  );
}
