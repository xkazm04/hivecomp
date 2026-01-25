/**
 * Predictive Health Alert Component
 *
 * Displays Golem-style predictive alerts that warn users before connection
 * quality degrades. Shows trend information and estimated time until issues.
 */

import { useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Tooltip } from '@/components/ui/Tooltip';
import {
  usePredictiveHealthStore,
  selectActiveAlerts,
  selectHasActiveAlerts,
} from '@/stores/predictive-health-store';
import { useNetworkHealthStore } from '@/stores/network-health-store';
import {
  formatTimeUntilIssue,
  getAlertSeverityColor,
  getAlertSeverityBgColor,
  getAlertTypeIcon,
  type PredictiveAlert,
  type AlertSeverity,
} from '@/lib/predictive-health';

interface AlertCardProps {
  alert: PredictiveAlert;
  onDismiss: (id: string) => void;
}

function AlertCard({ alert, onDismiss }: AlertCardProps) {
  const colorClass = getAlertSeverityColor(alert.severity);
  const bgClass = getAlertSeverityBgColor(alert.severity);
  const icon = getAlertTypeIcon(alert.type);
  const timeUntil = formatTimeUntilIssue(alert.estimatedMinutesUntilIssue);

  const borderClass = alert.severity === 'critical' ? 'border-red-500/50' : 'border-yellow-500/50';

  return (
    <motion.div
      initial={{ opacity: 0, y: -10, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.95 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className={cn(
        'relative overflow-hidden rounded-lg border p-3',
        bgClass,
        borderClass,
        'backdrop-blur-sm'
      )}
      role="alert"
      aria-live="assertive"
      data-testid={`predictive-alert-${alert.id}`}
      data-severity={alert.severity}
    >
      {/* Alert header */}
      <div className="flex items-start gap-2">
        {/* Icon */}
        <span className={cn('text-fluid-lg flex-shrink-0 mt-0.5', colorClass)} aria-hidden="true">
          {icon}
        </span>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h4
              className={cn('text-fluid-sm font-semibold', colorClass)}
              data-testid="predictive-alert-title"
            >
              {alert.title}
            </h4>
            <SeverityBadge severity={alert.severity} />
          </div>

          <p
            className="text-fluid-xs text-gray-300 mt-1 line-clamp-2"
            data-testid="predictive-alert-message"
          >
            {alert.message}
          </p>

          {/* Time estimate and confidence */}
          <div className="flex items-center gap-3 mt-density-xs text-fluid-xs">
            <Tooltip content="Estimated time until this issue may occur">
              <span className={cn('font-medium', colorClass)} data-testid="predictive-alert-time">
                ⏱ {timeUntil}
              </span>
            </Tooltip>
            <Tooltip content="Confidence in this prediction based on trend analysis">
              <span className="text-gray-400" data-testid="predictive-alert-confidence">
                {Math.round(alert.confidence * 100)}% confidence
              </span>
            </Tooltip>
          </div>

          {/* Metric values */}
          <div className="flex items-center gap-4 mt-density-xs text-fluid-xs text-gray-400">
            <span>
              Current: <span className="text-white font-mono">{formatMetricValue(alert)}</span>
            </span>
            <span>
              Predicted:{' '}
              <span className={cn('font-mono', colorClass)}>{formatPredictedValue(alert)}</span>
            </span>
          </div>
        </div>

        {/* Dismiss button */}
        <button
          onClick={() => onDismiss(alert.id)}
          className="flex-shrink-0 p-1 text-gray-400 hover:text-white rounded transition-colors"
          aria-label="Dismiss alert"
          data-testid={`predictive-alert-dismiss-${alert.id}-btn`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      </div>

      {/* Animated pulse for critical alerts */}
      {alert.severity === 'critical' && (
        <motion.div
          className="absolute inset-0 bg-red-500/10 pointer-events-none"
          animate={{ opacity: [0.1, 0.3, 0.1] }}
          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
    </motion.div>
  );
}

function SeverityBadge({ severity }: { severity: AlertSeverity }) {
  const colorClass =
    severity === 'critical' ? 'bg-red-500/30 text-red-300' : 'bg-yellow-500/30 text-yellow-300';

  return (
    <span
      className={cn('px-1.5 py-0.5 rounded text-[10px] font-medium uppercase', colorClass)}
      data-testid="predictive-alert-severity-badge"
    >
      {severity}
    </span>
  );
}

function formatMetricValue(alert: PredictiveAlert): string {
  switch (alert.type) {
    case 'latency_degrading':
    case 'jitter_increasing':
      return `${Math.round(alert.currentValue)}ms`;
    case 'packet_loss_spike':
      return `${alert.currentValue.toFixed(1)}%`;
    case 'stability_declining':
      return `${Math.round(alert.currentValue)}/100`;
    default:
      return String(alert.currentValue);
  }
}

function formatPredictedValue(alert: PredictiveAlert): string {
  switch (alert.type) {
    case 'latency_degrading':
    case 'jitter_increasing':
      return `${Math.round(alert.predictedValue)}ms`;
    case 'packet_loss_spike':
      return `${alert.predictedValue.toFixed(1)}%`;
    case 'stability_declining':
      return `${Math.round(alert.predictedValue)}/100`;
    default:
      return String(alert.predictedValue);
  }
}

interface PredictiveHealthAlertProps {
  /** Whether to show in compact mode (fewer details) */
  compact?: boolean;
  /** Maximum number of alerts to show */
  maxAlerts?: number;
  /** Additional class names */
  className?: string;
}

export function PredictiveHealthAlert({
  compact = false,
  maxAlerts = 3,
  className,
}: PredictiveHealthAlertProps) {
  const { metrics } = useNetworkHealthStore();
  const {
    recordMetrics,
    analyzeAndGenerateAlerts,
    dismissAlert,
    dismissAllAlerts,
    notificationsEnabled,
    setNotificationsEnabled,
    requestNotificationPermission,
  } = usePredictiveHealthStore();

  const activeAlerts = usePredictiveHealthStore(selectActiveAlerts);
  const hasActiveAlerts = usePredictiveHealthStore(selectHasActiveAlerts);

  // Record metrics whenever they update
  useEffect(() => {
    if (metrics) {
      recordMetrics(metrics);
    }
  }, [metrics, recordMetrics]);

  // Analyze metrics periodically (every 30 seconds)
  useEffect(() => {
    // Initial analysis after a short delay to collect some samples
    const initialDelay = setTimeout(() => {
      analyzeAndGenerateAlerts();
    }, 5000);

    // Periodic analysis
    const interval = setInterval(() => {
      analyzeAndGenerateAlerts();
    }, 30000);

    return () => {
      clearTimeout(initialDelay);
      clearInterval(interval);
    };
  }, [analyzeAndGenerateAlerts]);

  const handleEnableNotifications = useCallback(async () => {
    const granted = await requestNotificationPermission();
    if (granted) {
      setNotificationsEnabled(true);
    }
  }, [requestNotificationPermission, setNotificationsEnabled]);

  // Don't render if no active alerts
  if (!hasActiveAlerts) {
    return null;
  }

  const displayedAlerts = activeAlerts.slice(0, maxAlerts);
  const hiddenCount = activeAlerts.length - displayedAlerts.length;

  return (
    <div
      className={cn('space-y-2', className)}
      role="region"
      aria-label="Predictive health alerts"
      data-testid="predictive-health-alerts"
    >
      {/* Header with notification toggle */}
      <div className="flex items-center justify-between text-fluid-xs text-gray-400 px-1">
        <span className="flex items-center gap-1.5">
          <span className="animate-pulse text-yellow-400">●</span>
          <span>Predictive Alerts</span>
          {activeAlerts.length > 0 && (
            <span className="text-gray-500">({activeAlerts.length})</span>
          )}
        </span>

        <div className="flex items-center gap-2">
          {!notificationsEnabled && (
            <button
              onClick={handleEnableNotifications}
              className="text-fluid-xs text-comqute-cyan hover:text-comqute-cyan-light transition-colors"
              data-testid="enable-notifications-btn"
            >
              Enable notifications
            </button>
          )}

          {activeAlerts.length > 1 && (
            <button
              onClick={dismissAllAlerts}
              className="text-fluid-xs text-gray-400 hover:text-white transition-colors"
              data-testid="dismiss-all-alerts-btn"
            >
              Dismiss all
            </button>
          )}
        </div>
      </div>

      {/* Alert cards */}
      <AnimatePresence mode="popLayout">
        {displayedAlerts.map((alert) => (
          <AlertCard key={alert.id} alert={alert} onDismiss={dismissAlert} />
        ))}
      </AnimatePresence>

      {/* Hidden alerts indicator */}
      {hiddenCount > 0 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-fluid-xs text-gray-500 text-center py-1"
        >
          +{hiddenCount} more alert{hiddenCount > 1 ? 's' : ''}
        </motion.div>
      )}
    </div>
  );
}

/**
 * Compact indicator for showing predictive alert status in headers/toolbars
 */
export function PredictiveAlertIndicator() {
  const activeAlerts = usePredictiveHealthStore(selectActiveAlerts);
  const hasAlerts = activeAlerts.length > 0;
  const hasCritical = activeAlerts.some((a) => a.severity === 'critical');

  if (!hasAlerts) {
    return null;
  }

  const colorClass = hasCritical
    ? 'text-red-400 bg-red-500/20'
    : 'text-yellow-400 bg-yellow-500/20';

  return (
    <Tooltip
      content={
        <div className="text-fluid-xs">
          <div className="font-medium mb-1">Predictive Alerts</div>
          <ul className="space-y-1">
            {activeAlerts.slice(0, 3).map((alert) => (
              <li key={alert.id} className="flex items-center gap-1">
                <span>{getAlertTypeIcon(alert.type)}</span>
                <span>{alert.title}</span>
              </li>
            ))}
            {activeAlerts.length > 3 && (
              <li className="text-gray-400">+{activeAlerts.length - 3} more</li>
            )}
          </ul>
        </div>
      }
    >
      <div
        className={cn(
          'flex items-center gap-1 px-2 py-1 rounded-md text-fluid-xs font-medium cursor-help transition-all',
          colorClass,
          hasCritical && 'animate-pulse'
        )}
        data-testid="predictive-alert-indicator"
        data-has-critical={hasCritical}
        role="status"
        aria-label={`${activeAlerts.length} predictive alert${activeAlerts.length > 1 ? 's' : ''}`}
      >
        <span aria-hidden="true">⚠</span>
        <span>{activeAlerts.length}</span>
      </div>
    </Tooltip>
  );
}
