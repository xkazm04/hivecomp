/**
 * P2P Image Exchange Library
 *
 * Client-side library for WebRTC-based peer-to-peer communication
 * between Developers and Workers.
 */

// Types
export * from '@/types/p2p';

// Core classes
export { P2PConnectionManager, createP2PConnection } from './connection-manager';
export {
  CoordinatorSignalingApi,
  WebSocketSignalingClient,
  createCoordinatorApi,
  createWebSocketClient,
} from './coordinator-api';

// Mock for testing
export {
  MockCoordinator,
  createMockCoordinator,
  getGlobalMockCoordinator,
  resetGlobalMockCoordinator,
} from './mock-coordinator';

// Error handling
export {
  P2PError,
  P2PErrorCode,
  P2PErrorSeverity,
  P2PRecoveryAction,
  ConnectionError,
  SecurityError,
  ProtocolError,
  TransferError,
  ErrorAggregator,
  createP2PError,
  withP2PErrorHandling,
} from './errors';

// Retry logic
export {
  retryWithBackoff,
  calculateDelay,
  CircuitBreaker,
  CircuitState,
  RetryManager,
  createRetryManager,
  DEFAULT_RETRY_CONFIG,
  AGGRESSIVE_RETRY_CONFIG,
  LIGHT_RETRY_CONFIG,
  type RetryConfig,
  type RetryResult,
  type RetryAttempt,
  type RetryCallbacks,
  type CircuitBreakerConfig,
} from './retry';

// Metrics and monitoring
export {
  P2PMetricsCollector,
  P2PMetricsMonitor,
  ConsoleMetricsReporter,
  EventMetricsReporter,
  evaluateConnectionHealth,
  type ConnectionMetrics,
  type TransferMetrics,
  type HealthMetrics,
  type P2PMetricsSnapshot,
  type MetricsReporter,
  type HistogramMetric,
} from './metrics';

// Configuration and feature flags
export {
  P2PConfigManager,
  getGlobalConfigManager,
  resetGlobalConfigManager,
  createDefaultConfig,
  decideConnectionMode,
  isP2PEnabledForUser,
  buildIceServers,
  RolloutStage,
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_CONNECTION_CONFIG,
  DEFAULT_FALLBACK_CONFIG,
  DEFAULT_ICE_CONFIG,
  DEFAULT_ROLLOUT_CONFIG,
  type P2PConfig,
  type P2PFeatureFlags,
  type ConnectionModeConfig,
  type FallbackConfig,
  type IceConfig,
  type RolloutConfig,
  type ConnectionModeDecision,
} from './config';

// Migration utilities
export {
  MigrationManager,
  MigrationAnalyticsCollector,
  createMigrationAwareConnector,
  checkP2PSupport,
  getRecommendedConfig,
  type MigrationState,
  type MigrationResult,
  type MigrationAnalytics,
  type ConnectionHandlers,
} from './migration';

// React hooks (re-exported from hooks directory)
export { useP2PConnection } from '@/hooks/useP2PConnection';
