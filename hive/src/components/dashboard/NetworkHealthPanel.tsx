import { useEffect, useState } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import {
  useNetworkHealthStore,
  useConnectionHistoryStore,
  getQualityColor,
  getQualityBgColor,
  getQualityLabel,
  formatLatency,
  formatSpeed,
} from '@/stores';
import type { ConnectionQuality } from '@/types/network-health';
import { createLogger } from '@/lib/logger';
import { PredictiveHealthAlert, PredictiveAlertIndicator } from './PredictiveHealthAlert';
import { ConnectionStatusTimeline } from './ConnectionStatusTimeline';

const logger = createLogger('NetworkHealthPanel');

/** Connection quality badge */
function QualityBadge({ quality }: { quality: ConnectionQuality }) {
  const colorClass = getQualityColor(quality);
  const bgClass = getQualityBgColor(quality);
  const label = getQualityLabel(quality);

  return (
    <span
      className={`px-2 py-0.5 rounded-full text-fluid-xs font-medium ${colorClass} ${bgClass}`}
      data-testid="network-quality-badge"
    >
      {label}
    </span>
  );
}

/** Signal strength indicator (like WiFi bars) */
function SignalStrength({ quality }: { quality: ConnectionQuality }) {
  const bars =
    quality === 'excellent'
      ? 4
      : quality === 'good'
        ? 3
        : quality === 'fair'
          ? 2
          : quality === 'poor'
            ? 1
            : 0;
  const colorClass = getQualityColor(quality).replace('text-', 'bg-');

  return (
    <div className="flex items-end gap-0.5 h-4" data-testid="network-signal-strength">
      {[1, 2, 3, 4].map((bar) => (
        <div
          key={bar}
          className={`w-1 rounded-sm transition-all ${bar <= bars ? colorClass : 'bg-gray-600'}`}
          style={{ height: `${bar * 25}%` }}
        />
      ))}
    </div>
  );
}

/** Metric row component */
function MetricRow({
  label,
  value,
  unit,
  status,
}: {
  label: string;
  value: string | number;
  unit?: string;
  status?: 'good' | 'warning' | 'bad';
}) {
  const statusColor =
    status === 'good'
      ? 'text-green-400'
      : status === 'warning'
        ? 'text-yellow-400'
        : status === 'bad'
          ? 'text-red-400'
          : 'text-white';

  return (
    <div className="flex justify-between items-center py-1">
      <span className="text-gray-400 text-fluid-sm">{label}</span>
      <span className={`font-mono text-fluid-sm ${statusColor}`}>
        {value}
        {unit && <span className="text-gray-500 ml-1">{unit}</span>}
      </span>
    </div>
  );
}

/** Latency trend indicator */
function LatencyTrend({ trendMs }: { trendMs: number }) {
  if (Math.abs(trendMs) < 5) {
    return <span className="text-gray-500">—</span>;
  }

  const isIncreasing = trendMs > 0;
  const colorClass = isIncreasing ? 'text-red-400' : 'text-green-400';
  const arrow = isIncreasing ? '↑' : '↓';

  return (
    <span
      className={`text-fluid-xs ${colorClass}`}
      title={`${isIncreasing ? '+' : ''}${trendMs}ms trend`}
    >
      {arrow} {Math.abs(trendMs)}ms
    </span>
  );
}

interface NetworkHealthPanelProps {
  prominence?: CardProminence;
}

