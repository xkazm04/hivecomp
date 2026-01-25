import { useState, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { GpuVendor } from '@/types/gpu';

// Troubleshooting step types
type TroubleshootingStep =
  | 'checklist'
  | 'driver-update'
  | 'restart-check'
  | 'permissions'
  | 'manual-entry'
  | 'support';

interface ChecklistItem {
  id: string;
  label: string;
  description: string;
  checked: boolean;
}

interface ManualGpuSpecs {
  name: string;
  vendor: GpuVendor;
  vramGb: number;
}

export interface GpuTroubleshootingWizardProps {
  errorMessage?: string;
  onRetry: () => void;
  onManualEntry: (specs: ManualGpuSpecs) => void;
  onContinueWithDefaults: () => void;
  isRetrying?: boolean;
}

const COMMON_GPUS = [
  { name: 'NVIDIA GeForce RTX 4090', vendor: 'nvidia' as GpuVendor, vramGb: 24 },
  { name: 'NVIDIA GeForce RTX 4080', vendor: 'nvidia' as GpuVendor, vramGb: 16 },
  { name: 'NVIDIA GeForce RTX 4070 Ti', vendor: 'nvidia' as GpuVendor, vramGb: 12 },
  { name: 'NVIDIA GeForce RTX 4070', vendor: 'nvidia' as GpuVendor, vramGb: 12 },
  { name: 'NVIDIA GeForce RTX 4060 Ti', vendor: 'nvidia' as GpuVendor, vramGb: 8 },
  { name: 'NVIDIA GeForce RTX 4060', vendor: 'nvidia' as GpuVendor, vramGb: 8 },
  { name: 'NVIDIA GeForce RTX 3090', vendor: 'nvidia' as GpuVendor, vramGb: 24 },
  { name: 'NVIDIA GeForce RTX 3080', vendor: 'nvidia' as GpuVendor, vramGb: 10 },
  { name: 'NVIDIA GeForce RTX 3070', vendor: 'nvidia' as GpuVendor, vramGb: 8 },
  { name: 'NVIDIA GeForce RTX 3060', vendor: 'nvidia' as GpuVendor, vramGb: 12 },
  { name: 'AMD Radeon RX 7900 XTX', vendor: 'amd' as GpuVendor, vramGb: 24 },
  { name: 'AMD Radeon RX 7900 XT', vendor: 'amd' as GpuVendor, vramGb: 20 },
  { name: 'AMD Radeon RX 7800 XT', vendor: 'amd' as GpuVendor, vramGb: 16 },
  { name: 'AMD Radeon RX 7700 XT', vendor: 'amd' as GpuVendor, vramGb: 12 },
  { name: 'AMD Radeon RX 7600', vendor: 'amd' as GpuVendor, vramGb: 8 },
];

const VRAM_OPTIONS = [4, 6, 8, 10, 12, 16, 20, 24, 32, 48];

const DRIVER_LINKS = {
  nvidia: {
    name: 'NVIDIA',
    url: 'https://www.nvidia.com/Download/index.aspx',
    icon: 'N',
  },
  amd: {
    name: 'AMD',
    url: 'https://www.amd.com/en/support',
    icon: 'A',
  },
  intel: {
    name: 'Intel',
    url: 'https://www.intel.com/content/www/us/en/download-center/home.html',
    icon: 'I',
  },
};

const DISCORD_LINK = 'https://discord.gg/hivecomp';

export function GpuTroubleshootingWizard({
  errorMessage,
  onRetry,
  onManualEntry,
  onContinueWithDefaults,
  isRetrying = false,
}: GpuTroubleshootingWizardProps) {
  const [currentStep, setCurrentStep] = useState<TroubleshootingStep>('checklist');
  const [checklist, setChecklist] = useState<ChecklistItem[]>([
    {
      id: 'driver',
      label: 'GPU drivers are up to date',
      description: 'Outdated drivers are the #1 cause of detection failures',
      checked: false,
    },
    {
      id: 'restart',
      label: 'Computer has been restarted recently',
      description: 'A fresh restart often resolves driver issues',
      checked: false,
    },
    {
      id: 'admin',
      label: 'Running with administrator permissions',
      description: 'Some hardware detection requires elevated access',
      checked: false,
    },
    {
      id: 'dedicated',
      label: 'Using a dedicated GPU (not integrated)',
      description: 'Integrated graphics may not be compatible',
      checked: false,
    },
  ]);
  const [copiedSystemInfo, setCopiedSystemInfo] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');
  const [customVendor, setCustomVendor] = useState<GpuVendor>('nvidia');
  const [customVramGb, setCustomVramGb] = useState(8);

  // Calculate progress based on checklist completion
  const checklistProgress = useMemo(() => {
    const completed = checklist.filter((item) => item.checked).length;
    return (completed / checklist.length) * 100;
  }, [checklist]);

  const toggleChecklistItem = useCallback((id: string) => {
    setChecklist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item))
    );
  }, []);

  const generateSystemInfo = useCallback(() => {
    const info = [
      `HiveComp GPU Detection Report`,
      `Generated: ${new Date().toISOString()}`,
      ``,
      `Error: ${errorMessage || 'Unknown error'}`,
      ``,
      `Browser: ${navigator.userAgent}`,
      `Platform: ${navigator.platform}`,
      `Cores: ${navigator.hardwareConcurrency}`,
      `Language: ${navigator.language}`,
      ``,
      `Checklist Status:`,
      ...checklist.map((item) => `  - ${item.label}: ${item.checked ? 'Yes' : 'No'}`),
    ].join('\n');
    return info;
  }, [errorMessage, checklist]);

  const copySystemInfo = useCallback(async () => {
    const info = generateSystemInfo();
    try {
      await navigator.clipboard.writeText(info);
      setCopiedSystemInfo(true);
      setTimeout(() => setCopiedSystemInfo(false), 2000);
    } catch {
      // Fallback for older browsers
      const textarea = document.createElement('textarea');
      textarea.value = info;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedSystemInfo(true);
      setTimeout(() => setCopiedSystemInfo(false), 2000);
    }
  }, [generateSystemInfo]);

  const handlePresetSelect = (preset: (typeof COMMON_GPUS)[0]) => {
    setSelectedPreset(preset.name);
    onManualEntry({
      name: preset.name,
      vendor: preset.vendor,
      vramGb: preset.vramGb,
    });
  };

  const handleCustomSubmit = () => {
    if (customName.trim()) {
      onManualEntry({
        name: customName.trim(),
        vendor: customVendor,
        vramGb: customVramGb,
      });
    }
  };

  const openExternalLink = useCallback((url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  }, []);

  // Step navigation
  const stepOrder: TroubleshootingStep[] = [
    'checklist',
    'driver-update',
    'restart-check',
    'permissions',
    'manual-entry',
    'support',
  ];

  const currentStepIndex = stepOrder.indexOf(currentStep);

  const goToNextStep = useCallback(() => {
    const nextIndex = currentStepIndex + 1;
    if (nextIndex < stepOrder.length) {
      setCurrentStep(stepOrder[nextIndex]);
    }
  }, [currentStepIndex, stepOrder]);

  const goToPrevStep = useCallback(() => {
    const prevIndex = currentStepIndex - 1;
    if (prevIndex >= 0) {
      setCurrentStep(stepOrder[prevIndex]);
    }
  }, [currentStepIndex, stepOrder]);

  const goToStep = useCallback((step: TroubleshootingStep) => {
    setCurrentStep(step);
  }, []);

  return (
    <div className="w-full" data-testid="gpu-troubleshooting-wizard">
      {/* Progress Header */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-lg font-semibold text-white">Troubleshooting GPU Detection</h3>
          <span className="text-sm text-comqute-muted">
            Step {currentStepIndex + 1} of {stepOrder.length}
          </span>
        </div>

        {/* Progress Bar */}
        <div className="h-1 bg-comqute-surface rounded-full overflow-hidden">
          <motion.div
            className="h-full bg-gradient-to-r from-comqute-cyan to-comqute-fuchsia"
            initial={{ width: 0 }}
            animate={{ width: `${((currentStepIndex + 1) / stepOrder.length) * 100}%` }}
            transition={{ duration: 0.3 }}
          />
        </div>

        {/* Step Indicators */}
        <div className="flex justify-between mt-3">
          {stepOrder.map((step, index) => (
            <button
              key={step}
              onClick={() => goToStep(step)}
              className={cn(
                'w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium transition-all',
                index <= currentStepIndex
                  ? 'bg-comqute-cyan/20 text-comqute-cyan border border-comqute-cyan/40'
                  : 'bg-comqute-surface text-comqute-muted border border-comqute-border',
                index === currentStepIndex &&
                  'ring-2 ring-comqute-cyan ring-offset-2 ring-offset-comqute-darker'
              )}
              data-testid={`troubleshoot-step-indicator-${step}`}
            >
              {index + 1}
            </button>
          ))}
        </div>
      </div>

      {/* Error Message */}
      {errorMessage && (
        <div
          className="mb-4 p-3 rounded-lg bg-status-error/10 border border-status-error/20"
          data-testid="troubleshoot-error-message"
        >
          <p className="text-sm text-status-error">
            <span className="font-medium">Detection Error:</span> {errorMessage}
          </p>
        </div>
      )}

      {/* Step Content */}
      <AnimatePresence mode="wait">
        <motion.div
          key={currentStep}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.2 }}
        >
          {currentStep === 'checklist' && (
            <StepChecklist
              checklist={checklist}
              progress={checklistProgress}
              onToggle={toggleChecklistItem}
              onRetry={onRetry}
              isRetrying={isRetrying}
            />
          )}

          {currentStep === 'driver-update' && (
            <StepDriverUpdate
              driverLinks={DRIVER_LINKS}
              onOpenLink={openExternalLink}
              onRetry={onRetry}
              isRetrying={isRetrying}
            />
          )}

          {currentStep === 'restart-check' && (
            <StepRestartCheck onRetry={onRetry} isRetrying={isRetrying} />
          )}

          {currentStep === 'permissions' && (
            <StepPermissions onRetry={onRetry} isRetrying={isRetrying} />
          )}

          {currentStep === 'manual-entry' && (
            <StepManualEntry
              commonGpus={COMMON_GPUS}
              vramOptions={VRAM_OPTIONS}
              selectedPreset={selectedPreset}
              customName={customName}
              customVendor={customVendor}
              customVramGb={customVramGb}
              onPresetSelect={handlePresetSelect}
              onCustomNameChange={setCustomName}
              onCustomVendorChange={setCustomVendor}
              onCustomVramChange={setCustomVramGb}
              onCustomSubmit={handleCustomSubmit}
              onContinueWithDefaults={onContinueWithDefaults}
            />
          )}

          {currentStep === 'support' && (
            <StepSupport
              discordLink={DISCORD_LINK}
              onOpenLink={openExternalLink}
              onCopySystemInfo={copySystemInfo}
              copiedSystemInfo={copiedSystemInfo}
            />
          )}
        </motion.div>
      </AnimatePresence>

      {/* Navigation */}
      <div className="flex justify-between mt-6 pt-4 border-t border-comqute-border">
        <Button
          variant="secondary"
          onClick={goToPrevStep}
          disabled={currentStepIndex === 0}
          data-testid="troubleshoot-prev-btn"
        >
          <svg
            className="w-4 h-4 mr-2"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M15 19l-7-7 7-7" />
          </svg>
          Previous
        </Button>

        {currentStepIndex < stepOrder.length - 1 ? (
          <Button variant="primary" onClick={goToNextStep} data-testid="troubleshoot-next-btn">
            Next Step
            <svg
              className="w-4 h-4 ml-2"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M9 5l7 7-7 7" />
            </svg>
          </Button>
        ) : (
          <Button
            variant="secondary"
            onClick={onContinueWithDefaults}
            data-testid="troubleshoot-finish-btn"
          >
            Continue with Defaults
          </Button>
        )}
      </div>
    </div>
  );
}

