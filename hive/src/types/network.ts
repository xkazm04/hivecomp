export type ConnectionStatus =
  | { type: 'disconnected' }
  | { type: 'connecting' }
  | { type: 'connected'; peerCount: number }
  | { type: 'reconnecting'; attempt: number }
  | { type: 'error'; message: string };

export interface NetworkStats {
  totalNodesOnline: number;
  totalGpusAvailable: number;
  jobsInQueue: number;
  avgJobWaitTimeMs: number;
}

export interface NodeCapabilities {
  nodeId: string;
  supportedModels: string[];
  maxConcurrentJobs: number;
  avgGenerationTimeMs: Record<string, number>;
  reliabilityScore: number;
  geographicRegion: string | null;
}

export interface GenerationParams {
  prompt: string;
  negativePrompt: string | null;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  seed: number | null;
  sampler: string | null;
}

export interface InferenceJob {
  jobId: string;
  modelId: string;
  params: GenerationParams;
  timeoutSeconds: number;
  rewardAmount: number;
  priority: number;
  receivedAt: number;
}

// ============================================================
// Coordinator Integration Types
// ============================================================

/**
 * Network status from coordinator connection
 */
export interface NetworkStatus {
  connected: boolean;
  workerId: string | null;
  connectionStatus: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';
  errorMessage: string | null;
  lastHeartbeat: number | null;
}

// EarningsSummary is now defined in earnings.ts with fetch status support
// Re-export is handled via index.ts

/**
 * Job assignment received from coordinator
 * Matches CoordinatorJobAssignment from Tauri backend (snake_case -> camelCase)
 */
export interface JobAssignment {
  // Core identifiers (snake_case from backend, deserialized to camelCase by Tauri)
  job_id: string;
  model: string;

  // Generation parameters
  width: number;
  height: number;
  steps: number;
  cfg_scale?: number;
  sampler?: string;

  // E2E encryption
  developer_pubkey: string; // Base64-encoded X25519 public key

  // URLs for payload/result exchange
  payload_url: string;
  result_url: string;

  // Timeout
  timeout_seconds?: number;
}

/**
 * Event emitted when job is completed
 * Matches Tauri emission: network:job_completed
 */
export interface JobCompletedEvent {
  job_id: string;
  generation_time_ms: number;
}

/**
 * Event emitted when job fails
 * Matches Tauri emission: network:job_failed
 */
export interface JobFailedEvent {
  job_id: string;
  error: string;
  error_code?: number;
  should_reassign?: boolean;
}

/**
 * Event emitted when job is cancelled
 * Matches Tauri emission: network:job_cancelled
 */
export interface JobCancelledEvent {
  job_id: string;
  reason: string;
}

/**
 * Worker registration request
 */
export interface WorkerRegistration {
  gpuModel: string;
  vramMb: number;
  supportedModels: string[];
  maxConcurrentJobs: number;
}

/**
 * Worker registration response
 */
export interface RegistrationResponse {
  workerId: string;
  authToken: string;
}
