/**
 * Central Event Types Map
 *
 * This file defines all Tauri event names and their payload types.
 * Use with useEventSubscription hook for type-safe event handling.
 */

import type {
  JobAssignment,
  JobCompletedEvent,
  JobFailedEvent,
  JobCancelledEvent,
} from './network';
import type {
  NetworkHealthMetrics,
  NetworkDiagnosticsResult,
  SpeedTestResult,
} from './network-health';
import type { OpportunityAlert, GamingDetection } from './opportunity';
import type { QueueStats, ModelQueueInfo, QueuedJob } from './job-queue';

// ============================================================================
// GPU Stats Event Types
// ============================================================================

/**
 * GPU statistics payload from hardware monitoring
 */
export interface GpuStatsPayload {
  temperature: number;
  utilization_gpu: number;
  utilization_memory: number;
  memory_used_mb: number;
  memory_total_mb: number;
  power_draw_watts: number;
  power_limit_watts: number;
  fan_speed: number;
  clock_core_mhz: number;
  clock_memory_mhz: number;
}

// ============================================================================
// Connection Event Types
// ============================================================================

/**
 * Connection status change event payload
 */
export interface ConnectionStatusPayload {
  status: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';
  error?: string;
}

/**
 * Heartbeat acknowledgment event payload
 */
export interface HeartbeatAckPayload {
  timestamp: number;
}

// ============================================================================
// Download Progress Event Types
// ============================================================================

/**
 * Model download progress event payload
 */
export interface ModelDownloadProgressPayload {
  model_id: string;
  downloaded_bytes: number;
  total_bytes: number;
  speed_bps: number;
  progress_percent: number;
  status: 'downloading' | 'resuming' | 'verifying' | 'complete' | 'cancelled' | 'error';
}

/**
 * Engine download progress event payload
 */
export interface EngineDownloadProgressPayload {
  downloaded_bytes: number;
  total_bytes: number;
  speed_bps: number;
  progress_percent: number;
  stage: 'downloading' | 'extracting' | 'complete' | 'error';
  message: string;
}

/**
 * Generation progress event payload
 */
export interface GenerationProgressPayload {
  step: number;
  total_steps: number;
  progress_percent: number;
}

// ============================================================================
// Worker Availability Mismatch Event Types
// ============================================================================

/**
 * Worker availability mismatch alert payload
 *
 * Emitted when heartbeat state validation fails and the worker
 * silently reports as unavailable to the coordinator.
 * This can cause workers to sit idle without receiving jobs.
 */
export interface WorkerAvailabilityMismatchPayload {
  /** The validation error that caused the mismatch */
  reason: string;
  /** What the UI currently shows as the worker status */
  ui_status: string;
  /** What was reported to the coordinator */
  reported_status: string;
  /** Timestamp when this occurred (Unix seconds) */
  timestamp: number;
  /** Number of times this has occurred in the session */
  occurrence_count: number;
}

// ============================================================================
// Thermal Throttle Event Types
// ============================================================================

/**
 * Thermal throttle warning payload
 *
 * Emitted when GPU temperature exceeds the safe operating threshold (hardMax)
 * or when thermal throttling is detected. This indicates performance degradation
 * due to heat and directly impacts image generation rates.
 */
export interface ThermalThrottlePayload {
  /** Current GPU temperature in Celsius */
  temperature_celsius: number;
  /** Threshold that was exceeded (hardMax from gpu-smart-defaults) */
  threshold_celsius: number;
  /** Whether the GPU is actively thermal throttling */
  is_throttling: boolean;
  /** GPU name/model for display */
  gpu_name: string;
  /** Timestamp when throttle was detected (Unix ms) */
  timestamp: number;
  /** How long the GPU has been in throttle state (seconds) */
  duration_seconds: number;
  /** Estimated performance impact percentage (0-100) */
  performance_impact_percent: number;
}

// ============================================================================
// Buffer Overflow Event Types
// ============================================================================

/**
 * Buffer overflow critical alert payload
 *
 * Emitted when the result buffer exceeds capacity and results are being dropped.
 * This is a critical event that may represent lost earnings.
 */
