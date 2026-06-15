/**
 * P2P Configuration and Feature Flags
 *
 * Centralized configuration for P2P connections with feature flags
 * for gradual rollout and easy fallback.
 */

import type { P2PConnectionHealth } from '@/types/p2p';

/**
 * P2P feature flags.
 */
export interface P2PFeatureFlags {
  /** Master switch for P2P functionality */
  p2pEnabled: boolean;
  /** Allow automatic fallback to relay when P2P fails */
  autoFallbackEnabled: boolean;
  /** Enable WebSocket signaling (vs REST polling) */
  webSocketSignalingEnabled: boolean;
  /** Enable binary protocol (vs JSON) */
  binaryProtocolEnabled: boolean;
  /** Enable E2E encryption */
  encryptionEnabled: boolean;
  /** Enable connection health monitoring */
  healthMonitoringEnabled: boolean;
  /** Enable metrics collection */
  metricsEnabled: boolean;
  /** Enable debug logging */
  debugEnabled: boolean;
}

/**
 * Connection mode settings.
 */
export interface ConnectionModeConfig {
  /** Preferred connection mode */
  preferredMode: 'p2p' | 'relay' | 'auto';
  /** Max P2P connection attempts before fallback */
  maxP2PAttempts: number;
  /** Timeout for P2P connection (ms) */
  p2pTimeoutMs: number;
  /** Timeout for relay connection (ms) */
  relayTimeoutMs: number;
}

/**
 * Fallback configuration.
 */
export interface FallbackConfig {
  /** Enable automatic fallback */
  enabled: boolean;
  /** Fallback to relay on P2P failure */
  fallbackToRelay: boolean;
  /** Reconnect on connection drop */
  reconnectOnDrop: boolean;
  /** Max reconnection attempts */
  maxReconnectAttempts: number;
  /** Reconnect delay (ms) */
  reconnectDelayMs: number;
  /** Health threshold for proactive fallback (0-100) */
  healthThreshold: number;
}

/**
 * ICE/STUN/TURN configuration.
 */
export interface IceConfig {
  /** Use STUN servers */
  useStun: boolean;
  /** Use TURN servers */
  useTurn: boolean;
  /** STUN server URLs */
  stunServers: string[];
  /** TURN server URL (credentials fetched from coordinator) */
  turnServerUrl?: string;
  /** ICE gathering timeout (ms) */
  gatheringTimeoutMs: number;
  /** ICE connection timeout (ms) */
  connectionTimeoutMs: number;
}

/**
 * Complete P2P configuration.
 */
export interface P2PConfig {
  /** Feature flags */
  features: P2PFeatureFlags;
  /** Connection mode settings */
  connection: ConnectionModeConfig;
  /** Fallback configuration */
  fallback: FallbackConfig;
  /** ICE configuration */
  ice: IceConfig;
  /** Coordinator URL */
  coordinatorUrl: string;
  /** API key (optional, may be set at runtime) */
  apiKey?: string;
}

/**
 * Default feature flags - conservative defaults for stability.
 */
export const DEFAULT_FEATURE_FLAGS: P2PFeatureFlags = {
  p2pEnabled: true,
  autoFallbackEnabled: true,
  webSocketSignalingEnabled: true,
  binaryProtocolEnabled: true,
  encryptionEnabled: true,
  healthMonitoringEnabled: true,
  metricsEnabled: true,
  debugEnabled: false,
};

/**
 * Default connection mode config.
 */
export const DEFAULT_CONNECTION_CONFIG: ConnectionModeConfig = {
  preferredMode: 'auto',
  maxP2PAttempts: 3,
  p2pTimeoutMs: 30000,
  relayTimeoutMs: 15000,
};

/**
 * Default fallback config.
 */
export const DEFAULT_FALLBACK_CONFIG: FallbackConfig = {
  enabled: true,
  fallbackToRelay: true,
  reconnectOnDrop: true,
  maxReconnectAttempts: 5,
  reconnectDelayMs: 1000,
  healthThreshold: 30,
};

/**
 * Default ICE config.
 */
export const DEFAULT_ICE_CONFIG: IceConfig = {
  useStun: true,
  useTurn: true,
  stunServers: [
    'stun:stun.l.google.com:19302',
    'stun:stun1.l.google.com:19302',
    'stun:stun2.l.google.com:19302',
  ],
  gatheringTimeoutMs: 10000,
  connectionTimeoutMs: 30000,
};

