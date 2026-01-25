import { useEffect, useRef } from 'react';
import { useWorkerStore } from '@/stores';

/**
 * Interval for periodic daily stats check (1 minute)
 */
const CHECK_INTERVAL_MS = 60 * 1000;

/**
 * Hook that manages automatic daily stats reset.
 *
 * This hook should be used at the app root level to ensure daily stats
 * are properly reset at midnight in the user's local timezone.
 *
 * Features:
 * - Performs startup sync on mount (handles app not running at midnight, DST, timezone changes)
 * - Checks periodically every minute
 * - Handles visibility change (when user returns to app)
 * - Handles system wake from sleep
 * - DST-aware using date string comparison AND elapsed time checks
 * - Handles backward clock jumps (clock adjustment, DST fall-back)
 *
 * @example
 * ```tsx
 * function App() {
 *   useDailyStatsManager();
 *   return <YourApp />;
 * }
 * ```
 */
export function useDailyStatsManager(): void {
  const lastCheckRef = useRef<number>(Date.now());
  const initializedRef = useRef(false);

  useEffect(() => {
    // Only run once on mount - use getState() to avoid selector instability
    if (initializedRef.current) return;
    initializedRef.current = true;

    const { syncDailyStatsOnStartup } = useWorkerStore.getState();

    // Perform startup sync on mount - this is more thorough than checkAndResetDailyStats
    // and handles scenarios where app wasn't running at midnight, timezone changes, etc.
    syncDailyStatsOnStartup();

    // Set up periodic check
    const intervalId = setInterval(() => {
      useWorkerStore.getState().checkAndResetDailyStats();
      lastCheckRef.current = Date.now();
    }, CHECK_INTERVAL_MS);

    // Handle visibility change (user returns to app)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        // Check if significant time has passed (handles sleep/wake)
        const timeSinceLastCheck = Date.now() - lastCheckRef.current;
        if (timeSinceLastCheck > CHECK_INTERVAL_MS) {
          useWorkerStore.getState().checkAndResetDailyStats();
          lastCheckRef.current = Date.now();
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Handle focus (additional trigger for returning to app)
    const handleFocus = () => {
      const timeSinceLastCheck = Date.now() - lastCheckRef.current;
      if (timeSinceLastCheck > CHECK_INTERVAL_MS) {
        useWorkerStore.getState().checkAndResetDailyStats();
        lastCheckRef.current = Date.now();
      }
    };

    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, []); // Empty dependency array - only run once on mount
}
