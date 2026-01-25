import { useEffect, useState, useRef, useCallback } from 'react';
import { useWorkerStore, useEarningsStore } from '@/stores';

/**
 * Activity glow states based on worker activity
 */
export type ActivityGlowState = 'none' | 'idle' | 'working' | 'earning-burst';

/**
 * Configuration for the activity glow system
 */
interface ActivityGlowConfig {
  /** Threshold in cents for detecting high-earning events (default: 10 = $0.10) */
  earningBurstThreshold: number;
  /** Duration in ms for the earning burst animation (default: 1000) */
  earningBurstDuration: number;
  /** Minimum interval between earning bursts in ms (default: 2000) */
  earningBurstCooldown: number;
}

const DEFAULT_CONFIG: ActivityGlowConfig = {
  earningBurstThreshold: 10, // $0.10 triggers burst
  earningBurstDuration: 1000,
  earningBurstCooldown: 2000,
};

/**
 * Hook that provides activity glow state based on worker status and earnings.
 *
 * Glow states:
 * - 'none': Worker is paused, gaming mode, or offline
 * - 'idle': Worker is idle, waiting for work (subtle 5px cyan glow)
 * - 'working': Worker is actively processing (15px pulsing cyan glow)
 * - 'earning-burst': High earning event detected (brief fuchsia highlight)
 *
 * @param config - Optional configuration overrides
 * @returns Current glow state and CSS class helpers
 */
export function useActivityGlow(config?: Partial<ActivityGlowConfig>) {
  const { earningBurstThreshold, earningBurstDuration, earningBurstCooldown } = {
    ...DEFAULT_CONFIG,
    ...config,
  };

  const workerStatus = useWorkerStore((s) => s.status);
  const todayCents = useEarningsStore((s) => s.todayCents);

  const [glowState, setGlowState] = useState<ActivityGlowState>('none');
  const [isEarningBurst, setIsEarningBurst] = useState(false);

  // Track previous earnings to detect increases
  const prevEarningsRef = useRef(todayCents);
  const lastBurstTimeRef = useRef(0);
  const burstTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Determine base glow state from worker status
  const getBaseGlowState = useCallback((): ActivityGlowState => {
    switch (workerStatus) {
      case 'working':
        return 'working';
      case 'idle':
      case 'initializing':
        return 'idle';
      case 'paused':
      case 'gaming':
      case 'disabled':
      case 'error':
      case 'constraintviolation':
      default:
        return 'none';
    }
  }, [workerStatus]);

  // Detect high-earning events - only trigger on earnings increase
  // This effect responds to external earnings changes and triggers burst animations
  useEffect(() => {
    const earningsIncrease = todayCents - prevEarningsRef.current;
    const now = Date.now();

    // Only update ref and check burst if earnings increased
    if (earningsIncrease > 0) {
      prevEarningsRef.current = todayCents;

      // Check if we have a significant earnings increase and cooldown has passed
      if (
        earningsIncrease >= earningBurstThreshold &&
        now - lastBurstTimeRef.current > earningBurstCooldown &&
        workerStatus === 'working'
      ) {
        // Trigger earning burst - this is responding to external state change (earnings)
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Intentional: responding to external earnings change
        setIsEarningBurst(true);
        lastBurstTimeRef.current = now;

        // Clear any existing timeout
        if (burstTimeoutRef.current) {
          clearTimeout(burstTimeoutRef.current);
        }

        // Reset burst state after duration
        burstTimeoutRef.current = setTimeout(() => {
          setIsEarningBurst(false);
        }, earningBurstDuration);
      }
    }

    return () => {
      if (burstTimeoutRef.current) {
        clearTimeout(burstTimeoutRef.current);
      }
    };
  }, [todayCents, workerStatus, earningBurstThreshold, earningBurstDuration, earningBurstCooldown]);

  // Compute glow state directly from isEarningBurst and workerStatus
  // Use useMemo-like pattern to avoid unnecessary state updates
  const computedGlowState: ActivityGlowState = isEarningBurst
    ? 'earning-burst'
    : getBaseGlowState();

  // Sync glowState with computed value in effect - responding to state derivation
  useEffect(() => {
    if (glowState !== computedGlowState) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Intentional: syncing derived state
      setGlowState(computedGlowState);
    }
  }, [computedGlowState, glowState]);

  // Generate CSS class names for the current state
  const getGlowClass = useCallback((): string => {
    switch (glowState) {
      case 'idle':
        return 'activity-glow-idle';
      case 'working':
        return 'activity-glow-working';
      case 'earning-burst':
        return 'activity-glow-earning-burst';
      default:
        return 'activity-glow-none';
    }
  }, [glowState]);

  const getBorderGlowClass = useCallback((): string => {
    switch (glowState) {
      case 'idle':
        return 'activity-border-glow-idle';
      case 'working':
        return 'activity-border-glow-working';
      case 'earning-burst':
        return 'activity-border-glow-earning-burst';
      default:
        return 'activity-border-glow-none';
    }
  }, [glowState]);

  const getPanelGlowClass = useCallback((): string => {
    switch (glowState) {
      case 'idle':
        return 'activity-panel-glow glow-idle';
      case 'working':
        return 'activity-panel-glow glow-working';
      case 'earning-burst':
        return 'activity-panel-glow glow-earning-burst';
      default:
        return '';
    }
  }, [glowState]);

  // Trigger a manual earning burst (for testing or external triggers)
  const triggerEarningBurst = useCallback(() => {
    const now = Date.now();
    if (now - lastBurstTimeRef.current > earningBurstCooldown) {
      setIsEarningBurst(true);
      lastBurstTimeRef.current = now;

      if (burstTimeoutRef.current) {
        clearTimeout(burstTimeoutRef.current);
      }

      burstTimeoutRef.current = setTimeout(() => {
        setIsEarningBurst(false);
      }, earningBurstDuration);
    }
  }, [earningBurstDuration, earningBurstCooldown]);

  return {
    /** Current activity glow state */
    glowState,
    /** Whether an earning burst is currently active */
    isEarningBurst,
    /** CSS class for box-shadow glow effect */
    glowClass: getGlowClass(),
    /** CSS class for border glow effect */
    borderGlowClass: getBorderGlowClass(),
    /** CSS class for panel wrapper with pseudo-element glow */
    panelGlowClass: getPanelGlowClass(),
    /** Manually trigger an earning burst animation */
    triggerEarningBurst,
  };
}
