/**
 * P2P Metrics and Monitoring
 *
 * Comprehensive metrics collection for P2P connections, transfers, and health.
 */

import type { P2PConnectionStats, P2PConnectionHealth } from '@/types/p2p';
import { P2PError, ErrorAggregator } from './errors';

/**
 * Metric types.
 */
export enum MetricType {
  COUNTER = 'counter',
  GAUGE = 'gauge',
  HISTOGRAM = 'histogram',
  TIMING = 'timing',
}

/**
 * Base metric interface.
 */
export interface Metric {
  name: string;
  type: MetricType;
  value: number;
  timestamp: number;
  labels?: Record<string, string>;
}

/**
 * Histogram bucket.
 */
export interface HistogramBucket {
  le: number; // "less than or equal"
  count: number;
}

/**
 * Histogram metric with percentile tracking.
 */
export interface HistogramMetric {
  name: string;
  count: number;
  sum: number;
  min: number;
  max: number;
  avg: number;
  p50: number;
  p90: number;
  p95: number;
  p99: number;
  buckets: HistogramBucket[];
}

/**
 * Connection metrics.
 */
export interface ConnectionMetrics {
  /** Total connection attempts */
  connectionAttempts: number;
  /** Successful connections */
  successfulConnections: number;
  /** Failed connections */
  failedConnections: number;
  /** Current active connections */
  activeConnections: number;
  /** Average connection time (ms) */
  avgConnectionTimeMs: number;
  /** ICE gathering success rate */
  iceGatheringSuccessRate: number;
  /** P2P vs Relay connection rate */
  p2pSuccessRate: number;
}

/**
 * Transfer metrics.
 */
export interface TransferMetrics {
  /** Total bytes sent */
  bytesSent: number;
  /** Total bytes received */
  bytesReceived: number;
  /** Total transfers completed */
  transfersCompleted: number;
  /** Total transfers failed */
  transfersFailed: number;
  /** Average transfer speed (bytes/sec) */
  avgTransferSpeed: number;
  /** Average latency (ms) */
  avgLatencyMs: number;
  /** Packet loss rate */
  packetLossRate: number;
}

/**
 * Health metrics.
 */
export interface HealthMetrics {
  /** Overall health score (0-100) */
  healthScore: number;
  /** Connection stability score */
  stabilityScore: number;
  /** Error rate */
  errorRate: number;
  /** Uptime percentage */
  uptimePercentage: number;
  /** Time since last error (ms) */
  timeSinceLastError: number;
}

/**
 * Complete P2P metrics snapshot.
 */
export interface P2PMetricsSnapshot {
  timestamp: number;
  connection: ConnectionMetrics;
  transfer: TransferMetrics;
  health: HealthMetrics;
  errors: {
    total: number;
    byCode: Record<number, number>;
    recent: P2PError[];
  };
}

/**
 * Timing sample for latency calculations.
 */
interface TimingSample {
  value: number;
  timestamp: number;
}

/**
 * Metrics collector for P2P operations.
 */
export class P2PMetricsCollector {
  private connectionAttempts: number = 0;
  private successfulConnections: number = 0;
  private failedConnections: number = 0;
  private activeConnections: number = 0;
  private connectionTimes: TimingSample[] = [];

  private bytesSent: number = 0;
  private bytesReceived: number = 0;
  private transfersCompleted: number = 0;
  private transfersFailed: number = 0;
  private transferSpeeds: TimingSample[] = [];
  private latencies: TimingSample[] = [];

  private p2pConnections: number = 0;
  private relayConnections: number = 0;
  private iceGatheringSuccesses: number = 0;
  private iceGatheringAttempts: number = 0;

  private startTime: number = Date.now();
  private lastErrorTime: number = 0;
  private errorAggregator: ErrorAggregator;

  private maxSamples: number;
  private sampleWindowMs: number;

  constructor(options?: { maxSamples?: number; sampleWindowMs?: number }) {
    this.maxSamples = options?.maxSamples ?? 1000;
    this.sampleWindowMs = options?.sampleWindowMs ?? 300000; // 5 minutes
    this.errorAggregator = new ErrorAggregator(100);
  }

  // === Connection metrics ===

  /**
   * Record a connection attempt.
   */
  recordConnectionAttempt(): void {
    this.connectionAttempts++;
  }

  /**
   * Record a successful connection.
   */
  recordConnectionSuccess(connectionTimeMs: number, isP2P: boolean): void {
    this.successfulConnections++;
    this.activeConnections++;
    this.addSample(this.connectionTimes, connectionTimeMs);

    if (isP2P) {
      this.p2pConnections++;
    } else {
      this.relayConnections++;
    }
  }

