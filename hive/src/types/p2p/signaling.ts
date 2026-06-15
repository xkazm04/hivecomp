/**
 * P2P Signaling Types
 *
 * Defines the signaling protocol for WebRTC connection establishment.
 * Signaling messages are relayed through the Coordinator.
 */

/**
 * WebRTC signal types for connection establishment.
 */
export type RTCSignalType = 'offer' | 'answer' | 'ice_candidate' | 'ice_complete';

/**
 * SDP Offer signal from Developer to Worker.
 */
export interface RTCOfferSignal {
  type: 'offer';
  sdp: string;
  developer_id: string;
}

/**
 * SDP Answer signal from Worker to Developer.
 */
export interface RTCAnswerSignal {
  type: 'answer';
  sdp: string;
}

/**
 * ICE Candidate signal (bidirectional).
 */
export interface RTCIceCandidateSignal {
  type: 'ice_candidate';
  candidate: string;
  sdp_mid?: string;
  sdp_mline_index?: number;
}

/**
 * ICE gathering complete signal.
 */
export interface RTCIceCompleteSignal {
  type: 'ice_complete';
}

/**
 * Union type for all RTC signals.
 */
export type RTCSignal = RTCOfferSignal | RTCAnswerSignal | RTCIceCandidateSignal | RTCIceCompleteSignal;

/**
 * Signaling message sent from Developer to Coordinator.
 */
export interface DeveloperSignalRequest {
  job_id: string;
  signal: RTCSignal;
}

/**
 * Signaling message from Coordinator to Worker (via WebSocket).
 */
export interface WorkerSignalMessage {
  type: 'webrtc_signal';
  job_id: string;
  signal: RTCSignal;
}

/**
 * Worker ready message (Worker → Coordinator → Developer).
 */
export interface WorkerReadySignal {
  type: 'webrtc_ready';
  job_id: string;
  worker_pubkey: string;
}

/**
 * Developer signaling connection modes.
 */
export enum DeveloperSignalingMode {
  /** WebSocket connection for real-time signals */
  WEBSOCKET = 'websocket',
  /** REST polling for accumulated signals */
  REST_POLLING = 'rest_polling',
  /** Server-Sent Events for one-way streaming */
  SSE = 'sse',
}

/**
 * Signaling endpoint URLs (relative to coordinator base).
 */
export const SIGNALING_ENDPOINTS = {
  /** POST /v1/jobs/{job_id}/signal - Send signal to worker */
  SEND_SIGNAL: (jobId: string) => `/v1/jobs/${jobId}/signal`,
  /** GET /v1/jobs/{job_id}/signals - Get pending signals (polling) */
  GET_SIGNALS: (jobId: string) => `/v1/jobs/${jobId}/signals`,
  /** GET /v1/jobs/{job_id}/signals/stream - SSE stream of signals */
  SIGNAL_STREAM: (jobId: string) => `/v1/jobs/${jobId}/signals/stream`,
  /** WebSocket /v1/developer/ws - Real-time signaling */
  DEVELOPER_WS: '/v1/developer/ws',
} as const;

/**
 * Response from GET /v1/jobs/{job_id}/signals.
 */
export interface PendingSignalsResponse {
  job_id: string;
  signals: RTCSignal[];
  worker_ready: boolean;
  worker_pubkey?: string;
}

/**
 * SSE event types for signal streaming.
 */
export enum SignalSSEEventType {
  SIGNAL = 'signal',
  WORKER_READY = 'worker_ready',
  ERROR = 'error',
  KEEPALIVE = 'keepalive',
}

/**
 * SSE event for signal streaming.
 */
export interface SignalSSEEvent {
  event: SignalSSEEventType;
  data: RTCSignal | WorkerReadySignal | { error: string } | null;
}

/**
 * Job submission with P2P configuration.
 */
export interface P2PJobSubmission {
  model: string;
  width: number;
  height: number;
  steps: number;
  developer_pubkey: string;
  /** P2P connection mode preference */
  connection_mode: P2PConnectionMode;
  /** Encrypted prompt (for relay mode) */
  encrypted_prompt?: string;
  /** Encryption nonce (for relay mode) */
  nonce?: string;
}

/**
 * Connection mode preference for job submission.
 */
export enum P2PConnectionMode {
  /** Require WebRTC DataChannel */
  P2P = 'p2p',
  /** Use legacy HTTP relay */
  RELAY = 'relay',
  /** Try P2P, fallback to relay */
  AUTO = 'auto',
}

/**
 * Job submission response with P2P info.
 */
export interface P2PJobResponse {
  job_id: string;
  connection_mode: P2PConnectionMode;
  /** Worker public key (available when matched) */
  worker_pubkey?: string;
  /** Whether worker is ready for WebRTC */
  webrtc_ready: boolean;
  /** ICE servers for connection */
  ice_servers?: IceServerConfig[];
  /** TURN credentials if P2P mode */
  turn_credentials?: TurnCredentials;
}

/**
 * ICE server configuration.
 */
export interface IceServerConfig {
  urls: string[];
  username?: string;
  credential?: string;
}

/**
 * TURN credentials response.
 */
export interface TurnCredentials {
  username: string;
  credential: string;
  ttl: number;
  urls: string[];
}
