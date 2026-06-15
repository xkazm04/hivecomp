/**
 * P2P Metrics Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  P2PMetricsCollector,
  P2PMetricsMonitor,
  ConsoleMetricsReporter,
  EventMetricsReporter,
  evaluateConnectionHealth,
} from '../metrics';
import { P2PError, P2PErrorCode } from '../errors';
import type { P2PConnectionStats } from '@/types/p2p';

describe('P2PMetricsCollector', () => {
  let collector: P2PMetricsCollector;

  beforeEach(() => {
    collector = new P2PMetricsCollector();
  });

  describe('Connection metrics', () => {
    it('should record connection attempts', () => {
      collector.recordConnectionAttempt();
      collector.recordConnectionAttempt();
      collector.recordConnectionAttempt();

      const metrics = collector.getConnectionMetrics();
      expect(metrics.connectionAttempts).toBe(3);
    });

    it('should record successful connections', () => {
      collector.recordConnectionAttempt();
      collector.recordConnectionSuccess(100, true);

      const metrics = collector.getConnectionMetrics();
      expect(metrics.successfulConnections).toBe(1);
      expect(metrics.activeConnections).toBe(1);
      expect(metrics.avgConnectionTimeMs).toBe(100);
    });

    it('should record failed connections', () => {
      collector.recordConnectionAttempt();
      collector.recordConnectionFailure();

      const metrics = collector.getConnectionMetrics();
      expect(metrics.failedConnections).toBe(1);
    });

    it('should record connection close', () => {
      collector.recordConnectionSuccess(100, true);
      collector.recordConnectionSuccess(150, false);
      expect(collector.getConnectionMetrics().activeConnections).toBe(2);

      collector.recordConnectionClose();
      expect(collector.getConnectionMetrics().activeConnections).toBe(1);
    });

    it('should track P2P vs relay connections', () => {
      collector.recordConnectionSuccess(100, true); // P2P
      collector.recordConnectionSuccess(150, true); // P2P
      collector.recordConnectionSuccess(200, false); // Relay

      const metrics = collector.getConnectionMetrics();
      expect(metrics.p2pSuccessRate).toBeCloseTo(2 / 3, 2);
    });

    it('should track ICE gathering success', () => {
      collector.recordIceGathering(true);
      collector.recordIceGathering(true);
      collector.recordIceGathering(false);

      const metrics = collector.getConnectionMetrics();
      expect(metrics.iceGatheringSuccessRate).toBeCloseTo(2 / 3, 2);
    });
  });

  describe('Transfer metrics', () => {
    it('should record bytes sent', () => {
      collector.recordBytesSent(1000);
      collector.recordBytesSent(500);

      const metrics = collector.getTransferMetrics();
      expect(metrics.bytesSent).toBe(1500);
    });

    it('should record bytes received', () => {
      collector.recordBytesReceived(2000);
      collector.recordBytesReceived(1000);

      const metrics = collector.getTransferMetrics();
      expect(metrics.bytesReceived).toBe(3000);
    });

    it('should record completed transfers', () => {
      collector.recordTransferComplete(1000, 1000000); // 1MB in 1s = 1MB/s
      collector.recordTransferComplete(500, 500000); // 0.5MB in 0.5s = 1MB/s

      const metrics = collector.getTransferMetrics();
      expect(metrics.transfersCompleted).toBe(2);
      expect(metrics.avgTransferSpeed).toBeCloseTo(1000000, -2);
    });

    it('should record failed transfers', () => {
      collector.recordTransferFailure();
      collector.recordTransferFailure();

      const metrics = collector.getTransferMetrics();
      expect(metrics.transfersFailed).toBe(2);
    });

    it('should record latency', () => {
      collector.recordLatency(50);
      collector.recordLatency(100);
      collector.recordLatency(150);

      const metrics = collector.getTransferMetrics();
      expect(metrics.avgLatencyMs).toBe(100);
    });
  });

  describe('Health metrics', () => {
    it('should calculate health score', () => {
      // Good connection - high health
      collector.recordConnectionAttempt();
      collector.recordConnectionSuccess(100, true);
      collector.recordTransferComplete(1000, 100000);

      const metrics = collector.getHealthMetrics();
      expect(metrics.healthScore).toBeGreaterThan(80);
    });

    it('should penalize health for errors', () => {
      collector.recordConnectionAttempt();
      collector.recordConnectionSuccess(100, true);

      // Record multiple errors
      for (let i = 0; i < 10; i++) {
        collector.recordError(new P2PError('Test', P2PErrorCode.CONNECTION_FAILED));
      }

      const metrics = collector.getHealthMetrics();
      expect(metrics.errorRate).toBeGreaterThan(0);
    });

    it('should calculate stability score', () => {
      collector.recordConnectionAttempt();
      collector.recordConnectionSuccess(100, true);
      collector.recordConnectionAttempt();
      collector.recordConnectionFailure();

      const metrics = collector.getHealthMetrics();
      // 50% connection success, 100% transfer success (no transfers) = 75%
      expect(metrics.stabilityScore).toBeLessThan(100);
    });

    it('should track time since last error', () => {
      const metrics1 = collector.getHealthMetrics();
      expect(metrics1.timeSinceLastError).toBeGreaterThan(0);

      collector.recordError(new P2PError('Test', P2PErrorCode.CONNECTION_FAILED));

      const metrics2 = collector.getHealthMetrics();
      expect(metrics2.timeSinceLastError).toBeLessThan(1000);
    });
  });

  describe('Error handling', () => {
    it('should record errors', () => {
      const error = new P2PError('Test', P2PErrorCode.CONNECTION_FAILED);
      collector.recordError(error);

      const aggregator = collector.getErrorAggregator();
      expect(aggregator.getAll()).toHaveLength(1);
    });

    it('should include errors in snapshot', () => {
      collector.recordError(new P2PError('Test 1', P2PErrorCode.CONNECTION_FAILED));
      collector.recordError(new P2PError('Test 2', P2PErrorCode.ENCRYPTION_FAILED));

      const snapshot = collector.getSnapshot();
      expect(snapshot.errors.total).toBe(2);
      expect(snapshot.errors.byCode[P2PErrorCode.CONNECTION_FAILED]).toBe(1);
      expect(snapshot.errors.byCode[P2PErrorCode.ENCRYPTION_FAILED]).toBe(1);
    });
  });

  describe('Histograms', () => {
    it('should create latency histogram', () => {
      collector.recordLatency(10);
      collector.recordLatency(50);
      collector.recordLatency(100);
      collector.recordLatency(200);
      collector.recordLatency(500);

      const histogram = collector.getLatencyHistogram();

      expect(histogram.name).toBe('latency_ms');
      expect(histogram.count).toBe(5);
      expect(histogram.min).toBe(10);
      expect(histogram.max).toBe(500);
      expect(histogram.avg).toBe(172);
    });

    it('should create transfer speed histogram', () => {
      collector.recordTransferComplete(100, 10000); // 100KB/s
      collector.recordTransferComplete(100, 100000); // 1MB/s
      collector.recordTransferComplete(100, 1000000); // 10MB/s

      const histogram = collector.getTransferSpeedHistogram();

      expect(histogram.name).toBe('transfer_speed_bytes_per_sec');
      expect(histogram.count).toBe(3);
    });

    it('should handle empty histogram', () => {
      const histogram = collector.getLatencyHistogram();

      expect(histogram.count).toBe(0);
      expect(histogram.min).toBe(0);
      expect(histogram.max).toBe(0);
      expect(histogram.avg).toBe(0);
    });
  });

  describe('Snapshot', () => {
    it('should create complete snapshot', () => {
      collector.recordConnectionAttempt();
      collector.recordConnectionSuccess(100, true);
      collector.recordBytesSent(1000);
      collector.recordBytesReceived(2000);
      collector.recordLatency(50);

      const snapshot = collector.getSnapshot();

      expect(snapshot.timestamp).toBeLessThanOrEqual(Date.now());
      expect(snapshot.connection.connectionAttempts).toBe(1);
      expect(snapshot.transfer.bytesSent).toBe(1000);
      expect(snapshot.health.healthScore).toBeGreaterThan(0);
    });
  });

  describe('Reset', () => {
    it('should reset all metrics', () => {
      collector.recordConnectionAttempt();
      collector.recordBytesSent(1000);
      collector.recordError(new P2PError('Test', P2PErrorCode.CONNECTION_FAILED));

      collector.reset();

      const connectionMetrics = collector.getConnectionMetrics();
      const transferMetrics = collector.getTransferMetrics();
      const errorAggregator = collector.getErrorAggregator();

      expect(connectionMetrics.connectionAttempts).toBe(0);
      expect(transferMetrics.bytesSent).toBe(0);
      expect(errorAggregator.getAll()).toHaveLength(0);
    });
  });
});

describe('P2PMetricsMonitor', () => {
  let collector: P2PMetricsCollector;
  let monitor: P2PMetricsMonitor;

  beforeEach(() => {
    vi.useFakeTimers();
    collector = new P2PMetricsCollector();
    monitor = new P2PMetricsMonitor(collector, 1000);
  });

  afterEach(() => {
    vi.useRealTimers();
    monitor.stop();
  });

  it('should add reporters', () => {
    const reporter = new ConsoleMetricsReporter();
    monitor.addReporter(reporter);

    // Verify no errors
    expect(() => monitor.report()).not.toThrow();
  });

  it('should report periodically', () => {
    const reporter = { report: vi.fn() };
    monitor.addReporter(reporter);
    monitor.start();

    vi.advanceTimersByTime(1000);
    expect(reporter.report).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1000);
    expect(reporter.report).toHaveBeenCalledTimes(2);
  });

  it('should stop periodic reporting', () => {
    const reporter = { report: vi.fn() };
    monitor.addReporter(reporter);
    monitor.start();

    vi.advanceTimersByTime(1000);
    expect(reporter.report).toHaveBeenCalledTimes(1);

    monitor.stop();

    vi.advanceTimersByTime(5000);
    expect(reporter.report).toHaveBeenCalledTimes(1); // No more calls
  });

  it('should report immediately', () => {
    const reporter = { report: vi.fn() };
    monitor.addReporter(reporter);

    monitor.report();

    expect(reporter.report).toHaveBeenCalledTimes(1);
  });

  it('should get snapshot', () => {
    collector.recordConnectionAttempt();
    const snapshot = monitor.getSnapshot();
    expect(snapshot.connection.connectionAttempts).toBe(1);
  });
});

describe('ConsoleMetricsReporter', () => {
  it('should report to console', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const reporter = new ConsoleMetricsReporter();
    const collector = new P2PMetricsCollector();
    collector.recordConnectionAttempt();

    reporter.report(collector.getSnapshot());

    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

describe('EventMetricsReporter', () => {
  it('should notify listeners', () => {
    const reporter = new EventMetricsReporter();
    const listener = vi.fn();

    reporter.addListener(listener);

    const collector = new P2PMetricsCollector();
    reporter.report(collector.getSnapshot());

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('should return unsubscribe function', () => {
    const reporter = new EventMetricsReporter();
    const listener = vi.fn();

    const unsubscribe = reporter.addListener(listener);
    unsubscribe();

    const collector = new P2PMetricsCollector();
    reporter.report(collector.getSnapshot());

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('evaluateConnectionHealth', () => {
  let collector: P2PMetricsCollector;

  beforeEach(() => {
    collector = new P2PMetricsCollector();
  });

  it('should evaluate good connection health', () => {
    const stats: P2PConnectionStats = {
      bytesReceived: 1000000,
      bytesSent: 100000,
      packetsReceived: 1000,
      packetsSent: 100,
      packetsLost: 0,
      latency: 20,
      jitter: 5,
      connectionStartTime: Date.now() - 60000,
    };

    const health = evaluateConnectionHealth(stats, collector);

    expect(health.quality).toBe('good');
    expect(health.latencyCategory).toBe('low');
    expect(health.stability).toBe('stable');
    expect(health.suggestedAction).toBe('none');
  });

  it('should evaluate fair connection health', () => {
    const stats: P2PConnectionStats = {
      bytesReceived: 1000000,
      bytesSent: 100000,
      packetsReceived: 1000,
      packetsSent: 100,
      packetsLost: 30, // ~3% loss
      latency: 150,
      jitter: 40,
      connectionStartTime: Date.now() - 60000,
    };

    const health = evaluateConnectionHealth(stats, collector);

    expect(health.quality).toBe('fair');
    expect(health.latencyCategory).toBe('medium');
  });

  it('should evaluate poor connection health', () => {
    const stats: P2PConnectionStats = {
      bytesReceived: 1000000,
      bytesSent: 100000,
      packetsReceived: 1000,
      packetsSent: 100,
      packetsLost: 150, // ~15% loss
      latency: 500,
      jitter: 150,
      connectionStartTime: Date.now() - 60000,
    };

    const health = evaluateConnectionHealth(stats, collector);

    expect(health.quality).toBe('poor');
    expect(health.latencyCategory).toBe('high');
    expect(health.stability).toBe('unstable');
  });

  it('should suggest reconnect for degraded connection', () => {
    const stats: P2PConnectionStats = {
      bytesReceived: 1000000,
      bytesSent: 100000,
      packetsReceived: 1000,
      packetsSent: 100,
      packetsLost: 60, // ~6% loss
      latency: 250,
      jitter: 60,
      connectionStartTime: Date.now() - 60000,
    };

    const health = evaluateConnectionHealth(stats, collector);

    expect(health.stability).toBe('degraded');
    expect(health.suggestedAction).toBe('reconnect');
  });

  it('should suggest fallback for very poor connection', () => {
    const stats: P2PConnectionStats = {
      bytesReceived: 1000000,
      bytesSent: 100000,
      packetsReceived: 1000,
      packetsSent: 100,
      packetsLost: 200, // ~20% loss
      latency: 600,
      jitter: 200,
      connectionStartTime: Date.now() - 60000,
    };

    const health = evaluateConnectionHealth(stats, collector);

    expect(health.suggestedAction).toBe('fallback_relay');
  });
});
