/**
 * Mock Coordinator Tests
 *
 * Tests for the mock coordinator used in local development and testing.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  MockCoordinator,
  createMockCoordinator,
  getGlobalMockCoordinator,
  resetGlobalMockCoordinator,
} from '../mock-coordinator';
import { P2PConnectionMode } from '@/types/p2p';

describe('MockCoordinator', () => {
  let coordinator: MockCoordinator;

  beforeEach(() => {
    coordinator = createMockCoordinator();
  });

  describe('Job Submission', () => {
    it('should create a job with unique ID', () => {
      const response = coordinator.submitJob({
        model: 'sdxl-turbo',
        width: 1024,
        height: 1024,
        steps: 4,
        developer_pubkey: 'test-pubkey',
        connection_mode: P2PConnectionMode.P2P,
      });

      expect(response.job_id).toMatch(/^mock_job_\d+$/);
      expect(response.connection_mode).toBe(P2PConnectionMode.P2P);
      expect(response.ice_servers).toBeDefined();
      expect(response.ice_servers!.length).toBeGreaterThan(0);
    });

    it('should increment job IDs', () => {
      const response1 = coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key1',
        connection_mode: P2PConnectionMode.AUTO,
      });

      const response2 = coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key2',
        connection_mode: P2PConnectionMode.AUTO,
      });

      expect(response1.job_id).not.toBe(response2.job_id);
    });
  });

  describe('Worker Assignment', () => {
    it('should simulate worker assignment', async () => {
      const response = coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      // Wait for simulated assignment
      await new Promise((resolve) => setTimeout(resolve, 150));

      const status = coordinator.getJobStatus(response.job_id);
      expect(status).toBeDefined();
      expect(status!.workerReady).toBe(true);
      expect(status!.workerPubkey).toBeDefined();
    });

    it('should notify listeners when worker is ready', async () => {
      const onWorkerReady = vi.fn();
      const onSignal = vi.fn();

      const response = coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      coordinator.subscribeToSignals(response.job_id, onSignal, onWorkerReady);

      // Wait for simulated assignment
      await new Promise((resolve) => setTimeout(resolve, 150));

      expect(onWorkerReady).toHaveBeenCalledTimes(1);
      expect(onWorkerReady).toHaveBeenCalledWith(expect.stringContaining('mock_worker_pubkey'));
    });
  });

  describe('Signal Exchange', () => {
    it('should simulate worker answer to offer', async () => {
      const onSignal = vi.fn();
      const onWorkerReady = vi.fn();

      const response = coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      coordinator.subscribeToSignals(response.job_id, onSignal, onWorkerReady);

      // Wait for worker to be ready
      await new Promise((resolve) => setTimeout(resolve, 150));

      // Send offer
      coordinator.sendSignal(response.job_id, {
        type: 'offer',
        sdp: 'v=0\r\no=- 123456\r\na=setup:actpass\r\n',
        developer_id: 'dev-1',
      });

      // Wait for response
      await new Promise((resolve) => setTimeout(resolve, 200));

      // Should receive answer and ICE candidates
      expect(onSignal).toHaveBeenCalled();

      const calls = onSignal.mock.calls;
      const answerCall = calls.find((c) => c[0].type === 'answer');
      expect(answerCall).toBeDefined();
      expect(answerCall![0].sdp).toContain('a=setup:active');

      const iceCompleteCall = calls.find((c) => c[0].type === 'ice_complete');
      expect(iceCompleteCall).toBeDefined();
    });

    it('should handle ICE candidates', () => {
      const response = coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      // Should not throw
      expect(() => {
        coordinator.sendSignal(response.job_id, {
          type: 'ice_candidate',
          candidate: 'candidate:1 1 UDP 2122252543 192.168.1.1 50000 typ host',
          sdp_mid: '0',
          sdp_mline_index: 0,
        });
      }).not.toThrow();
    });
  });

  describe('Polling Mode', () => {
    it('should return signals via getSignals', async () => {
      const response = coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      // Wait for worker to be ready
      await new Promise((resolve) => setTimeout(resolve, 150));

      const signals = coordinator.getSignals(response.job_id);

      expect(signals.job_id).toBe(response.job_id);
      expect(signals.worker_ready).toBe(true);
      expect(signals.worker_pubkey).toBeDefined();
    });

    it('should clear signals after reading', async () => {
      const response = coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      // Wait and generate some signals
      await new Promise((resolve) => setTimeout(resolve, 150));

      const signals1 = coordinator.getSignals(response.job_id);
      const signals2 = coordinator.getSignals(response.job_id);

      // Second read should have empty signals (cleared)
      expect(signals2.signals.length).toBe(0);
    });

    it('should throw for non-existent job', () => {
      expect(() => coordinator.getSignals('non-existent')).toThrow('Job not found');
    });
  });

  describe('TURN Credentials', () => {
    it('should generate TURN credentials', () => {
      const response = coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      const credentials = coordinator.getTurnCredentials(response.job_id);

      expect(credentials.username).toContain(response.job_id);
      expect(credentials.credential).toBeDefined();
      expect(credentials.ttl).toBe(3600);
      expect(credentials.urls.length).toBeGreaterThan(0);
      expect(credentials.expires_at).toBeGreaterThan(Date.now() / 1000);
    });

    it('should throw for non-existent job', () => {
      expect(() => coordinator.getTurnCredentials('non-existent')).toThrow('Job not found');
    });
  });

  describe('Job Completion', () => {
    it('should mark job as completed', async () => {
      const response = coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      coordinator.completeJob(response.job_id, true);

      const status = coordinator.getJobStatus(response.job_id);
      expect(status!.status).toBe('completed');
    });

    it('should mark job as failed', () => {
      const response = coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      coordinator.completeJob(response.job_id, false);

      const status = coordinator.getJobStatus(response.job_id);
      expect(status!.status).toBe('failed');
    });
  });

  describe('Reset', () => {
    it('should clear all state on reset', () => {
      coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      coordinator.reset();

      // New job should start at ID 1
      const response = coordinator.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      expect(response.job_id).toBe('mock_job_1');
    });
  });

  describe('Global Mock', () => {
    beforeEach(() => {
      resetGlobalMockCoordinator();
    });

    it('should return same instance', () => {
      const mock1 = getGlobalMockCoordinator();
      const mock2 = getGlobalMockCoordinator();

      expect(mock1).toBe(mock2);
    });

    it('should reset properly', () => {
      const mock = getGlobalMockCoordinator();
      mock.submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      resetGlobalMockCoordinator();

      const response = getGlobalMockCoordinator().submitJob({
        model: 'sdxl',
        width: 512,
        height: 512,
        steps: 4,
        developer_pubkey: 'key',
        connection_mode: P2PConnectionMode.P2P,
      });

      expect(response.job_id).toBe('mock_job_1');
    });
  });
});