export interface BufferOverflowPayload {
  /** ID of the job that was dropped */
  dropped_job_id: string;
  /** Whether the dropped job was successful (completed work) */
  was_successful: boolean;
  /** Current buffer size after dropping */
  buffer_size: number;
  /** Maximum buffer capacity */
  max_buffer_size: number;
  /** Number of jobs dropped in this session */
  total_dropped_this_session: number;
  /** Timestamp of the overflow event */
  timestamp: number;
  /** Whether the result was persisted to disk recovery queue */
  persisted_to_disk: boolean;
}

// ============================================================================
// Queue Event Types
// ============================================================================

/**
 * Queue stats update event payload
 */
export interface QueueStatsUpdatePayload {
  queueStats: QueueStats;
  modelQueues: ModelQueueInfo[];
  timestamp: number;
}

/**
 * Job available event payload
 */
export interface JobAvailablePayload {
  job: QueuedJob;
  isHighValue: boolean;
  matchesPreferences: boolean;
}

// ============================================================================
// Network Health Event Types
// ============================================================================

/**
 * Network health update event payload
 */
export interface NetworkHealthUpdatePayload {
  metrics: NetworkHealthMetrics;
  timestamp: number;
}

/**
 * Diagnostics progress event payload
 */
export interface DiagnosticsProgressPayload {
  testId: string;
  testName: string;
  status: 'running' | 'passed' | 'failed' | 'skipped';
  message?: string;
}

/**
 * Speed test progress event payload
 */
export interface SpeedTestProgressPayload {
  phase: 'download' | 'upload' | 'latency';
  progress: number;
  currentSpeed?: number;
}

// ============================================================================
// Central Event Map
// ============================================================================

/**
 * Maps all Tauri event names to their payload types.
 * This enables type inference in useEventSubscription hook.
 *
 * @example
 * ```typescript
 * // The hook will infer the correct payload type
 * const stats = useEventSubscription('gpu:stats', defaultGpuStats);
 * // stats is typed as GpuStatsPayload
 * ```
 */
export interface TauriEventMap {
  // GPU Events
  'gpu:stats': GpuStatsPayload;

  // Job Events
  job_assigned: JobAssignment;
  job_completed: JobCompletedEvent;
  job_failed: JobFailedEvent;
  job_cancelled: JobCancelledEvent;

  // Connection Events
  connection_status: ConnectionStatusPayload;
  heartbeat_ack: HeartbeatAckPayload;

  // Download Progress Events (these use CustomEvent in mock mode)
  'model-download-progress': ModelDownloadProgressPayload;
  'engine-download-progress': EngineDownloadProgressPayload;
  'generation-progress': GenerationProgressPayload;

  // Queue Events
  queue_stats_update: QueueStatsUpdatePayload;
  job_available: JobAvailablePayload;

  // Network Health Events
  'network_health:update': NetworkHealthUpdatePayload;
  'network_diagnostics:progress': DiagnosticsProgressPayload;
  'network_diagnostics:start': { timestamp: number };
  'network_diagnostics:complete': NetworkDiagnosticsResult;
  'speed_test:progress': SpeedTestProgressPayload;
  'speed_test:start': { timestamp: number };
  'speed_test:complete': SpeedTestResult;

  // Opportunity Events
  'opportunity-alert': OpportunityAlert;
  'gaming-detected': GamingDetection;

  // Buffer Overflow Events (Critical)
  'buffer:overflow': BufferOverflowPayload;

  // Worker Availability Mismatch Events (Warning)
  'worker:availability-mismatch': WorkerAvailabilityMismatchPayload;

  // Thermal Throttle Events (Warning/Critical)
  'gpu:thermal-throttle': ThermalThrottlePayload;
}

/**
 * Type helper to extract event names as a union type
 */
export type TauriEventName = keyof TauriEventMap;

/**
 * Type helper to get the payload type for a specific event
 */
export type TauriEventPayload<E extends TauriEventName> = TauriEventMap[E];

/**
 * Default values factory type for initial state
 */
export type EventDefaultsFactory<E extends TauriEventName> = () => TauriEventMap[E];
