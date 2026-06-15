import { useCallback } from 'react';
import { getSeverityTokens } from '@/lib/alert-severity-styles';
import { useBufferOverflowState } from '@/hooks/useBufferOverflowAlert';
import type { BufferOverflowAlert as BufferOverflowAlertType } from '@/stores';

/**
 * Critical warning icon for buffer overflow alerts
 */
function CriticalWarningIcon({ className = 'w-6 h-6' }: { className?: string }) {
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
 * Money lost icon
 */
function EarningsAtRiskIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

/**
 * Disk saved icon
 */
function DiskSavedIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"
      />
    </svg>
  );
}

interface AlertItemProps {
  alert: BufferOverflowAlertType;
  onDismiss: (id: string) => void;
}

function AlertItem({ alert, onDismiss }: AlertItemProps) {
  const timestamp = new Date(alert.timestamp * 1000).toLocaleTimeString();
  // buffer overflow is always a critical (red) alert
  const tokens = getSeverityTokens('critical');

  return (
    <div
      className={`flex items-start gap-3 p-3 rounded-lg border ${tokens.bg}`}
      data-testid={`buffer-overflow-alert-${alert.id}`}
    >
      <div className="flex-shrink-0">
        {alert.was_successful ? (
          <EarningsAtRiskIcon className="w-5 h-5 text-red-400" />
        ) : (
          <CriticalWarningIcon className="w-5 h-5 text-yellow-400" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-fluid-xs font-medium text-red-300">
            {alert.was_successful ? 'Lost Earnings' : 'Job Dropped'}
          </span>
          <span className="text-[10px] text-red-400/60">{timestamp}</span>
        </div>
        <p className="text-fluid-xs text-white/70 mt-0.5 truncate">
          Job ID: {alert.dropped_job_id}
        </p>
        {alert.persisted_to_disk && (
          <div className="flex items-center gap-1 mt-1 text-[10px] text-green-400/80">
            <DiskSavedIcon className="w-3 h-3" />
            <span>Saved to recovery queue</span>
          </div>
        )}
      </div>
      <button
        onClick={() => onDismiss(alert.id)}
        className="flex-shrink-0 p-1 rounded hover:bg-white/10 transition-colors"
        aria-label="Dismiss alert"
        data-testid={`dismiss-alert-${alert.id}-btn`}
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
 * Prominent banner component for buffer overflow critical alerts.
 *
 * This component displays a critical warning banner when job results are being
 * dropped due to buffer overflow during extended network outages.
 *
 * The banner includes:
 * - Visual warning indicator with pulsing animation
 * - Count of dropped jobs (total and successful)
 * - Individual alert items with job details
 * - Dismiss functionality
 */
export function BufferOverflowAlert() {
  const { activeAlerts, showBanner, totalDropped, successfulDropped, dismissAlert, dismissAll } =
    useBufferOverflowState();

  const handleDismissAll = useCallback(() => {
    dismissAll();
  }, [dismissAll]);

  if (!showBanner || activeAlerts.length === 0) {
    return null;
  }

  return (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[110] w-full max-w-md"
      role="alert"
      aria-live="assertive"
      data-testid="buffer-overflow-banner"
    >
      <div
        className="
          relative overflow-hidden rounded-xl shadow-2xl
          bg-gradient-to-br from-red-600/95 to-red-900/95
          border border-red-400/30 backdrop-blur-lg
        "
      >
        {/* Pulsing critical indicator */}
        <div className="absolute inset-0 bg-red-500/20 animate-pulse pointer-events-none" />

        {/* Header */}
        <div className="relative px-4 pt-4 pb-2">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-red-500/30">
              <CriticalWarningIcon className="w-6 h-6 text-white" />
            </div>
            <div className="flex-1">
              <h3 className="text-fluid-sm font-bold text-white uppercase tracking-wide">
                Critical: Buffer Overflow
              </h3>
              <p className="text-fluid-xs text-red-200/80 mt-0.5">
                Network outage causing result buffer overflow
              </p>
            </div>
            <button
              onClick={handleDismissAll}
              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
              aria-label="Dismiss all alerts"
              data-testid="dismiss-all-overflow-alerts-btn"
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
              <span className="text-white/60">Total Dropped:</span>
              <span className="font-bold text-white">{totalDropped}</span>
            </div>
            {successfulDropped > 0 && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-red-500/30">
                <EarningsAtRiskIcon className="w-4 h-4 text-red-300" />
                <span className="text-red-200/80">Earnings at Risk:</span>
                <span className="font-bold text-white">{successfulDropped} jobs</span>
              </div>
            )}
          </div>
        </div>

        {/* Alert list */}
        <div className="relative px-4 pb-3 max-h-48 overflow-y-auto">
          <div className="space-y-2">
            {activeAlerts.slice(0, 5).map((alert) => (
              <AlertItem key={alert.id} alert={alert} onDismiss={dismissAlert} />
            ))}
            {activeAlerts.length > 5 && (
              <p className="text-fluid-xs text-center text-red-300/60 py-1">
                +{activeAlerts.length - 5} more alerts
              </p>
            )}
          </div>
        </div>

        {/* Help text */}
        <div className="relative px-4 py-3 border-t border-red-500/20 bg-red-950/30">
          <p className="text-[11px] text-red-200/60">
            Your completed work results are being dropped due to network connectivity issues.
            Results saved to disk will be recovered when connection is restored.
            <strong className="text-red-200/80"> Check your network connection.</strong>
          </p>
        </div>
      </div>
    </div>
  );
}

export default BufferOverflowAlert;
