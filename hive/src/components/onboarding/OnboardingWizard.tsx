import { useEffect, useRef } from 'react';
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

  // Auto-skip engine-setup step if engine is already installed
  useEffect(() => {
    // Only run when we're on the engine-setup step
    if (currentStep !== 'engine-setup') {
      hasAutoSkippedRef.current = false;
      return;
    }

    // Prevent double-skipping
    if (hasAutoSkippedRef.current) {
      return;
    }

    const checkAndSkipIfInstalled = async () => {
      try {
        // First check the persisted store state
        if (engineInstalled) {
          hasAutoSkippedRef.current = true;
          nextStep();
          return;
        }

        // If not in store, verify with Tauri backend
        const status = await invoke<EngineStatus>('check_engine_installed');
        if (status.installed) {
          // Update store and skip
          setEngineInstalled(true);
          hasAutoSkippedRef.current = true;
          nextStep();
        }
      } catch {
        // On error, don't skip - let user handle engine setup manually
      }
    };

    checkAndSkipIfInstalled();
  }, [currentStep, engineInstalled, setEngineInstalled, nextStep]);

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