// Checklist Step Component
interface StepChecklistProps {
  checklist: ChecklistItem[];
  progress: number;
  onToggle: (id: string) => void;
  onRetry: () => void;
  isRetrying: boolean;
}

function StepChecklist({ checklist, progress, onToggle, onRetry, isRetrying }: StepChecklistProps) {
  return (
    <div>
      <h4 className="text-white font-medium mb-2">Common Issues Checklist</h4>
      <p className="text-sm text-comqute-muted mb-4">
        Check off items you've verified. Most GPU detection issues are resolved by these steps.
      </p>

      {/* Progress indicator */}
      <div className="flex items-center gap-3 mb-4 p-3 rounded-lg bg-comqute-surface/50">
        <div className="w-10 h-10 rounded-full bg-comqute-cyan/10 flex items-center justify-center">
          <span className="text-sm font-semibold text-comqute-cyan">{Math.round(progress)}%</span>
        </div>
        <div className="flex-1">
          <div className="h-2 bg-comqute-surface rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-comqute-cyan"
              initial={{ width: 0 }}
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.3 }}
            />
          </div>
        </div>
      </div>

      <div className="space-y-2">
        {checklist.map((item) => (
          <label
            key={item.id}
            className={cn(
              'flex items-start gap-3 p-3 rounded-lg cursor-pointer transition-all',
              'border border-comqute-border hover:border-comqute-cyan/30',
              item.checked ? 'bg-comqute-cyan/10 border-comqute-cyan/40' : 'bg-comqute-surface/50'
            )}
            data-testid={`troubleshoot-checklist-${item.id}`}
          >
            <input
              type="checkbox"
              checked={item.checked}
              onChange={() => onToggle(item.id)}
              className="mt-0.5 w-4 h-4 rounded border-comqute-border text-comqute-cyan focus:ring-comqute-cyan focus:ring-offset-comqute-darker"
              data-testid={`troubleshoot-checkbox-${item.id}`}
            />
            <div>
              <span
                className={cn(
                  'text-sm font-medium',
                  item.checked ? 'text-comqute-cyan' : 'text-white'
                )}
              >
                {item.label}
              </span>
              <p className="text-xs text-comqute-muted mt-0.5">{item.description}</p>
            </div>
          </label>
        ))}
      </div>

      {progress >= 75 && (
        <Button
          variant="primary"
          onClick={onRetry}
          disabled={isRetrying}
          className="w-full mt-4"
          data-testid="troubleshoot-retry-after-checklist"
        >
          {isRetrying ? (
            <>
              <svg className="animate-spin w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24">
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
              Detecting GPU...
            </>
          ) : (
            'Try Detection Again'
          )}
        </Button>
      )}
    </div>
  );
}

