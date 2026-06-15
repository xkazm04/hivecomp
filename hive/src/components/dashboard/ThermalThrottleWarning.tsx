import { useCallback } from 'react';
import { getSeverityTokens } from '@/lib/alert-severity-styles';
import { useThermalThrottleState } from '@/hooks/useThermalThrottleWarning';
import type { ThermalThrottleAlert } from '@/stores/alert-store';

/**
 * Thermometer icon for thermal warnings
 */
function ThermometerIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 19c0 1.1.9 2 2 2s2-.9 2-2h-4zm3-18c-3.3 0-6 2.7-6 6v4.4c0 .2-.1.5-.3.7l-.7.7c-.6.6-1 1.4-1 2.2v1c0 .6.4 1 1 1h14c.6 0 1-.4 1-1v-1c0-.8-.4-1.6-1-2.2l-.7-.7c-.2-.2-.3-.4-.3-.7V7c0-3.3-2.7-6-6-6z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6M12 15h.01" />
    </svg>
  );
}

/**
 * Flame icon for critical thermal throttling
 */
function FlameIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9.879 16.121A3 3 0 1012.015 11L11 14H9c0 .768.293 1.536.879 2.121z"
      />
    </svg>
  );
}

/**
 * Performance impact icon
 */
function SpeedIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M13 10V3L4 14h7v7l9-11h-7z"
      />
    </svg>
  );
}

interface AlertItemProps {
  alert: ThermalThrottleAlert;
  onDismiss: (id: string) => void;
}