  /**
   * Record a failed connection.
   */
  recordConnectionFailure(error?: P2PError): void {
    this.failedConnections++;
    if (error) {
      this.recordError(error);
    }
  }

  /**
   * Record a connection close.
   */
  recordConnectionClose(): void {
    this.activeConnections = Math.max(0, this.activeConnections - 1);
  }

  /**
   * Record ICE gathering result.
   */
  recordIceGathering(success: boolean): void {
    this.iceGatheringAttempts++;
    if (success) {
      this.iceGatheringSuccesses++;
    }
  }

  // === Transfer metrics ===

  /**
   * Record bytes sent.
   */
  recordBytesSent(bytes: number): void {
    this.bytesSent += bytes;
  }

  /**
   * Record bytes received.
   */
  recordBytesReceived(bytes: number): void {
    this.bytesReceived += bytes;
  }

  /**
   * Record a completed transfer.
   */
  recordTransferComplete(durationMs: number, bytes: number): void {
    this.transfersCompleted++;
    const speed = (bytes / durationMs) * 1000; // bytes/sec
    this.addSample(this.transferSpeeds, speed);
  }

  /**
   * Record a failed transfer.
   */
  recordTransferFailure(error?: P2PError): void {
    this.transfersFailed++;
    if (error) {
      this.recordError(error);
    }
  }

  /**
   * Record latency measurement.
   */
  recordLatency(latencyMs: number): void {
    this.addSample(this.latencies, latencyMs);
  }

  // === Error metrics ===

  /**
   * Record an error.
   */
  recordError(error: P2PError): void {
    this.lastErrorTime = Date.now();
    this.errorAggregator.record(error);
  }

  /**
   * Get error aggregator for detailed error analysis.
   */
  getErrorAggregator(): ErrorAggregator {
    return this.errorAggregator;
  }

  // === Metrics retrieval ===

  /**
   * Get connection metrics.
   */
  getConnectionMetrics(): ConnectionMetrics {
    const totalP2PAndRelay = this.p2pConnections + this.relayConnections;

    return {
      connectionAttempts: this.connectionAttempts,
      successfulConnections: this.successfulConnections,
      failedConnections: this.failedConnections,
      activeConnections: this.activeConnections,
      avgConnectionTimeMs: this.calculateAvg(this.connectionTimes),
      iceGatheringSuccessRate:
        this.iceGatheringAttempts > 0
          ? this.iceGatheringSuccesses / this.iceGatheringAttempts
          : 0,
      p2pSuccessRate:
        totalP2PAndRelay > 0 ? this.p2pConnections / totalP2PAndRelay : 0,
    };
  }

  /**
   * Get transfer metrics.
   */
  getTransferMetrics(): TransferMetrics {
    return {
      bytesSent: this.bytesSent,
      bytesReceived: this.bytesReceived,
      transfersCompleted: this.transfersCompleted,
      transfersFailed: this.transfersFailed,
      avgTransferSpeed: this.calculateAvg(this.transferSpeeds),
      avgLatencyMs: this.calculateAvg(this.latencies),
      packetLossRate: this.calculatePacketLossRate(),
    };
  }

  /**
   * Get health metrics.
   */
  getHealthMetrics(): HealthMetrics {
    const recentErrors = this.errorAggregator.getRecent(60000);
    const totalOperations = this.connectionAttempts + this.transfersCompleted + this.transfersFailed;

    const errorRate = totalOperations > 0
      ? recentErrors.length / Math.max(1, totalOperations / 60)
      : 0;

    const stabilityScore = this.calculateStabilityScore();
    const healthScore = this.calculateHealthScore(errorRate, stabilityScore);
    const uptime = Date.now() - this.startTime;

    return {
      healthScore,
      stabilityScore,
      errorRate,
      uptimePercentage: 100, // Would track actual downtime in real implementation
      timeSinceLastError: this.lastErrorTime > 0 ? Date.now() - this.lastErrorTime : uptime,
    };
  }

  /**
   * Get complete metrics snapshot.
   */
  getSnapshot(): P2PMetricsSnapshot {
    const allErrors = this.errorAggregator.getAll();
    const errorsByCode: Record<number, number> = {};

    for (const error of allErrors) {
      errorsByCode[error.code] = (errorsByCode[error.code] ?? 0) + 1;
    }

    return {
      timestamp: Date.now(),
      connection: this.getConnectionMetrics(),
      transfer: this.getTransferMetrics(),
      health: this.getHealthMetrics(),
      errors: {
        total: allErrors.length,
        byCode: errorsByCode,
        recent: this.errorAggregator.getRecent(60000),
      },
    };
  }

