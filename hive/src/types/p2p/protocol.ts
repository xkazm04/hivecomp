/**
 * P2P DataChannel Protocol
 *
 * Binary message format for WebRTC DataChannel communication.
 * All messages use a binary envelope for efficient transfer.
 */

/**
 * Message type identifiers for the binary protocol.
 * Single byte at start of each message.
 */
export enum P2PMessageType {
  // Control messages (JSON payload)
  HANDSHAKE = 0x01,
  HANDSHAKE_ACK = 0x02,
  PROGRESS = 0x03,
  ERROR = 0x04,
  COMPLETE = 0x05,
  ABORT = 0x06,

  // Data messages (binary payload)
  PROMPT_CHUNK = 0x10,
  PROMPT_END = 0x11,
  IMAGE_CHUNK = 0x20,
  IMAGE_END = 0x21,
}

/**
 * Protocol version for compatibility checking.
 */
export const P2P_PROTOCOL_VERSION = '1.0';

/**
 * Maximum chunk size for binary data (64KB).
 */
export const P2P_MAX_CHUNK_SIZE = 65536;

/**
 * Header size: type (1) + sequence (4) + payload length (4) = 9 bytes
 */
export const P2P_HEADER_SIZE = 9;

/**
 * Supported cipher suites for E2E encryption.
 */
export const P2P_SUPPORTED_CIPHERS = ['xchacha20-poly1305'] as const;
export type P2PCipherSuite = (typeof P2P_SUPPORTED_CIPHERS)[number];

/**
 * Binary message envelope.
 *
 * Wire format:
 * - Byte 0: Message Type (1 byte)
 * - Bytes 1-4: Sequence Number (4 bytes, big-endian)
 * - Bytes 5-8: Payload Length (4 bytes, big-endian)
 * - Bytes 9-N: Payload (variable)
 */
export interface P2PMessageEnvelope {
  type: P2PMessageType;
  sequence: number;
  payload: Uint8Array;
}

/**
 * Handshake payload (JSON encoded).
 * Sent by initiator (Developer) to establish encryption.
 */
export interface P2PHandshakePayload {
  version: string;
  job_id: string;
  pubkey: string; // Base64-encoded X25519 public key
  supported_ciphers: P2PCipherSuite[];
}

/**
 * Handshake acknowledgment payload (JSON encoded).
 * Sent by responder (Worker) to confirm encryption setup.
 */
export interface P2PHandshakeAckPayload {
  version: string;
  job_id: string;
  pubkey: string; // Base64-encoded X25519 public key
  selected_cipher: P2PCipherSuite;
  ready: boolean;
}

/**
 * Progress update payload (JSON encoded).
 * Sent by Worker during image generation.
 */
export interface P2PProgressPayload {
  stage: 'loading' | 'generating' | 'decoding';
  current_step?: number;
  total_steps?: number;
  eta_seconds?: number;
  message?: string;
}

/**
 * Error payload (JSON encoded).
 */
export interface P2PErrorPayload {
  code: P2PErrorCode;
  message: string;
  recoverable: boolean;
}

/**
 * Error codes for P2P communication.
 */
export enum P2PErrorCode {
  // Handshake errors (1000-1099)
  HANDSHAKE_FAILED = 1001,
  DECRYPTION_FAILED = 1002,
  HASH_MISMATCH = 1003,
  VERSION_MISMATCH = 1004,
  CIPHER_UNSUPPORTED = 1005,

  // Inference errors (2000-2099)
  INFERENCE_FAILED = 2001,
  MODEL_NOT_FOUND = 2002,
  OUT_OF_MEMORY = 2003,
  PROMPT_TOO_LONG = 2004,

  // Connection errors (3000-3099)
  TIMEOUT = 3001,
  CONNECTION_LOST = 3002,
  DATACHANNEL_FAILED = 3003,

  // Transfer errors (4000-4099)
  CHUNK_MISSING = 4001,
  TRANSFER_ABORTED = 4002,
}

/**
 * Completion payload (JSON encoded).
 * Sent after all image chunks have been transmitted.
 */
export interface P2PCompletePayload {
  status: 'received' | 'verified' | 'failed';
  hash_verified: boolean;
  error?: string;
}

