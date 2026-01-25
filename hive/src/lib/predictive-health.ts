/**
 * Predictive Connection Health Utilities
 *
 * Golem-style predictive alerts that warn users before connection quality degrades.
 * Uses rolling averages and trend detection to identify patterns like gradual latency
 * increases or packet loss spikes.
 */

import { createLogger } from '@/lib/logger';

const logger = createLogger('PredictiveHealth');

/**
 * A single metric sample with timestamp
 */
export interface MetricSample {
  value: number;
  timestamp: number;
}

/**
 * Rolling window buffer for storing metric samples
 */
export class RollingWindow {
  private samples: MetricSample[] = [];
  private readonly maxSamples: number;
  private readonly maxAgeMs: number;

  constructor(maxSamples: number = 60, maxAgeMs: number = 15 * 60 * 1000) {
    this.maxSamples = maxSamples;
    this.maxAgeMs = maxAgeMs;
  }

  /**
   * Add a new sample to the window
   */
  push(value: number, timestamp: number = Date.now()): void {
    this.samples.push({ value, timestamp });
    this.prune();
  }

  /**
   * Remove old samples beyond max age or count
   */
  private prune(): void {
    const now = Date.now();
    const cutoff = now - this.maxAgeMs;

    // Remove samples older than maxAgeMs
    this.samples = this.samples.filter((s) => s.timestamp > cutoff);

    // Keep only the last maxSamples
    if (this.samples.length > this.maxSamples) {
      this.samples = this.samples.slice(-this.maxSamples);
    }
  }

  /**
   * Get all current samples
   */
  getSamples(): MetricSample[] {
    this.prune();
    return [...this.samples];
  }

  /**
   * Get the number of samples
   */
  get length(): number {
    this.prune();
    return this.samples.length;
  }

  /**
   * Clear all samples
   */
  clear(): void {
    this.samples = [];
  }
}

/**
 * Calculate the rolling average of samples
 */
export function calculateRollingAverage(samples: MetricSample[]): number {
  if (samples.length === 0) return 0;
  const sum = samples.reduce((acc, s) => acc + s.value, 0);
  return sum / samples.length;
}

/**
 * Calculate the standard deviation of samples
 */
export function calculateStdDev(samples: MetricSample[]): number {
  if (samples.length < 2) return 0;
  const avg = calculateRollingAverage(samples);
  const squaredDiffs = samples.map((s) => Math.pow(s.value - avg, 2));
  const avgSquaredDiff = squaredDiffs.reduce((a, b) => a + b, 0) / samples.length;
  return Math.sqrt(avgSquaredDiff);
}

/**
 * Trend direction
 */
export type TrendDirection = 'increasing' | 'decreasing' | 'stable';

/**
 * Trend analysis result
 */
export interface TrendAnalysis {
  direction: TrendDirection;
  /** Slope of the trend line (units per minute) */
  slopePerMinute: number;
  /** R-squared value (0-1), higher means better fit */
  confidence: number;
  /** Predicted value at a future time */
  predictedValue: number;
  /** How many minutes into the future the prediction is for */
  predictionMinutes: number;
}

/**
 * Calculate linear regression trend using least squares
 */
export function analyzeTrend(
  samples: MetricSample[],
  predictionMinutes: number = 10
): TrendAnalysis {
  if (samples.length < 3) {
    const lastValue = samples.length > 0 ? samples[samples.length - 1].value : 0;
    return {
      direction: 'stable',
      slopePerMinute: 0,
      confidence: 0,
      predictedValue: lastValue,
      predictionMinutes,
    };
  }

  // Normalize timestamps to minutes from first sample
  const firstTs = samples[0].timestamp;
  const points = samples.map((s) => ({
    x: (s.timestamp - firstTs) / 60000, // Minutes
    y: s.value,
  }));

  // Calculate means
  const n = points.length;
  const sumX = points.reduce((a, p) => a + p.x, 0);
  const sumY = points.reduce((a, p) => a + p.y, 0);
  const meanX = sumX / n;
  const meanY = sumY / n;

  // Calculate slope and intercept
  let numerator = 0;
  let denominator = 0;
  for (const p of points) {
    numerator += (p.x - meanX) * (p.y - meanY);
    denominator += Math.pow(p.x - meanX, 2);
  }

  const slope = denominator !== 0 ? numerator / denominator : 0;
  const intercept = meanY - slope * meanX;

  // Calculate R-squared
  const totalSS = points.reduce((a, p) => a + Math.pow(p.y - meanY, 2), 0);
  const residualSS = points.reduce((a, p) => {
    const predicted = slope * p.x + intercept;
    return a + Math.pow(p.y - predicted, 2);
  }, 0);
  const rSquared = totalSS !== 0 ? 1 - residualSS / totalSS : 0;

  // Calculate prediction
  const lastX = points[points.length - 1].x;
  const futureX = lastX + predictionMinutes;
  const predictedValue = slope * futureX + intercept;

  // Determine direction (require at least 10% confidence and meaningful slope)
  const slopeThreshold = meanY * 0.01 || 1; // 1% of mean or at least 1
  let direction: TrendDirection = 'stable';
  if (rSquared > 0.1) {
    if (slope > slopeThreshold) {
      direction = 'increasing';
    } else if (slope < -slopeThreshold) {
      direction = 'decreasing';
    }
  }

  return {
    direction,
    slopePerMinute: slope,
    confidence: Math.max(0, Math.min(1, rSquared)),
    predictedValue: Math.max(0, predictedValue), // Clamp to non-negative
    predictionMinutes,
  };
}

