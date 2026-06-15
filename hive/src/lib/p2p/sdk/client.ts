/**
 * GPU Hive P2P Client
 *
 * Main client for developers to submit jobs and receive results via P2P.
 */

import type {
  GPUHiveClientConfig,
  GenerationRequest,
  GenerationResult,
  JobSubmissionResponse,
} from './types';
import { P2PJobHandler } from './job-handler';
import {
  CoordinatorSignalingApi,
  WebSocketSignalingClient,
} from '../coordinator-api';
import type { RTCSignal, TurnCredentialResponse } from '@/types/p2p';

/**
 * Default configuration values.
 */
const DEFAULT_CONFIG: Partial<GPUHiveClientConfig> = {
  timeout: 30000,
  connectionMode: 'auto',
  debug: false,
};

/**
 * GPU Hive P2P Client.
 *
 * @example
 * ```typescript
 * const client = new GPUHiveClient({
 *   apiKey: 'sk_live_xxx',
 *   coordinatorUrl: 'https://api.gpuhive.io',
 * });
 *
 * const job = await client.generate({
 *   model: 'sdxl-turbo',
 *   prompt: 'a beautiful sunset over mountains',
 * });
 *
 * job.on('progress', (p) => console.log(`${p.percentage}%`));
 *
 * const result = await job.wait();
 * console.log('Done!', result.generationTimeMs, 'ms');
 * ```
 */
export class GPUHiveClient {
  private config: Required<GPUHiveClientConfig>;
  private api: CoordinatorSignalingApi;
  private wsClient: WebSocketSignalingClient | null = null;
  private activeJobs: Map<string, P2PJobHandler> = new Map();

  constructor(config: GPUHiveClientConfig) {
    this.config = {
      ...DEFAULT_CONFIG,
      ...config,
    } as Required<GPUHiveClientConfig>;

    this.api = new CoordinatorSignalingApi({
      baseUrl: this.config.coordinatorUrl,
      apiKey: this.config.apiKey,
      timeout: this.config.timeout,
    });
  }

  /**
   * Generate an image with the given parameters.
   */
  async generate(request: GenerationRequest): Promise<P2PJobHandler> {
    // Get developer public key
    const developerPubkey = await this.initializeCrypto();

    // Submit job to coordinator
    const submission = await this.submitJob(request, developerPubkey);

    // Create job handler
    const handler = await this.createJobHandler(submission);

    // Store active job
    this.activeJobs.set(submission.jobId, handler);

    // If worker is already assigned, start P2P connection
    if (submission.worker && submission.p2pEnabled) {
      await this.initializeP2P(handler, submission);
    }

    return handler;
  }

  /**
   * Get an existing job handler.
   */
  getJob(jobId: string): P2PJobHandler | undefined {
    return this.activeJobs.get(jobId);
  }

  /**
   * Cancel a job.
   */
  cancelJob(jobId: string): void {
    const handler = this.activeJobs.get(jobId);
    if (handler) {
      handler.cancel();
      this.activeJobs.delete(jobId);
    }
  }

  /**
   * Close the client and all connections.
   */
  close(): void {
    // Close all active jobs
    for (const [jobId, handler] of this.activeJobs) {
      handler.close();
      this.activeJobs.delete(jobId);
    }

    // Close WebSocket client
    if (this.wsClient) {
      this.wsClient.disconnect();
      this.wsClient = null;
    }
  }

  /**
   * Connect to WebSocket for real-time signaling.
   */
  async connectWebSocket(): Promise<void> {
    if (this.wsClient) return;

    this.wsClient = new WebSocketSignalingClient(
      {
        baseUrl: this.config.coordinatorUrl,
        apiKey: this.config.apiKey,
        timeout: this.config.timeout,
      },
      (error) => {
        if (this.config.debug) {
          console.error('WebSocket error:', error);
        }
      }
    );

    await this.wsClient.connect();
  }

  // === Private methods ===

  private async initializeCrypto(): Promise<string> {
    // Create a temporary handler to generate keypair
    const tempHandler = new P2PJobHandler(
      'temp',
      [],
      async () => {}
    );
    return await tempHandler.getPublicKey();
  }

  private async submitJob(
    request: GenerationRequest,
    developerPubkey: string
  ): Promise<JobSubmissionResponse> {
    const response = await this.api.submitJob({
      model: request.model,
      width: request.width ?? 1024,
      height: request.height ?? 1024,
      steps: request.steps ?? 4,
      developer_pubkey: developerPubkey,
      connection_mode: this.config.connectionMode === 'p2p' ? 'p2p' : 'auto',
    });

    return {
      jobId: response.job_id,
      estimatedCredits: 0, // Would come from API
      p2pEnabled: response.connection_mode !== 'relay',
      worker: response.worker_pubkey ? {
        id: 'unknown',
        pubkey: response.worker_pubkey,
        models: [],
        available: true,
      } : undefined,
      iceServers: response.ice_servers,
    };
  }

  private async createJobHandler(submission: JobSubmissionResponse): Promise<P2PJobHandler> {
    const iceServers = submission.iceServers ?? [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];

    const handler = new P2PJobHandler(
      submission.jobId,
      iceServers,
      async (signal) => {
        await this.sendSignal(submission.jobId, signal);
      }
    );

    return handler;
  }

  private async initializeP2P(
    handler: P2PJobHandler,
    submission: JobSubmissionResponse
  ): Promise<void> {
    // Set worker public key
    if (submission.worker) {
      await handler.setWorkerPubkey(submission.worker.pubkey);
    }

    // Initialize P2P connection
    const offer = await handler.initialize();

    // Send offer via signaling
    await this.sendSignal(submission.jobId, {
      type: 'offer',
      sdp: offer.sdp!,
      developer_id: 'developer', // Would come from auth
    });

    // Subscribe to signals
    this.subscribeToSignals(submission.jobId, handler);
  }

  private async sendSignal(jobId: string, signal: RTCSignal): Promise<void> {
    if (this.wsClient && this.wsClient.isConnected()) {
      this.wsClient.sendSignal(jobId, signal);
    } else {
      await this.api.sendSignal(jobId, signal);
    }
  }

  private subscribeToSignals(jobId: string, handler: P2PJobHandler): void {
    if (this.wsClient && this.wsClient.isConnected()) {
      this.wsClient.subscribeToJob(
        jobId,
        (signal) => handler.handleSignal(signal),
        (pubkey) => handler.setWorkerPubkey(pubkey)
      );
    } else {
      // Poll for signals
      this.pollSignals(jobId, handler);
    }
  }

  private async pollSignals(jobId: string, handler: P2PJobHandler): Promise<void> {
    const pollInterval = 500; // 500ms
    const maxPolls = 60; // 30 seconds total
    let pollCount = 0;

    const poll = async () => {
      if (pollCount >= maxPolls) {
        return;
      }

      const state = handler.getState();
      if (state === 'complete' || state === 'failed' || state === 'cancelled') {
        return;
      }

      try {
        const response = await this.api.getSignals(jobId);

        // Handle worker ready
        if (response.worker_ready && response.worker_pubkey) {
          await handler.setWorkerPubkey(response.worker_pubkey);
        }

        // Handle signals
        for (const signal of response.signals) {
          await handler.handleSignal(signal);
        }
      } catch (e) {
        if (this.config.debug) {
          console.error('Poll error:', e);
        }
      }

      pollCount++;
      setTimeout(poll, pollInterval);
    };

    poll();
  }
}
