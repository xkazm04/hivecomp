/**
 * P2P Job Handler
 *
 * Manages a single P2P job connection, handling signaling, data transfer, and events.
 */

import type {
  JobEvents,
  JobProgress,
  JobState,
  GenerationResult,
} from './types';
import { CryptoHelper } from './crypto';
import {
  type RTCSignal,
  type P2PProgressPayload,
  type P2PImageEndPayload,
  P2PMessageType,
  decodeP2PMessage,
  decodeJsonPayload,
  reassembleChunks,
} from '@/types/p2p';

type EventCallback<K extends keyof JobEvents> = JobEvents[K];

/**
 * P2P Job Handler for a single generation job.
 */
export class P2PJobHandler {
  private jobId: string;
  private state: JobState = 'pending';
  private peerConnection: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private crypto: CryptoHelper;
  private workerPubkey: string | null = null;

  private eventListeners: Map<keyof JobEvents, Set<EventCallback<keyof JobEvents>>> = new Map();
  private imageChunks: Map<number, Uint8Array> = new Map();
  private expectedImageChunks: number = 0;

  private resolve: ((result: GenerationResult) => void) | null = null;
  private reject: ((error: Error) => void) | null = null;

  constructor(
    jobId: string,
    private iceServers: RTCIceServer[],
    private onSignal: (signal: RTCSignal) => Promise<void>
  ) {
    this.jobId = jobId;
    this.crypto = new CryptoHelper();
  }

  /**
   * Get the job ID.
   */
  getJobId(): string {
    return this.jobId;
  }

  /**
   * Get the current job state.
   */
  getState(): JobState {
    return this.state;
  }

  /**
   * Get the developer's public key for this job.
   */
  async getPublicKey(): Promise<string> {
    return await this.crypto.initialize();
  }

