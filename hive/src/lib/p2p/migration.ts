/**
 * P2P Migration Utilities
 *
 * Helpers for migrating from relay-based to P2P connections.
 */

import type { P2PConnectionStats } from '@/types/p2p';
import {
  P2PConfig,
  P2PConfigManager,
  getGlobalConfigManager,
  decideConnectionMode,
  RolloutStage,
  type ConnectionModeDecision,
} from './config';
import { P2PMetricsCollector, evaluateConnectionHealth } from './metrics';
import { P2PError, P2PErrorCode, ErrorAggregator } from './errors';
import { retryWithBackoff, createRetryManager, type RetryResult } from './retry';

/**
 * Migration state for a single connection.
 */
export interface MigrationState {
  /** Current connection mode */
  currentMode: 'p2p' | 'relay' | 'none';
  /** Whether P2P was attempted */
  p2pAttempted: boolean;
  /** Whether P2P succeeded */
  p2pSucceeded: boolean;
  /** Whether fallback to relay occurred */
  fellBackToRelay: boolean;
  /** Number of P2P attempts */
  p2pAttempts: number;
  /** Last error encountered */
  lastError?: P2PError;
  /** Connection start time */
  startTime: number;
  /** Connection established time */
  connectedTime?: number;
}

/**
 * Migration result.
 */
export interface MigrationResult {
  /** Final connection mode */
  mode: 'p2p' | 'relay';
  /** Whether migration was successful */
  success: boolean;
  /** Migration state */
  state: MigrationState;
  /** Error if failed */
  error?: P2PError;
  /** Total time spent (ms) */
  totalTimeMs: number;
}

/**
 * P2P connection attempt function type.
 */
export type P2PConnector = () => Promise<void>;

/**
 * Relay connection function type.
 */
export type RelayConnector = () => Promise<void>;

/**
 * Connection attempt handlers.
 */
export interface ConnectionHandlers {
  /** Function to attempt P2P connection */
  connectP2P: P2PConnector;
  /** Function to connect via relay */
  connectRelay: RelayConnector;
  /** Function to disconnect */
  disconnect: () => Promise<void>;
}

/**
 * Migration manager for transitioning connections.
 */
export class MigrationManager {
  private configManager: P2PConfigManager;
  private metrics: P2PMetricsCollector;
  private errorAggregator: ErrorAggregator;
  private currentState: MigrationState | null = null;

  constructor(
    configManager?: P2PConfigManager,
    metrics?: P2PMetricsCollector
  ) {
    this.configManager = configManager ?? getGlobalConfigManager();
    this.metrics = metrics ?? new P2PMetricsCollector();
    this.errorAggregator = new ErrorAggregator();
  }

  /**
   * Get current migration state.
   */
  getState(): MigrationState | null {
    return this.currentState ? { ...this.currentState } : null;
  }

  /**
   * Attempt connection with automatic mode selection and fallback.
   */
  async connect(
    handlers: ConnectionHandlers,
    currentStats?: P2PConnectionStats
  ): Promise<MigrationResult> {
    const config = this.configManager.getConfig();
    const startTime = Date.now();

    // Initialize state
    this.currentState = {
      currentMode: 'none',
      p2pAttempted: false,
      p2pSucceeded: false,
      fellBackToRelay: false,
      p2pAttempts: 0,
      startTime,
    };

    // Decide connection mode
    const health = currentStats
      ? evaluateConnectionHealth(currentStats, this.metrics)
      : undefined;
    const decision = decideConnectionMode(config, health);

    if (decision.attemptP2PFirst) {
      // Try P2P first
      const p2pResult = await this.attemptP2P(handlers, config);

      if (p2pResult.success) {
        this.currentState.currentMode = 'p2p';
        this.currentState.p2pSucceeded = true;
        this.currentState.connectedTime = Date.now();

        return {
          mode: 'p2p',
          success: true,
          state: { ...this.currentState },
          totalTimeMs: Date.now() - startTime,
        };
      }

      // P2P failed, check if fallback is enabled
      if (config.fallback.enabled && config.fallback.fallbackToRelay) {
        return this.fallbackToRelay(handlers, startTime);
      }

      // No fallback - report failure
      return {
        mode: 'p2p',
        success: false,
        state: { ...this.currentState },
        error: this.currentState.lastError,
        totalTimeMs: Date.now() - startTime,
      };
    }

    // Direct relay connection
    return this.connectViaRelay(handlers, startTime);
  }