// Driver Update Step Component
interface StepDriverUpdateProps {
  driverLinks: typeof DRIVER_LINKS;
  onOpenLink: (url: string) => void;
  onRetry: () => void;
  isRetrying: boolean;
}

function StepDriverUpdate({ driverLinks, onOpenLink, onRetry, isRetrying }: StepDriverUpdateProps) {
  return (
    <div>
      <h4 className="text-white font-medium mb-2">Update GPU Drivers</h4>
      <p className="text-sm text-comqute-muted mb-4">
        Outdated drivers are the most common cause of GPU detection failures. Download the latest
        drivers for your GPU manufacturer.
      </p>

      <div className="space-y-3">
        {Object.entries(driverLinks).map(([key, link]) => (
          <Card
            key={key}
            interactive
            onClick={() => onOpenLink(link.url)}
            className="p-4"
            data-testid={`troubleshoot-driver-link-${key}`}
          >
            <div className="flex items-center gap-4">
              <div
                className={cn(
                  'w-12 h-12 rounded-xl flex items-center justify-center font-bold text-xl',
                  key === 'nvidia' && 'bg-green-500/20 text-green-400',
                  key === 'amd' && 'bg-red-500/20 text-red-400',
                  key === 'intel' && 'bg-blue-500/20 text-blue-400'
                )}
              >
                {link.icon}
              </div>
              <div className="flex-1">
                <h5 className="text-white font-medium">{link.name} Driver Download</h5>
                <p className="text-xs text-comqute-muted">{link.url}</p>
              </div>
              <svg
                className="w-5 h-5 text-comqute-muted"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
            </div>
          </Card>
        ))}
      </div>

      <div className="mt-4 p-3 rounded-lg bg-comqute-surface/50 border border-comqute-border">
        <p className="text-xs text-comqute-muted">
          <strong>Tip:</strong> After updating drivers, restart your computer before trying
          detection again.
        </p>
      </div>

      <Button
        variant="primary"
        onClick={onRetry}
        disabled={isRetrying}
        className="w-full mt-4"
        data-testid="troubleshoot-retry-after-driver"
      >
        {isRetrying ? 'Detecting GPU...' : 'I Updated My Drivers - Retry Detection'}
      </Button>
    </div>
  );
}

