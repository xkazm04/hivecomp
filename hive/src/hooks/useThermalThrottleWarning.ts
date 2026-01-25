import { useEffect, useRef, useMemo } from 'react';
import { useEventSubscription } from '@/hooks/useEventSubscription';
import { useAlertStore, useThermalThrottleAlerts } from '@/stores/alert-store';
import { useGpuStore, getSelectedDeviceId } from '@/stores/gpu-store';
import { getSmartDefaults } from '@/lib/gpu-smart-defaults';
import { createLogger } from '@/lib/logger';
import type { ThermalThrottlePayload, GpuStatsPayload } from '@/types/events';

const logger = createLogger('useThermalThrottleWarning');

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
 * Hook that monitors GPU temperature and detects thermal throttling.
 *
 * This hook:
 * 1. Listens to GPU stats events for real-time temperature monitoring
 * 2. Detects when temperature exceeds the GPU-specific hardMax threshold
 * 3. Creates thermal throttle alerts when conditions are met
 * 4. Tracks throttle duration for severity escalation
 *
 * The hook should be used at the app root level (e.g., DashboardLayout)
 * to ensure thermal throttle events are always captured.
 */
export function useThermalThrottleWarning(): void {
  const addAlert = useAlertStore((state) => state.addThermalAlert);
  const gpuState = useGpuStore();
  const selectedDevice = gpuState.selectedDevice;
  const selectedDeviceId = getSelectedDeviceId(gpuState);

  // Track throttle state for duration calculation
  const throttleStartRef = useRef<number | null>(null);
  const lastAlertTimeRef = useRef<number>(0);

  // Get GPU-specific temperature thresholds
  const smartDefaults = getSmartDefaults(selectedDevice);
  const hardMaxTemp = smartDefaults.temperature.hardMax;
  const warningTemp = smartDefaults.temperature.limit;

  // Subscribe to GPU stats for real-time monitoring
  const { data: gpuStats } = useEventSubscription('gpu:stats', DEFAULT_GPU_STATS);

  // Monitor temperature and detect throttling conditions
  useEffect(() => {
    const currentTemp = gpuStats.temperature;
    const now = Date.now();

    // Debounce alerts - don't alert more than once per 30 seconds
    const timeSinceLastAlert = now - lastAlertTimeRef.current;
    const canAlert = timeSinceLastAlert >= 30000;

    // Check if we're in a throttle condition
    const isThrottling = currentTemp >= hardMaxTemp;
    const isWarning = currentTemp >= warningTemp && currentTemp < hardMaxTemp;

    if (isThrottling || isWarning) {
      // Start or continue throttle tracking
      if (throttleStartRef.current === null) {
        throttleStartRef.current = now;
        logger.warn(
          `Thermal ${isThrottling ? 'throttle' : 'warning'} detected: ${currentTemp}°C (threshold: ${hardMaxTemp}°C)`
        );
      }

      const durationSeconds = Math.floor((now - throttleStartRef.current) / 1000);

      // Alert conditions:
      // 1. Throttling just started (first detection)
      // 2. Every 30 seconds while throttling
      // 3. When transitioning from warning to throttle
      if (canAlert) {
        // Estimate performance impact based on temperature delta
        const tempDelta = Math.max(0, currentTemp - warningTemp);
        const maxDelta = hardMaxTemp - warningTemp;
        const performanceImpact = Math.min(
          50,
          Math.round((tempDelta / maxDelta) * 30) + (isThrottling ? 20 : 0)
        );

        const payload: ThermalThrottlePayload = {
          temperature_celsius: currentTemp,
          threshold_celsius: hardMaxTemp,
          is_throttling: isThrottling,
          gpu_name: selectedDevice?.name ?? 'GPU',
          timestamp: now,
          duration_seconds: durationSeconds,
          performance_impact_percent: performanceImpact,
        };

        if (isThrottling) {
          logger.error(
            `GPU THERMAL THROTTLE: ${currentTemp}°C exceeds max safe temp ${hardMaxTemp}°C! ` +
              `Duration: ${durationSeconds}s, Impact: ~${performanceImpact}%`
          );
        } else {
          logger.warn(
            `GPU temperature elevated: ${currentTemp}°C approaching limit ${hardMaxTemp}°C. ` +
              `Consider improving cooling.`
          );
        }

        addAlert(payload);
        lastAlertTimeRef.current = now;
      }
    } else {
      // Temperature is below warning threshold - reset tracking
      if (throttleStartRef.current !== null) {
        const totalDuration = Math.floor((now - throttleStartRef.current) / 1000);
        logger.log(`Thermal throttle condition resolved after ${totalDuration}s`);
        throttleStartRef.current = null;
      }
    }
  }, [gpuStats.temperature, hardMaxTemp, warningTemp, selectedDevice?.name, addAlert]);
}

/**
 * Returns the current thermal throttle state for display purposes.
 */
export function useThermalThrottleState() {
  const { alerts, showBanner, throttleDuration, lastOccurrenceAt, dismissAlert, dismissAll } =
    useThermalThrottleAlerts();

  // Get undismissed alerts - memoized to prevent infinite loops
  const activeAlerts = useMemo(() => alerts.filter((a) => !a.dismissed), [alerts]);

  // Get the most severe active alert - memoized to prevent infinite loops
  const mostSevereAlert = useMemo(() => {
    return activeAlerts.reduce<(typeof alerts)[0] | null>((most, current) => {
      if (!most) return current;
      if (current.severity === 'critical' && most.severity !== 'critical') return current;
      if (current.temperature_celsius > most.temperature_celsius) return current;
      return most;
    }, null);
  }, [activeAlerts]);

  // Memoize computed values
  const hasActiveAlerts = useMemo(() => activeAlerts.length > 0, [activeAlerts]);
  const isActivelyThrottling = useMemo(
    () => mostSevereAlert?.is_throttling ?? false,
    [mostSevereAlert]
  );

  // Return memoized object - only recreate when primitive dependencies change
  return useMemo(
    () => ({
      alerts,
      activeAlerts,
      showBanner,
      hasActiveAlerts,
      throttleDuration,
      lastOccurrenceAt,
      mostSevereAlert,
      isActivelyThrottling,
      dismissAlert,
      dismissAll,
    }),
    [
      alerts,
      activeAlerts,
      showBanner,
      hasActiveAlerts,
      throttleDuration,
      lastOccurrenceAt,
      mostSevereAlert,
      isActivelyThrottling,
      dismissAlert,
      dismissAll,
    ]
  );
}
