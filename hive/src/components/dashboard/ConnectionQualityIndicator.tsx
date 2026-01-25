import {
  useNetworkHealthStore,
  getWsQualityColor,
  getWsQualityBgColor,
  getWsQualityLabel,
  formatLatency,
} from '@/stores/network-health-store';
import { Tooltip } from '@/components/ui/Tooltip';

export function ConnectionQualityIndicator() {
  const { wsConnectionQuality, wsAvgLatencyMs, wsQualityDescription, wsConsecutiveFailures } =
    useNetworkHealthStore();

  const colorClass = getWsQualityColor(wsConnectionQuality);
  const bgClass = getWsQualityBgColor(wsConnectionQuality);
  const label = getWsQualityLabel(wsConnectionQuality);

  // Build tooltip content
  const tooltipContent = (
    <div className="text-fluid-xs space-y-1">
      <div className="font-medium">{wsQualityDescription || 'Connection status'}</div>
      {wsAvgLatencyMs !== null && (
        <div className="text-comqute-muted">Latency: {formatLatency(wsAvgLatencyMs)}</div>
      )}
      {wsConsecutiveFailures > 0 && (
        <div className="text-red-400">Failures: {wsConsecutiveFailures}</div>
      )}
      {wsConnectionQuality === 'degraded' && (
        <div className="text-yellow-400 mt-1">Network may be slow. Jobs might timeout.</div>
      )}
      {wsConnectionQuality === 'poor' && (
        <div className="text-red-400 mt-1">
          Connection unstable. You may miss job opportunities.
        </div>
      )}
    </div>
  );

  return (
    <Tooltip content={tooltipContent} placement="bottom">
      <div
        className={`flex items-center gap-1.5 px-2 py-1 rounded-md ${bgClass} cursor-help transition-all duration-200`}
        data-testid="connection-quality-indicator"
        data-quality={wsConnectionQuality}
        role="status"
        aria-label={`Connection quality: ${label}`}
      >
        {/* Signal bars */}
        <div
          className="flex items-end gap-0.5 h-3"
          aria-hidden="true"
          data-testid="connection-quality-bars"
        >
          <div
            className={`w-1 rounded-sm transition-colors duration-200 ${
              wsConnectionQuality !== 'poor' ? colorClass.replace('text-', 'bg-') : 'bg-gray-600'
            }`}
            style={{ height: '33%' }}
          />
          <div
            className={`w-1 rounded-sm transition-colors duration-200 ${
              wsConnectionQuality === 'good' ? colorClass.replace('text-', 'bg-') : 'bg-gray-600'
            }`}
            style={{ height: '66%' }}
          />
          <div
            className={`w-1 rounded-sm transition-colors duration-200 ${
              wsConnectionQuality === 'good' ? colorClass.replace('text-', 'bg-') : 'bg-gray-600'
            }`}
            style={{ height: '100%' }}
          />
        </div>

        {/* Label */}
        <span
          className={`text-fluid-xs font-medium ${colorClass}`}
          data-testid="connection-quality-label"
        >
          {label}
        </span>

        {/* Latency (only when not good) */}
        {wsConnectionQuality !== 'good' && wsAvgLatencyMs !== null && (
          <span
            className="text-fluid-xs text-comqute-muted ml-1"
            data-testid="connection-quality-latency"
          >
            ({formatLatency(wsAvgLatencyMs)})
          </span>
        )}
      </div>
    </Tooltip>
  );
}
