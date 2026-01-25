import { useEffect, useCallback, useRef, useState, useMemo } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { CircularGauge } from '@/components/ui/CircularGauge';
import { MorphingNumber } from '@/components/ui/MorphingNumber';
import { Sparkline } from '@/components/ui/Sparkline';
import { SkeletonGpuStats } from '@/components/ui/Skeleton';
import { useGpuStore, getSelectedDeviceId, getSelectedDeviceVram } from '@/stores';
import { invoke } from '@/lib/tauri';
import { useEventSubscription, useMultiSparklineBuffer } from '@/hooks';
import { createLogger } from '@/lib/logger';
import { isDefined } from '@/lib/type-guards';
import type { GpuStatsPayload } from '@/types/events';
import type { GpuVendor } from '@/types/gpu';

/** Rust GpuInfo struct - matches src-tauri/src/models/gpu.rs */
interface RustGpuInfo {
  id: string;
  name: string;
  vendor: GpuVendor;
  vram_mb: number;
  driver_version: string;
  cuda_cores: number | null;
  compute_units: number | null;
  is_compatible: boolean;
  compatibility_issues: string[];
}

const logger = createLogger('GpuStatsWidget');

/** Default GPU stats for initial state */
const DEFAULT_GPU_STATS: GpuStatsPayload = {
  temperature: 0,
  utilization_gpu: 0,
  utilization_memory: 0,
  memory_used_mb: 0,
  memory_total_mb: 0,
  power_draw_watts: 0,
  power_limit_watts: 0,
  fan_speed: 0,
  clock_core_mhz: 0,
  clock_memory_mhz: 0,
};

/**
 * Type guard to validate GpuStatsPayload.
 */
function isValidGpuStats(stats: unknown): stats is GpuStatsPayload {
  if (!stats || typeof stats !== 'object') return false;
  const s = stats as Record<string, unknown>;
  return (
    typeof s.temperature === 'number' &&
    typeof s.utilization_gpu === 'number' &&
    typeof s.utilization_memory === 'number' &&
    typeof s.memory_used_mb === 'number' &&
    typeof s.memory_total_mb === 'number'
  );
}

/** Number of data points to store in sparkline history (60 seconds at 1 update/sec) */
const SPARKLINE_BUFFER_SIZE = 60;

/** Keys for sparkline buffers */
const SPARKLINE_KEYS = ['temperature', 'utilization', 'vram'] as const;
type SparklineKey = (typeof SPARKLINE_KEYS)[number];

interface GpuStatsWidgetProps {
  prominence?: CardProminence;
}

