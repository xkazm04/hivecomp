/**
 * GpuStatsInline - Compact GPU stats for header/status bar
 *
 * Shows temperature, utilization, and VRAM in a compact inline format
 * suitable for the StatusHeader alongside ConnectionQualityIndicator.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Tooltip } from '@/components/ui/Tooltip';
import { useGpuStore, getSelectedDeviceId, getSelectedDeviceVram } from '@/stores';
import { invoke } from '@/lib/tauri';
import { useEventSubscription } from '@/hooks';
import { createLogger } from '@/lib/logger';
import { isDefined } from '@/lib/type-guards';
import type { GpuStatsPayload } from '@/types/events';
import { cn } from '@/lib/cn';

const logger = createLogger('GpuStatsInline');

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

/** Type guard to validate GpuStatsPayload */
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

/** Mini circular gauge for inline display */
function MiniGauge({
  value,
  max,
  size = 20,
  variant = 'default',
  label,
}: {
  value: number;
  max: number;
  size?: number;
  variant?: 'default' | 'success' | 'warning' | 'danger';
  label: string;
}) {
  const percent = Math.min((value / max) * 100, 100);
  const strokeWidth = 2;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percent / 100) * circumference;

  const variantColors = {
    default: 'stroke-cyan-400',
    success: 'stroke-green-400',
    warning: 'stroke-yellow-400',
    danger: 'stroke-red-400',
  };

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg
        className="transform -rotate-90"
        width={size}
        height={size}
        aria-label={`${label}: ${Math.round(percent)}%`}
      >
        {/* Background circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-gray-700"
        />
        {/* Progress circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className={cn('transition-all duration-300', variantColors[variant])}
        />
      </svg>
    </div>
  );
}

export function GpuStatsInline() {
  const gpuState = useGpuStore();
  const { updateStats } = gpuState;
  const selectedDeviceId = getSelectedDeviceId(gpuState);
  const selectedDeviceVram = getSelectedDeviceVram(gpuState);
  const selectedDevice = gpuState.selectedDevice;

  const [isInitialized, setIsInitialized] = useState(false);
  const monitoringStartedRef = useRef(false);

  /** Sync stats to the global store */
  const syncToStore = useCallback(
    (stats: GpuStatsPayload) => {
      setIsInitialized(true);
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
    },
    [selectedDeviceId, updateStats]
  );

  /** Subscribe to GPU stats events */
  const { data: gpuStats, eventCount } = useEventSubscription('gpu:stats', DEFAULT_GPU_STATS, {
    onEvent: syncToStore,
    validate: isValidGpuStats,
  });

  /** Fetch initial stats */
  useEffect(() => {
    const fetchInitialStats = async () => {
      try {
        const stats = await invoke<GpuStatsPayload | null>('fetch_gpu_stats', {
          gpuId: selectedDeviceId,
        });

        if (isDefined(stats) && isValidGpuStats(stats)) {
          syncToStore(stats);
        } else {
          setIsInitialized(true);
        }
      } catch (err) {
        logger.error('Failed to fetch GPU stats:', err);
        setIsInitialized(true);
      }
    };

    if (!monitoringStartedRef.current) {
      monitoringStartedRef.current = true;
      fetchInitialStats();
    }
  }, [selectedDeviceId, syncToStore]);

  const hasData = eventCount > 0 || isInitialized;
  const temperature = gpuStats.temperature;
  const utilization = gpuStats.utilization_gpu;
  const memoryUsedMb = gpuStats.memory_used_mb;
  const memoryTotalMb =
    gpuStats.memory_total_mb > 0
      ? gpuStats.memory_total_mb
      : selectedDeviceVram > 0
        ? selectedDeviceVram
        : 8192;
  const memoryPercent = memoryTotalMb > 0 ? Math.round((memoryUsedMb / memoryTotalMb) * 100) : 0;

  // Determine variants based on values
  const tempVariant = temperature > 80 ? 'danger' : temperature > 70 ? 'warning' : 'success';
  const loadVariant = utilization > 95 ? 'warning' : 'default';
  const vramVariant = memoryPercent > 90 ? 'danger' : memoryPercent > 80 ? 'warning' : 'default';

  // Tooltip content with detailed stats
  const tooltipContent = (
    <div className="text-xs space-y-1.5 min-w-[140px]">
      <div className="font-medium text-white border-b border-gray-700 pb-1 mb-1">
        {selectedDevice?.name || 'GPU'}
      </div>
      <div className="flex justify-between">
        <span className="text-gray-400">Temperature</span>
        <span className={cn('font-mono', tempVariant === 'danger' ? 'text-red-400' : tempVariant === 'warning' ? 'text-yellow-400' : 'text-green-400')}>
          {temperature}°C
        </span>
      </div>
      <div className="flex justify-between">
        <span className="text-gray-400">GPU Load</span>
        <span className="text-cyan-400 font-mono">{utilization}%</span>
      </div>
      <div className="flex justify-between">
        <span className="text-gray-400">VRAM</span>
        <span className={cn('font-mono', vramVariant === 'danger' ? 'text-red-400' : vramVariant === 'warning' ? 'text-yellow-400' : 'text-white')}>
          {Math.round(memoryUsedMb / 1024 * 10) / 10}/{Math.round(memoryTotalMb / 1024)}GB
        </span>
      </div>
      {gpuStats.power_draw_watts > 0 && (
        <div className="flex justify-between">
          <span className="text-gray-400">Power</span>
          <span className="text-white font-mono">{Math.round(gpuStats.power_draw_watts)}W</span>
        </div>
      )}
    </div>
  );

  if (!hasData) {
    return (
      <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-gray-800/50">
        <div className="w-5 h-5 rounded-full bg-gray-700 animate-pulse" />
        <span className="text-[10px] text-gray-500">GPU</span>
      </div>
    );
  }

  return (
    <Tooltip content={tooltipContent} placement="bottom">
      <div
        className="flex items-center gap-2 px-2 py-1 rounded-md bg-gray-800/50 hover:bg-gray-800/70 cursor-help transition-colors"
        data-testid="gpu-stats-inline"
        role="status"
        aria-label={`GPU: ${temperature}°C, ${utilization}% load, ${memoryPercent}% VRAM`}
      >
        {/* Temperature gauge */}
        <div className="flex items-center gap-1">
          <MiniGauge
            value={temperature}
            max={100}
            size={18}
            variant={tempVariant}
            label="Temperature"
          />
          <span className={cn(
            'text-[10px] font-mono',
            tempVariant === 'danger' ? 'text-red-400' : tempVariant === 'warning' ? 'text-yellow-400' : 'text-gray-400'
          )}>
            {temperature}°
          </span>
        </div>

        {/* Divider */}
        <div className="w-px h-3 bg-gray-700" />

        {/* Utilization gauge */}
        <div className="flex items-center gap-1">
          <MiniGauge
            value={utilization}
            max={100}
            size={18}
            variant={loadVariant}
            label="GPU Load"
          />
          <span className="text-[10px] font-mono text-gray-400">{utilization}%</span>
        </div>

        {/* Divider */}
        <div className="w-px h-3 bg-gray-700" />

        {/* VRAM gauge */}
        <div className="flex items-center gap-1">
          <MiniGauge
            value={memoryPercent}
            max={100}
            size={18}
            variant={vramVariant}
            label="VRAM"
          />
          <span className={cn(
            'text-[10px] font-mono',
            vramVariant === 'danger' ? 'text-red-400' : vramVariant === 'warning' ? 'text-yellow-400' : 'text-gray-400'
          )}>
            {memoryPercent}%
          </span>
        </div>
      </div>
    </Tooltip>
  );
}