  /**
   * Attempt P2P connection with retry logic.
   */
  private async attemptP2P(
    handlers: ConnectionHandlers,
    config: P2PConfig
  ): Promise<RetryResult<void>> {
    if (!this.currentState) {
      throw new Error('Migration state not initialized');
    }

    this.currentState.p2pAttempted = true;
    this.metrics.recordConnectionAttempt();

    const retryManager = createRetryManager();

    return retryManager.execute(
      'connect',
      async () => {
        this.currentState!.p2pAttempts++;
        await handlers.connectP2P();
        this.metrics.recordConnectionSuccess(
          Date.now() - this.currentState!.startTime,
          true
        );
      },
      {
        onAttemptFailed: (error) => {
          this.currentState!.lastError = error;
          this.errorAggregator.record(error);
          this.metrics.recordConnectionFailure(error);
        },
      }
    );
  }

  /**
   * Fallback to relay after P2P failure.
   */
  private async fallbackToRelay(
    handlers: ConnectionHandlers,
    startTime: number
  ): Promise<MigrationResult> {
    if (!this.currentState) {
      throw new Error('Migration state not initialized');
    }

    this.currentState.fellBackToRelay = true;

    // Disconnect any partial P2P connection
    try {
      await handlers.disconnect();
    } catch (_e) {
      // Ignore disconnect errors
    }

    // Connect via relay
    return this.connectViaRelay(handlers, startTime);
  }

  /**
   * Connect via relay.
   */
  private async connectViaRelay(
    handlers: ConnectionHandlers,
    startTime: number
  ): Promise<MigrationResult> {
    if (!this.currentState) {
      throw new Error('Migration state not initialized');
    }

    this.metrics.recordConnectionAttempt();

    const result = await retryWithBackoff(
      async () => {
        await handlers.connectRelay();
      },
      { maxAttempts: 3, initialDelayMs: 500 },
      {
        onAttemptFailed: (error) => {
          this.currentState!.lastError = error;
          this.metrics.recordConnectionFailure(error);
        },
      }
    );

    if (result.success) {
      this.currentState.currentMode = 'relay';
      this.currentState.connectedTime = Date.now();
      this.metrics.recordConnectionSuccess(
        Date.now() - startTime,
        false
      );

      return {
        mode: 'relay',
        success: true,
        state: { ...this.currentState },
        totalTimeMs: Date.now() - startTime,
      };
    }

    return {
      mode: 'relay',
      success: false,
      state: { ...this.currentState },
      error: result.error,
      totalTimeMs: Date.now() - startTime,
    };
  }

  /**
   * Get metrics collector.
   */
  getMetrics(): P2PMetricsCollector {
    return this.metrics;
  }

  /**
   * Get error aggregator.
   */
  getErrors(): ErrorAggregator {
    return this.errorAggregator;
  }

  /**
   * Reset migration state.
   */
  reset(): void {
    this.currentState = null;
    this.errorAggregator.clear();
  }
}

/**
 * Migration analytics for tracking adoption.
 */
export interface MigrationAnalytics {
  /** Total connection attempts */
  totalAttempts: number;
  /** P2P connection successes */
  p2pSuccesses: number;
  /** Relay fallback count */
  relayFallbacks: number;
  /** Direct relay connections */
  directRelayConnections: number;
  /** Total failures */
  totalFailures: number;
  /** P2P success rate */
  p2pSuccessRate: number;
  /** Fallback rate */
  fallbackRate: number;
  /** Average P2P connection time (ms) */
  avgP2PConnectionTimeMs: number;
  /** Average relay connection time (ms) */
  avgRelayConnectionTimeMs: number;
}

/**
 * Analytics collector for migration tracking.
 */
export class MigrationAnalyticsCollector {
  private results: MigrationResult[] = [];
  private maxResults: number;

  constructor(maxResults: number = 1000) {
    this.maxResults = maxResults;
  }