  /**
   * Subscribe to job events.
   */
  on<K extends keyof JobEvents>(event: K, callback: EventCallback<K>): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }
    this.eventListeners.get(event)!.add(callback as EventCallback<keyof JobEvents>);
  }

  /**
   * Unsubscribe from job events.
   */
  off<K extends keyof JobEvents>(event: K, callback: EventCallback<K>): void {
    this.eventListeners.get(event)?.delete(callback as EventCallback<keyof JobEvents>);
  }

  /**
   * Initialize P2P connection and create offer.
   */
  async initialize(): Promise<RTCSessionDescriptionInit> {
    this.setState('connecting');

    // Create peer connection
    this.peerConnection = new RTCPeerConnection({
      iceServers: this.iceServers,
    });

    this.setupPeerConnectionHandlers();

    // Create data channel
    this.dataChannel = this.peerConnection.createDataChannel('p2p-data', {
      ordered: true,
      maxRetransmits: 10,
    });
    this.dataChannel.binaryType = 'arraybuffer';
    this.setupDataChannelHandlers();

    // Create offer
    const offer = await this.peerConnection.createOffer();
    await this.peerConnection.setLocalDescription(offer);

    return offer;
  }

  /**
   * Handle SDP answer from worker.
   */
  async handleAnswer(sdp: string): Promise<void> {
    if (!this.peerConnection) {
      throw new Error('Peer connection not initialized');
    }

    await this.peerConnection.setRemoteDescription(
      new RTCSessionDescription({ type: 'answer', sdp })
    );
  }

  /**
   * Handle ICE candidate from worker.
   */
  async handleIceCandidate(candidate: string, sdpMid?: string, sdpMLineIndex?: number): Promise<void> {
    if (!this.peerConnection) {
      throw new Error('Peer connection not initialized');
    }

    await this.peerConnection.addIceCandidate(
      new RTCIceCandidate({
        candidate,
        sdpMid: sdpMid ?? null,
        sdpMLineIndex: sdpMLineIndex ?? null,
      })
    );
  }

  /**
   * Handle incoming signaling message.
   */
  async handleSignal(signal: RTCSignal): Promise<void> {
    switch (signal.type) {
      case 'answer':
        await this.handleAnswer(signal.sdp);
        break;

      case 'ice_candidate':
        await this.handleIceCandidate(
          signal.candidate,
          signal.sdp_mid,
          signal.sdp_mline_index
        );
        break;

      case 'ice_complete':
        // Worker finished gathering ICE candidates
        break;
    }
  }

  /**
   * Set worker public key and derive encryption key.
   */
  async setWorkerPubkey(pubkey: string): Promise<void> {
    this.workerPubkey = pubkey;
    await this.crypto.deriveKey(pubkey);
  }

  /**
   * Send encrypted prompt to worker.
   */
  async sendPrompt(prompt: string, negativePrompt?: string): Promise<void> {
    if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
      throw new Error('Data channel not open');
    }

    const promptData = JSON.stringify({
      prompt,
      negative_prompt: negativePrompt ?? '',
    });

    const { ciphertext, nonce } = await this.crypto.encrypt(
      new TextEncoder().encode(promptData)
    );

    // In full implementation, would chunk and send with binary protocol
    // For now, send as JSON
    this.dataChannel.send(JSON.stringify({
      type: 'prompt',
      encrypted_prompt: arrayBufferToBase64(ciphertext.buffer),
      nonce: arrayBufferToBase64(nonce.buffer),
    }));
  }

  /**
   * Wait for job completion.
   */
  async wait(): Promise<GenerationResult> {
    return new Promise((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;

      // Check if already complete
      if (this.state === 'complete' || this.state === 'failed') {
        // Already have result
        return;
      }
    });
  }

  /**
   * Cancel the job.
   */
  cancel(): void {
    if (this.dataChannel && this.dataChannel.readyState === 'open') {
      this.dataChannel.send(JSON.stringify({
        type: 'cancel',
        job_id: this.jobId,
      }));
    }

    this.setState('cancelled');
    this.close();

    if (this.reject) {
      this.reject(new Error('Job cancelled'));
    }
  }

  /**
   * Close the connection.
   */
  close(): void {
    if (this.dataChannel) {
      this.dataChannel.close();
      this.dataChannel = null;
    }

    if (this.peerConnection) {
      this.peerConnection.close();
      this.peerConnection = null;
    }

    this.crypto.clear();
    this.imageChunks.clear();
  }

  // === Private methods ===

  private setState(newState: JobState): void {
    if (this.state !== newState) {
      this.state = newState;
      this.emit('stateChange', newState);
    }
  }

  private emit<K extends keyof JobEvents>(event: K, data: Parameters<EventCallback<K>>[0]): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      for (const listener of listeners) {
        try {
          (listener as EventCallback<K>)(data as never);
        } catch (e) {
          console.error(`Error in ${event} listener:`, e);
        }
      }
    }
  }

  private setupPeerConnectionHandlers(): void {
    if (!this.peerConnection) return;

    this.peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        this.onSignal({
          type: 'ice_candidate',
          candidate: event.candidate.candidate,
          sdp_mid: event.candidate.sdpMid ?? undefined,
          sdp_mline_index: event.candidate.sdpMLineIndex ?? undefined,
        });
      } else {
        this.onSignal({ type: 'ice_complete' });
      }
    };

    this.peerConnection.onconnectionstatechange = () => {
      const state = this.peerConnection?.connectionState;

      if (state === 'connected') {
        this.setState('connected');
      } else if (state === 'failed') {
        this.setState('failed');
        this.emit('error', new Error('Connection failed'));
        if (this.reject) {
          this.reject(new Error('P2P connection failed'));
        }
      }
    };
  }

  private setupDataChannelHandlers(): void {
    if (!this.dataChannel) return;

    this.dataChannel.onopen = () => {
      this.setState('connected');
    };

    this.dataChannel.onclose = () => {
      // Channel closed
    };

    this.dataChannel.onerror = (event) => {
      const error = event instanceof ErrorEvent ? event.error : new Error('DataChannel error');
      this.emit('error', error);
    };

    this.dataChannel.onmessage = (event) => {
      this.handleMessage(event.data);
    };
  }

  private async handleMessage(data: ArrayBuffer | string): Promise<void> {
    try {
      // Handle binary messages
      if (data instanceof ArrayBuffer) {
        const bytes = new Uint8Array(data);
        const envelope = decodeP2PMessage(bytes);

        switch (envelope.type) {
          case P2PMessageType.Progress:
            this.handleProgressMessage(envelope);
            break;

          case P2PMessageType.ImageChunk:
            this.handleImageChunk(envelope);
            break;

          case P2PMessageType.ImageEnd:
            await this.handleImageEnd(envelope);
            break;

          case P2PMessageType.Error:
            this.handleErrorMessage(envelope);
            break;
        }
        return;
      }

      // Handle JSON messages (legacy/fallback)
      const message = JSON.parse(data as string);

      switch (message.type) {
        case 'progress':
          this.handleProgressJson(message);
          break;

        case 'result':
          await this.handleResultJson(message);
          break;

        case 'error':
          this.emit('error', new Error(message.message));
          this.setState('failed');
          if (this.reject) {
            this.reject(new Error(message.message));
          }
          break;
      }
    } catch (e) {
      console.error('Error handling message:', e);
    }
  }

  private handleProgressMessage(envelope: { type: P2PMessageType; sequence: number; payload: Uint8Array }): void {
    const progress = decodeJsonPayload<P2PProgressPayload>(envelope);

    this.setState('generating');

    const jobProgress: JobProgress = {
      ...progress,
      jobId: this.jobId,
      percentage: this.calculatePercentage(progress),
    };

    this.emit('progress', jobProgress);
  }

  private handleProgressJson(message: Record<string, unknown>): void {
    this.setState('generating');

    const progress: JobProgress = {
      jobId: this.jobId,
      stage: message.stage as string,
      current_step: message.step as number,
      total_steps: message.total_steps as number,
      percentage: message.percent as number ?? 0,
    };

    this.emit('progress', progress);
  }

  private handleImageChunk(envelope: { type: P2PMessageType; sequence: number; payload: Uint8Array }): void {
    // In binary protocol, sequence is chunk index
    const chunkIndex = envelope.sequence;
    this.imageChunks.set(chunkIndex, envelope.payload);

    if (this.expectedImageChunks > 0) {
      const progress = this.imageChunks.size / this.expectedImageChunks;
      this.emit('imageChunk', {
        index: chunkIndex,
        data: envelope.payload,
        progress,
      });
    }
  }

  private async handleImageEnd(envelope: { type: P2PMessageType; sequence: number; payload: Uint8Array }): Promise<void> {
    const metadata = decodeJsonPayload<P2PImageEndPayload>(envelope);

    this.expectedImageChunks = metadata.total_chunks;

    // Reassemble image
    try {
      const encryptedImage = reassembleChunks(this.imageChunks, metadata.total_chunks);

      // Decrypt image
      const nonce = base64ToUint8Array(metadata.nonce);
      const decryptedImage = await this.crypto.decrypt(encryptedImage, nonce);

      // Verify hash
      const hashValid = await this.crypto.verify(decryptedImage, metadata.hash);

      if (!hashValid) {
        throw new Error('Image hash verification failed');
      }

      const result: GenerationResult = {
        success: true,
        imageData: decryptedImage,
        imageBase64: arrayBufferToBase64(decryptedImage.buffer),
        generationTimeMs: metadata.generation_time_ms,
        seedUsed: metadata.seed_used,
        resultHash: metadata.hash,
      };

      this.setState('complete');
      this.emit('complete', result);

      if (this.resolve) {
        this.resolve(result);
      }
    } catch (e) {
      const error = e instanceof Error ? e : new Error(String(e));
      this.emit('error', error);
      this.setState('failed');

      if (this.reject) {
        this.reject(error);
      }
    }
  }

  private async handleResultJson(message: Record<string, unknown>): Promise<void> {
    const success = message.success as boolean;

    if (!success) {
      const error = new Error(message.error as string ?? 'Generation failed');
      this.emit('error', error);
      this.setState('failed');

      if (this.reject) {
        this.reject(error);
      }
      return;
    }

    try {
      // Decrypt image
      const encryptedImage = base64ToUint8Array(message.encrypted_image as string);
      const nonce = base64ToUint8Array(message.nonce as string);
      const decryptedImage = await this.crypto.decrypt(encryptedImage, nonce);

      const result: GenerationResult = {
        success: true,
        imageData: decryptedImage,
        imageBase64: arrayBufferToBase64(decryptedImage.buffer),
        generationTimeMs: message.generation_time_ms as number,
        resultHash: message.result_hash as string,
      };

      this.setState('complete');
      this.emit('complete', result);

      if (this.resolve) {
        this.resolve(result);
      }
    } catch (e) {
      const error = e instanceof Error ? e : new Error(String(e));
      this.emit('error', error);
      this.setState('failed');

      if (this.reject) {
        this.reject(error);
      }
    }
  }

  private handleErrorMessage(envelope: { type: P2PMessageType; sequence: number; payload: Uint8Array }): void {
    const errorData = JSON.parse(new TextDecoder().decode(envelope.payload));
    const error = new Error(errorData.message);
    this.emit('error', error);
    this.setState('failed');

    if (this.reject) {
      this.reject(error);
    }
  }

  private calculatePercentage(progress: P2PProgressPayload): number {
    switch (progress.stage) {
      case 'loading':
        return 10;
      case 'generating':
        if (progress.current_step && progress.total_steps) {
          return 10 + (progress.current_step / progress.total_steps) * 80;
        }
        return 50;
      case 'decoding':
        return 95;
      default:
        return 0;
    }
  }
}

// === Utility functions ===

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