/**
 * Create default P2P config.
 */
export function createDefaultConfig(overrides?: Partial<P2PConfig>): P2PConfig {
  return {
    features: { ...DEFAULT_FEATURE_FLAGS, ...overrides?.features },
    connection: { ...DEFAULT_CONNECTION_CONFIG, ...overrides?.connection },
    fallback: { ...DEFAULT_FALLBACK_CONFIG, ...overrides?.fallback },
    ice: { ...DEFAULT_ICE_CONFIG, ...overrides?.ice },
    coordinatorUrl: overrides?.coordinatorUrl ?? 'https://api.gpuhive.io',
    apiKey: overrides?.apiKey,
  };
}

/**
 * P2P rollout stages for gradual migration.
 */
export enum RolloutStage {
  /** P2P disabled for all users */
  DISABLED = 'disabled',
  /** P2P enabled for internal testing */
  INTERNAL_TESTING = 'internal_testing',
  /** P2P enabled for beta users */
  BETA = 'beta',
  /** P2P enabled for percentage of users */
  PERCENTAGE_ROLLOUT = 'percentage_rollout',
  /** P2P enabled for all users */
  GENERAL_AVAILABILITY = 'general_availability',
}

/**
 * Rollout configuration.
 */
export interface RolloutConfig {
  /** Current rollout stage */
  stage: RolloutStage;
  /** Percentage of users (for PERCENTAGE_ROLLOUT stage) */
  percentage: number;
  /** Beta user IDs */
  betaUserIds: string[];
  /** Internal tester IDs */
  internalTesterIds: string[];
  /** Force disable for specific user IDs */
  disabledUserIds: string[];
}

/**
 * Default rollout config - start with general availability.
 */
export const DEFAULT_ROLLOUT_CONFIG: RolloutConfig = {
  stage: RolloutStage.GENERAL_AVAILABILITY,
  percentage: 100,
  betaUserIds: [],
  internalTesterIds: [],
  disabledUserIds: [],
};

/**
 * Check if P2P is enabled for a user.
 */
export function isP2PEnabledForUser(userId: string, rollout: RolloutConfig): boolean {
  // Check if explicitly disabled
  if (rollout.disabledUserIds.includes(userId)) {
    return false;
  }

  switch (rollout.stage) {
    case RolloutStage.DISABLED:
      return false;

    case RolloutStage.INTERNAL_TESTING:
      return rollout.internalTesterIds.includes(userId);

    case RolloutStage.BETA:
      return (
        rollout.internalTesterIds.includes(userId) ||
        rollout.betaUserIds.includes(userId)
      );

    case RolloutStage.PERCENTAGE_ROLLOUT:
      // Use hash of userId for consistent assignment
      const hash = hashString(userId);
      const bucket = hash % 100;
      return bucket < rollout.percentage;

    case RolloutStage.GENERAL_AVAILABILITY:
      return true;

    default:
      return false;
  }
}

/**
 * Simple string hash for consistent user bucketing.
 */
function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return Math.abs(hash);
}

/**
 * Connection mode decision based on config and health.
 */
export interface ConnectionModeDecision {
  /** Selected mode */
  mode: 'p2p' | 'relay';
  /** Reason for selection */
  reason: string;
  /** Whether to attempt P2P first */
  attemptP2PFirst: boolean;
}

/**
 * Decide connection mode based on config and current health.
 */
export function decideConnectionMode(
  config: P2PConfig,
  currentHealth?: P2PConnectionHealth
): ConnectionModeDecision {
  // If P2P is disabled, use relay
  if (!config.features.p2pEnabled) {
    return {
      mode: 'relay',
      reason: 'P2P disabled by feature flag',
      attemptP2PFirst: false,
    };
  }

  // If explicitly set to relay
  if (config.connection.preferredMode === 'relay') {
    return {
      mode: 'relay',
      reason: 'Relay mode preferred in config',
      attemptP2PFirst: false,
    };
  }

  // If explicitly set to P2P
  if (config.connection.preferredMode === 'p2p') {
    return {
      mode: 'p2p',
      reason: 'P2P mode preferred in config',
      attemptP2PFirst: true,
    };
  }

  // Auto mode - consider health
  if (currentHealth) {
    // If health suggests fallback
    if (currentHealth.suggestedAction === 'fallback_relay') {
      return {
        mode: 'relay',
        reason: 'Health monitoring suggests relay fallback',
        attemptP2PFirst: false,
      };
    }

    // If connection is unstable, consider relay
    if (currentHealth.stability === 'unstable' && config.fallback.enabled) {
      return {
        mode: 'relay',
        reason: 'Connection unstable, falling back to relay',
        attemptP2PFirst: false,
      };
    }
  }

  // Default to P2P with fallback
  return {
    mode: 'p2p',
    reason: 'Auto mode - attempting P2P first',
    attemptP2PFirst: true,
  };
}