  /**
   * Record a migration result.
   */
  record(result: MigrationResult): void {
    if (this.results.length >= this.maxResults) {
      this.results.shift();
    }
    this.results.push(result);
  }

  /**
   * Get analytics summary.
   */
  getAnalytics(): MigrationAnalytics {
    const p2pSuccesses = this.results.filter(
      (r) => r.success && r.mode === 'p2p' && !r.state.fellBackToRelay
    );
    const relayFallbacks = this.results.filter(
      (r) => r.success && r.state.fellBackToRelay
    );
    const directRelay = this.results.filter(
      (r) => r.success && r.mode === 'relay' && !r.state.p2pAttempted
    );
    const failures = this.results.filter((r) => !r.success);

    const p2pConnectionTimes = p2pSuccesses.map((r) => r.totalTimeMs);
    const relayConnectionTimes = [...relayFallbacks, ...directRelay].map(
      (r) => r.totalTimeMs
    );

    const totalAttempts = this.results.length;
    const p2pAttempts = this.results.filter((r) => r.state.p2pAttempted).length;

    return {
      totalAttempts,
      p2pSuccesses: p2pSuccesses.length,
      relayFallbacks: relayFallbacks.length,
      directRelayConnections: directRelay.length,
      totalFailures: failures.length,
      p2pSuccessRate:
        p2pAttempts > 0 ? p2pSuccesses.length / p2pAttempts : 0,
      fallbackRate:
        p2pAttempts > 0 ? relayFallbacks.length / p2pAttempts : 0,
      avgP2PConnectionTimeMs:
        p2pConnectionTimes.length > 0
          ? p2pConnectionTimes.reduce((a, b) => a + b, 0) / p2pConnectionTimes.length
          : 0,
      avgRelayConnectionTimeMs:
        relayConnectionTimes.length > 0
          ? relayConnectionTimes.reduce((a, b) => a + b, 0) / relayConnectionTimes.length
          : 0,
    };
  }

  /**
   * Clear all results.
   */
  clear(): void {
    this.results = [];
  }
}

/**
 * Create a migration-aware connection function.
 */
export function createMigrationAwareConnector(
  handlers: ConnectionHandlers,
  configManager?: P2PConfigManager
): (stats?: P2PConnectionStats) => Promise<MigrationResult> {
  const manager = new MigrationManager(configManager);

  return (stats?: P2PConnectionStats) => manager.connect(handlers, stats);
}

/**
 * Check if the environment supports P2P.
 */
export function checkP2PSupport(): {
  supported: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];

  // Check WebRTC support
  if (typeof RTCPeerConnection === 'undefined') {
    reasons.push('RTCPeerConnection not available');
  }

  // Check WebSocket support
  if (typeof WebSocket === 'undefined') {
    reasons.push('WebSocket not available');
  }

  // Check Crypto API
  if (typeof crypto === 'undefined' || typeof crypto.subtle === 'undefined') {
    reasons.push('Web Crypto API not available');
  }

  return {
    supported: reasons.length === 0,
    reasons,
  };
}

/**
 * Get recommended configuration based on environment.
 */
export function getRecommendedConfig(): Partial<P2PConfig> {
  const support = checkP2PSupport();

  if (!support.supported) {
    return {
      features: {
        p2pEnabled: false,
        autoFallbackEnabled: true,
        webSocketSignalingEnabled: true,
        binaryProtocolEnabled: false,
        encryptionEnabled: false,
        healthMonitoringEnabled: true,
        metricsEnabled: true,
        debugEnabled: false,
      },
      connection: {
        preferredMode: 'relay',
        maxP2PAttempts: 0,
        p2pTimeoutMs: 0,
        relayTimeoutMs: 15000,
      },
    };
  }

  // Full P2P support
  return {
    features: {
      p2pEnabled: true,
      autoFallbackEnabled: true,
      webSocketSignalingEnabled: true,
      binaryProtocolEnabled: true,
      encryptionEnabled: true,
      healthMonitoringEnabled: true,
      metricsEnabled: true,
      debugEnabled: false,
    },
    connection: {
      preferredMode: 'auto',
      maxP2PAttempts: 3,
      p2pTimeoutMs: 30000,
      relayTimeoutMs: 15000,
    },
  };
}
