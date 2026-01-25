import { useEffect, useCallback, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/cn';
import { Button } from './Button';
import type { GpuDevice, GpuVendor } from '@/types/gpu';

interface ManualGpuSpecs {
  name: string;
  vendor: GpuVendor;
  vramGb: number;
}

export interface GpuDetectionFailureModalProps {
  isOpen: boolean;
  errorMessage?: string;
  onRetry: () => void;
  onManualEntry: (specs: ManualGpuSpecs) => void;
  onContinueWithDefaults: () => void;
  onCancel: () => void;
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

export function GpuDetectionFailureModal({
  isOpen,
  errorMessage,
  onRetry,
  onManualEntry,
  onContinueWithDefaults,
  onCancel,
  isRetrying = false,
}: GpuDetectionFailureModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'options' | 'manual'>('options');
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');
  const [customVendor, setCustomVendor] = useState<GpuVendor>('nvidia');
  const [customVramGb, setCustomVramGb] = useState(8);

  // Handle escape key
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mode === 'manual') {
          setMode('options');
        } else {
          onCancel();
        }
      }
    },
    [onCancel, mode]
  );

  // Focus trap and escape handling
  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, handleKeyDown]);

  // Reset internal state when modal opens - this is an intentional synchronization
  // of component state with the isOpen prop to ensure clean state on each open.
  useEffect(() => {
    if (isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Legitimate state reset when modal opens
      setMode('options');
      setSelectedPreset(null);
      setCustomName('');
      setCustomVendor('nvidia');
      setCustomVramGb(8);
    }
  }, [isOpen]);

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

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 glass-modal-backdrop z-50"
            onClick={onCancel}
            data-testid="gpu-detection-failure-backdrop"
          />

          {/* Dialog */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-lg"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gpu-detection-failure-title"
            ref={containerRef}
            data-testid="gpu-detection-failure-modal"
          >
            <div className="glass-modal rounded-xl overflow-hidden max-h-[80vh] flex flex-col">
              {/* Header */}
              <div className="p-6 pb-4">
                <div className="flex items-start gap-4">
                  {/* Warning Icon */}
                  <div className="w-10 h-10 rounded-full bg-status-paused/10 flex items-center justify-center flex-shrink-0">
                    <svg
                      viewBox="0 0 24 24"
                      className="w-5 h-5 text-status-paused"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                  </div>

                  {/* Title and Message */}
                  <div className="flex-1">
                    <h2
                      id="gpu-detection-failure-title"
                      className="text-lg font-semibold text-white mb-2"
                    >
                      GPU Detection Failed
                    </h2>
                    <div className="text-sm text-comqute-muted">
                      {mode === 'options' ? (
                        <>
                          <p className="mb-2">
                            We couldn't automatically detect your GPU. This can happen due to:
                          </p>
                          <ul className="list-disc list-inside space-y-1 text-comqute-muted/80">
                            <li>Missing or outdated GPU drivers</li>
                            <li>Unsupported GPU hardware</li>
                            <li>Permission or access issues</li>
                          </ul>
                          {errorMessage && (
                            <p className="mt-3 text-xs text-status-error bg-status-error/10 rounded px-2 py-1">
                              Error: {errorMessage}
                            </p>
                          )}
                        </>
                      ) : (
                        <p>
                          Select your GPU from the list below, or enter your specifications
                          manually.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Content */}
              <div className="flex-1 overflow-y-auto px-6">
                {mode === 'options' ? (
                  <div className="space-y-3 pb-4">
                    {/* Option 1: Retry Detection */}
                    <button
                      onClick={onRetry}
                      disabled={isRetrying}
                      className={cn(
                        'w-full p-4 rounded-lg border text-left transition-all',
                        'bg-comqute-surface/50 border-comqute-border hover:border-comqute-cyan/50 hover:bg-comqute-surface',
                        'focus:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan',
                        isRetrying && 'opacity-50 cursor-not-allowed'
                      )}
                      data-testid="gpu-detection-retry-btn"
                    >
                      <div className="flex items-center gap-3">
                        {isRetrying ? (
                          <svg
                            className="w-5 h-5 text-comqute-cyan animate-spin"
                            fill="none"
                            viewBox="0 0 24 24"
                          >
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
                        ) : (
                          <svg
                            className="w-5 h-5 text-comqute-cyan"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                          </svg>
                        )}
                        <div>
                          <h3 className="font-medium text-white">
                            {isRetrying ? 'Retrying...' : 'Retry Detection'}
                          </h3>
                          <p className="text-xs text-comqute-muted">Try detecting your GPU again</p>
                        </div>
                      </div>
                    </button>

                    {/* Option 2: Manual Entry */}
                    <button
                      onClick={() => setMode('manual')}
                      className={cn(
                        'w-full p-4 rounded-lg border text-left transition-all',
                        'bg-comqute-surface/50 border-comqute-border hover:border-comqute-cyan/50 hover:bg-comqute-surface',
                        'focus:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan'
                      )}
                      data-testid="gpu-detection-manual-entry-btn"
                    >
                      <div className="flex items-center gap-3">
                        <svg
                          className="w-5 h-5 text-comqute-fuchsia"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                        <div>
                          <h3 className="font-medium text-white">Enter GPU Manually</h3>
                          <p className="text-xs text-comqute-muted">
                            Select from common GPUs or enter custom specs
                          </p>
                        </div>
                      </div>
                    </button>

                    {/* Option 3: Continue with Defaults */}
                    <button
                      onClick={onContinueWithDefaults}
                      className={cn(
                        'w-full p-4 rounded-lg border text-left transition-all',
                        'bg-comqute-surface/50 border-comqute-border hover:border-status-paused/50 hover:bg-comqute-surface',
                        'focus:outline-none focus-visible:ring-2 focus-visible:ring-status-paused'
                      )}
                      data-testid="gpu-detection-defaults-btn"
                    >
                      <div className="flex items-center gap-3">
                        <svg
                          className="w-5 h-5 text-status-paused"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <div>
                          <h3 className="font-medium text-white">
                            Continue with Conservative Defaults
                          </h3>
                          <p className="text-xs text-comqute-muted">
                            Assumes 8GB VRAM - may limit available models
                          </p>
                        </div>
                      </div>
                      <div className="mt-3 ml-8 p-2 rounded bg-status-paused/10 border border-status-paused/20">
                        <p className="text-xs text-status-paused">
                          <strong>Tradeoffs:</strong> You may be matched with fewer jobs and lower
                          earnings if your actual GPU is more capable.
                        </p>
                      </div>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4 pb-4">
                    {/* Common GPUs List */}
                    <div>
                      <h4 className="text-sm font-medium text-comqute-text mb-2">Common GPUs</h4>
                      <div className="max-h-48 overflow-y-auto rounded-lg border border-comqute-border">
                        {COMMON_GPUS.map((gpu) => (
                          <button
                            key={gpu.name}
                            onClick={() => handlePresetSelect(gpu)}
                            className={cn(
                              'w-full px-3 py-2 text-left text-sm border-b border-comqute-border/50 last:border-b-0',
                              'hover:bg-comqute-surface/50 transition-colors',
                              'focus:outline-none focus-visible:bg-comqute-surface/50',
                              selectedPreset === gpu.name && 'bg-comqute-cyan/10'
                            )}
                            data-testid={`gpu-preset-${gpu.name.replace(/\s+/g, '-').toLowerCase()}`}
                          >
                            <div className="flex justify-between items-center">
                              <span className="text-white">{gpu.name}</span>
                              <span className="text-comqute-muted text-xs">
                                {gpu.vramGb}GB VRAM
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Custom Entry */}
                    <div>
                      <h4 className="text-sm font-medium text-comqute-text mb-2">
                        Or enter custom specs
                      </h4>
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs text-comqute-muted mb-1">GPU Name</label>
                          <input
                            type="text"
                            value={customName}
                            onChange={(e) => setCustomName(e.target.value)}
                            placeholder="e.g., NVIDIA GeForce GTX 1660"
                            className={cn(
                              'w-full px-3 py-2 rounded-lg text-sm',
                              'bg-comqute-surface border border-comqute-border',
                              'text-white placeholder-comqute-muted/50',
                              'focus:outline-none focus:ring-2 focus:ring-comqute-cyan focus:border-transparent'
                            )}
                            data-testid="gpu-custom-name-input"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs text-comqute-muted mb-1">Vendor</label>
                            <select
                              value={customVendor}
                              onChange={(e) => setCustomVendor(e.target.value as GpuVendor)}
                              className={cn(
                                'w-full px-3 py-2 rounded-lg text-sm',
                                'bg-comqute-surface border border-comqute-border',
                                'text-white',
                                'focus:outline-none focus:ring-2 focus:ring-comqute-cyan focus:border-transparent'
                              )}
                              data-testid="gpu-custom-vendor-select"
                            >
                              <option value="nvidia">NVIDIA</option>
                              <option value="amd">AMD</option>
                              <option value="intel">Intel</option>
                              <option value="unknown">Other</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs text-comqute-muted mb-1">
                              VRAM (GB)
                            </label>
                            <select
                              value={customVramGb}
                              onChange={(e) => setCustomVramGb(Number(e.target.value))}
                              className={cn(
                                'w-full px-3 py-2 rounded-lg text-sm',
                                'bg-comqute-surface border border-comqute-border',
                                'text-white',
                                'focus:outline-none focus:ring-2 focus:ring-comqute-cyan focus:border-transparent'
                              )}
                              data-testid="gpu-custom-vram-select"
                            >
                              {VRAM_OPTIONS.map((vram) => (
                                <option key={vram} value={vram}>
                                  {vram} GB
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <Button
                          onClick={handleCustomSubmit}
                          disabled={!customName.trim()}
                          className="w-full"
                          data-testid="gpu-custom-submit-btn"
                        >
                          Use Custom GPU
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex gap-3 px-6 py-4 bg-comqute-darker/50 border-t border-comqute-border">
                <Button
                  variant="secondary"
                  onClick={mode === 'manual' ? () => setMode('options') : onCancel}
                  className="flex-1"
                  data-testid="gpu-detection-back-btn"
                >
                  {mode === 'manual' ? 'Back' : 'Cancel'}
                </Button>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

/**
 * Convert manual GPU specs to a GpuDevice object
 */
export function createGpuDeviceFromManualSpecs(specs: ManualGpuSpecs): GpuDevice {
  return {
    id: `manual-${Date.now()}`,
    name: specs.name,
    vendor: specs.vendor,
    vramTotalMb: specs.vramGb * 1024,
    vramUsedMb: 0,
    computeCapability: null,
    driverVersion: 'Manual Entry',
    pciBusId: null,
  };
}

/**
 * Create default conservative GPU specs
 */
export function createDefaultGpuDevice(): GpuDevice {
  return {
    id: 'default-conservative',
    name: 'Default GPU (Conservative)',
    vendor: 'unknown',
    vramTotalMb: 8192, // 8GB default
    vramUsedMb: 0,
    computeCapability: null,
    driverVersion: 'Unknown',
    pciBusId: null,
  };
}