/**
 * Predictive alert severity
 */
export type AlertSeverity = 'warning' | 'critical';

/**
 * Predictive alert type
 */
export type PredictiveAlertType =
  | 'latency_degrading'
  | 'packet_loss_spike'
  | 'stability_declining'
  | 'jitter_increasing'
  | 'connection_at_risk';

/**
 * A predictive health alert
 */
export interface PredictiveAlert {
  id: string;
  type: PredictiveAlertType;
  severity: AlertSeverity;
  title: string;
  message: string;
  /** Estimated minutes until the issue becomes critical */
  estimatedMinutesUntilIssue: number;
  /** Current value of the metric */
  currentValue: number;
  /** Predicted value at issue time */
  predictedValue: number;
  /** Threshold that would trigger the issue */
  threshold: number;
  /** Confidence in the prediction (0-1) */
  confidence: number;
  /** When this alert was generated */
  timestamp: number;
  /** Whether this alert has been dismissed */
  dismissed: boolean;
  /** Whether a desktop notification was shown */
  notificationShown: boolean;
}

/**
 * Thresholds for triggering predictive alerts
 */
export interface AlertThresholds {
  /** Latency threshold for warning (ms) */
  latencyWarning: number;
  /** Latency threshold for critical (ms) */
  latencyCritical: number;
  /** Packet loss threshold for warning (%) */
  packetLossWarning: number;
  /** Packet loss threshold for critical (%) */
  packetLossCritical: number;
  /** Jitter threshold for warning (ms) */
  jitterWarning: number;
  /** Jitter threshold for critical (ms) */
  jitterCritical: number;
  /** Stability score threshold for warning (0-100) */
  stabilityWarning: number;
  /** Stability score threshold for critical (0-100) */
  stabilityCritical: number;
  /** Minimum confidence required to show alert */
  minConfidence: number;
  /** Prediction horizon in minutes */
  predictionMinutes: number;
}

export const DEFAULT_THRESHOLDS: AlertThresholds = {
  latencyWarning: 200,
  latencyCritical: 400,
  packetLossWarning: 2,
  packetLossCritical: 5,
  jitterWarning: 30,
  jitterCritical: 60,
  stabilityWarning: 70,
  stabilityCritical: 50,
  minConfidence: 0.3,
  predictionMinutes: 10,
};

/**
 * Generate a unique alert ID
 */
