/**
 * GPU Hive SDK Types
 */

import type { P2PProgressPayload } from '@/types/p2p/protocol';

/**
 * Client configuration.
 */
export interface GPUHiveClientConfig {
  /** API key for authentication */
  apiKey: string;
  /** Coordinator server URL */
  coordinatorUrl: string;
  /** Request timeout in ms (default: 30000) */
  timeout?: number;
  /** Connection mode preference */
  connectionMode?: 'p2p' | 'relay' | 'auto';
  /** Enable debug logging */
  debug?: boolean;
}

/**
 * Image generation request.
 */
export interface GenerationRequest {
  /** Model to use (e.g., 'sdxl-turbo', 'flux-schnell') */
  model: string;
  /** Positive prompt */
  prompt: string;
  /** Negative prompt (optional) */
  negativePrompt?: string;
  /** Image width */
  width?: number;
  /** Image height */
  height?: number;
  /** Number of inference steps */
  steps?: number;
  /** CFG scale (guidance scale) */
  cfgScale?: number;
  /** Sampler to use */
  sampler?: string;
  /** Random seed (-1 for random) */
  seed?: number;
}

/**
 * Generation result.
 */
export interface GenerationResult {
  /** Whether generation succeeded */
  success: boolean;
  /** Generated image data (PNG) */
  imageData?: Uint8Array;
  /** Image as base64 string */
  imageBase64?: string;
  /** Generation time in ms */
  generationTimeMs?: number;
  /** Seed used for generation */
  seedUsed?: number;
  /** Error message if failed */
  error?: string;
  /** Result hash for verification */
  resultHash?: string;
}

/**
 * Job progress update.
 */
export interface JobProgress extends P2PProgressPayload {
  /** Job ID */
  jobId: string;
  /** Overall percentage (0-100) */
  percentage: number;
}

/**
 * Job state.
 */
export type JobState =
  | 'pending'
  | 'queued'
  | 'assigned'
  | 'connecting'
  | 'connected'
  | 'generating'
  | 'complete'
  | 'failed'
  | 'cancelled';

/**
 * Job event types.
 */
export interface JobEvents {
  /** Called when job state changes */
  stateChange: (state: JobState) => void;
  /** Called on progress updates */
  progress: (progress: JobProgress) => void;
  /** Called when image data starts arriving */
  imageStart: (metadata: { totalChunks: number; totalSize: number }) => void;
  /** Called for each image chunk (for streaming display) */
  imageChunk: (chunk: { index: number; data: Uint8Array; progress: number }) => void;
  /** Called when job completes */
  complete: (result: GenerationResult) => void;
  /** Called on error */
  error: (error: Error) => void;
}

/**
 * Worker info from coordinator.
 */
export interface WorkerInfo {
  /** Worker ID */
  id: string;
  /** Worker public key */
  pubkey: string;
  /** Supported models */
  models: string[];
  /** Current availability */
  available: boolean;
}

/**
 * Job submission response.
 */
export interface JobSubmissionResponse {
  /** Job ID */
  jobId: string;
  /** Estimated cost in credits */
  estimatedCredits: number;
  /** Assigned worker info (if already assigned) */
  worker?: WorkerInfo;
  /** Whether P2P is enabled for this job */
  p2pEnabled: boolean;
  /** ICE servers for P2P connection */
  iceServers?: RTCIceServer[];
}
