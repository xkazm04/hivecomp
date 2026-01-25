import { useEventCallback } from '@/hooks/useEventSubscription';
import { useBufferOverflowStore } from '@/stores';
import { createLogger } from '@/lib/logger';
import type { BufferOverflowPayload } from '@/types/events';

const logger = createLogger('useBufferOverflowAlert');

/**
 * Hook that listens for buffer overflow events and adds them to the store.
 *
 * Buffer overflow is a critical event that occurs when:
 * 1. The result buffer exceeds capacity (default 100 items)
 * 2. Usually during extended network outages
 * 3. Dropped successful jobs represent lost earnings
 *
 * This hook should be used at the app root level (e.g., DashboardLayout)
 * to ensure buffer overflow events are always captured.
 */
export function useBufferOverflowAlert(): void {
  const addAlert = useBufferOverflowStore((state) => state.addAlert);

  useEventCallback<'buffer:overflow'>(
    'buffer:overflow',
    (payload: BufferOverflowPayload) => {
      // Log critical warning
      if (payload.was_successful) {
        logger.error(
          `CRITICAL: Completed job ${payload.dropped_job_id} dropped due to buffer overflow! ` +
            `This represents lost earnings. Total dropped this session: ${payload.total_dropped_this_session}. ` +
            `Persisted to disk: ${payload.persisted_to_disk}`
        );
      } else {
        logger.warn(
          `Failed job ${payload.dropped_job_id} dropped due to buffer overflow. ` +
            `Total dropped: ${payload.total_dropped_this_session}`
        );
      }

      // Add to store for UI display
      addAlert(payload);
    },
    { listenToCustomEvents: true }
  );
}

/**
 * Returns the current buffer overflow state for display purposes.
 */
export function useBufferOverflowState() {
  const alerts = useBufferOverflowStore((state) => state.alerts);
  const showBanner = useBufferOverflowStore((state) => state.showBanner);
  const totalDropped = useBufferOverflowStore((state) => state.totalDropped);
  const successfulDropped = useBufferOverflowStore((state) => state.successfulDropped);
  const dismissAlert = useBufferOverflowStore((state) => state.dismissAlert);
  const dismissAll = useBufferOverflowStore((state) => state.dismissAll);

  // Get undismissed alerts
  const activeAlerts = alerts.filter((a) => !a.dismissed);
  const hasActiveAlerts = activeAlerts.length > 0;

  return {
    alerts,
    activeAlerts,
    showBanner,
    hasActiveAlerts,
    totalDropped,
    successfulDropped,
    dismissAlert,
    dismissAll,
  };
}