export function NetworkHealthPanel({ prominence }: NetworkHealthPanelProps) {
  const {
    metrics,
    isMonitoring,
    isDiagnosticsRunning,
    diagnosticsProgress,
    isSpeedTestRunning,
    speedTestProgress,
    speedTestResult,
    fullDiagnostics,
    fetchHealthMetrics,
    pingCoordinator,
    runDiagnostics,
    runSpeedTest,
    startMonitoring,
    openTroubleshootingWizard,
  } = useNetworkHealthStore();

  const {
    recordQualityChange,
    startRecording,
    isRecording: isHistoryRecording,
  } = useConnectionHistoryStore();

  const [isPinging, setIsPinging] = useState(false);

  // Start monitoring on mount
  useEffect(() => {
    if (!isMonitoring) {
      startMonitoring().catch((err) => logger.error('Failed to start monitoring:', err));
    }
  }, [isMonitoring, startMonitoring]);

  // Start history recording
  useEffect(() => {
    if (!isHistoryRecording) {
      startRecording();
    }
  }, [isHistoryRecording, startRecording]);

  // Record quality changes to history
  useEffect(() => {
    if (metrics) {
      recordQualityChange(metrics.quality, metrics.latencyMs, metrics.stabilityScore);
    }
  }, [metrics?.quality, metrics?.latencyMs, metrics?.stabilityScore, recordQualityChange]);

  // Fetch initial metrics
  useEffect(() => {
    fetchHealthMetrics().catch((err) => logger.error('Failed to fetch health metrics:', err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePing = async () => {
    setIsPinging(true);
    try {
      await pingCoordinator();
    } catch (error) {
      logger.error('Ping failed:', error);
    } finally {
      setIsPinging(false);
    }
  };

  const handleRunDiagnostics = async () => {
    try {
      await runDiagnostics();
    } catch (error) {
      logger.error('Diagnostics failed:', error);
    }
  };

  const handleRunSpeedTest = async () => {
    try {
      await runSpeedTest();
    } catch (error) {
      logger.error('Speed test failed:', error);
    }
  };

  // Determine status colors for metrics
  const getLatencyStatus = (ms: number): 'good' | 'warning' | 'bad' => {
    if (ms < 100) return 'good';
    if (ms < 300) return 'warning';
    return 'bad';
  };

  const getPacketLossStatus = (percent: number): 'good' | 'warning' | 'bad' => {
    if (percent < 1) return 'good';
    if (percent < 5) return 'warning';
    return 'bad';
  };

  const getStabilityStatus = (score: number): 'good' | 'warning' | 'bad' => {
    if (score >= 80) return 'good';
    if (score >= 50) return 'warning';
    return 'bad';
  };

  const quality = metrics?.quality || 'offline';

  return (
    <Card
      className="h-full"
      prominence={prominence}
      data-testid="network-health-panel"
      role="region"
      aria-label="Network health status"
      aria-roledescription="network-monitor"
      aria-live="polite"
    >
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-density-xs">
            <span>Network Health</span>
            <SignalStrength quality={quality} />
            <PredictiveAlertIndicator />
          </div>
          <QualityBadge quality={quality} />
        </CardTitle>
      </CardHeader>
      <CardContent>
        {/* Main metrics */}
        {metrics ? (
          <div className="space-y-1">
            <MetricRow
              label="Latency"
              value={formatLatency(metrics.latencyMs)}
              status={getLatencyStatus(metrics.latencyMs)}
            />
            <div className="flex justify-between items-center py-1">
              <span className="text-gray-400 text-fluid-sm">Latency Trend</span>
              <LatencyTrend trendMs={metrics.latencyTrendMs} />
            </div>
            <MetricRow
              label="Jitter"
              value={metrics.jitterMs}
              unit="ms"
              status={metrics.jitterMs < 20 ? 'good' : metrics.jitterMs < 50 ? 'warning' : 'bad'}
            />
            <MetricRow
              label="Packet Loss"
              value={metrics.packetLossPercent.toFixed(1)}
              unit="%"
              status={getPacketLossStatus(metrics.packetLossPercent)}
            />
            <MetricRow
              label="Stability Score"
              value={metrics.stabilityScore}
              unit="/100"
              status={getStabilityStatus(metrics.stabilityScore)}
            />

            {/* Speed metrics (if available) */}
            {(metrics.downloadSpeedMbps > 0 || metrics.uploadSpeedMbps > 0) && (
              <>
                <div className="border-t border-hive-border my-2" />
                <MetricRow
                  label="Download"
                  value={formatSpeed(metrics.downloadSpeedMbps)}
                  status={
                    metrics.downloadSpeedMbps > 10
                      ? 'good'
                      : metrics.downloadSpeedMbps > 1
                        ? 'warning'
                        : 'bad'
                  }
                />
                <MetricRow
                  label="Upload"
                  value={formatSpeed(metrics.uploadSpeedMbps)}
                  status={
                    metrics.uploadSpeedMbps > 5
                      ? 'good'
                      : metrics.uploadSpeedMbps > 1
                        ? 'warning'
                        : 'bad'
                  }
                />
              </>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-center py-4">
            <Spinner size="md" />
            <span className="ml-2 text-gray-400">Loading metrics...</span>
          </div>
        )}

        {/* Connection Status Timeline - Discord-style 24h history */}
        <ConnectionStatusTimeline className="mt-4 bg-hive-surface/30 border border-hive-border/50" />

        {/* Predictive health alerts */}
        <PredictiveHealthAlert className="mt-4" maxAlerts={2} />

        {/* Quick actions */}
        <div className="border-t border-hive-border mt-4 pt-4 space-y-2">
          <div className="flex gap-density-xs">
            <Button
              size="sm"
              variant="ghost"
              onClick={handlePing}
              disabled={isPinging}
              className="flex-1"
              data-testid="network-ping-btn"
            >
              {isPinging ? <Spinner size="sm" /> : 'Ping'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={handleRunSpeedTest}
              disabled={isSpeedTestRunning}
              className="flex-1"
              data-testid="network-speedtest-btn"
            >
              {isSpeedTestRunning ? <Spinner size="sm" /> : 'Speed Test'}
            </Button>
          </div>

          {/* Speed test progress */}
          {isSpeedTestRunning && speedTestProgress && (
            <p className="text-fluid-xs text-blue-400 text-center">{speedTestProgress}</p>
          )}

          {/* Last speed test result */}
          {speedTestResult && !isSpeedTestRunning && (
            <div className="text-fluid-xs text-gray-500 text-center">
              Last test: {formatSpeed(speedTestResult.downloadMbps)} down,{' '}
              {formatSpeed(speedTestResult.uploadMbps)} up
            </div>
          )}

          {/* Full diagnostics button */}
          <Button
            size="sm"
            variant="secondary"
            onClick={handleRunDiagnostics}
            disabled={isDiagnosticsRunning}
            className="w-full"
            data-testid="network-diagnostics-btn"
          >
            {isDiagnosticsRunning ? (
              <>
                <Spinner size="sm" />
                <span className="ml-2">{diagnosticsProgress || 'Running diagnostics...'}</span>
              </>
            ) : (
              'Run Full Diagnostics'
            )}
          </Button>

          {/* Show recommendations if available */}
          {fullDiagnostics?.recommendations && fullDiagnostics.recommendations.length > 0 && (
            <div className="mt-3 p-2 rounded-lg bg-hive-surface/50 border border-hive-border">
              <h4 className="text-fluid-xs font-medium text-gray-400 mb-1">Recommendations</h4>
              <ul className="space-y-1">
                {fullDiagnostics.recommendations.slice(0, 3).map((rec, i) => (
                  <li key={i} className="text-fluid-xs text-gray-300 flex items-start gap-1">
                    <span className="text-yellow-400">•</span>
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Troubleshoot button (shows when there are issues) */}
          {quality === 'poor' || quality === 'offline' ? (
            <Button
              size="sm"
              variant="primary"
              onClick={() => openTroubleshootingWizard('Connection issues detected')}
              className="w-full"
              data-testid="network-troubleshoot-btn"
            >
              Troubleshoot Connection
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
