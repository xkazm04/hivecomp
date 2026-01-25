import { useEffect, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { invoke } from '@tauri-apps/api/core';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { Card } from '@/components/ui/Card';
import {
  createGpuDeviceFromManualSpecs,
  createDefaultGpuDevice,
} from '@/components/ui/GpuDetectionFailureModal';
import { GpuTroubleshootingWizard } from './GpuTroubleshootingWizard';
import { useOnboardingGpuDetection } from './useOnboardingGpuDetection';
import { formatBytes } from '@/lib/format';
import {
  formatEarnings,
  getCompatibilityIcon,
  getCompatibilityColor,
  type ModelWithCompatibility,
} from '@/lib/gpu-compatibility';
import { formatPrice, formatWeeklyGenerations, formatSize } from '@/lib/model-catalog';
import type { GpuDevice, GpuVendor } from '@/types/gpu';
import type { GpuDetectionSource } from '@/stores';
import { createLogger } from '@/lib/logger';

const logger = createLogger('StepGpuDetection');

// Interface matching Rust GpuInfo struct
interface RustGpuInfo {
  id: string;
  name: string;
  vendor: string;
  vram_mb: number;
  driver_version: string;
  cuda_cores: number | null;
  compute_units: number | null;
  is_compatible: boolean;
  compatibility_issues: string[];
}

interface DetectionResult {
  success: boolean;
  gpu?: GpuDevice;
  errorMessage?: string;
}

// Real GPU detection using Tauri command
async function detectGpu(): Promise<DetectionResult> {
  try {
    const gpus = await invoke<RustGpuInfo[]>('detect_gpus');

    if (gpus.length > 0) {
      const gpu = gpus[0];
      return {
        success: true,
        gpu: {
          id: gpu.id,
          name: gpu.name,
          vendor: gpu.vendor.toLowerCase() as 'nvidia' | 'amd' | 'intel' | 'unknown',
          vramTotalMb: gpu.vram_mb,
          vramUsedMb: 0,
          computeCapability: gpu.cuda_cores ? `${gpu.cuda_cores} cores` : null,
          driverVersion: gpu.driver_version,
          pciBusId: null,
        },
      };
    }

    return {
      success: false,
      errorMessage: 'No compatible GPU detected',
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.warn('GPU detection failed:', errorMessage);

    return {
      success: false,
      errorMessage: errorMessage,
    };
  }
}

export function StepGpuDetection() {
  // Use the facade hook for coordinated GPU detection state management
  const {
    selectedDevice,
    error,
    detectionErrorMessage,
    detectionSource,
    nextStep,
    processGpuDevice,
    markDetectionFailed,
    setDetectionLoading,
  } = useOnboardingGpuDetection();

  const [phase, setPhase] = useState<'scanning' | 'found' | 'troubleshooting'>('scanning');
  const [compatibleModels, setCompatibleModels] = useState<ModelWithCompatibility[]>([]);
  const [earnings, setEarnings] = useState<{ min: number; max: number } | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);

  /**
   * Handle successful GPU detection or manual entry.
   * Uses the facade hook to sync state to both stores.
   */
  const handleGpuDetected = useCallback(
    (gpu: GpuDevice, source: GpuDetectionSource) => {
      const result = processGpuDevice(gpu, source);
      setCompatibleModels(result.compatibleModels);
      setEarnings(result.earnings);
      setPhase('found');
    },
    [processGpuDevice]
  );

  const runDetection = useCallback(async () => {
    setDetectionLoading(true);
    setPhase('scanning');

    const result = await detectGpu();

    if (result.success && result.gpu) {
      handleGpuDetected(result.gpu, 'auto');
    } else {
      // Detection failed - show inline troubleshooting wizard
      markDetectionFailed(result.errorMessage);
      setPhase('troubleshooting');
    }

    setDetectionLoading(false);
  }, [setDetectionLoading, handleGpuDetected, markDetectionFailed]);

  const handleRetry = useCallback(async () => {
    setIsRetrying(true);
    const result = await detectGpu();

    if (result.success && result.gpu) {
      handleGpuDetected(result.gpu, 'auto');
    } else {
      markDetectionFailed(result.errorMessage);
    }

    setIsRetrying(false);
  }, [handleGpuDetected, markDetectionFailed]);

  const handleManualEntry = useCallback(
    (specs: { name: string; vendor: GpuVendor; vramGb: number }) => {
      const gpu = createGpuDeviceFromManualSpecs(specs);
      handleGpuDetected(gpu, 'manual');
    },
    [handleGpuDetected]
  );

  const handleContinueWithDefaults = useCallback(() => {
    const gpu = createDefaultGpuDevice();
    handleGpuDetected(gpu, 'default');
  }, [handleGpuDetected]);

  // Run detection on mount
  useEffect(() => {
    runDetection();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Run only once on mount
  }, []);

  const runnableModels = compatibleModels.filter((m) => m.compatibility !== 'incompatible');
  const incompatibleModels = compatibleModels.filter((m) => m.compatibility === 'incompatible');

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="text-center max-w-2xl mx-auto"
    >
      <h2 className="text-2xl font-bold text-gradient mb-2">GPU Detection</h2>

      {phase === 'scanning' && (
        <>
          <p className="text-comqute-muted mb-8">Scanning your PC for compatible GPUs...</p>
          <div className="flex justify-center mb-8">
            <Spinner size="xl" />
          </div>
          <p className="text-sm text-comqute-muted">Using NVML for hardware detection</p>
        </>
      )}

      {phase === 'found' && selectedDevice && (
        <>
          <p className="text-comqute-cyan mb-6">
            {detectionSource === 'auto'
              ? 'GPU Detected!'
              : detectionSource === 'manual'
                ? 'GPU Configured Manually'
                : 'Using Conservative Defaults'}
          </p>

          {/* GPU Info Card */}
          <Card className="text-left mb-6 p-4" data-testid="gpu-info-card">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-comqute-fuchsia/10 flex items-center justify-center">
                <svg viewBox="0 0 24 24" className="w-6 h-6 text-comqute-fuchsia">
                  <rect
                    x="4"
                    y="4"
                    width="16"
                    height="16"
                    rx="2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                  <line
                    x1="12"
                    y1="4"
                    x2="12"
                    y2="20"
                    stroke="currentColor"
                    strokeWidth="1"
                    opacity="0.5"
                  />
                  <line
                    x1="4"
                    y1="12"
                    x2="20"
                    y2="12"
                    stroke="currentColor"
                    strokeWidth="1"
                    opacity="0.5"
                  />
                </svg>
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-semibold text-white">{selectedDevice.name}</h3>
                  {detectionSource !== 'auto' && (
                    <span
                      className="text-xs px-2 py-0.5 rounded bg-status-paused/20 text-status-paused"
                      data-testid="gpu-manual-badge"
                    >
                      {detectionSource === 'manual' ? 'Manual' : 'Default'}
                    </span>
                  )}
                </div>
                <p className="text-comqute-muted text-sm">
                  {formatBytes(selectedDevice.vramTotalMb * 1024 * 1024)} VRAM
                  {selectedDevice.driverVersion &&
                    selectedDevice.driverVersion !== 'Manual Entry' &&
                    selectedDevice.driverVersion !== 'Unknown' &&
                    ` • Driver ${selectedDevice.driverVersion}`}
                </p>
              </div>
            </div>

            {/* Warning for non-auto detected GPUs */}
            {detectionSource !== 'auto' && (
              <div
                className="mt-4 p-3 rounded-lg bg-status-paused/10 border border-status-paused/20"
                data-testid="gpu-manual-warning"
              >
                <p className="text-xs text-status-paused">
                  {detectionSource === 'manual' ? (
                    <>
                      <strong>Note:</strong> GPU was configured manually. If your actual hardware
                      differs, you can update this in Settings later.
                    </>
                  ) : (
                    <>
                      <strong>Note:</strong> Using conservative defaults (8GB VRAM). This may limit
                      available models. Update in Settings to unlock more earning potential.
                    </>
                  )}
                </p>
              </div>
            )}
          </Card>

          {/* Model Compatibility Table */}
          <div className="text-left mb-6">
            <h4 className="text-sm font-semibold text-comqute-text mb-3">Model Compatibility</h4>

            <div className="border border-comqute-border rounded-lg overflow-hidden">
              {/* Table Header */}
              <div className="grid grid-cols-[1fr_80px_80px_80px_60px] gap-2 px-3 py-2 bg-comqute-surface/50 text-xs text-comqute-muted font-medium border-b border-comqute-border">
                <div>Model</div>
                <div className="text-right">VRAM</div>
                <div className="text-right">Price</div>
                <div className="text-right">Demand</div>
                <div className="text-center">Status</div>
              </div>

              {/* Runnable Models */}
              {runnableModels.map((model) => (
                <div
                  key={model.id}
                  className="grid grid-cols-[1fr_80px_80px_80px_60px] gap-2 px-3 py-2 text-sm border-b border-comqute-border/50 last:border-b-0 hover:bg-comqute-surface/30"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-white font-medium">{model.name}</span>
                    <span className="text-xs text-comqute-muted">({formatSize(model.sizeGb)})</span>
                  </div>
                  <div className="text-right text-comqute-muted">
                    {Math.ceil(model.minVramMb / 1024)}GB+
                  </div>
                  <div className="text-right text-comqute-cyan">
                    {formatPrice(model.pricePerImage)}
                  </div>
                  <div className="text-right text-comqute-muted">
                    {formatWeeklyGenerations(model.weeklyGenerations)}
                  </div>
                  <div className="text-center">
                    <span className={getCompatibilityColor(model.compatibility)}>
                      {getCompatibilityIcon(model.compatibility)}
                    </span>
                  </div>
                </div>
              ))}

              {/* Incompatible Models Section */}
              {incompatibleModels.length > 0 && (
                <>
                  <div className="px-3 py-1.5 bg-comqute-surface/30 text-xs text-comqute-muted border-b border-comqute-border">
                    Requires More VRAM
                  </div>
                  {incompatibleModels.map((model) => (
                    <div
                      key={model.id}
                      className="grid grid-cols-[1fr_80px_80px_80px_60px] gap-2 px-3 py-2 text-sm border-b border-comqute-border/50 last:border-b-0 opacity-50"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-comqute-muted font-medium">{model.name}</span>
                        <span className="text-xs text-comqute-muted">
                          ({formatSize(model.sizeGb)})
                        </span>
                      </div>
                      <div className="text-right text-comqute-muted">
                        {Math.ceil(model.minVramMb / 1024)}GB+
                      </div>
                      <div className="text-right text-comqute-muted">
                        {formatPrice(model.pricePerImage)}
                      </div>
                      <div className="text-right text-comqute-muted">
                        {formatWeeklyGenerations(model.weeklyGenerations)}
                      </div>
                      <div className="text-center">
                        <span className={getCompatibilityColor(model.compatibility)}>
                          {getCompatibilityIcon(model.compatibility)}
                        </span>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>

          {/* Earnings Estimate */}
          {earnings && (
            <div className="mb-6 p-4 rounded-lg bg-comqute-surface border border-comqute-border">
              <div className="flex items-center justify-center gap-2">
                <span className="text-comqute-muted">Est. daily earnings:</span>
                <span className="text-xl font-bold text-gradient">{formatEarnings(earnings)}</span>
              </div>
            </div>
          )}

          <Button size="lg" onClick={nextStep} className="w-full btn-fuchsia">
            Continue
          </Button>
        </>
      )}

      {phase === 'troubleshooting' && (
        <GpuTroubleshootingWizard
          errorMessage={detectionErrorMessage ?? undefined}
          onRetry={handleRetry}
          onManualEntry={handleManualEntry}
          onContinueWithDefaults={handleContinueWithDefaults}
          isRetrying={isRetrying}
        />
      )}
    </motion.div>
  );
}