function AlertItem({ alert, onDismiss }: AlertItemProps) {
  const timestamp = new Date(alert.timestamp).toLocaleTimeString();
  const isCritical = alert.severity === 'critical';
  // critical = red, non-critical (high temp) maps to the canonical orange "error" palette
  const tokens = getSeverityTokens(isCritical ? 'critical' : 'error');

  return (
    <div
      className={`flex items-start gap-3 p-3 rounded-lg border ${tokens.bg}`}
      data-testid={`thermal-throttle-alert-${alert.id}`}
    >
      <div className="flex-shrink-0">
        {isCritical ? (
          <FlameIcon className={`w-5 h-5 ${tokens.icon} animate-pulse`} />
        ) : (
          <ThermometerIcon className={`w-5 h-5 ${tokens.icon}`} />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className={`text-xs font-medium ${isCritical ? 'text-red-300' : 'text-orange-300'}`}>
            {isCritical ? 'Thermal Throttle' : 'High Temperature'}
          </span>
          <span className={`text-[10px] ${isCritical ? 'text-red-400/60' : 'text-orange-400/60'}`}>
            {timestamp}
          </span>
        </div>
        <p className="text-xs text-white/70 mt-0.5">
          {alert.gpu_name}: {alert.temperature_celsius}°C (max: {alert.threshold_celsius}°C)
        </p>
        <div className="flex items-center gap-3 mt-1 text-[10px]">
          <span className={isCritical ? 'text-red-400/80' : 'text-orange-400/80'}>
            Duration: <strong className="text-white/80">{alert.duration_seconds}s</strong>
          </span>
          {alert.performance_impact_percent > 0 && (
            <span className={isCritical ? 'text-red-400/80' : 'text-orange-400/80'}>
              Impact:{' '}
              <strong className="text-white/80">~{alert.performance_impact_percent}%</strong>
            </span>
          )}
        </div>
      </div>
      <button
        onClick={() => onDismiss(alert.id)}
        className="flex-shrink-0 p-1 rounded hover:bg-white/10 transition-colors"
        aria-label="Dismiss alert"
        data-testid={`dismiss-thermal-alert-${alert.id}-btn`}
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
 * Prominent banner component for thermal throttle warnings.
 *
 * This component displays a warning/critical banner when:
 * - GPU temperature exceeds the safe operating threshold (hardMax)
 * - Active thermal throttling is detected
 *
 * The banner includes:
 * - Visual warning indicator with pulsing animation (ThrottleStop-style)
 * - Current temperature and threshold display
 * - Duration of throttle condition
 * - Performance impact estimate
 * - Border glow effect when thermally constrained
 * - Dismiss functionality
 */
export function ThermalThrottleWarning() {
  const {
    activeAlerts,
    showBanner,
    mostSevereAlert,
    isActivelyThrottling,
    dismissAlert,
    dismissAll,
  } = useThermalThrottleState();

  const handleDismissAll = useCallback(() => {
    dismissAll();
  }, [dismissAll]);

  if (!showBanner || activeAlerts.length === 0) {
    return null;
  }

  const isCritical = isActivelyThrottling || mostSevereAlert?.severity === 'critical';

  return (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-full max-w-md"
      role="alert"
      aria-live="assertive"
      data-testid="thermal-throttle-banner"
    >
      <div
        className={`
          relative overflow-hidden rounded-xl shadow-2xl backdrop-blur-lg
          ${
            isCritical
              ? 'bg-gradient-to-br from-red-600/95 to-orange-900/95 border border-red-400/40'
              : 'bg-gradient-to-br from-orange-600/95 to-amber-900/95 border border-orange-400/30'
          }
        `}
      >
        {/* Pulsing warning indicator - more intense for critical */}
        <div
          className={`absolute inset-0 pointer-events-none ${
            isCritical ? 'bg-red-500/30 animate-pulse' : 'bg-orange-500/20 animate-pulse'
          }`}
        />

        {/* Thermal glow border effect */}
        {isCritical && (
          <div className="absolute inset-0 rounded-xl pointer-events-none animate-pulse">
            <div className="absolute inset-0 rounded-xl bg-gradient-to-r from-red-500/20 via-orange-500/20 to-red-500/20 blur-md" />
          </div>
        )}

        {/* Header */}
        <div className="relative px-4 pt-4 pb-2">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${isCritical ? 'bg-red-500/40' : 'bg-orange-500/30'}`}>
              {isCritical ? (
                <FlameIcon className="w-6 h-6 text-white animate-pulse" />
              ) : (
                <ThermometerIcon className="w-6 h-6 text-white" />
              )}
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-bold text-white uppercase tracking-wide">
                {isCritical ? 'Thermal Throttling Active' : 'High GPU Temperature'}
              </h3>
              <p
                className={`text-xs mt-0.5 ${
                  isCritical ? 'text-red-200/80' : 'text-orange-200/80'
                }`}
              >
                {isCritical
                  ? 'Performance is degraded due to excessive heat'
                  : 'Temperature approaching safe limits'}
              </p>
            </div>
            <button
              onClick={handleDismissAll}
              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
              aria-label="Dismiss all thermal alerts"
              data-testid="dismiss-all-thermal-alerts-btn"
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

        {/* Current stats */}
        {mostSevereAlert && (
          <div className="relative px-4 py-2">
            <div className="flex items-center gap-4 text-xs">
              <div
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg ${
                  isCritical ? 'bg-red-500/40' : 'bg-white/10'
                }`}
              >
                <ThermometerIcon className="w-4 h-4 text-white/80" />
                <span className="text-white/60">Current:</span>
                <span className="font-bold text-white">
                  {mostSevereAlert.temperature_celsius}°C
                </span>
              </div>
              {mostSevereAlert.performance_impact_percent > 0 && (
                <div
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg ${
                    isCritical ? 'bg-red-500/30' : 'bg-orange-500/30'
                  }`}
                >
                  <SpeedIcon
                    className={`w-4 h-4 ${isCritical ? 'text-red-300' : 'text-orange-300'}`}
                  />
                  <span className={isCritical ? 'text-red-200/80' : 'text-orange-200/80'}>
                    ~{mostSevereAlert.performance_impact_percent}% slower
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Alert list */}
        <div className="relative px-4 pb-3 max-h-48 overflow-y-auto">
          <div className="space-y-2">
            {activeAlerts.slice(0, 3).map((alert) => (
              <AlertItem key={alert.id} alert={alert} onDismiss={dismissAlert} />
            ))}
            {activeAlerts.length > 3 && (
              <p
                className={`text-xs text-center py-1 ${
                  isCritical ? 'text-red-300/60' : 'text-orange-300/60'
                }`}
              >
                +{activeAlerts.length - 3} more alerts
              </p>
            )}
          </div>
        </div>

        {/* Help text */}
        <div
          className={`relative px-4 py-3 border-t ${
            isCritical ? 'border-red-500/20 bg-red-950/40' : 'border-orange-500/20 bg-orange-950/30'
          }`}
        >
          <p className={`text-[11px] ${isCritical ? 'text-red-200/60' : 'text-orange-200/60'}`}>
            {isCritical ? (
              <>
                Your GPU is thermal throttling, reducing image generation speed.
                <strong className="text-white/80">
                  {' '}
                  Improve cooling or reduce workload to restore performance.
                </strong>
              </>
            ) : (
              <>
                GPU temperature is elevated.
                <strong className="text-white/80">
                  {' '}
                  Consider improving airflow or reducing ambient temperature.
                </strong>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

export default ThermalThrottleWarning;