export function GpuStatsWidget({ prominence }: GpuStatsWidgetProps) {
  const gpuState = useGpuStore();
  const { updateStats, setDevices, selectDevice } = gpuState;
  const selectedDeviceId = getSelectedDeviceId(gpuState);
  const selectedDeviceVram = getSelectedDeviceVram(gpuState);

  const [isLoading, setIsLoading] = useState(true);
  const [isDetectionComplete, setIsDetectionComplete] = useState(false);
  const monitoringStartedRef = useRef(false);
  const gpuDetectionAttemptedRef = useRef(false);

  // Sparkline history buffers - maintains last 60 data points for each metric
  const { buffers: sparklineBuffers, pushAll: pushSparklineData } =
    useMultiSparklineBuffer<SparklineKey>({
      keys: [...SPARKLINE_KEYS],
      maxLength: SPARKLINE_BUFFER_SIZE,
    });

  /**
   * Callback to sync stats to the global store and update sparkline data
   */
  const syncToStore = useCallback(
    (stats: GpuStatsPayload) => {
      setIsLoading(false);
      updateStats({
        gpuId: selectedDeviceId ?? 'default',
        temperatureCelsius: stats.temperature,
        utilizationPercent: stats.utilization_gpu,
        memoryUtilizationPercent: stats.utilization_memory,
        vramUsedMb: stats.memory_used_mb,
        vramFreeMb: stats.memory_total_mb - stats.memory_used_mb,
        fanSpeedPercent: stats.fan_speed,
        powerDrawWatts: stats.power_draw_watts,
        powerLimitWatts: stats.power_limit_watts,
        timestamp: Date.now(),
      });

      // Calculate VRAM percentage for sparkline
      const memTotal =
        stats.memory_total_mb > 0
          ? stats.memory_total_mb
          : selectedDeviceVram > 0
            ? selectedDeviceVram
            : 8192;
      const vramPercent = memTotal > 0 ? Math.round((stats.memory_used_mb / memTotal) * 100) : 0;

      // Push new data points to sparkline buffers
      pushSparklineData({
        temperature: stats.temperature,
        utilization: stats.utilization_gpu,
        vram: vramPercent,
      });
    },
    [selectedDeviceId, selectedDeviceVram, updateStats, pushSparklineData]
  );

  /**
   * Subscribe to GPU stats events using type-safe hook.
   * The hook handles listener setup and cleanup automatically.
   */
  const { data: gpuStats, eventCount } = useEventSubscription('gpu:stats', DEFAULT_GPU_STATS, {
    onEvent: syncToStore,
    validate: isValidGpuStats,
  });

  /**
   * Ensure GPUs are detected before starting monitoring.
   * This handles the case where the dashboard is loaded directly without going through onboarding.
   */
  useEffect(() => {
    const ensureGpuDetection = async () => {
      // Only attempt detection once per component lifecycle
      if (gpuDetectionAttemptedRef.current) {
        return;
      }
      gpuDetectionAttemptedRef.current = true;

      try {
        // Detect GPUs and populate the backend state
        const gpus = await invoke<RustGpuInfo[]>('detect_gpus');
        logger.log('Detected GPUs:', gpus.length);

        if (gpus.length > 0) {
          // Update the store with detected devices (map Rust fields to TypeScript GpuDevice)
          setDevices(
            gpus.map((gpu) => ({
              id: gpu.id,
              name: gpu.name,
              vendor: gpu.vendor,
              vramTotalMb: gpu.vram_mb,
              vramUsedMb: 0, // Will be updated by stats
              computeCapability: null,
              driverVersion: gpu.driver_version,
              pciBusId: null,
            }))
          );

          // Auto-select the first compatible GPU if none selected
          if (!selectedDeviceId) {
            const compatibleGpu = gpus.find((g) => g.is_compatible) || gpus[0];
            selectDevice({
              id: compatibleGpu.id,
              name: compatibleGpu.name,
              vendor: compatibleGpu.vendor,
              vramTotalMb: compatibleGpu.vram_mb,
              vramUsedMb: 0,
              computeCapability: null,
              driverVersion: compatibleGpu.driver_version,
              pciBusId: null,
            });
            logger.log('Auto-selected GPU:', compatibleGpu.name);
          }
        }
        setIsDetectionComplete(true);
      } catch (err) {
        logger.error('Failed to detect GPUs:', err);
        setIsDetectionComplete(true); // Allow monitoring to proceed even on error
      }
    };

    ensureGpuDetection();
  }, [setDevices, selectDevice, selectedDeviceId]);

  /**
   * Fetch initial stats and start/stop backend monitoring.
   * This is separate from event subscription as it manages backend state.
   * Waits for GPU detection to complete before starting monitoring.
   */
  useEffect(() => {
    // Don't start monitoring until GPU detection is complete
    if (!isDetectionComplete) {
      return;
    }

    const startMonitoring = async () => {
      try {
        // Fetch initial stats immediately
        const stats = await invoke<GpuStatsPayload | null>('fetch_gpu_stats', {
          gpuId: selectedDeviceId,
        });

        if (isDefined(stats) && isValidGpuStats(stats)) {
          syncToStore(stats);
        } else {
          setIsLoading(false);
        }

        // Start event-driven monitoring on the backend
        // Only start if not already running
        if (!monitoringStartedRef.current) {
          monitoringStartedRef.current = true;
          await invoke('start_gpu_monitoring', {
            gpuId: selectedDeviceId,
          });
          logger.log('GPU stats event monitoring started');
        }
      } catch (err) {
        logger.error('Failed to start GPU stats monitoring:', err);
        setIsLoading(false);
      }
    };

    startMonitoring();

    // Cleanup: stop backend monitoring when component unmounts
    return () => {
      if (monitoringStartedRef.current) {
        monitoringStartedRef.current = false;
        invoke('stop_gpu_monitoring').catch((err) => {
          logger.error('Failed to stop GPU monitoring:', err);
        });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDetectionComplete, selectedDeviceId]);

  // Use gpuStats from event subscription (has received events) or defaults
  const hasReceivedData = eventCount > 0;
  const temperature = gpuStats.temperature;
  const utilization = gpuStats.utilization_gpu;
  const memoryUsedMb = gpuStats.memory_used_mb;
  // Use fallback chain: gpuStats -> selectedDevice VRAM -> default 8192
  const memoryTotalMb =
    gpuStats.memory_total_mb > 0
      ? gpuStats.memory_total_mb
      : selectedDeviceVram > 0
        ? selectedDeviceVram
        : 8192;
  const memoryPercent = memoryTotalMb > 0 ? Math.round((memoryUsedMb / memoryTotalMb) * 100) : 0;

  // Responsive sizing based on prominence - column layout uses smaller gauges
  const isCompact = prominence === 'secondary' || prominence === 'tertiary';
  const gaugeSize = isCompact ? 40 : 48;
  const sparklineHeight = isCompact ? 20 : 24;

  // Determine GPU status for header
  const gpuStatus = useMemo(() => {
    if (temperature > 80 || utilization > 95) return 'warning';
    if (hasReceivedData) return 'active';
    return 'idle';
  }, [temperature, utilization, hasReceivedData]);

  return (
    <Card
      className="h-full"
      prominence={prominence}
      data-testid="gpu-stats-widget"
      role="region"
      aria-label="GPU performance monitor"
      aria-roledescription="gpu-monitor"
      aria-live="polite"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-density-xs text-fluid-base">
          GPU Status
        </CardTitle>
      </CardHeader>
      <CardContent className="overflow-auto scrollbar-thin">
        {isLoading && !hasReceivedData ? (
          <SkeletonGpuStats />
        ) : (
          <>
            <SectionHeader label="Performance" status={gpuStatus} compact />
            <div className="flex flex-col gap-2" data-testid="gpu-stats-gauges">
              {/* Temperature Row */}
              <div className="flex items-center gap-3">
                <CircularGauge
                  value={temperature}
                  max={100}
                  size={gaugeSize}
                  variant={temperature > 80 ? 'danger' : temperature > 70 ? 'warning' : 'success'}
                  testId="gpu-temp-gauge"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] text-gray-500 uppercase tracking-wide">Temperature</span>
                    <span className="text-fluid-sm font-mono font-medium text-white">
                      <MorphingNumber
                        value={temperature}
                        format={(v) => `${v}°C`}
                        data-testid="gpu-temp-value"
                      />
                    </span>
                  </div>
                  <Sparkline
                    data={sparklineBuffers.temperature.data}
                    height={sparklineHeight}
                    variant={temperature > 80 ? 'danger' : temperature > 70 ? 'warning' : 'success'}
                    min={0}
                    max={100}
                    testId="gpu-temp-sparkline"
                  />
                </div>
              </div>

              {/* Utilization Row */}
              <div className="flex items-center gap-3">
                <CircularGauge
                  value={utilization}
                  max={100}
                  size={gaugeSize}
                  testId="gpu-load-gauge"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] text-gray-500 uppercase tracking-wide">GPU Load</span>
                    <span className="text-fluid-sm font-mono font-medium text-white">
                      <MorphingNumber
                        value={utilization}
                        format={(v) => `${v}%`}
                        data-testid="gpu-load-value"
                      />
                    </span>
                  </div>
                  <Sparkline
                    data={sparklineBuffers.utilization.data}
                    height={sparklineHeight}
                    variant="default"
                    min={0}
                    max={100}
                    testId="gpu-load-sparkline"
                  />
                </div>
              </div>

              {/* VRAM Row */}
              <div className="flex items-center gap-3">
                <CircularGauge
                  value={memoryPercent}
                  max={100}
                  size={gaugeSize}
                  testId="gpu-vram-gauge"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] text-gray-500 uppercase tracking-wide">VRAM</span>
                    <span className="text-fluid-sm font-mono font-medium text-white">
                      <MorphingNumber
                        value={memoryPercent}
                        format={(v) => `${v}%`}
                        data-testid="gpu-vram-value"
                      />
                    </span>
                  </div>
                  <Sparkline
                    data={sparklineBuffers.vram.data}
                    height={sparklineHeight}
                    variant="default"
                    min={0}
                    max={100}
                    testId="gpu-vram-sparkline"
                  />
                </div>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
