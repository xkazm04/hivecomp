import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/cn';
import { useOnboardingStore, type OnboardingStep } from '@/stores';
import {
  GpuIcon,
  EngineIcon,
  ModelIcon,
  WelcomeIcon,
  OnboardingCheckIcon as CheckIcon,
} from '@/components/ui/icons';

// Step configuration with icons, descriptions, and estimated times
interface StepConfig {
  key: OnboardingStep;
  label: string;
  description: string;
  estimatedMinutes: number;
  icon: React.ReactNode;
}

const STEPS: StepConfig[] = [
  {
    key: 'welcome',
    label: 'Welcome',
    description: 'Get started with Comqute',
    estimatedMinutes: 0.5,
    icon: <WelcomeIcon />,
  },
  {
    key: 'gpu-detection',
    label: 'GPU Detection',
    description: 'Scan for compatible graphics cards',
    estimatedMinutes: 0.5,
    icon: <GpuIcon />,
  },
  {
    key: 'engine-setup',
    label: 'Engine Setup',
    description: 'Download inference engine (~300MB)',
    estimatedMinutes: 2,
    icon: <EngineIcon />,
  },
  {
    key: 'model-selection',
    label: 'Model Selection',
    description: 'Choose AI models to run',
    estimatedMinutes: 3,
    icon: <ModelIcon />,
  },
  {
    key: 'complete',
    label: 'Complete',
    description: 'Ready to start earning',
    estimatedMinutes: 0,
    icon: <CheckIcon />,
  },
];

interface OnboardingProgressProps {
  currentStep: OnboardingStep;
  onStepClick?: (step: OnboardingStep) => void;
}

// Step indicator dot with hover preview
function StepIndicator({
  step,
  index,
  currentIndex,
  isComplete,
  isCurrent,
  isClickable,
  onStepClick,
}: {
  step: StepConfig;
  index: number;
  currentIndex: number;
  isComplete: boolean;
  isCurrent: boolean;
  isClickable: boolean;
  onStepClick?: (step: OnboardingStep) => void;
}) {
  const [isHovered, setIsHovered] = useState(false);

  const handleClick = useCallback(() => {
    if (isClickable && onStepClick) {
      onStepClick(step.key);
    }
  }, [isClickable, onStepClick, step.key]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if ((e.key === 'Enter' || e.key === ' ') && isClickable && onStepClick) {
        e.preventDefault();
        onStepClick(step.key);
      }
    },
    [isClickable, onStepClick, step.key]
  );

  return (
    <div className="relative flex items-center">
      {/* The step dot/indicator */}
      <motion.button
        type="button"
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onFocus={() => setIsHovered(true)}
        onBlur={() => setIsHovered(false)}
        disabled={!isClickable}
        className={cn(
          'relative flex items-center justify-center transition-all duration-300',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-comqute-fuchsia focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-background',
          'rounded-full',
          isClickable && 'cursor-pointer hover:scale-110',
          !isClickable && !isCurrent && 'cursor-default'
        )}
        aria-label={`${step.label}${isComplete ? ' (completed)' : isCurrent ? ' (current)' : ''}`}
        aria-current={isCurrent ? 'step' : undefined}
        data-testid={`onboarding-progress-step-${step.key}`}
      >
        {/* Background circle */}
        <div
          className={cn(
            'w-8 h-8 rounded-full flex items-center justify-center transition-all duration-300',
            isComplete && 'bg-comqute-fuchsia/20 border-2 border-comqute-fuchsia',
            isCurrent && 'bg-comqute-fuchsia scale-110 shadow-lg shadow-comqute-fuchsia/30',
            !isComplete && !isCurrent && 'bg-comqute-surface border border-comqute-border'
          )}
        >
          {/* Icon or checkmark */}
          <span
            className={cn(
              'transition-colors duration-300',
              isComplete && 'text-comqute-fuchsia',
              isCurrent && 'text-white',
              !isComplete && !isCurrent && 'text-comqute-muted'
            )}
          >
            {isComplete ? (
              <CheckIcon className="w-4 h-4" />
            ) : (
              <span className="scale-75">{step.icon}</span>
            )}
          </span>
        </div>
      </motion.button>

      {/* Hover preview tooltip */}
      <AnimatePresence>
        {isHovered && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ duration: 0.15, ease: [0.4, 0, 0.2, 1] }}
            className={cn(
              'absolute z-50 top-full left-1/2 -translate-x-1/2 mt-3',
              'w-48 p-3 rounded-lg',
              'bg-comqute-surface/95 backdrop-blur-md border border-comqute-border shadow-xl'
            )}
            role="tooltip"
            data-testid={`onboarding-progress-tooltip-${step.key}`}
          >
            {/* Tooltip arrow */}
            <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rotate-45 bg-comqute-surface/95 border-l border-t border-comqute-border" />

            {/* Preview thumbnail/icon */}
            <div
              className={cn(
                'flex items-center justify-center w-10 h-10 mx-auto mb-2 rounded-lg',
                isComplete && 'bg-comqute-fuchsia/20',
                isCurrent && 'bg-comqute-fuchsia/30',
                !isComplete && !isCurrent && 'bg-comqute-border/50'
              )}
            >
              <span
                className={cn(
                  isComplete && 'text-comqute-fuchsia',
                  isCurrent && 'text-comqute-fuchsia',
                  !isComplete && !isCurrent && 'text-comqute-muted'
                )}
              >
                {step.icon}
              </span>
            </div>

            {/* Step label */}
            <p className="text-sm font-medium text-white text-center mb-1">{step.label}</p>

            {/* Step description */}
            <p className="text-xs text-comqute-muted text-center mb-2">{step.description}</p>

            {/* Status/time info */}
            <div className="text-center">
              {isComplete ? (
                <span className="text-xs text-status-earning font-medium">Completed</span>
              ) : isCurrent ? (
                <span className="text-xs text-comqute-fuchsia font-medium">In Progress</span>
              ) : (
                <span className="text-xs text-comqute-muted">
                  ~{step.estimatedMinutes < 1 ? '30 sec' : `${step.estimatedMinutes} min`}
                </span>
              )}
            </div>

            {/* Click to review hint for completed steps */}
            {isComplete && (
              <p className="text-[10px] text-comqute-cyan text-center mt-2 opacity-80">
                Click to review
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Connector line to next step */}
      {index < STEPS.length - 1 && (
        <div
          className={cn(
            'w-12 h-0.5 mx-1.5 transition-all duration-300 rounded-full',
            index < currentIndex ? 'bg-comqute-fuchsia' : 'bg-comqute-border'
          )}
        />
      )}
    </div>
  );
}