// Restart Check Step Component
interface StepRestartCheckProps {
  onRetry: () => void;
  isRetrying: boolean;
}

function StepRestartCheck({ onRetry, isRetrying }: StepRestartCheckProps) {
  return (
    <div>
      <h4 className="text-white font-medium mb-2">Restart Your Computer</h4>
      <p className="text-sm text-comqute-muted mb-4">
        A restart can resolve many hardware detection issues by clearing cached driver states and
        reinitializing GPU connections.
      </p>

      <Card className="p-4 mb-4">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-full bg-comqute-fuchsia/20 flex items-center justify-center">
            <svg
              className="w-5 h-5 text-comqute-fuchsia"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </div>
          <div>
            <h5 className="text-white font-medium">Why Restart Helps</h5>
            <ul className="mt-2 space-y-1 text-sm text-comqute-muted">
              <li className="flex items-center gap-2">
                <svg
                  className="w-4 h-4 text-comqute-cyan"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M5 13l4 4L19 7" />
                </svg>
                Clears stale driver state
              </li>
              <li className="flex items-center gap-2">
                <svg
                  className="w-4 h-4 text-comqute-cyan"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M5 13l4 4L19 7" />
                </svg>
                Reinitializes GPU hardware
              </li>
              <li className="flex items-center gap-2">
                <svg
                  className="w-4 h-4 text-comqute-cyan"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M5 13l4 4L19 7" />
                </svg>
                Applies pending driver updates
              </li>
            </ul>
          </div>
        </div>
      </Card>

      <Button
        variant="primary"
        onClick={onRetry}
        disabled={isRetrying}
        className="w-full"
        data-testid="troubleshoot-retry-after-restart"
      >
        {isRetrying ? 'Detecting GPU...' : 'I Restarted - Retry Detection'}
      </Button>
    </div>
  );
}

