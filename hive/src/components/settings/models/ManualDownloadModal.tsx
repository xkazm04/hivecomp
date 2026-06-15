import { useState, useEffect, useCallback, useRef } from 'react';
import { Button } from '@/components/ui/Button';
import type { ModelWithCompatibility } from '@/lib/gpu-compatibility';
import { cn } from '@/lib/cn';

interface ManualDownloadModalProps {
  model: ModelWithCompatibility;
  modelsDirectory: string;
  isOpen: boolean;
  isChecking?: boolean;
  onClose: () => void;
  onCheckInstalled: () => void;
}

type Step = 1 | 2 | 3 | 4;

export function ManualDownloadModal({
  model,
  modelsDirectory,
  isOpen,
  isChecking = false,
  onClose,
  onCheckInstalled,
}: ManualDownloadModalProps) {
  const [currentStep, setCurrentStep] = useState<Step>(1);
  const [hasOpenedHF, setHasOpenedHF] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  // Handle escape key
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    },
    [onClose]
  );

  // Focus management and escape handling
  useEffect(() => {
    if (isOpen) {
      // Remember what was focused so we can restore on close
      previouslyFocusedRef.current = document.activeElement as HTMLElement | null;
      document.addEventListener('keydown', handleKeyDown);
      // Focus the close button when the dialog opens
      closeButtonRef.current?.focus();
      // Prevent body scroll
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
      // Restore focus to the element that was focused before opening
      previouslyFocusedRef.current?.focus();
    };
  }, [isOpen, handleKeyDown]);

  if (!isOpen) return null;

  const handleOpenHuggingFace = () => {
    window.open(model.downloadUrl, '_blank', 'noopener,noreferrer');
    setHasOpenedHF(true);
    setCurrentStep(2);
  };

  const handleCopyPath = async () => {
    try {
      await navigator.clipboard.writeText(modelsDirectory);
    } catch {
      // Fallback - select text if clipboard fails
    }
  };

  const handleCopyFilename = async () => {
    try {
      await navigator.clipboard.writeText(model.filename);
    } catch {
      // Fallback
    }
  };

  const handleCheckInstalled = () => {
    onCheckInstalled();
    setCurrentStep(4);
  };

  const steps = [
    { num: 1, label: 'Open Source' },
    { num: 2, label: 'Download' },
    { num: 3, label: 'Move File' },
    { num: 4, label: 'Verify' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      data-testid="manual-download-modal"
    >
      <div
        className="relative w-full max-w-md mx-4 bg-comqute-card border border-comqute-border rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="manual-download-modal-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-comqute-border">
          <div>
            <h2 id="manual-download-modal-title" className="text-lg font-semibold text-white">Manual Download Required</h2>
            <p className="text-sm text-comqute-muted mt-0.5">{model.name}</p>
          </div>
          <button
            ref={closeButtonRef}
            onClick={onClose}
            className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-comqute-surface transition-colors"
            aria-label="Close"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Progress Steps */}
        <div className="px-5 py-3 border-b border-comqute-border/50 bg-comqute-surface/30">
          <div className="flex items-center justify-between">
            {steps.map((step, idx) => (
              <div key={step.num} className="flex items-center">
                <div className="flex flex-col items-center">
                  <div
                    className={cn(
                      'w-7 h-7 rounded-full flex items-center justify-center text-xs font-medium transition-colors',
                      currentStep >= step.num
                        ? 'bg-comqute-cyan text-black'
                        : 'bg-comqute-surface text-gray-500 border border-comqute-border'
                    )}
                  >
                    {currentStep > step.num ? (
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      step.num
                    )}
                  </div>
                  <span className={cn(
                    'text-[10px] mt-1',
                    currentStep >= step.num ? 'text-comqute-cyan' : 'text-gray-500'
                  )}>
                    {step.label}
                  </span>
                </div>
                {idx < steps.length - 1 && (
                  <div
                    className={cn(
                      'w-8 h-0.5 mx-1 mt-[-12px]',
                      currentStep > step.num ? 'bg-comqute-cyan' : 'bg-comqute-border'
                    )}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Content */}
        <div className="px-5 py-4 space-y-4">
          {/* Why manual download */}
          <div className="flex items-start gap-3 p-3 rounded-lg bg-comqute-fuchsia/10 border border-comqute-fuchsia/30">
            <svg
              className="w-5 h-5 text-comqute-fuchsia mt-0.5 flex-shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
            <p className="text-sm text-comqute-muted">
              This is a <span className="text-comqute-fuchsia font-medium">gated model</span> that requires
              accepting a license on Hugging Face before downloading.
            </p>
          </div>

          {/* Step 1: Open Hugging Face */}
          <div className={cn('space-y-2', currentStep !== 1 && 'opacity-50')}>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-white">Step 1: Open Hugging Face</span>
              {hasOpenedHF && <span className="text-xs text-green-400">Opened</span>}
            </div>
            <Button
              size="sm"
              onClick={handleOpenHuggingFace}
              className="w-full"
              data-testid={`modal-open-hf-${model.id}-btn`}
            >
              <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3" />
              </svg>
              Open Hugging Face
            </Button>
            <p className="text-xs text-gray-500">Sign in and accept the license agreement</p>
          </div>

          {/* Step 2 & 3: Download and Move */}
          <div className={cn('space-y-3', currentStep < 2 && 'opacity-50')}>
            <div className="text-sm font-medium text-white">Step 2-3: Download & Move File</div>

            {/* Filename to download */}
            <div className="space-y-1">
              <span className="text-xs text-gray-400">Download this file:</span>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2 bg-comqute-surface rounded-lg text-sm text-comqute-cyan font-mono truncate">
                  {model.filename}
                </code>
                <button
                  onClick={handleCopyFilename}
                  className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-comqute-surface transition-colors"
                  title="Copy filename"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Destination folder */}
            <div className="space-y-1">
              <span className="text-xs text-gray-400">Move to this folder:</span>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2 bg-comqute-surface rounded-lg text-xs text-comqute-muted font-mono truncate">
                  {modelsDirectory}
                </code>
                <button
                  onClick={handleCopyPath}
                  className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-comqute-surface transition-colors"
                  title="Copy path"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                  </svg>
                </button>
              </div>
            </div>

            <button
              onClick={() => setCurrentStep(3)}
              className="text-xs text-comqute-cyan hover:underline"
            >
              I've downloaded and moved the file →
            </button>
          </div>

          {/* Step 4: Verify */}
          <div className={cn('space-y-2', currentStep < 3 && 'opacity-50')}>
            <div className="text-sm font-medium text-white">Step 4: Verify Installation</div>
            <Button
              size="sm"
              variant="secondary"
              onClick={handleCheckInstalled}
              disabled={isChecking || currentStep < 3}
              className="w-full"
              data-testid={`modal-check-${model.id}-btn`}
            >
              {isChecking ? (
                <>
                  <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin mr-2" />
                  Checking...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                  Check if Installed
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-comqute-border bg-comqute-surface/20 rounded-b-xl">
          <p className="text-xs text-gray-500 text-center">
            Need help? Follow the steps above to complete the manual download.
          </p>
        </div>
      </div>
    </div>
  );
}