/**
 * Image end metadata (JSON encoded).
 * Sent after final IMAGE_CHUNK to signal completion.
 */
export interface P2PImageEndPayload {
  total_size: number;
  total_chunks: number;
  nonce: string; // Base64-encoded encryption nonce
  hash: string; // SHA-256 hash of encrypted image
  generation_time_ms: number;
  seed_used: number;
}

/**
 * Prompt end metadata (JSON encoded).
 * Sent after final PROMPT_CHUNK to signal completion.
 */
export interface P2PPromptEndPayload {
  total_chunks: number;
  nonce: string; // Base64-encoded encryption nonce
  hash: string; // SHA-256 hash of encrypted prompt
}

/**
 * Encode a P2P message into binary format.
 */
export function encodeP2PMessage(
  type: P2PMessageType,
  sequence: number,
  payload: Uint8Array
): Uint8Array {
  const buffer = new ArrayBuffer(P2P_HEADER_SIZE + payload.length);
  const view = new DataView(buffer);
  const result = new Uint8Array(buffer);

  // Type (1 byte)
  view.setUint8(0, type);

  // Sequence (4 bytes, big-endian)
  view.setUint32(1, sequence, false);

  // Payload length (4 bytes, big-endian)
  view.setUint32(5, payload.length, false);

  // Payload
  result.set(payload, P2P_HEADER_SIZE);

  return result;
}

/**
 * Decode a P2P message from binary format.
 */
export function decodeP2PMessage(data: Uint8Array): P2PMessageEnvelope {
  if (data.length < P2P_HEADER_SIZE) {
    throw new Error(`Message too short: ${data.length} bytes`);
  }

  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

  const type = view.getUint8(0) as P2PMessageType;
  const sequence = view.getUint32(1, false);
  const payloadLength = view.getUint32(5, false);

  if (data.length < P2P_HEADER_SIZE + payloadLength) {
    throw new Error(`Incomplete message: expected ${P2P_HEADER_SIZE + payloadLength}, got ${data.length}`);
  }

  const payload = data.slice(P2P_HEADER_SIZE, P2P_HEADER_SIZE + payloadLength);

  return { type, sequence, payload };
}

/**
 * Encode a JSON payload into a P2P message.
 */
export function encodeJsonMessage<T>(type: P2PMessageType, sequence: number, data: T): Uint8Array {
  const json = JSON.stringify(data);
  const payload = new TextEncoder().encode(json);
  return encodeP2PMessage(type, sequence, payload);
}

/**
 * Decode a JSON payload from a P2P message.
 */
export function decodeJsonPayload<T>(envelope: P2PMessageEnvelope): T {
  const json = new TextDecoder().decode(envelope.payload);
  return JSON.parse(json) as T;
}

/**
 * Split data into chunks for transmission.
 */
export function* chunkData(data: Uint8Array, maxChunkSize: number = P2P_MAX_CHUNK_SIZE): Generator<{
  chunk: Uint8Array;
  index: number;
  isLast: boolean;
}> {
  const totalChunks = Math.ceil(data.length / maxChunkSize);

  for (let i = 0; i < totalChunks; i++) {
    const start = i * maxChunkSize;
    const end = Math.min(start + maxChunkSize, data.length);
    const chunk = data.slice(start, end);

    yield {
      chunk,
      index: i,
      isLast: i === totalChunks - 1,
    };
  }
}

/**
 * Reassemble chunks into complete data.
 */
export function reassembleChunks(chunks: Map<number, Uint8Array>, expectedTotal: number): Uint8Array {
  if (chunks.size !== expectedTotal) {
    throw new Error(`Missing chunks: got ${chunks.size}, expected ${expectedTotal}`);
  }

  // Calculate total size
  let totalSize = 0;
  for (let i = 0; i < expectedTotal; i++) {
    const chunk = chunks.get(i);
    if (!chunk) {
      throw new Error(`Missing chunk at index ${i}`);
    }
    totalSize += chunk.length;
  }

  // Reassemble
  const result = new Uint8Array(totalSize);
  let offset = 0;
  for (let i = 0; i < expectedTotal; i++) {
    const chunk = chunks.get(i)!;
    result.set(chunk, offset);
    offset += chunk.length;
  }

  return result;
}