// Permissions Step Component
interface StepPermissionsProps {
  onRetry: () => void;
  isRetrying: boolean;
}

function StepPermissions({ onRetry, isRetrying }: StepPermissionsProps) {
  return (
    <div>
      <h4 className="text-white font-medium mb-2">Check Permissions</h4>
      <p className="text-sm text-comqute-muted mb-4">
        Some systems require administrator permissions to access GPU hardware information.
      </p>

      <div className="space-y-3">
        <Card className="p-4">
          <h5 className="text-white font-medium mb-2">Windows</h5>
          <ol className="text-sm text-comqute-muted space-y-2">
            <li className="flex items-start gap-2">
              <span className="font-mono text-comqute-cyan">1.</span>
              Right-click the HiveComp application
            </li>
            <li className="flex items-start gap-2">
              <span className="font-mono text-comqute-cyan">2.</span>
              Select "Run as administrator"
            </li>
            <li className="flex items-start gap-2">
              <span className="font-mono text-comqute-cyan">3.</span>
              Try GPU detection again
            </li>
          </ol>
        </Card>

        <Card className="p-4">
          <h5 className="text-white font-medium mb-2">macOS / Linux</h5>
          <ol className="text-sm text-comqute-muted space-y-2">
            <li className="flex items-start gap-2">
              <span className="font-mono text-comqute-cyan">1.</span>
              Ensure HiveComp has full disk access in Security settings
            </li>
            <li className="flex items-start gap-2">
              <span className="font-mono text-comqute-cyan">2.</span>
              On Linux, add your user to the 'video' group
            </li>
          </ol>
        </Card>
      </div>

      <Button
        variant="primary"
        onClick={onRetry}
        disabled={isRetrying}
        className="w-full mt-4"
        data-testid="troubleshoot-retry-after-permissions"
      >
        {isRetrying ? 'Detecting GPU...' : 'Retry Detection'}
      </Button>
    </div>
  );
}

