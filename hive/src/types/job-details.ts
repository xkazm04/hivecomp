/**
 * Job Details Types
 * Extended job information for expandable job cards with logs, metrics, and metadata
 */

import type { QueuedJob, QueuedJobStatus, JobPriority } from './job-queue';

/**
 * GPU utilization metrics during job execution
 */
export interface JobGpuMetrics {
  /** Average GPU utilization percentage */
  avgUtilization: number;
  /** Peak GPU utilization percentage */
  peakUtilization: number;
  /** Average VRAM usage in MB */
  avgVramMb: number;
  /** Peak VRAM usage in MB */
  peakVramMb: number;
  /** Average GPU temperature in Celsius */
  avgTempCelsius: number;
  /** Peak GPU temperature in Celsius */
  peakTempCelsius: number;
  /** Average power draw in Watts */
  avgPowerWatts: number;
  /** Peak power draw in Watts */
  peakPowerWatts: number;
}

/**
 * Inference parameters used for the job
 */
export interface JobInferenceParams {
  /** Model name/ID */
  model: string;
  /** Prompt or input text (truncated for display) */
  prompt?: string;
  /** Maximum tokens to generate */
  maxTokens?: number;
  /** Temperature setting */
  temperature?: number;
  /** Top-p sampling parameter */
  topP?: number;
  /** Top-k sampling parameter */
  topK?: number;
  /** Repetition penalty */
  repetitionPenalty?: number;
  /** Stop sequences */
  stopSequences?: string[];
  /** Batch size */
  batchSize?: number;
  /** Context window size */
  contextLength?: number;
  /** Any additional parameters */
  [key: string]: unknown;
}

/**
 * Log entry from job execution
 */
export interface JobLogEntry {
  /** Timestamp of the log entry */
  timestamp: number;
  /** Log level */
  level: 'debug' | 'info' | 'warn' | 'error';
  /** Log message */
  message: string;
  /** Optional source/component */
  source?: string;
}

/**
 * Error trace information for failed jobs
 */
export interface JobErrorTrace {
  /** Error type/name */
  errorType: string;
  /** Error message */
  message: string;
  /** Stack trace if available */
  stackTrace?: string;
  /** Timestamp when error occurred */
  occurredAt: number;
  /** Whether the error is recoverable */
  recoverable: boolean;
  /** Suggested resolution if available */
  suggestedResolution?: string;
}

/**
 * Stdout/stderr output from the job
 */
export interface JobOutput {
  /** Output type */
  type: 'stdout' | 'stderr';
  /** Output content */
  content: string;
  /** Timestamp */
  timestamp: number;
}

/**
 * Extended job details including logs, metrics, and metadata
 */
export interface JobDetails extends QueuedJob {
  /** When the job started processing */
  startedAt?: number;
  /** When the job completed */
  completedAt?: number;
  /** Duration in milliseconds */
  durationMs?: number;
  /** Inference parameters used */
  inferenceParams?: JobInferenceParams;
  /** GPU metrics during execution */
  gpuMetrics?: JobGpuMetrics;
  /** Execution logs */
  logs: JobLogEntry[];
  /** Stdout/stderr output */
  output: JobOutput[];
  /** Error trace if job failed */
  errorTrace?: JobErrorTrace;
  /** Tokens processed */
  tokensProcessed?: number;
  /** Tokens per second */
  tokensPerSecond?: number;
  /** Input tokens */
  inputTokens?: number;
  /** Output tokens */
  outputTokens?: number;
  /** Retry count */
  retryCount: number;
  /** Worker node ID that processed this */
  workerNodeId?: string;
  /** Request ID from the network */
  requestId?: string;
}

/**
 * Job card expansion state
 */
export interface JobCardState {
  /** Whether the card is expanded */
  isExpanded: boolean;
  /** Active tab in expanded view */
  activeTab: 'logs' | 'params' | 'metrics' | 'output';
  /** Whether logs are auto-scrolling */
  autoScrollLogs: boolean;
  /** Whether output terminal is auto-scrolling */
  autoScrollOutput: boolean;
}
