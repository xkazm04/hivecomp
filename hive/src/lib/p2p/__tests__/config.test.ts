/**
 * P2P Configuration Tests
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  createDefaultConfig,
  P2PConfigManager,
  getGlobalConfigManager,
  resetGlobalConfigManager,
  isP2PEnabledForUser,
  decideConnectionMode,
  buildIceServers,
  RolloutStage,
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_CONNECTION_CONFIG,
  DEFAULT_FALLBACK_CONFIG,
  DEFAULT_ICE_CONFIG,
} from '../config';

describe('createDefaultConfig', () => {
  it('should create config with default values', () => {
    const config = createDefaultConfig();

    expect(config.features).toEqual(DEFAULT_FEATURE_FLAGS);
    expect(config.connection).toEqual(DEFAULT_CONNECTION_CONFIG);
    expect(config.fallback).toEqual(DEFAULT_FALLBACK_CONFIG);
    expect(config.ice).toEqual(DEFAULT_ICE_CONFIG);
    expect(config.coordinatorUrl).toBe('https://api.gpuhive.io');
  });

  it('should accept partial overrides', () => {
    const config = createDefaultConfig({
      features: { p2pEnabled: false },
      coordinatorUrl: 'https://custom.api.com',
    });

    expect(config.features.p2pEnabled).toBe(false);
    expect(config.features.encryptionEnabled).toBe(true); // Default preserved
    expect(config.coordinatorUrl).toBe('https://custom.api.com');
  });

  it('should accept API key', () => {
    const config = createDefaultConfig({
      apiKey: 'sk_test_123',
    });

    expect(config.apiKey).toBe('sk_test_123');
  });
});

describe('isP2PEnabledForUser', () => {
  it('should return false when stage is DISABLED', () => {
    const rollout = {
      stage: RolloutStage.DISABLED,
      percentage: 100,
      betaUserIds: [],
      internalTesterIds: [],
      disabledUserIds: [],
    };

    expect(isP2PEnabledForUser('user-123', rollout)).toBe(false);
  });

  it('should return true only for internal testers in INTERNAL_TESTING', () => {
    const rollout = {
      stage: RolloutStage.INTERNAL_TESTING,
      percentage: 0,
      betaUserIds: [],
      internalTesterIds: ['tester-1', 'tester-2'],
      disabledUserIds: [],
    };

    expect(isP2PEnabledForUser('tester-1', rollout)).toBe(true);
    expect(isP2PEnabledForUser('user-123', rollout)).toBe(false);
  });

  it('should return true for beta users and testers in BETA', () => {
    const rollout = {
      stage: RolloutStage.BETA,
      percentage: 0,
      betaUserIds: ['beta-1'],
      internalTesterIds: ['tester-1'],
      disabledUserIds: [],
    };

    expect(isP2PEnabledForUser('tester-1', rollout)).toBe(true);
    expect(isP2PEnabledForUser('beta-1', rollout)).toBe(true);
    expect(isP2PEnabledForUser('user-123', rollout)).toBe(false);
  });

  it('should use percentage for PERCENTAGE_ROLLOUT', () => {
    const rollout = {
      stage: RolloutStage.PERCENTAGE_ROLLOUT,
      percentage: 50,
      betaUserIds: [],
      internalTesterIds: [],
      disabledUserIds: [],
    };

    // The same user should always get the same result (deterministic)
    const result1 = isP2PEnabledForUser('user-123', rollout);
    const result2 = isP2PEnabledForUser('user-123', rollout);
    expect(result1).toBe(result2);
  });

  it('should return true for all users in GENERAL_AVAILABILITY', () => {
    const rollout = {
      stage: RolloutStage.GENERAL_AVAILABILITY,
      percentage: 100,
      betaUserIds: [],
      internalTesterIds: [],
      disabledUserIds: [],
    };

    expect(isP2PEnabledForUser('user-123', rollout)).toBe(true);
    expect(isP2PEnabledForUser('any-user', rollout)).toBe(true);
  });

  it('should respect disabled user list', () => {
    const rollout = {
      stage: RolloutStage.GENERAL_AVAILABILITY,
      percentage: 100,
      betaUserIds: [],
      internalTesterIds: [],
      disabledUserIds: ['blocked-user'],
    };

    expect(isP2PEnabledForUser('blocked-user', rollout)).toBe(false);
    expect(isP2PEnabledForUser('other-user', rollout)).toBe(true);
  });
});

describe('decideConnectionMode', () => {
  it('should return relay when P2P disabled', () => {
    const config = createDefaultConfig({
      features: { p2pEnabled: false },
    });

    const decision = decideConnectionMode(config);

    expect(decision.mode).toBe('relay');
    expect(decision.attemptP2PFirst).toBe(false);
    expect(decision.reason).toContain('disabled');
  });

  it('should return relay when preferred mode is relay', () => {
    const config = createDefaultConfig({
      connection: { preferredMode: 'relay' },
    });

    const decision = decideConnectionMode(config);

    expect(decision.mode).toBe('relay');
    expect(decision.attemptP2PFirst).toBe(false);
  });

  it('should return P2P when preferred mode is p2p', () => {
    const config = createDefaultConfig({
      connection: { preferredMode: 'p2p' },
    });

    const decision = decideConnectionMode(config);

    expect(decision.mode).toBe('p2p');
    expect(decision.attemptP2PFirst).toBe(true);
  });

  it('should default to P2P in auto mode', () => {
    const config = createDefaultConfig({
      connection: { preferredMode: 'auto' },
    });

    const decision = decideConnectionMode(config);

    expect(decision.mode).toBe('p2p');
    expect(decision.attemptP2PFirst).toBe(true);
  });

  it('should consider health for fallback decision', () => {
    const config = createDefaultConfig({
      connection: { preferredMode: 'auto' },
    });

    const decision = decideConnectionMode(config, {
      quality: 'poor',
      latencyCategory: 'high',
      stability: 'unstable',
      suggestedAction: 'fallback_relay',
    });

    expect(decision.mode).toBe('relay');
    expect(decision.attemptP2PFirst).toBe(false);
    expect(decision.reason).toContain('relay');
  });
});

describe('P2PConfigManager', () => {
  let manager: P2PConfigManager;

  beforeEach(() => {
    manager = new P2PConfigManager();
  });

  it('should initialize with defaults', () => {
    const config = manager.getConfig();
    expect(config.features.p2pEnabled).toBe(true);
  });

  it('should accept initial config', () => {
    const customManager = new P2PConfigManager({
      features: { p2pEnabled: false },
    });

    expect(customManager.getConfig().features.p2pEnabled).toBe(false);
  });

  it('should update features', () => {
    manager.updateFeatures({ debugEnabled: true });

    expect(manager.getConfig().features.debugEnabled).toBe(true);
    expect(manager.getConfig().features.p2pEnabled).toBe(true); // Other flags preserved
  });

  it('should update connection config', () => {
    manager.updateConnection({ maxP2PAttempts: 10 });

    expect(manager.getConfig().connection.maxP2PAttempts).toBe(10);
  });

  it('should update fallback config', () => {
    manager.updateFallback({ healthThreshold: 50 });

    expect(manager.getConfig().fallback.healthThreshold).toBe(50);
  });

  it('should update ICE config', () => {
    manager.updateIce({ useStun: false });

    expect(manager.getConfig().ice.useStun).toBe(false);
  });

  it('should check if enabled for user', () => {
    manager.updateRollout({
      stage: RolloutStage.INTERNAL_TESTING,
      internalTesterIds: ['test-user'],
    });

    expect(manager.isEnabledForUser('test-user')).toBe(true);
    expect(manager.isEnabledForUser('other-user')).toBe(false);
  });

  it('should notify listeners on config change', () => {
    const listener = vi.fn();
    manager.onConfigChange(listener);

    manager.updateFeatures({ debugEnabled: true });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({
        features: expect.objectContaining({ debugEnabled: true }),
      })
    );
  });

  it('should return unsubscribe function', () => {
    const listener = vi.fn();
    const unsubscribe = manager.onConfigChange(listener);

    unsubscribe();
    manager.updateFeatures({ debugEnabled: true });

    expect(listener).not.toHaveBeenCalled();
  });

  it('should reset to defaults', () => {
    manager.updateFeatures({ p2pEnabled: false, debugEnabled: true });
    manager.reset();

    expect(manager.getConfig().features.p2pEnabled).toBe(true);
    expect(manager.getConfig().features.debugEnabled).toBe(false);
  });
});

describe('Global Config Manager', () => {
  beforeEach(() => {
    resetGlobalConfigManager();
  });

  it('should return same instance', () => {
    const manager1 = getGlobalConfigManager();
    const manager2 = getGlobalConfigManager();

    expect(manager1).toBe(manager2);
  });

  it('should be resettable', () => {
    const manager1 = getGlobalConfigManager();
    manager1.updateFeatures({ debugEnabled: true });

    resetGlobalConfigManager();
    const manager2 = getGlobalConfigManager();

    expect(manager2.getConfig().features.debugEnabled).toBe(false);
  });
});

describe('buildIceServers', () => {
  it('should include STUN servers when enabled', () => {
    const servers = buildIceServers(DEFAULT_ICE_CONFIG);

    expect(servers.length).toBeGreaterThan(0);
    expect(servers[0].urls).toContain('stun:');
  });

  it('should not include STUN servers when disabled', () => {
    const config = { ...DEFAULT_ICE_CONFIG, useStun: false };
    const servers = buildIceServers(config);

    const stunServers = servers.filter((s) =>
      typeof s.urls === 'string' ? s.urls.includes('stun:') : false
    );
    expect(stunServers.length).toBe(0);
  });

  it('should include TURN server when credentials provided', () => {
    const servers = buildIceServers(DEFAULT_ICE_CONFIG, {
      urls: 'turn:turn.example.com:3478',
      username: 'user',
      credential: 'pass',
    });

    const turnServer = servers.find((s) =>
      typeof s.urls === 'string' ? s.urls.includes('turn:') : false
    );
    expect(turnServer).toBeDefined();
    expect(turnServer?.username).toBe('user');
    expect(turnServer?.credential).toBe('pass');
  });

  it('should not include TURN when disabled', () => {
    const config = { ...DEFAULT_ICE_CONFIG, useTurn: false };
    const servers = buildIceServers(config, {
      urls: 'turn:turn.example.com:3478',
      username: 'user',
      credential: 'pass',
    });

    const turnServer = servers.find((s) =>
      typeof s.urls === 'string' ? s.urls.includes('turn:') : false
    );
    expect(turnServer).toBeUndefined();
  });
});

// Import vi for mock functions
import { vi } from 'vitest';
