import { useCallback } from 'react';
import { getSeverityTokens } from '@/lib/alert-severity-styles';
import { useAvailabilityMismatchState } from '@/hooks/useAvailabilityMismatchAlert';
import type { AvailabilityMismatchAlert as AvailabilityMismatchAlertType } from '@/stores';

/**
 * Warning icon for availability mismatch alerts
 */
function WarningIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
      />
    </svg>
  );
}

/**
 * Clock/idle icon to represent lost job time
 */
function IdleTimeIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

interface AlertItemProps {
  alert: AvailabilityMismatchAlertType;
  onDismiss: (id: string) => void;
}

function AlertItem({ alert, onDismiss }: AlertItemProps) {
  const timestamp = new Date(alert.timestamp * 1000).toLocaleTimeString();
  // availability mismatch is always a warning-severity (amber) alert
  const tokens = getSeverityTokens('warning');

  return (
    <div
      className={`flex items-start gap-3 p-3 rounded-lg border ${tokens.bg}`}
      data-testid={`availability-mismatch-alert-${alert.id}`}
    >
      <div className="flex-shrink-0">
        <IdleTimeIcon className={`w-5 h-5 ${tokens.icon}`} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-fluid-xs font-medium text-amber-300">Status Mismatch</span>
          <span className="text-[10px] text-amber-400/60">{timestamp}</span>
        </div>
        <p className="text-fluid-xs text-white/70 mt-0.5 truncate">{alert.reason}</p>
        <div className="flex items-center gap-2 mt-1 text-[10px] text-amber-400/80">
          <span>
            UI: <strong className="text-amber-300">{alert.ui_status}</strong>
          </span>
          <span className="text-amber-500/50">→</span>
          <span>
            Reported: <strong className="text-amber-300">{alert.reported_status}</strong>
          </span>
        </div>
      </div>
      <button
        onClick={() => onDismiss(alert.id)}
        className="flex-shrink-0 p-1 rounded hover:bg-white/10 transition-colors"
        aria-label="Dismiss alert"
        data-testid={`dismiss-mismatch-alert-${alert.id}-btn`}
      >
        <svg
          className="w-4 h-4 text-white/40 hover:text-white/60"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M6 18L18 6M6 6l12 12"
          />
        </svg>
      </button>
    </div>
  );
}

/**
 * Prominent banner component for worker availability mismatch warnings.
 *
 * This component displays a warning banner when heartbeat state validation
 * fails and the worker silently reports as unavailable to the coordinator.
 *
 * The banner includes:
 * - Visual warning indicator with pulsing animation
 * - Count of mismatch occurrences
 * - Individual alert items with details
 * - Explanation of why jobs aren't arriving
 * - Dismiss functionality
 */
export function AvailabilityMismatchAlert() {
  const { activeAlerts, showBanner, totalOccurrences, dismissAlert, dismissAll } =
    useAvailabilityMismatchState();

  const handleDismissAll = useCallback(() => {
    dismissAll();
  }, [dismissAll]);

  if (!showBanner || activeAlerts.length === 0) {
    return null;
  }

  return (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-full max-w-md"
      role="alert"
      aria-live="polite"
      data-testid="availability-mismatch-banner"
    >
      <div
        className="
          relative overflow-hidden rounded-xl shadow-2xl
          bg-gradient-to-br from-amber-600/95 to-amber-900/95
          border border-amber-400/30 backdrop-blur-lg
        "
      >
        {/* Pulsing warning indicator */}
        <div className="absolute inset-0 bg-amber-500/20 animate-pulse pointer-events-none" />

        {/* Header */}
        <div className="relative px-4 pt-4 pb-2">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-500/30">
              <WarningIcon className="w-6 h-6 text-white" />
            </div>
            <div className="flex-1">
              <h3 className="text-fluid-sm font-bold text-white uppercase tracking-wide">
                Warning: Not Receiving Jobs
              </h3>
              <p className="text-fluid-xs text-amber-200/80 mt-0.5">
                Worker state validation failed - reporting as unavailable
              </p>
            </div>
            <button
              onClick={handleDismissAll}
              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
              aria-label="Dismiss all alerts"
              data-testid="dismiss-all-mismatch-alerts-btn"
            >
              <svg
                className="w-5 h-5 text-white/60 hover:text-white"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="relative px-4 py-2">
          <div className="flex items-center gap-4 text-fluid-xs">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/10">
              <span className="text-white/60">Occurrences:</span>
              <span className="font-bold text-white">{totalOccurrences}</span>
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/30">
              <IdleTimeIcon className="w-4 h-4 text-amber-300" />
              <span className="text-amber-200/80">Lost Earnings Potential</span>
            </div>
          </div>
        </div>

        {/* Alert list */}
        <div className="relative px-4 pb-3 max-h-48 overflow-y-auto">
          <div className="space-y-2">
            {activeAlerts.slice(0, 3).map((alert) => (
              <AlertItem key={alert.id} alert={alert} onDismiss={dismissAlert} />
            ))}
            {activeAlerts.length > 3 && (
              <p className="text-fluid-xs text-center text-amber-300/60 py-1">
                +{activeAlerts.length - 3} more alerts
              </p>
            )}
          </div>
        </div>

        {/* Help text */}
        <div className="relative px-4 py-3 border-t border-amber-500/20 bg-amber-950/30">
          <p className="text-[11px] text-amber-200/60">
            Your worker is reporting as unavailable to the coordinator due to a state validation
            issue.
            <strong className="text-amber-200/80">
              {' '}
              Check that you have at least one model installed and enabled.
            </strong>
          </p>
        </div>
      </div>
    </div>
  );
}

export default AvailabilityMismatchAlert;