  /**
   * Create histogram from samples.
   */
  getLatencyHistogram(): HistogramMetric {
    return this.createHistogram('latency_ms', this.latencies, [10, 25, 50, 100, 250, 500, 1000]);
  }

  /**
   * Create histogram from samples.
   */
  getTransferSpeedHistogram(): HistogramMetric {
    return this.createHistogram(
      'transfer_speed_bytes_per_sec',
      this.transferSpeeds,
      [10000, 100000, 500000, 1000000, 5000000, 10000000]
    );
  }

  /**
   * Reset all metrics.
   */
  reset(): void {
    this.connectionAttempts = 0;
    this.successfulConnections = 0;
    this.failedConnections = 0;
    this.activeConnections = 0;
    this.connectionTimes = [];
    this.bytesSent = 0;
    this.bytesReceived = 0;
    this.transfersCompleted = 0;
    this.transfersFailed = 0;
    this.transferSpeeds = [];
    this.latencies = [];
    this.p2pConnections = 0;
    this.relayConnections = 0;
    this.iceGatheringSuccesses = 0;
    this.iceGatheringAttempts = 0;
    this.startTime = Date.now();
    this.lastErrorTime = 0;
    this.errorAggregator.clear();
  }

  // === Private helpers ===

  private addSample(samples: TimingSample[], value: number): void {
    const now = Date.now();

    // Remove old samples
    const cutoff = now - this.sampleWindowMs;
    while (samples.length > 0 && samples[0].timestamp < cutoff) {
      samples.shift();
    }

    // Trim if too many
    if (samples.length >= this.maxSamples) {
      samples.shift();
    }

    samples.push({ value, timestamp: now });
  }

  private calculateAvg(samples: TimingSample[]): number {
    if (samples.length === 0) return 0;
    const sum = samples.reduce((acc, s) => acc + s.value, 0);
    return sum / samples.length;
  }

  private calculatePercentile(samples: TimingSample[], percentile: number): number {
    if (samples.length === 0) return 0;
    const sorted = [...samples].sort((a, b) => a.value - b.value);
    const index = Math.floor((percentile / 100) * sorted.length);
    return sorted[Math.min(index, sorted.length - 1)].value;
  }

  private createHistogram(
    name: string,
    samples: TimingSample[],
    bucketBoundaries: number[]
  ): HistogramMetric {
    const values = samples.map((s) => s.value);

    if (values.length === 0) {
      return {
        name,
        count: 0,
        sum: 0,
        min: 0,
        max: 0,
        avg: 0,
        p50: 0,
        p90: 0,
        p95: 0,
        p99: 0,
        buckets: bucketBoundaries.map((le) => ({ le, count: 0 })),
      };
    }

    const sorted = [...values].sort((a, b) => a - b);
    const sum = values.reduce((acc, v) => acc + v, 0);

    const buckets: HistogramBucket[] = bucketBoundaries.map((le) => ({
      le,
      count: values.filter((v) => v <= le).length,
    }));

    return {
      name,
      count: values.length,
      sum,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      avg: sum / values.length,
      p50: this.calculatePercentile(samples, 50),
      p90: this.calculatePercentile(samples, 90),
      p95: this.calculatePercentile(samples, 95),
      p99: this.calculatePercentile(samples, 99),
      buckets,
    };
  }

  private calculatePacketLossRate(): number {
    // Would calculate from actual packet stats in real implementation
    // For now, estimate from transfer failures
    const total = this.transfersCompleted + this.transfersFailed;
    if (total === 0) return 0;
    return this.transfersFailed / total;
  }

  private calculateStabilityScore(): number {
    // Calculate based on connection success rate and error frequency
    const connectionSuccessRate =
      this.connectionAttempts > 0
        ? this.successfulConnections / this.connectionAttempts
        : 1;

    const transferSuccessRate =
      this.transfersCompleted + this.transfersFailed > 0
        ? this.transfersCompleted / (this.transfersCompleted + this.transfersFailed)
        : 1;

    // Average of connection and transfer success rates
    return ((connectionSuccessRate + transferSuccessRate) / 2) * 100;
  }