export function OnboardingProgress({ currentStep, onStepClick }: OnboardingProgressProps) {
  const setStep = useOnboardingStore((s) => s.setStep);
  const currentIndex = STEPS.findIndex((s) => s.key === currentStep);

  // Calculate remaining time from current step
  const remainingTime = STEPS.slice(currentIndex).reduce(
    (acc, step) => acc + step.estimatedMinutes,
    0
  );

  // Handle step navigation for completed steps
  const handleStepClick = useCallback(
    (step: OnboardingStep) => {
      const stepIndex = STEPS.findIndex((s) => s.key === step);
      // Only allow clicking on completed steps
      if (stepIndex < currentIndex) {
        if (onStepClick) {
          onStepClick(step);
        } else {
          // Default behavior: navigate to the step
          setStep(step);
        }
      }
    },
    [currentIndex, onStepClick, setStep]
  );

  return (
    <div className="mb-8" data-testid="onboarding-progress">
      {/* Progress bar header with time estimate */}
      <div className="flex items-center justify-between mb-3 px-2">
        <span className="text-xs text-comqute-muted">
          Step {currentIndex + 1} of {STEPS.length}
        </span>
        {remainingTime > 0 && (
          <span
            className="text-xs text-comqute-muted flex items-center gap-1"
            data-testid="onboarding-time-remaining"
          >
            <svg viewBox="0 0 16 16" className="w-3 h-3" fill="currentColor">
              <path d="M8 3.5a.5.5 0 0 0-1 0V9a.5.5 0 0 0 .252.434l3.5 2a.5.5 0 0 0 .496-.868L8 8.71V3.5z" />
              <path d="M8 16A8 8 0 1 0 8 0a8 8 0 0 0 0 16zm7-8A7 7 0 1 1 1 8a7 7 0 0 1 14 0z" />
            </svg>
            ~{remainingTime < 1 ? '30 sec' : `${Math.ceil(remainingTime)} min`} remaining
          </span>
        )}
      </div>

      {/* Step indicators */}
      <div className="flex items-center justify-center">
        {STEPS.map((step, index) => {
          const isComplete = index < currentIndex;
          const isCurrent = index === currentIndex;
          const isClickable = isComplete; // Only completed steps are clickable

          return (
            <StepIndicator
              key={step.key}
              step={step}
              index={index}
              currentIndex={currentIndex}
              isComplete={isComplete}
              isCurrent={isCurrent}
              isClickable={isClickable}
              onStepClick={handleStepClick}
            />
          );
        })}
      </div>

      {/* Current step label */}
      <div className="text-center mt-3">
        <p className="text-sm font-medium text-comqute-fuchsia">{STEPS[currentIndex]?.label}</p>
      </div>
    </div>
  );
}
