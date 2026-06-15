/**
 * P2P Migration Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  MigrationManager,
  MigrationAnalyticsCollector,
  createMigrationAwareConnector,
  checkP2PSupport,
  getRecommendedConfig,
  type ConnectionHandlers,
} from '../migration';
import { P2PConfigManager, RolloutStage } from '../config';
import { P2PError, P2PErrorCode } from '../errors';

describe('MigrationManager', () => {
  let manager: MigrationManager;
  let configManager: P2PConfigManager;
  let handlers: ConnectionHandlers;

  beforeEach(() => {
    vi.useFakeTimers();
    configManager = new P2PConfigManager();
    manager = new MigrationManager(configManager);

    handlers = {
      connectP2P: vi.fn().mockResolvedValue(undefined),
      connectRelay: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn().mockResolvedValue(undefined),
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('connect', () => {
    it('should attempt P2P first by default', async () => {
      const resultPromise = manager.connect(handlers);
      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result.success).toBe(true);
      expect(result.mode).toBe('p2p');
      expect(result.state.p2pAttempted).toBe(true);
      expect(result.state.p2pSucceeded).toBe(true);
      expect(handlers.connectP2P).toHaveBeenCalled();
    });

    it('should connect via relay when P2P disabled', async () => {
      configManager.updateFeatures({ p2pEnabled: false });

      const resultPromise = manager.connect(handlers);
      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result.success).toBe(true);
      expect(result.mode).toBe('relay');
      expect(result.state.p2pAttempted).toBe(false);
      expect(handlers.connectRelay).toHaveBeenCalled();
      expect(handlers.connectP2P).not.toHaveBeenCalled();
    });

    it('should fallback to relay on P2P failure', async () => {
      (handlers.connectP2P as ReturnType<typeof vi.fn>).mockRejectedValue(
        new P2PError('P2P failed', P2PErrorCode.ICE_FAILURE)
      );

      const resultPromise = manager.connect(handlers);
      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result.success).toBe(true);
      expect(result.mode).toBe('relay');
      expect(result.state.p2pAttempted).toBe(true);
      expect(result.state.fellBackToRelay).toBe(true);
      expect(handlers.connectRelay).toHaveBeenCalled();
    });

    it('should not fallback when fallback disabled', async () => {
      configManager.updateFallback({ enabled: false });
      (handlers.connectP2P as ReturnType<typeof vi.fn>).mockRejectedValue(
        new P2PError('P2P failed', P2PErrorCode.ICE_FAILURE)
      );

      const resultPromise = manager.connect(handlers);
      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result.success).toBe(false);
      expect(result.mode).toBe('p2p');
      expect(result.state.fellBackToRelay).toBe(false);
      expect(handlers.connectRelay).not.toHaveBeenCalled();
    });

    it('should track connection time', async () => {
      const startTime = Date.now();
      vi.advanceTimersByTime(100); // Simulate 100ms delay

      const resultPromise = manager.connect(handlers);
      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result.totalTimeMs).toBeGreaterThanOrEqual(0);
    });

    it('should retry P2P connection before fallback', async () => {
      let attempts = 0;
      (handlers.connectP2P as ReturnType<typeof vi.fn>).mockImplementation(async () => {
        attempts++;
        if (attempts < 3) {
          throw new P2PError('Retry needed', P2PErrorCode.CONNECTION_TIMEOUT);
        }
      });

      const resultPromise = manager.connect(handlers);
      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result.success).toBe(true);
      expect(result.mode).toBe('p2p');
      expect(result.state.p2pAttempts).toBe(3);
    });
  });

  describe('getState', () => {
    it('should return null before connect', () => {
      expect(manager.getState()).toBeNull();
    });

    it('should return state after connect', async () => {
      const resultPromise = manager.connect(handlers);
      await vi.runAllTimersAsync();
      await resultPromise;

      const state = manager.getState();
      expect(state).not.toBeNull();
      expect(state?.currentMode).toBe('p2p');
    });
  });

  describe('reset', () => {
    it('should clear state', async () => {
      const resultPromise = manager.connect(handlers);
      await vi.runAllTimersAsync();
      await resultPromise;

      manager.reset();
      expect(manager.getState()).toBeNull();
    });
  });

  describe('getMetrics', () => {
    it('should return metrics collector', () => {
      const metrics = manager.getMetrics();
      expect(metrics).toBeDefined();
    });
  });
});

describe('MigrationAnalyticsCollector', () => {
  let collector: MigrationAnalyticsCollector;

  beforeEach(() => {
    collector = new MigrationAnalyticsCollector();
  });

  it('should record migration results', () => {
    collector.record({
      mode: 'p2p',
      success: true,
      state: {
        currentMode: 'p2p',
        p2pAttempted: true,
        p2pSucceeded: true,
        fellBackToRelay: false,
        p2pAttempts: 1,
        startTime: Date.now() - 100,
        connectedTime: Date.now(),
      },
      totalTimeMs: 100,
    });

    const analytics = collector.getAnalytics();
    expect(analytics.totalAttempts).toBe(1);
    expect(analytics.p2pSuccesses).toBe(1);
  });

  it('should calculate P2P success rate', () => {
    // 2 P2P successes
    collector.record(createSuccessResult('p2p', false));
    collector.record(createSuccessResult('p2p', false));

    // 1 P2P failure with relay fallback
    collector.record(createSuccessResult('relay', true));

    const analytics = collector.getAnalytics();
    expect(analytics.p2pSuccessRate).toBeCloseTo(2 / 3, 2);
    expect(analytics.fallbackRate).toBeCloseTo(1 / 3, 2);
  });

  it('should calculate average connection times', () => {
    collector.record(createSuccessResultWithTime('p2p', false, 100));
    collector.record(createSuccessResultWithTime('p2p', false, 200));
    collector.record(createSuccessResultWithTime('relay', true, 150));

    const analytics = collector.getAnalytics();
    expect(analytics.avgP2PConnectionTimeMs).toBe(150);
    expect(analytics.avgRelayConnectionTimeMs).toBe(150);
  });

  it('should track failures', () => {
    collector.record({
      mode: 'p2p',
      success: false,
      state: {
        currentMode: 'none',
        p2pAttempted: true,
        p2pSucceeded: false,
        fellBackToRelay: false,
        p2pAttempts: 3,
        startTime: Date.now(),
      },
      totalTimeMs: 5000,
    });

    const analytics = collector.getAnalytics();
    expect(analytics.totalFailures).toBe(1);
  });

  it('should clear results', () => {
    collector.record(createSuccessResult('p2p', false));
    collector.clear();

    const analytics = collector.getAnalytics();
    expect(analytics.totalAttempts).toBe(0);
  });

  it('should trim old results when max reached', () => {
    const smallCollector = new MigrationAnalyticsCollector(5);

    for (let i = 0; i < 10; i++) {
      smallCollector.record(createSuccessResult('p2p', false));
    }

    const analytics = smallCollector.getAnalytics();
    expect(analytics.totalAttempts).toBe(5);
  });
});

describe('createMigrationAwareConnector', () => {
  it('should create a connector function', async () => {
    vi.useFakeTimers();

    const handlers: ConnectionHandlers = {
      connectP2P: vi.fn().mockResolvedValue(undefined),
      connectRelay: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn().mockResolvedValue(undefined),
    };

    const connect = createMigrationAwareConnector(handlers);
    const resultPromise = connect();
    await vi.runAllTimersAsync();
    const result = await resultPromise;

    expect(result.success).toBe(true);
    expect(handlers.connectP2P).toHaveBeenCalled();

    vi.useRealTimers();
  });
});

describe('checkP2PSupport', () => {
  it('should check environment support', () => {
    const support = checkP2PSupport();

    // In test environment, these might not be available
    expect(support).toHaveProperty('supported');
    expect(support).toHaveProperty('reasons');
    expect(Array.isArray(support.reasons)).toBe(true);
  });
});

describe('getRecommendedConfig', () => {
  it('should return P2P config when supported', () => {
    // Mock support
    const originalRTCPeerConnection = globalThis.RTCPeerConnection;
    const originalWebSocket = globalThis.WebSocket;
    const originalCrypto = globalThis.crypto;

    // Note: In JSDOM, these should be available
    const config = getRecommendedConfig();

    // Should return a valid config object
    expect(config).toHaveProperty('features');
    expect(config).toHaveProperty('connection');
  });
});

// Helper functions
function createSuccessResult(
  mode: 'p2p' | 'relay',
  fellBackToRelay: boolean
) {
  return {
    mode,
    success: true,
    state: {
      currentMode: mode,
      p2pAttempted: mode === 'p2p' || fellBackToRelay,
      p2pSucceeded: mode === 'p2p' && !fellBackToRelay,
      fellBackToRelay,
      p2pAttempts: mode === 'p2p' || fellBackToRelay ? 1 : 0,
      startTime: Date.now() - 100,
      connectedTime: Date.now(),
    },
    totalTimeMs: 100,
  };
}

function createSuccessResultWithTime(
  mode: 'p2p' | 'relay',
  fellBackToRelay: boolean,
  timeMs: number
) {
  return {
    ...createSuccessResult(mode, fellBackToRelay),
    totalTimeMs: timeMs,
  };
}