// Manual Entry Step Component
interface StepManualEntryProps {
  commonGpus: typeof COMMON_GPUS;
  vramOptions: typeof VRAM_OPTIONS;
  selectedPreset: string | null;
  customName: string;
  customVendor: GpuVendor;
  customVramGb: number;
  onPresetSelect: (preset: (typeof COMMON_GPUS)[0]) => void;
  onCustomNameChange: (name: string) => void;
  onCustomVendorChange: (vendor: GpuVendor) => void;
  onCustomVramChange: (vram: number) => void;
  onCustomSubmit: () => void;
  onContinueWithDefaults: () => void;
}

function StepManualEntry({
  commonGpus,
  vramOptions,
  selectedPreset,
  customName,
  customVendor,
  customVramGb,
  onPresetSelect,
  onCustomNameChange,
  onCustomVendorChange,
  onCustomVramChange,
  onCustomSubmit,
  onContinueWithDefaults,
}: StepManualEntryProps) {
  return (
    <div>
      <h4 className="text-white font-medium mb-2">Enter GPU Manually</h4>
      <p className="text-sm text-comqute-muted mb-4">
        If automatic detection isn't working, you can select or enter your GPU specifications
        manually.
      </p>

      {/* Common GPUs List */}
      <div className="mb-4">
        <h5 className="text-sm font-medium text-comqute-text mb-2">Common GPUs</h5>
        <div className="max-h-48 overflow-y-auto rounded-lg border border-comqute-border">
          {commonGpus.map((gpu) => (
            <button
              key={gpu.name}
              onClick={() => onPresetSelect(gpu)}
              className={cn(
                'w-full px-3 py-2 text-left text-sm border-b border-comqute-border/50 last:border-b-0',
                'hover:bg-comqute-surface/50 transition-colors',
                'focus:outline-none focus-visible:bg-comqute-surface/50',
                selectedPreset === gpu.name && 'bg-comqute-cyan/10'
              )}
              data-testid={`troubleshoot-gpu-preset-${gpu.name.replace(/\s+/g, '-').toLowerCase()}`}
            >
              <div className="flex justify-between items-center">
                <span className="text-white">{gpu.name}</span>
                <span className="text-comqute-muted text-xs">{gpu.vramGb}GB VRAM</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Custom Entry */}
      <div>
        <h5 className="text-sm font-medium text-comqute-text mb-2">Or enter custom specs</h5>
        <div className="space-y-3">
          <div>
            <label className="block text-xs text-comqute-muted mb-1">GPU Name</label>
            <input
              type="text"
              value={customName}
              onChange={(e) => onCustomNameChange(e.target.value)}
              placeholder="e.g., NVIDIA GeForce GTX 1660"
              className={cn(
                'w-full px-3 py-2 rounded-lg text-sm',
                'bg-comqute-surface border border-comqute-border',
                'text-white placeholder-comqute-muted/50',
                'focus:outline-none focus:ring-2 focus:ring-comqute-cyan focus:border-transparent'
              )}
              data-testid="troubleshoot-custom-gpu-name"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-comqute-muted mb-1">Vendor</label>
              <select
                value={customVendor}
                onChange={(e) => onCustomVendorChange(e.target.value as GpuVendor)}
                className={cn(
                  'w-full px-3 py-2 rounded-lg text-sm',
                  'bg-comqute-surface border border-comqute-border',
                  'text-white',
                  'focus:outline-none focus:ring-2 focus:ring-comqute-cyan focus:border-transparent'
                )}
                data-testid="troubleshoot-custom-vendor"
              >
                <option value="nvidia">NVIDIA</option>
                <option value="amd">AMD</option>
                <option value="intel">Intel</option>
                <option value="unknown">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-comqute-muted mb-1">VRAM (GB)</label>
              <select
                value={customVramGb}
                onChange={(e) => onCustomVramChange(Number(e.target.value))}
                className={cn(
                  'w-full px-3 py-2 rounded-lg text-sm',
                  'bg-comqute-surface border border-comqute-border',
                  'text-white',
                  'focus:outline-none focus:ring-2 focus:ring-comqute-cyan focus:border-transparent'
                )}
                data-testid="troubleshoot-custom-vram"
              >
                {vramOptions.map((vram) => (
                  <option key={vram} value={vram}>
                    {vram} GB
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Button
            onClick={onCustomSubmit}
            disabled={!customName.trim()}
            className="w-full"
            data-testid="troubleshoot-custom-submit"
          >
            Use Custom GPU
          </Button>
        </div>
      </div>

      <div className="mt-4 pt-4 border-t border-comqute-border">
        <Button
          variant="secondary"
          onClick={onContinueWithDefaults}
          className="w-full"
          data-testid="troubleshoot-use-defaults"
        >
          Use Conservative Defaults (8GB VRAM)
        </Button>
      </div>
    </div>
  );
}

// Support Step Component
interface StepSupportProps {
  discordLink: string;
  onOpenLink: (url: string) => void;
  onCopySystemInfo: () => void;
  copiedSystemInfo: boolean;
}

function StepSupport({
  discordLink,
  onOpenLink,
  onCopySystemInfo,
  copiedSystemInfo,
}: StepSupportProps) {
  return (
    <div>
      <h4 className="text-white font-medium mb-2">Get Support</h4>
      <p className="text-sm text-comqute-muted mb-4">
        Still having issues? Our community is here to help. Copy your system info and share it with
        us on Discord.
      </p>

      {/* Copy System Info */}
      <Card className="p-4 mb-4">
        <div className="flex items-center justify-between">
          <div>
            <h5 className="text-white font-medium">System Information</h5>
            <p className="text-xs text-comqute-muted mt-1">
              Copy diagnostic info to share with support
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={onCopySystemInfo}
            data-testid="troubleshoot-copy-system-info"
          >
            {copiedSystemInfo ? (
              <>
                <svg
                  className="w-4 h-4 mr-2 text-green-400"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M5 13l4 4L19 7" />
                </svg>
                Copied!
              </>
            ) : (
              <>
                <svg
                  className="w-4 h-4 mr-2"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
                Copy Info
              </>
            )}
          </Button>
        </div>
      </Card>

      {/* Discord Link */}
      <Card
        interactive
        onClick={() => onOpenLink(discordLink)}
        className="p-4"
        data-testid="troubleshoot-discord-link"
      >
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-indigo-500/20 flex items-center justify-center">
            <svg className="w-6 h-6 text-indigo-400" viewBox="0 0 24 24" fill="currentColor">
              <path d="M20.317 4.37a19.791 19.791 0 00-4.885-1.515.074.074 0 00-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.037A19.736 19.736 0 003.677 4.37a.07.07 0 00-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 00.031.057 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 00-.041-.106 13.107 13.107 0 01-1.872-.892.077.077 0 01-.008-.128 10.2 10.2 0 00.372-.292.074.074 0 01.077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 01.078.01c.12.098.246.198.373.292a.077.077 0 01-.006.127 12.299 12.299 0 01-1.873.892.077.077 0 00-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 00.084.028 19.839 19.839 0 006.002-3.03.077.077 0 00.032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
            </svg>
          </div>
          <div className="flex-1">
            <h5 className="text-white font-medium">Join HiveComp Discord</h5>
            <p className="text-xs text-comqute-muted">Get help from our community and developers</p>
          </div>
          <svg
            className="w-5 h-5 text-comqute-muted"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
          </svg>
        </div>
      </Card>

      <div className="mt-4 p-3 rounded-lg bg-comqute-surface/50 border border-comqute-border">
        <p className="text-xs text-comqute-muted">
          <strong>Note:</strong> When asking for help, please share your copied system information.
          This helps us diagnose the issue faster.
        </p>
      </div>
    </div>
  );
}