function generateAlertId(type: PredictiveAlertType): string {
  return `${type}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Analyze metrics and generate predictive alerts
 */
export function generatePredictiveAlerts(
  latencySamples: MetricSample[],
  packetLossSamples: MetricSample[],
  jitterSamples: MetricSample[],
  stabilitySamples: MetricSample[],
  thresholds: AlertThresholds = DEFAULT_THRESHOLDS
): PredictiveAlert[] {
  const alerts: PredictiveAlert[] = [];
  const now = Date.now();

  // Check latency trend
  if (latencySamples.length >= 5) {
    const trend = analyzeTrend(latencySamples, thresholds.predictionMinutes);

    if (trend.direction === 'increasing' && trend.confidence >= thresholds.minConfidence) {
      const currentLatency = latencySamples[latencySamples.length - 1].value;

      // Calculate time until threshold is reached
      if (trend.slopePerMinute > 0) {
        const minutesToWarning =
          (thresholds.latencyWarning - currentLatency) / trend.slopePerMinute;
        const minutesToCritical =
          (thresholds.latencyCritical - currentLatency) / trend.slopePerMinute;

        if (minutesToCritical > 0 && minutesToCritical <= thresholds.predictionMinutes) {
          alerts.push({
            id: generateAlertId('latency_degrading'),
            type: 'latency_degrading',
            severity: 'critical',
            title: 'Critical Latency Predicted',
            message: `Latency is trending upward and may reach critical levels (${thresholds.latencyCritical}ms) in approximately ${Math.round(minutesToCritical)} minutes.`,
            estimatedMinutesUntilIssue: minutesToCritical,
            currentValue: currentLatency,
            predictedValue: trend.predictedValue,
            threshold: thresholds.latencyCritical,
            confidence: trend.confidence,
            timestamp: now,
            dismissed: false,
            notificationShown: false,
          });
        } else if (minutesToWarning > 0 && minutesToWarning <= thresholds.predictionMinutes) {
          alerts.push({
            id: generateAlertId('latency_degrading'),
            type: 'latency_degrading',
            severity: 'warning',
            title: 'Latency Increasing',
            message: `Latency is trending upward and may reach warning levels (${thresholds.latencyWarning}ms) in approximately ${Math.round(minutesToWarning)} minutes.`,
            estimatedMinutesUntilIssue: minutesToWarning,
            currentValue: currentLatency,
            predictedValue: trend.predictedValue,
            threshold: thresholds.latencyWarning,
            confidence: trend.confidence,
            timestamp: now,
            dismissed: false,
            notificationShown: false,
          });
        }
      }
    }
  }

  // Check packet loss trend
  if (packetLossSamples.length >= 5) {
    const trend = analyzeTrend(packetLossSamples, thresholds.predictionMinutes);

    if (trend.direction === 'increasing' && trend.confidence >= thresholds.minConfidence) {
      const currentPacketLoss = packetLossSamples[packetLossSamples.length - 1].value;

      if (trend.slopePerMinute > 0) {
        const minutesToWarning =
          (thresholds.packetLossWarning - currentPacketLoss) / trend.slopePerMinute;
        const minutesToCritical =
          (thresholds.packetLossCritical - currentPacketLoss) / trend.slopePerMinute;

        if (minutesToCritical > 0 && minutesToCritical <= thresholds.predictionMinutes) {
          alerts.push({
            id: generateAlertId('packet_loss_spike'),
            type: 'packet_loss_spike',
            severity: 'critical',
            title: 'Packet Loss Spike Predicted',
            message: `Packet loss is increasing and may reach critical levels (${thresholds.packetLossCritical}%) in approximately ${Math.round(minutesToCritical)} minutes.`,
            estimatedMinutesUntilIssue: minutesToCritical,
            currentValue: currentPacketLoss,
            predictedValue: trend.predictedValue,
            threshold: thresholds.packetLossCritical,
            confidence: trend.confidence,
            timestamp: now,
            dismissed: false,
            notificationShown: false,
          });
        } else if (minutesToWarning > 0 && minutesToWarning <= thresholds.predictionMinutes) {
          alerts.push({
            id: generateAlertId('packet_loss_spike'),
            type: 'packet_loss_spike',
            severity: 'warning',
            title: 'Packet Loss Increasing',
            message: `Packet loss is trending upward and may reach warning levels (${thresholds.packetLossWarning}%) in approximately ${Math.round(minutesToWarning)} minutes.`,
            estimatedMinutesUntilIssue: minutesToWarning,
            currentValue: currentPacketLoss,
            predictedValue: trend.predictedValue,
            threshold: thresholds.packetLossWarning,
            confidence: trend.confidence,
            timestamp: now,
            dismissed: false,
            notificationShown: false,
          });
        }
      }
    }
  }

  // Check jitter trend
  if (jitterSamples.length >= 5) {
    const trend = analyzeTrend(jitterSamples, thresholds.predictionMinutes);

    if (trend.direction === 'increasing' && trend.confidence >= thresholds.minConfidence) {
      const currentJitter = jitterSamples[jitterSamples.length - 1].value;

      if (trend.slopePerMinute > 0) {
        const minutesToWarning = (thresholds.jitterWarning - currentJitter) / trend.slopePerMinute;
        const minutesToCritical =
          (thresholds.jitterCritical - currentJitter) / trend.slopePerMinute;

        if (minutesToCritical > 0 && minutesToCritical <= thresholds.predictionMinutes) {
          alerts.push({
            id: generateAlertId('jitter_increasing'),
            type: 'jitter_increasing',
            severity: 'critical',
            title: 'Critical Jitter Predicted',
            message: `Network jitter is increasing and may reach critical levels (${thresholds.jitterCritical}ms) in approximately ${Math.round(minutesToCritical)} minutes.`,
            estimatedMinutesUntilIssue: minutesToCritical,
            currentValue: currentJitter,
            predictedValue: trend.predictedValue,
            threshold: thresholds.jitterCritical,
            confidence: trend.confidence,
            timestamp: now,
            dismissed: false,
            notificationShown: false,
          });
        } else if (minutesToWarning > 0 && minutesToWarning <= thresholds.predictionMinutes) {
          alerts.push({
            id: generateAlertId('jitter_increasing'),
            type: 'jitter_increasing',
            severity: 'warning',
            title: 'Jitter Increasing',
            message: `Network jitter is trending upward and may reach warning levels (${thresholds.jitterWarning}ms) in approximately ${Math.round(minutesToWarning)} minutes.`,
            estimatedMinutesUntilIssue: minutesToWarning,
            currentValue: currentJitter,
            predictedValue: trend.predictedValue,
            threshold: thresholds.jitterWarning,
            confidence: trend.confidence,
            timestamp: now,
            dismissed: false,
            notificationShown: false,
          });
        }
      }
    }
  }

  // Check stability trend (note: decreasing is bad for stability)
  if (stabilitySamples.length >= 5) {
    const trend = analyzeTrend(stabilitySamples, thresholds.predictionMinutes);

    if (trend.direction === 'decreasing' && trend.confidence >= thresholds.minConfidence) {
      const currentStability = stabilitySamples[stabilitySamples.length - 1].value;

      if (trend.slopePerMinute < 0) {
        const minutesToWarning =
          (currentStability - thresholds.stabilityWarning) / Math.abs(trend.slopePerMinute);
        const minutesToCritical =
          (currentStability - thresholds.stabilityCritical) / Math.abs(trend.slopePerMinute);

        if (minutesToCritical > 0 && minutesToCritical <= thresholds.predictionMinutes) {
          alerts.push({
            id: generateAlertId('stability_declining'),
            type: 'stability_declining',
            severity: 'critical',
            title: 'Critical Stability Drop Predicted',
            message: `Connection stability is declining and may reach critical levels (${thresholds.stabilityCritical}/100) in approximately ${Math.round(minutesToCritical)} minutes.`,
            estimatedMinutesUntilIssue: minutesToCritical,
            currentValue: currentStability,
            predictedValue: trend.predictedValue,
            threshold: thresholds.stabilityCritical,
            confidence: trend.confidence,
            timestamp: now,
            dismissed: false,
            notificationShown: false,
          });
        } else if (minutesToWarning > 0 && minutesToWarning <= thresholds.predictionMinutes) {
          alerts.push({
            id: generateAlertId('stability_declining'),
            type: 'stability_declining',
            severity: 'warning',
            title: 'Stability Declining',
            message: `Connection stability is trending downward and may reach warning levels (${thresholds.stabilityWarning}/100) in approximately ${Math.round(minutesToWarning)} minutes.`,
            estimatedMinutesUntilIssue: minutesToWarning,
            currentValue: currentStability,
            predictedValue: trend.predictedValue,
            threshold: thresholds.stabilityWarning,
            confidence: trend.confidence,
            timestamp: now,
            dismissed: false,
            notificationShown: false,
          });
        }
      }
    }
  }

  // Log generated alerts
  if (alerts.length > 0) {
    logger.debug(`Generated ${alerts.length} predictive alerts`, {
      types: alerts.map((a) => a.type),
    });
  }

  return alerts;
}

/**
 * Format the estimated time until issue for display
 */
export function formatTimeUntilIssue(minutes: number): string {
  if (minutes < 1) {
    return 'less than 1 minute';
  } else if (minutes < 2) {
    return '~1 minute';
  } else if (minutes < 60) {
    return `~${Math.round(minutes)} minutes`;
  } else {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = Math.round(minutes % 60);
    if (remainingMinutes === 0) {
      return `~${hours} hour${hours > 1 ? 's' : ''}`;
    }
    return `~${hours}h ${remainingMinutes}m`;
  }
}

/**
 * Get alert severity color classes
 */
export function getAlertSeverityColor(severity: AlertSeverity): string {
  switch (severity) {
    case 'critical':
      return 'text-red-400';
    case 'warning':
      return 'text-yellow-400';
    default:
      return 'text-gray-400';
  }
}

/**
 * Get alert severity background color classes
 */
export function getAlertSeverityBgColor(severity: AlertSeverity): string {
  switch (severity) {
    case 'critical':
      return 'bg-red-500/20';
    case 'warning':
      return 'bg-yellow-500/20';
    default:
      return 'bg-gray-500/20';
  }
}

/**
 * Get alert type icon
 */
export function getAlertTypeIcon(type: PredictiveAlertType): string {
  switch (type) {
    case 'latency_degrading':
      return '⏱';
    case 'packet_loss_spike':
      return '📡';
    case 'stability_declining':
      return '📉';
    case 'jitter_increasing':
      return '〰';
    case 'connection_at_risk':
      return '⚠';
    default:
      return '!';
  }
}
