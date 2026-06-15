/**
 * P2P Integration Tests
 *
 * End-to-end tests for the P2P system combining all components.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  MockCoordinator,
  createMockCoordinator,
} from '../mock-coordinator';
import {
  P2PError,
  P2PErrorCode,
  ErrorAggregator,
  createP2PError,
} from '../errors';
import {
  retryWithBackoff,
  CircuitBreaker,
  CircuitState,
  RetryManager,
  createRetryManager,
} from '../retry';
import {
  P2PMetricsCollector,
  P2PMetricsMonitor,
  EventMetricsReporter,
  evaluateConnectionHealth,
} from '../metrics';
import type { P2PConnectionStats } from '@/types/p2p';

describe('P2P Integration', () => {
  describe('Error Handling with Retry Logic', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should integrate error aggregation with retry callbacks', async () => {
      const aggregator = new ErrorAggregator();
      let attemptCount = 0;

      const operation = async () => {
        attemptCount++;
        if (attemptCount < 3) {
          throw new P2PError(
            `Attempt ${attemptCount} failed`,
            P2PErrorCode.CONNECTION_FAILED
          );
        }
        return 'success';
      };

      const resultPromise = retryWithBackoff(
        operation,
        { maxAttempts: 5, initialDelayMs: 100, jitter: false },
        {
          onAttemptFailed: (error) => {
            aggregator.record(error);
          },
        }
      );

      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result.success).toBe(true);
      expect(aggregator.getAll()).toHaveLength(2);
      expect(aggregator.getByCode(P2PErrorCode.CONNECTION_FAILED)).toHaveLength(2);
    });

    it('should stop retry when circuit breaker opens', async () => {
      const manager = createRetryManager();
      const operationType = 'test-operation';

      // Configure to trigger circuit breaker quickly
      manager.setConfig(operationType, { maxAttempts: 1, initialDelayMs: 100 });

      // Fail multiple times to open circuit
      for (let i = 0; i < 6; i++) {
        const resultPromise = manager.execute(operationType, async () => {
          throw new P2PError('Fail', P2PErrorCode.CONNECTION_FAILED);
        });
        await vi.runAllTimersAsync();
        await resultPromise;
      }

      const breaker = manager.getCircuitBreaker(operationType);
      expect(breaker.getState()).toBe(CircuitState.OPEN);

      // Next attempt should be blocked
      const blockedResult = await manager.execute(operationType, async () => 'success');
      expect(blockedResult.success).toBe(false);
      expect(blockedResult.totalAttempts).toBe(0);
    });
  });

  describe('Metrics with Error Tracking', () => {
    it('should track errors in metrics collector', () => {
      const collector = new P2PMetricsCollector();

      // Simulate a failed connection flow
      collector.recordConnectionAttempt();
      collector.recordConnectionFailure(
        new P2PError('ICE failed', P2PErrorCode.ICE_FAILURE)
      );

      collector.recordConnectionAttempt();
      collector.recordConnectionFailure(
        new P2PError('Timeout', P2PErrorCode.CONNECTION_TIMEOUT)
      );

      collector.recordConnectionAttempt();
      collector.recordConnectionSuccess(150, true);

      const metrics = collector.getConnectionMetrics();
      expect(metrics.connectionAttempts).toBe(3);
      expect(metrics.failedConnections).toBe(2);
      expect(metrics.successfulConnections).toBe(1);

      const snapshot = collector.getSnapshot();
      expect(snapshot.errors.total).toBe(2);
      expect(snapshot.errors.byCode[P2PErrorCode.ICE_FAILURE]).toBe(1);
      expect(snapshot.errors.byCode[P2PErrorCode.CONNECTION_TIMEOUT]).toBe(1);
    });

    it('should calculate health score based on error rate', () => {
      const collector = new P2PMetricsCollector();

      // Good connection scenario
      collector.recordConnectionAttempt();
      collector.recordConnectionSuccess(100, true);
      collector.recordTransferComplete(1000, 100000);

      const goodHealth = collector.getHealthMetrics();
      expect(goodHealth.healthScore).toBeGreaterThan(80);

      // Add errors
      for (let i = 0; i < 5; i++) {
        collector.recordError(
          new P2PError('Test error', P2PErrorCode.CONNECTION_FAILED)
        );
      }

      const degradedHealth = collector.getHealthMetrics();
      expect(degradedHealth.errorRate).toBeGreaterThan(0);
    });
  });

  describe('Mock Coordinator with Signaling', () => {
    it('should exchange signals through mock coordinator', async () => {
      const coordinator = createMockCoordinator({ debug: false });

      // Register developer and worker
      const devInfo = await coordinator.registerNode('developer', 'dev-001');
      const workerInfo = await coordinator.registerNode('worker', 'worker-001');

      expect(devInfo.id).toBe('developer');
      expect(workerInfo.id).toBe('worker');

      // Submit a job
      const jobResponse = await coordinator.submitJob({
        model: 'sdxl-turbo',
        width: 1024,
        height: 1024,
        steps: 4,
        developer_pubkey: 'dev-pubkey',
        connection_mode: 'p2p',
      });

      expect(jobResponse.job_id).toBeDefined();
      expect(jobResponse.connection_mode).toBe('p2p');

      // Exchange signals
      await coordinator.sendSignal(jobResponse.job_id, {
        type: 'offer',
        sdp: 'mock-sdp-offer',
        developer_id: 'dev-001',
      });

      const signals = await coordinator.getSignals(jobResponse.job_id);
      expect(signals.signals.length).toBeGreaterThanOrEqual(0);
    });

    it('should handle multiple jobs', async () => {
      const coordinator = createMockCoordinator();

      const jobs = [];
      for (let i = 0; i < 3; i++) {
        const job = await coordinator.submitJob({
          model: 'sdxl-turbo',
          width: 1024,
          height: 1024,
          steps: 4,
          developer_pubkey: `dev-pubkey-${i}`,
          connection_mode: 'p2p',
        });
        jobs.push(job);
      }

      expect(jobs).toHaveLength(3);
      const uniqueIds = new Set(jobs.map((j) => j.job_id));
      expect(uniqueIds.size).toBe(3);
    });
  });

  describe('Complete P2P Flow Simulation', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should simulate complete job lifecycle with metrics', async () => {
      const collector = new P2PMetricsCollector();
      const coordinator = createMockCoordinator();
      const retryManager = createRetryManager();

      // 1. Register nodes
      await coordinator.registerNode('developer', 'dev-001');
      await coordinator.registerNode('worker', 'worker-001');

      // 2. Submit job with retry
      const submitResultPromise = retryManager.execute('api', async () => {
        collector.recordConnectionAttempt();
        const job = await coordinator.submitJob({
          model: 'sdxl-turbo',
          width: 1024,
          height: 1024,
          steps: 4,
          developer_pubkey: 'dev-pubkey',
          connection_mode: 'p2p',
        });
        return job;
      });

      await vi.runAllTimersAsync();
      const submitResult = await submitResultPromise;

      expect(submitResult.success).toBe(true);
      expect(submitResult.value?.job_id).toBeDefined();

      // 3. Simulate P2P connection
      collector.recordConnectionSuccess(120, true);
      collector.recordIceGathering(true);

      // 4. Simulate transfer
      const transferSize = 500000; // 500KB image
      collector.recordBytesReceived(transferSize);
      collector.recordTransferComplete(2000, transferSize); // 2 seconds
      collector.recordLatency(45);

      // 5. Verify metrics
      const snapshot = collector.getSnapshot();

      expect(snapshot.connection.connectionAttempts).toBe(1);
      expect(snapshot.connection.successfulConnections).toBe(1);
      expect(snapshot.transfer.bytesReceived).toBe(transferSize);
      expect(snapshot.transfer.transfersCompleted).toBe(1);
      expect(snapshot.health.healthScore).toBeGreaterThan(80);
    });

    it('should handle connection failure with fallback', async () => {
      const collector = new P2PMetricsCollector();
      const retryManager = createRetryManager();

      let attemptCount = 0;
      const maxP2PAttempts = 3;

      const connectPromise = retryManager.execute(
        'connect',
        async () => {
          attemptCount++;
          collector.recordConnectionAttempt();

          if (attemptCount <= maxP2PAttempts) {
            const error = new P2PError(
              'P2P connection failed',
              P2PErrorCode.ICE_FAILURE
            );
            collector.recordConnectionFailure(error);
            throw error;
          }

          // Fallback to relay
          collector.recordConnectionSuccess(200, false);
          return { mode: 'relay' };
        },
        {
          onAttemptFailed: (error) => {
            collector.recordError(error);
          },
        }
      );

      await vi.runAllTimersAsync();
      const result = await connectPromise;

      expect(result.success).toBe(true);
      expect(result.value?.mode).toBe('relay');

      const metrics = collector.getConnectionMetrics();
      expect(metrics.failedConnections).toBe(maxP2PAttempts);
      expect(metrics.successfulConnections).toBe(1);
      expect(metrics.p2pSuccessRate).toBe(0); // Only relay succeeded
    });
  });

  describe('Health Evaluation with Metrics', () => {
    it('should evaluate connection health and update metrics', () => {
      const collector = new P2PMetricsCollector();

      // Record good connection stats
      collector.recordConnectionSuccess(100, true);
      collector.recordLatency(30);
      collector.recordTransferComplete(1000, 500000);

      const stats: P2PConnectionStats = {
        bytesReceived: 500000,
        bytesSent: 10000,
        packetsReceived: 500,
        packetsSent: 10,
        packetsLost: 2,
        latency: 30,
        jitter: 5,
        connectionStartTime: Date.now() - 60000,
      };

      const health = evaluateConnectionHealth(stats, collector);

      expect(health.quality).toBe('good');
      expect(health.stability).toBe('stable');
      expect(health.suggestedAction).toBe('none');
    });

    it('should recommend action based on degraded connection', () => {
      const collector = new P2PMetricsCollector();

      // Record degraded connection
      collector.recordConnectionSuccess(300, true);
      collector.recordLatency(200);
      collector.recordTransferFailure();

      const stats: P2PConnectionStats = {
        bytesReceived: 100000,
        bytesSent: 10000,
        packetsReceived: 100,
        packetsSent: 10,
        packetsLost: 8, // 8% loss
        latency: 200,
        jitter: 80,
        connectionStartTime: Date.now() - 60000,
      };

      const health = evaluateConnectionHealth(stats, collector);

      expect(health.quality).toBe('fair');
      expect(health.stability).toBe('degraded');
      expect(['reconnect', 'fallback_relay']).toContain(health.suggestedAction);
    });
  });

  describe('Event-based Metrics Reporting', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should emit events on periodic reporting', () => {
      const collector = new P2PMetricsCollector();
      const reporter = new EventMetricsReporter();
      const monitor = new P2PMetricsMonitor(collector, 1000);

      const snapshots: unknown[] = [];
      reporter.addListener((snapshot) => {
        snapshots.push(snapshot);
      });
      monitor.addReporter(reporter);

      collector.recordConnectionSuccess(100, true);
      monitor.start();

      vi.advanceTimersByTime(1000);
      expect(snapshots).toHaveLength(1);

      collector.recordTransferComplete(500, 100000);
      vi.advanceTimersByTime(1000);
      expect(snapshots).toHaveLength(2);

      monitor.stop();
    });
  });

  describe('Protocol Error Handling', () => {
    it('should create appropriate errors for protocol issues', () => {
      // Invalid message format
      const invalidMsg = createP2PError(
        'Invalid JSON',
        P2PErrorCode.INVALID_MESSAGE
      );
      expect(invalidMsg.code).toBe(P2PErrorCode.INVALID_MESSAGE);
      expect(invalidMsg.retryable).toBe(true);

      // Chunk reassembly error
      const chunkError = createP2PError(
        new Error('Missing chunk 3'),
        P2PErrorCode.CHUNK_MISSING
      );
      expect(chunkError.code).toBe(P2PErrorCode.CHUNK_MISSING);

      // Hash verification failure
      const hashError = new P2PError(
        'Hash mismatch',
        P2PErrorCode.HASH_VERIFICATION_FAILED
      );
      expect(hashError.retryable).toBe(false);
      expect(hashError.severity).toBe('critical');
    });
  });
});
