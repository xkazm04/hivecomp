import { useEffect, useState, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { GpuInfoCard } from '@/components/ui/GpuInfoCard';
import { ModelTable, type ModelTableColumn } from '@/components/ui/ModelTable';
import {
  createGpuDeviceFromManualSpecs,
  createDefaultGpuDevice,
} from '@/components/ui/GpuDetectionFailureModal';
import { OnboardingStepLayout } from './OnboardingStepLayout';
import { GpuTroubleshootingWizard } from './GpuTroubleshootingWizard';
import { useOnboardingGpuDetection } from './useOnboardingGpuDetection';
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

const COMPATIBILITY_COLUMNS: ModelTableColumn[] = [
  { key: 'model', header: 'Model', width: '1fr' },
  { key: 'vram', header: 'VRAM', width: '80px', align: 'right' },
  { key: 'price', header: 'Price', width: '80px', align: 'right' },
  { key: 'demand', header: 'Demand', width: '80px', align: 'right' },
  { key: 'status', header: 'Status', width: '60px', align: 'center' },
];

function renderCompatibilityCell(model: ModelWithCompatibility, columnKey: string) {
  switch (columnKey) {
    case 'model':
      return (
        <div className="flex items-center gap-2">
          <span className={`${model.compatibility === 'incompatible' ? 'text-comqute-muted' : 'text-white'} font-medium`}>
            {model.name}
          </span>
          <span className="text-xs text-comqute-muted">({formatSize(model.sizeGb)})</span>
        </div>
      );
    case 'vram':
      return <span className="text-comqute-muted">{Math.ceil(model.minVramMb / 1024)}GB+</span>;
    case 'price':
      return (
        <span className={model.compatibility === 'incompatible' ? 'text-comqute-muted' : 'text-comqute-cyan'}>
          {formatPrice(model.pricePerImage)}
        </span>
      );
    case 'demand':
      return <span className="text-comqute-muted">{formatWeeklyGenerations(model.weeklyGenerations)}</span>;
    case 'status':
      return (
        <span className={getCompatibilityColor(model.compatibility)}>
          {getCompatibilityIcon(model.compatibility)}
        </span>
      );
    default:
      return null;
  }
}

export function StepGpuDetection() {
  // Use the facade hook for coordinated GPU detection state management
  const {
    selectedDevice,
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
  const allModelsForTable = [...runnableModels, ...incompatibleModels];

  return (
    <OnboardingStepLayout className="text-center">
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

          <GpuInfoCard
            gpu={selectedDevice}
            variant="detailed"
            className="mb-6"
            data-testid="gpu-info-card"
            badge={
              detectionSource !== 'auto' ? (
                <span
                  className="text-xs px-2 py-0.5 rounded bg-status-paused/20 text-status-paused"
                  data-testid="gpu-manual-badge"
                >
                  {detectionSource === 'manual' ? 'Manual' : 'Default'}
                </span>
              ) : undefined
            }
            warning={
              detectionSource !== 'auto' ? (
                <div
                  className="p-3 rounded-lg bg-status-paused/10 border border-status-paused/20"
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
              ) : undefined
            }
          />

          {/* Model Compatibility Table */}
          <div className="text-left mb-6">
            <h4 className="text-sm font-semibold text-comqute-text mb-3">Model Compatibility</h4>
            <ModelTable
              columns={COMPATIBILITY_COLUMNS}
              items={allModelsForTable}
              keyExtractor={(m) => m.id}
              renderCell={renderCompatibilityCell}
              sectionDivider={
                incompatibleModels.length > 0
                  ? { label: 'Requires More VRAM', afterIndex: runnableModels.length }
                  : undefined
              }
              rowClassName={(model) =>
                model.compatibility === 'incompatible' ? 'opacity-50' : ''
              }
            />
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
    </OnboardingStepLayout>
  );
}