/**
 * Configuration manager for runtime config updates.
 */
export class P2PConfigManager {
  private config: P2PConfig;
  private rollout: RolloutConfig;
  private listeners: ((config: P2PConfig) => void)[] = [];

  constructor(
    initialConfig?: Partial<P2PConfig>,
    initialRollout?: Partial<RolloutConfig>
  ) {
    this.config = createDefaultConfig(initialConfig);
    this.rollout = { ...DEFAULT_ROLLOUT_CONFIG, ...initialRollout };
  }

  /**
   * Get current config.
   */
  getConfig(): P2PConfig {
    return { ...this.config };
  }

  /**
   * Get current rollout config.
   */
  getRolloutConfig(): RolloutConfig {
    return { ...this.rollout };
  }

  /**
   * Update feature flags.
   */
  updateFeatures(updates: Partial<P2PFeatureFlags>): void {
    this.config.features = { ...this.config.features, ...updates };
    this.notifyListeners();
  }

  /**
   * Update connection config.
   */
  updateConnection(updates: Partial<ConnectionModeConfig>): void {
    this.config.connection = { ...this.config.connection, ...updates };
    this.notifyListeners();
  }

  /**
   * Update fallback config.
   */
  updateFallback(updates: Partial<FallbackConfig>): void {
    this.config.fallback = { ...this.config.fallback, ...updates };
    this.notifyListeners();
  }

  /**
   * Update ICE config.
   */
  updateIce(updates: Partial<IceConfig>): void {
    this.config.ice = { ...this.config.ice, ...updates };
    this.notifyListeners();
  }

  /**
   * Update rollout config.
   */
  updateRollout(updates: Partial<RolloutConfig>): void {
    this.rollout = { ...this.rollout, ...updates };
  }

  /**
   * Check if P2P is enabled for a user.
   */
  isEnabledForUser(userId: string): boolean {
    return this.config.features.p2pEnabled && isP2PEnabledForUser(userId, this.rollout);
  }

  /**
   * Subscribe to config changes.
   */
  onConfigChange(listener: (config: P2PConfig) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index > -1) {
        this.listeners.splice(index, 1);
      }
    };
  }

  /**
   * Reset to defaults.
   */
  reset(): void {
    this.config = createDefaultConfig();
    this.rollout = { ...DEFAULT_ROLLOUT_CONFIG };
    this.notifyListeners();
  }

  private notifyListeners(): void {
    const configSnapshot = this.getConfig();
    for (const listener of this.listeners) {
      try {
        listener(configSnapshot);
      } catch (e) {
        console.error('Error in config listener:', e);
      }
    }
  }
}

/**
 * Global config manager instance.
 */
let globalConfigManager: P2PConfigManager | null = null;

/**
 * Get or create global config manager.
 */
export function getGlobalConfigManager(): P2PConfigManager {
  if (!globalConfigManager) {
    globalConfigManager = new P2PConfigManager();
  }
  return globalConfigManager;
}

/**
 * Reset global config manager.
 */
export function resetGlobalConfigManager(): void {
  globalConfigManager = null;
}

/**
 * Build ICE servers array from config.
 */
export function buildIceServers(
  config: IceConfig,
  turnCredentials?: { urls: string; username: string; credential: string }
): RTCIceServer[] {
  const servers: RTCIceServer[] = [];

  // Add STUN servers
  if (config.useStun) {
    for (const url of config.stunServers) {
      servers.push({ urls: url });
    }
  }

  // Add TURN server if credentials provided
  if (config.useTurn && turnCredentials) {
    servers.push({
      urls: turnCredentials.urls,
      username: turnCredentials.username,
      credential: turnCredentials.credential,
    });
  }

  return servers;
}
