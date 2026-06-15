/**
 * P2P Protocol Tests
 *
 * Tests for binary message encoding/decoding and chunking utilities.
 */

import { describe, it, expect } from 'vitest';
import {
  P2PMessageType,
  P2P_HEADER_SIZE,
  P2P_MAX_CHUNK_SIZE,
  P2P_PROTOCOL_VERSION,
  encodeP2PMessage,
  decodeP2PMessage,
  encodeJsonMessage,
  decodeJsonPayload,
  chunkData,
  reassembleChunks,
  type P2PHandshakePayload,
  type P2PProgressPayload,
  type P2PErrorPayload,
  P2PErrorCode,
} from '@/types/p2p/protocol';

describe('P2P Protocol', () => {
  describe('Binary Message Encoding/Decoding', () => {
    it('should encode and decode a simple message', () => {
      const payload = new TextEncoder().encode('test payload');
      const encoded = encodeP2PMessage(P2PMessageType.PROGRESS, 42, payload);

      expect(encoded.length).toBe(P2P_HEADER_SIZE + payload.length);

      const decoded = decodeP2PMessage(encoded);
      expect(decoded.type).toBe(P2PMessageType.PROGRESS);
      expect(decoded.sequence).toBe(42);
      expect(new TextDecoder().decode(decoded.payload)).toBe('test payload');
    });

    it('should handle empty payload', () => {
      const payload = new Uint8Array(0);
      const encoded = encodeP2PMessage(P2PMessageType.ABORT, 0, payload);

      expect(encoded.length).toBe(P2P_HEADER_SIZE);

      const decoded = decodeP2PMessage(encoded);
      expect(decoded.type).toBe(P2PMessageType.ABORT);
      expect(decoded.payload.length).toBe(0);
    });

    it('should encode large sequence numbers correctly', () => {
      const payload = new Uint8Array(1);
      const sequence = 0xFFFFFFFF; // Max uint32

      const encoded = encodeP2PMessage(P2PMessageType.IMAGE_CHUNK, sequence, payload);
      const decoded = decodeP2PMessage(encoded);

      expect(decoded.sequence).toBe(sequence);
    });

    it('should throw on message too short', () => {
      const shortMessage = new Uint8Array(5);
      expect(() => decodeP2PMessage(shortMessage)).toThrow('Message too short');
    });

    it('should throw on incomplete message', () => {
      // Create a message header that claims 100 bytes but only has 10
      const buffer = new ArrayBuffer(P2P_HEADER_SIZE + 10);
      const view = new DataView(buffer);
      view.setUint8(0, P2PMessageType.PROGRESS);
      view.setUint32(1, 0, false);
      view.setUint32(5, 100, false); // Claims 100 bytes payload

      expect(() => decodeP2PMessage(new Uint8Array(buffer))).toThrow('Incomplete message');
    });

    it('should handle all message types', () => {
      const messageTypes = [
        P2PMessageType.HANDSHAKE,
        P2PMessageType.HANDSHAKE_ACK,
        P2PMessageType.PROGRESS,
        P2PMessageType.ERROR,
        P2PMessageType.COMPLETE,
        P2PMessageType.ABORT,
        P2PMessageType.PROMPT_CHUNK,
        P2PMessageType.PROMPT_END,
        P2PMessageType.IMAGE_CHUNK,
        P2PMessageType.IMAGE_END,
      ];

      for (const type of messageTypes) {
        const payload = new Uint8Array([1, 2, 3]);
        const encoded = encodeP2PMessage(type, 1, payload);
        const decoded = decodeP2PMessage(encoded);
        expect(decoded.type).toBe(type);
      }
    });
  });

  describe('JSON Message Encoding/Decoding', () => {
    it('should encode and decode handshake payload', () => {
      const handshake: P2PHandshakePayload = {
        version: P2P_PROTOCOL_VERSION,
        job_id: 'test-job-123',
        pubkey: 'base64encodedpubkey==',
        supported_ciphers: ['xchacha20-poly1305'],
      };

      const encoded = encodeJsonMessage(P2PMessageType.HANDSHAKE, 1, handshake);
      const decoded = decodeP2PMessage(encoded);
      const payload = decodeJsonPayload<P2PHandshakePayload>(decoded);

      expect(payload.version).toBe(P2P_PROTOCOL_VERSION);
      expect(payload.job_id).toBe('test-job-123');
      expect(payload.pubkey).toBe('base64encodedpubkey==');
      expect(payload.supported_ciphers).toContain('xchacha20-poly1305');
    });

    it('should encode and decode progress payload', () => {
      const progress: P2PProgressPayload = {
        stage: 'generating',
        current_step: 10,
        total_steps: 20,
        eta_seconds: 15,
        message: 'Generating image...',
      };

      const encoded = encodeJsonMessage(P2PMessageType.PROGRESS, 5, progress);
      const decoded = decodeP2PMessage(encoded);
      const payload = decodeJsonPayload<P2PProgressPayload>(decoded);

      expect(payload.stage).toBe('generating');
      expect(payload.current_step).toBe(10);
      expect(payload.total_steps).toBe(20);
      expect(payload.eta_seconds).toBe(15);
    });

    it('should encode and decode error payload', () => {
      const error: P2PErrorPayload = {
        code: P2PErrorCode.INFERENCE_FAILED,
        message: 'Out of VRAM',
        recoverable: false,
      };

      const encoded = encodeJsonMessage(P2PMessageType.ERROR, 99, error);
      const decoded = decodeP2PMessage(encoded);
      const payload = decodeJsonPayload<P2PErrorPayload>(decoded);

      expect(payload.code).toBe(P2PErrorCode.INFERENCE_FAILED);
      expect(payload.message).toBe('Out of VRAM');
      expect(payload.recoverable).toBe(false);
    });

    it('should handle unicode in JSON payloads', () => {
      const progress: P2PProgressPayload = {
        stage: 'generating',
        message: '生成中... 🎨',
      };

      const encoded = encodeJsonMessage(P2PMessageType.PROGRESS, 1, progress);
      const decoded = decodeP2PMessage(encoded);
      const payload = decodeJsonPayload<P2PProgressPayload>(decoded);

      expect(payload.message).toBe('生成中... 🎨');
    });
  });

  describe('Data Chunking', () => {
    it('should chunk data correctly', () => {
      const data = new Uint8Array(100);
      for (let i = 0; i < 100; i++) data[i] = i;

      const chunks = Array.from(chunkData(data, 30));

      expect(chunks.length).toBe(4); // 30 + 30 + 30 + 10
      expect(chunks[0].index).toBe(0);
      expect(chunks[0].chunk.length).toBe(30);
      expect(chunks[0].isLast).toBe(false);

      expect(chunks[3].index).toBe(3);
      expect(chunks[3].chunk.length).toBe(10);
      expect(chunks[3].isLast).toBe(true);
    });

    it('should handle data smaller than chunk size', () => {
      const data = new Uint8Array(10);
      const chunks = Array.from(chunkData(data, P2P_MAX_CHUNK_SIZE));

      expect(chunks.length).toBe(1);
      expect(chunks[0].chunk.length).toBe(10);
      expect(chunks[0].isLast).toBe(true);
    });

    it('should handle exact multiple of chunk size', () => {
      const data = new Uint8Array(60);
      const chunks = Array.from(chunkData(data, 30));

      expect(chunks.length).toBe(2);
      expect(chunks[0].chunk.length).toBe(30);
      expect(chunks[1].chunk.length).toBe(30);
      expect(chunks[1].isLast).toBe(true);
    });

    it('should handle empty data', () => {
      const data = new Uint8Array(0);
      const chunks = Array.from(chunkData(data, 30));

      expect(chunks.length).toBe(0);
    });

    it('should use default chunk size', () => {
      const data = new Uint8Array(P2P_MAX_CHUNK_SIZE + 1);
      const chunks = Array.from(chunkData(data));

      expect(chunks.length).toBe(2);
    });
  });

  describe('Chunk Reassembly', () => {
    it('should reassemble chunks correctly', () => {
      const original = new Uint8Array(100);
      for (let i = 0; i < 100; i++) original[i] = i;

      const chunks = new Map<number, Uint8Array>();
      let index = 0;
      for (const { chunk } of chunkData(original, 30)) {
        chunks.set(index++, chunk);
      }

      const reassembled = reassembleChunks(chunks, 4);

      expect(reassembled.length).toBe(original.length);
      for (let i = 0; i < original.length; i++) {
        expect(reassembled[i]).toBe(original[i]);
      }
    });

    it('should throw on missing chunks', () => {
      const chunks = new Map<number, Uint8Array>();
      chunks.set(0, new Uint8Array(30));
      chunks.set(2, new Uint8Array(30)); // Missing chunk 1

      expect(() => reassembleChunks(chunks, 3)).toThrow('Missing chunks');
    });

    it('should throw on wrong total', () => {
      const chunks = new Map<number, Uint8Array>();
      chunks.set(0, new Uint8Array(30));
      chunks.set(1, new Uint8Array(30));

      expect(() => reassembleChunks(chunks, 3)).toThrow('Missing chunks');
    });

    it('should handle single chunk', () => {
      const original = new Uint8Array([1, 2, 3, 4, 5]);
      const chunks = new Map<number, Uint8Array>();
      chunks.set(0, original);

      const reassembled = reassembleChunks(chunks, 1);
      expect(reassembled).toEqual(original);
    });
  });

  describe('Protocol Constants', () => {
    it('should have correct header size', () => {
      // Type (1) + Sequence (4) + Length (4) = 9
      expect(P2P_HEADER_SIZE).toBe(9);
    });

    it('should have reasonable max chunk size', () => {
      // 64KB is typical WebRTC DataChannel message size limit
      expect(P2P_MAX_CHUNK_SIZE).toBe(65536);
    });

    it('should have version string', () => {
      expect(P2P_PROTOCOL_VERSION).toBe('1.0');
    });
  });
});
