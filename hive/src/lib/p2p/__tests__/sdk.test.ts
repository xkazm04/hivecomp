/**
 * GPU Hive SDK Tests
 *
 * Tests for the Developer SDK.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type {
  GenerationRequest,
  GenerationResult,
  JobProgress,
  JobState,
  GPUHiveClientConfig,
} from '../sdk/types';

describe('SDK Types', () => {
  describe('GenerationRequest', () => {
    it('should have required fields', () => {
      const request: GenerationRequest = {
        model: 'sdxl-turbo',
        prompt: 'test prompt',
      };

      expect(request.model).toBe('sdxl-turbo');
      expect(request.prompt).toBe('test prompt');
    });

    it('should support optional fields', () => {
      const request: GenerationRequest = {
        model: 'sdxl-turbo',
        prompt: 'test prompt',
        negativePrompt: 'bad quality',
        width: 1024,
        height: 1024,
        steps: 4,
        cfgScale: 1.0,
        sampler: 'euler',
        seed: 42,
      };

      expect(request.negativePrompt).toBe('bad quality');
      expect(request.width).toBe(1024);
      expect(request.steps).toBe(4);
      expect(request.seed).toBe(42);
    });
  });

  describe('GenerationResult', () => {
    it('should represent successful result', () => {
      const result: GenerationResult = {
        success: true,
        imageData: new Uint8Array([1, 2, 3]),
        imageBase64: 'AQID',
        generationTimeMs: 5000,
        seedUsed: 42,
        resultHash: 'sha256:abc123',
      };

      expect(result.success).toBe(true);
      expect(result.imageData).toBeInstanceOf(Uint8Array);
      expect(result.generationTimeMs).toBe(5000);
    });

    it('should represent failed result', () => {
      const result: GenerationResult = {
        success: false,
        error: 'Out of memory',
      };

      expect(result.success).toBe(false);
      expect(result.error).toBe('Out of memory');
      expect(result.imageData).toBeUndefined();
    });
  });

  describe('JobProgress', () => {
    it('should include all progress fields', () => {
      const progress: JobProgress = {
        jobId: 'job-123',
        stage: 'generating',
        current_step: 10,
        total_steps: 20,
        eta_seconds: 15,
        message: 'Generating image...',
        percentage: 50,
      };

      expect(progress.jobId).toBe('job-123');
      expect(progress.stage).toBe('generating');
      expect(progress.percentage).toBe(50);
    });
  });

  describe('JobState', () => {
    it('should have all expected states', () => {
      const states: JobState[] = [
        'pending',
        'queued',
        'assigned',
        'connecting',
        'connected',
        'generating',
        'complete',
        'failed',
        'cancelled',
      ];

      expect(states).toHaveLength(9);
    });
  });

  describe('GPUHiveClientConfig', () => {
    it('should have required fields', () => {
      const config: GPUHiveClientConfig = {
        apiKey: 'sk_test_xxx',
        coordinatorUrl: 'https://api.gpuhive.io',
      };

      expect(config.apiKey).toBe('sk_test_xxx');
      expect(config.coordinatorUrl).toBe('https://api.gpuhive.io');
    });

    it('should support optional fields', () => {
      const config: GPUHiveClientConfig = {
        apiKey: 'sk_test_xxx',
        coordinatorUrl: 'https://api.gpuhive.io',
        timeout: 60000,
        connectionMode: 'p2p',
        debug: true,
      };

      expect(config.timeout).toBe(60000);
      expect(config.connectionMode).toBe('p2p');
      expect(config.debug).toBe(true);
    });
  });
});

describe('SDK Crypto', () => {
  // Note: These tests require Web Crypto API which may not be available in all test environments
  // In a real test suite, we'd use a polyfill or mock

  describe('CryptoHelper', () => {
    it('should be importable', async () => {
      const { CryptoHelper } = await import('../sdk/crypto');
      expect(CryptoHelper).toBeDefined();
    });
  });
});

describe('SDK Client Integration', () => {
  describe('GPUHiveClient', () => {
    it('should be importable', async () => {
      const { GPUHiveClient } = await import('../sdk/client');
      expect(GPUHiveClient).toBeDefined();
    });

    it('should create client with config', async () => {
      const { GPUHiveClient } = await import('../sdk/client');

      // Note: Can't fully test without mocking fetch
      const config: GPUHiveClientConfig = {
        apiKey: 'sk_test_xxx',
        coordinatorUrl: 'https://api.gpuhive.io',
      };

      expect(() => new GPUHiveClient(config)).not.toThrow();
    });
  });

  describe('P2PJobHandler', () => {
    it('should be importable', async () => {
      const { P2PJobHandler } = await import('../sdk/job-handler');
      expect(P2PJobHandler).toBeDefined();
    });

    it('should create handler with job ID', async () => {
      const { P2PJobHandler } = await import('../sdk/job-handler');

      const handler = new P2PJobHandler(
        'test-job-123',
        [{ urls: 'stun:stun.l.google.com:19302' }],
        async () => {}
      );

      expect(handler.getJobId()).toBe('test-job-123');
      expect(handler.getState()).toBe('pending');
    });

    it('should support event subscription', async () => {
      const { P2PJobHandler } = await import('../sdk/job-handler');

      const handler = new P2PJobHandler(
        'test-job-123',
        [],
        async () => {}
      );

      const progressCallback = vi.fn();
      handler.on('progress', progressCallback);

      // Event would be emitted by internal logic
      expect(progressCallback).not.toHaveBeenCalled();
    });
  });
});
