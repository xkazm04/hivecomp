/**
 * P2P Connection Types
 *
 * Types for managing WebRTC peer connections and their lifecycle.
 */

/**
 * P2P connection state.
 */
export enum P2PConnectionState {
  /** Not connected */
  DISCONNECTED = 'disconnected',
  /** Signaling in progress */
  CONNECTING = 'connecting',
  /** ICE negotiation in progress */
  ICE_NEGOTIATING = 'ice_negotiating',
  /** DataChannel open and ready */
  CONNECTED = 'connected',
  /** Connection failed */
  FAILED = 'failed',
  /** Connection closed gracefully */
  CLOSED = 'closed',
}

/**
 * ICE connection type (how peers are connected).
 */
export enum ICEConnectionType {
  /** Direct connection (same network) */
  HOST = 'host',
  /** STUN-assisted (server reflexive) */
  SRFLX = 'srflx',
  /** Peer reflexive */
  PRFLX = 'prflx',
  /** TURN relay */
  RELAY = 'relay',
  /** Unknown */
  UNKNOWN = 'unknown',
}

/**
 * P2P connection statistics.
 */
export interface P2PConnectionStats {
  /** Current connection state */
  state: P2PConnectionState;
  /** How the connection was established */
  connectionType: ICEConnectionType;
  /** Round-trip time in milliseconds */
  rtt?: number;
  /** Bytes sent */
  bytesSent: number;
  /** Bytes received */
  bytesReceived: number;
  /** Packets lost */
  packetsLost: number;
  /** Connection established timestamp */
  connectedAt?: number;
  /** Local ICE candidate type */
  localCandidateType?: string;
  /** Remote ICE candidate type */
  remoteCandidateType?: string;
}

/**
 * P2P connection configuration.
 */
export interface P2PConnectionConfig {
  /** ICE servers (STUN/TURN) */
  iceServers: RTCIceServer[];
  /** ICE gathering timeout in ms */
  iceGatheringTimeout: number;
  /** Connection establishment timeout in ms */
  connectionTimeout: number;
  /** Maximum retries before fallback */
  maxRetries: number;
  /** Retry delay in ms */
  retryDelay: number;
  /** Enable TURN relay as fallback */
  enableTurnFallback: boolean;
}

/**
 * Default P2P connection configuration.
 */
export const DEFAULT_P2P_CONFIG: P2PConnectionConfig = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  iceGatheringTimeout: 5000,
  connectionTimeout: 15000,
  maxRetries: 3,
  retryDelay: 2000,
  enableTurnFallback: true,
};

/**
 * P2P connection events.
 */
export interface P2PConnectionEvents {
  /** Connection state changed */
  onStateChange: (state: P2PConnectionState) => void;
  /** ICE candidate generated */
  onIceCandidate: (candidate: RTCIceCandidate | null) => void;
  /** DataChannel opened */
  onDataChannelOpen: () => void;
  /** DataChannel closed */
  onDataChannelClose: () => void;
  /** DataChannel error */
  onDataChannelError: (error: Error) => void;
  /** Binary message received */
  onMessage: (data: ArrayBuffer) => void;
  /** Connection statistics updated */
  onStatsUpdate: (stats: P2PConnectionStats) => void;
}

/**
 * P2P handshake state.
 */
export interface P2PHandshakeState {
  /** Whether handshake is complete */
  complete: boolean;
  /** Local public key (base64) */
  localPubkey?: string;
  /** Remote public key (base64) */
  remotePubkey?: string;
  /** Derived shared secret (not exposed) */
  sharedSecretDerived: boolean;
  /** Selected cipher suite */
  selectedCipher?: string;
  /** Protocol version */
  protocolVersion?: string;
}

/**
 * P2P transfer state for tracking chunked transfers.
 */
export interface P2PTransferState {
  /** Transfer direction */
  direction: 'sending' | 'receiving';
  /** Type of data being transferred */
  dataType: 'prompt' | 'image';
  /** Total chunks expected */
  totalChunks: number;
  /** Chunks transferred so far */
  chunksTransferred: number;
  /** Total bytes expected */
  totalBytes: number;
  /** Bytes transferred so far */
  bytesTransferred: number;
  /** Transfer start time */
  startedAt: number;
  /** Current transfer rate (bytes/sec) */
  transferRate: number;
  /** Estimated time remaining (seconds) */
  etaSeconds?: number;
}

/**
 * Calculate progress percentage from transfer state.
 */
export function calculateTransferProgress(state: P2PTransferState): number {
  if (state.totalChunks === 0) return 0;
  return Math.round((state.chunksTransferred / state.totalChunks) * 100);
}

/**
 * Calculate transfer rate from state.
 */
export function calculateTransferRate(state: P2PTransferState): number {
  const elapsed = (Date.now() - state.startedAt) / 1000; // seconds
  if (elapsed === 0) return 0;
  return state.bytesTransferred / elapsed;
}

/**
 * Determine connection type from ICE candidate pair.
 */
export function getConnectionType(
  localType?: string,
  remoteType?: string
): ICEConnectionType {
  // Priority: direct > STUN > peer reflexive > TURN
  if (localType === 'host' && remoteType === 'host') {
    return ICEConnectionType.HOST;
  }
  if (localType === 'srflx' || remoteType === 'srflx') {
    return ICEConnectionType.SRFLX;
  }
  if (localType === 'prflx' || remoteType === 'prflx') {
    return ICEConnectionType.PRFLX;
  }
  if (localType === 'relay' || remoteType === 'relay') {
    return ICEConnectionType.RELAY;
  }
  return ICEConnectionType.UNKNOWN;
}

/**
 * P2P connection health status.
 */
export interface P2PHealthStatus {
  /** Overall health: good, degraded, poor */
  status: 'good' | 'degraded' | 'poor';
  /** Current RTT */
  rtt?: number;
  /** Packet loss percentage */
  packetLoss: number;
  /** Connection uptime in seconds */
  uptime: number;
  /** Recent errors */
  recentErrors: string[];
}

/**
 * Evaluate connection health from stats.
 */
export function evaluateConnectionHealth(stats: P2PConnectionStats): P2PHealthStatus {
  const uptime = stats.connectedAt ? (Date.now() - stats.connectedAt) / 1000 : 0;

  // Calculate packet loss percentage
  const totalPackets = stats.bytesSent / 1000; // Rough estimate
  const packetLoss = totalPackets > 0 ? (stats.packetsLost / totalPackets) * 100 : 0;

  // Determine health status
  let status: 'good' | 'degraded' | 'poor' = 'good';

  if (stats.rtt && stats.rtt > 500) {
    status = 'degraded';
  }
  if (stats.rtt && stats.rtt > 1000) {
    status = 'poor';
  }
  if (packetLoss > 5) {
    status = 'degraded';
  }
  if (packetLoss > 15) {
    status = 'poor';
  }
  if (stats.connectionType === ICEConnectionType.RELAY) {
    // Relay connections are inherently slower
    if (status === 'good') status = 'degraded';
  }

  return {
    status,
    rtt: stats.rtt,
    packetLoss,
    uptime,
    recentErrors: [],
  };
}