  private calculateHealthScore(errorRate: number, stabilityScore: number): number {
    // Combine stability score with error rate penalty
    const errorPenalty = Math.min(errorRate * 10, 50); // Max 50 point penalty
    return Math.max(0, stabilityScore - errorPenalty);
  }
}

/**
 * Metrics reporter interface for exporting metrics.
 */
export interface MetricsReporter {
  report(snapshot: P2PMetricsSnapshot): void;
}

/**
 * Console metrics reporter for debugging.
 */
export class ConsoleMetricsReporter implements MetricsReporter {
  report(snapshot: P2PMetricsSnapshot): void {
    console.warn('=== P2P Metrics ===');
    console.warn('Connection:', snapshot.connection);
    console.warn('Transfer:', snapshot.transfer);
    console.warn('Health:', snapshot.health);
    console.warn('Errors:', snapshot.errors.total, 'total');
  }
}

/**
 * Event-based metrics reporter.
 */
export class EventMetricsReporter implements MetricsReporter {
  private listeners: ((snapshot: P2PMetricsSnapshot) => void)[] = [];

  addListener(listener: (snapshot: P2PMetricsSnapshot) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index > -1) {
        this.listeners.splice(index, 1);
      }
    };
  }

  report(snapshot: P2PMetricsSnapshot): void {
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch (e) {
        console.error('Error in metrics listener:', e);
      }
    }
  }
}

/**
 * Metrics monitor with periodic reporting.
 */
export class P2PMetricsMonitor {
  private collector: P2PMetricsCollector;
  private reporters: MetricsReporter[] = [];
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private intervalMs: number;

  constructor(collector: P2PMetricsCollector, intervalMs: number = 30000) {
    this.collector = collector;
    this.intervalMs = intervalMs;
  }

  /**
   * Add a metrics reporter.
   */
  addReporter(reporter: MetricsReporter): void {
    this.reporters.push(reporter);
  }

  /**
   * Start periodic reporting.
   */
  start(): void {
    if (this.intervalId) return;

    this.intervalId = setInterval(() => {
      this.report();
    }, this.intervalMs);
  }

  /**
   * Stop periodic reporting.
   */
  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /**
   * Report metrics immediately.
   */
  report(): void {
    const snapshot = this.collector.getSnapshot();
    for (const reporter of this.reporters) {
      try {
        reporter.report(snapshot);
      } catch (e) {
        console.error('Error reporting metrics:', e);
      }
    }
  }

  /**
   * Get current snapshot.
   */
  getSnapshot(): P2PMetricsSnapshot {
    return this.collector.getSnapshot();
  }
}

/**
 * Connection health evaluator using metrics.
 */
export function evaluateConnectionHealth(
  stats: P2PConnectionStats,
  metrics: P2PMetricsCollector
): P2PConnectionHealth {
  const healthMetrics = metrics.getHealthMetrics();

  // Calculate quality score based on multiple factors
  let qualityScore = 100;

  // Latency penalty
  if (stats.latency > 500) {
    qualityScore -= 30;
  } else if (stats.latency > 200) {
    qualityScore -= 15;
  } else if (stats.latency > 100) {
    qualityScore -= 5;
  }

  // Packet loss penalty
  const packetLoss = stats.packetsLost / Math.max(1, stats.packetsReceived + stats.packetsLost);
  if (packetLoss > 0.1) {
    qualityScore -= 40;
  } else if (packetLoss > 0.05) {
    qualityScore -= 20;
  } else if (packetLoss > 0.01) {
    qualityScore -= 10;
  }

  // Jitter penalty
  if (stats.jitter > 100) {
    qualityScore -= 20;
  } else if (stats.jitter > 50) {
    qualityScore -= 10;
  }

  qualityScore = Math.max(0, qualityScore);

  // Determine stability
  let stability: 'stable' | 'unstable' | 'degraded' = 'stable';
  if (qualityScore < 30) {
    stability = 'unstable';
  } else if (qualityScore < 70) {
    stability = 'degraded';
  }

  // Suggest action
  let suggestedAction: 'none' | 'reconnect' | 'fallback_relay' = 'none';
  if (qualityScore < 20) {
    suggestedAction = 'fallback_relay';
  } else if (qualityScore < 40 || stability === 'unstable') {
    suggestedAction = 'reconnect';
  }

  return {
    quality: qualityScore >= 70 ? 'good' : qualityScore >= 40 ? 'fair' : 'poor',
    latencyCategory: stats.latency < 50 ? 'low' : stats.latency < 150 ? 'medium' : 'high',
    stability,
    suggestedAction,
  };
}
