import { useState, useEffect, useMemo } from 'react';
import { useWorkerStore } from '@/stores';

/**
 * Gaming mode countdown display format options
 */
export interface GamingModeCountdownFormat {
  /** Countdown string like "1h 47m" or "45m 30s" */
  countdown: string;
  /** Exact resume time like "7:30 PM" */
  resumeTime: string;
  /** Total remaining milliseconds */
  remainingMs: number;
  /** Total remaining minutes (rounded up) */
  remainingMinutes: number;
  /** Whether gaming mode is currently active */
  isActive: boolean;
  /** The exact timestamp when gaming mode expires */
  expiresAt: number | null;
}

/**
 * Format remaining time into human-readable countdown string.
 * Shows hours and minutes if > 1 hour, otherwise minutes and seconds.
 */
function formatCountdown(remainingMs: number): string {
  if (remainingMs <= 0) return '0m';

  const totalSeconds = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

/**
 * Format expiration timestamp to local time string.
 * Shows time like "7:30 PM" in user's locale.
 */
function formatResumeTime(expiresAt: number): string {
  const date = new Date(expiresAt);
  return date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Hook that provides real-time countdown for gaming mode.
 *
 * Updates every second when gaming mode is active to provide:
 * - Human-readable countdown string ("1h 47m" or "45m 30s")
 * - Exact resume time in local format ("7:30 PM")
 * - Raw remaining milliseconds for custom formatting
 *
 * Also handles automatic gaming mode expiration checking.
 *
 * @returns Gaming mode countdown information
 *
 * @example
 * ```tsx
 * function GamingModeDisplay() {
 *   const { isActive, countdown, resumeTime } = useGamingModeCountdown();
 *
 *   if (!isActive) return null;
 *
 *   return (
 *     <div>
 *       <p>Earnings resume in {countdown}</p>
 *       <p>or at {resumeTime}</p>
 *     </div>
 *   );
 * }
 * ```
 */
export function useGamingModeCountdown(): GamingModeCountdownFormat {
  const isGamingMode = useWorkerStore((s) => s.isGamingMode);
  const gamingModeUntil = useWorkerStore((s) => s.gamingModeUntil);
  const checkGamingModeExpiration = useWorkerStore((s) => s.checkGamingModeExpiration);

  // Track current time for countdown calculations
  const [now, setNow] = useState(Date.now());

  // Update every second when gaming mode is active
  useEffect(() => {
    if (!isGamingMode || !gamingModeUntil) {
      return;
    }

    const interval = setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);

      // Check if gaming mode has expired
      if (currentTime >= gamingModeUntil) {
        checkGamingModeExpiration();
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isGamingMode, gamingModeUntil, checkGamingModeExpiration]);

  // Calculate countdown values
  const countdownData = useMemo((): GamingModeCountdownFormat => {
    if (!isGamingMode || !gamingModeUntil) {
      return {
        countdown: '',
        resumeTime: '',
        remainingMs: 0,
        remainingMinutes: 0,
        isActive: false,
        expiresAt: null,
      };
    }

    const remainingMs = Math.max(0, gamingModeUntil - now);
    const remainingMinutes = Math.ceil(remainingMs / 60000);

    return {
      countdown: formatCountdown(remainingMs),
      resumeTime: formatResumeTime(gamingModeUntil),
      remainingMs,
      remainingMinutes,
      isActive: true,
      expiresAt: gamingModeUntil,
    };
  }, [isGamingMode, gamingModeUntil, now]);

  return countdownData;
}
