import { useEventCallback } from '@/hooks/useEventSubscription';
import { useAvailabilityMismatchStore } from '@/stores';
import { createLogger } from '@/lib/logger';
import type { WorkerAvailabilityMismatchPayload } from '@/types/events';

const logger = createLogger('useAvailabilityMismatchAlert');

/**
 * Hook that listens for worker availability mismatch events and adds them to the store.
 *
 * Availability mismatch is a warning event that occurs when:
 * 1. Heartbeat state validation fails
 * 2. The worker silently reports as unavailable to the coordinator
 * 3. The UI may show idle/available status while no jobs arrive
 *
 * This hook should be used at the app root level (e.g., DashboardLayout)
 * to ensure availability mismatch events are always captured.
 */
export function useAvailabilityMismatchAlert(): void {
  const addAlert = useAvailabilityMismatchStore((state) => state.addAlert);

  useEventCallback<'worker:availability-mismatch'>(
    'worker:availability-mismatch',
    (payload: WorkerAvailabilityMismatchPayload) => {
      // Log warning
      logger.warn(
        `Worker availability mismatch detected! ` +
          `UI shows: "${payload.ui_status}", but reported: "${payload.reported_status}". ` +
          `Reason: ${payload.reason}. ` +
          `Occurrence #${payload.occurrence_count} this session.`
      );

      // Add to store for UI display
      addAlert(payload);
    },
    { listenToCustomEvents: true }
  );
}

/**
 * Returns the current availability mismatch state for display purposes.
 */
export function useAvailabilityMismatchState() {
  const alerts = useAvailabilityMismatchStore((state) => state.alerts);
  const showBanner = useAvailabilityMismatchStore((state) => state.showBanner);
  const totalOccurrences = useAvailabilityMismatchStore((state) => state.totalOccurrences);
  const lastOccurrenceAt = useAvailabilityMismatchStore((state) => state.lastOccurrenceAt);
  const dismissAlert = useAvailabilityMismatchStore((state) => state.dismissAlert);
  const dismissAll = useAvailabilityMismatchStore((state) => state.dismissAll);

  // Get undismissed alerts
  const activeAlerts = alerts.filter((a) => !a.dismissed);
  const hasActiveAlerts = activeAlerts.length > 0;

  return {
    alerts,
    activeAlerts,
    showBanner,
    hasActiveAlerts,
    totalOccurrences,
    lastOccurrenceAt,
    dismissAlert,
    dismissAll,
  };
}
