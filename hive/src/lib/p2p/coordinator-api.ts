/**
 * Coordinator API for P2P Signaling
 *
 * This service handles communication with the Coordinator for WebRTC signaling.
 * The Coordinator only relays signals - it never sees the actual data.
 */

import {
  type RTCSignal,
  type DeveloperSignalRequest,
  type PendingSignalsResponse,
  type TurnCredentialResponse,
  type P2PJobSubmission,
  type P2PJobResponse,
  SIGNALING_ENDPOINTS,
  P2PConnectionMode,
} from '@/types/p2p';

/**
 * Coordinator API configuration.
 */
export interface CoordinatorApiConfig {
  /** Base URL for the coordinator */
  baseUrl: string;
  /** API key for authentication */
  apiKey: string;
  /** Request timeout in ms */
  timeout?: number;
}

/**
 * Coordinator API client for P2P signaling.
 */
export class CoordinatorSignalingApi {
  private config: Required<CoordinatorApiConfig>;
  private abortControllers: Map<string, AbortController> = new Map();

  constructor(config: CoordinatorApiConfig) {
    this.config = {
      ...config,
      timeout: config.timeout ?? 30000,
    };
  }

  /**
   * Submit a job with P2P configuration.
   */
  async submitJob(job: P2PJobSubmission): Promise<P2PJobResponse> {
    const response = await this.fetch('/v1/jobs', {
      method: 'POST',
      body: JSON.stringify(job),
    });

    return response.json();
  }

  /**
   * Send a WebRTC signal to the worker.
   */
  async sendSignal(jobId: string, signal: RTCSignal): Promise<void> {
    const request: DeveloperSignalRequest = { job_id: jobId, signal };

    await this.fetch(SIGNALING_ENDPOINTS.SEND_SIGNAL(jobId), {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  /**
   * Get pending signals from the worker (polling mode).
   */
  async getSignals(jobId: string): Promise<PendingSignalsResponse> {
    const response = await this.fetch(SIGNALING_ENDPOINTS.GET_SIGNALS(jobId));
    return response.json();
  }

  /**
   * Subscribe to signals via Server-Sent Events.
   */
  subscribeToSignals(
    jobId: string,
    onSignal: (signal: RTCSignal) => void,
    onWorkerReady: (pubkey: string) => void,
    onError: (error: Error) => void
  ): () => void {
    const url = `${this.config.baseUrl}${SIGNALING_ENDPOINTS.SIGNAL_STREAM(jobId)}`;
    const eventSource = new EventSource(url, {
      // Note: EventSource doesn't support custom headers in browsers
      // For auth, we'd need to use query params or cookies
    });

    eventSource.addEventListener('signal', (event) => {
      try {
        const signal = JSON.parse(event.data) as RTCSignal;
        onSignal(signal);
      } catch (e) {
        onError(new Error(`Failed to parse signal: ${e}`));
      }
    });

    eventSource.addEventListener('worker_ready', (event) => {
      try {
        const data = JSON.parse(event.data);
        onWorkerReady(data.worker_pubkey);
      } catch (e) {
        onError(new Error(`Failed to parse worker_ready: ${e}`));
      }
    });

    eventSource.addEventListener('error', (event) => {
      onError(new Error(`SSE connection error: ${event}`));
    });

    // Return cleanup function
    return () => {
      eventSource.close();
    };
  }

  /**
   * Get TURN credentials for a job.
   */
  async getTurnCredentials(jobId: string): Promise<TurnCredentialResponse> {
    const response = await this.fetch(`/v1/jobs/${jobId}/turn-credentials`);
    return response.json();
  }

  /**
   * Refresh TURN credentials before they expire.
   */
  async refreshTurnCredentials(jobId: string): Promise<TurnCredentialResponse> {
    const response = await this.fetch(`/v1/jobs/${jobId}/turn-credentials/refresh`, {
      method: 'POST',
    });
    return response.json();
  }

  /**
   * Report job completion.
   */
  async completeJob(
    jobId: string,
    success: boolean,
    resultHash?: string,
    generationTimeMs?: number,
    error?: string
  ): Promise<void> {
    await this.fetch(`/v1/jobs/${jobId}/complete`, {
      method: 'POST',
      body: JSON.stringify({
        success,
        result_hash: resultHash,
        generation_time_ms: generationTimeMs,
        error,
      }),
    });
  }

  /**
   * Cancel a pending request.
   */
  cancelRequest(jobId: string): void {
    const controller = this.abortControllers.get(jobId);
    if (controller) {
      controller.abort();
      this.abortControllers.delete(jobId);
    }
  }

  /**
   * Internal fetch wrapper with auth and timeout.
   */
  private async fetch(path: string, options: RequestInit = {}): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeout);

    try {
      const response = await fetch(`${this.config.baseUrl}${path}`, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`,
          ...options.headers,
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`HTTP ${response.status}: ${errorBody}`);
      }

      return response;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

/**
 * WebSocket-based signaling client for real-time communication.
 */
export class WebSocketSignalingClient {
  private ws: WebSocket | null = null;
  private messageHandlers: Map<string, (signal: RTCSignal) => void> = new Map();
  private readyHandlers: Map<string, (pubkey: string) => void> = new Map();
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 1000;

  constructor(
    private config: CoordinatorApiConfig,
    private onError: (error: Error) => void
  ) {}

  /**
   * Connect to the WebSocket signaling server.
   */
  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const wsUrl = this.config.baseUrl
        .replace('http://', 'ws://')
        .replace('https://', 'wss://');

      this.ws = new WebSocket(`${wsUrl}${SIGNALING_ENDPOINTS.DEVELOPER_WS}`);

      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        // Send authentication
        this.ws?.send(
          JSON.stringify({
            type: 'auth',
            api_key: this.config.apiKey,
          })
        );
        resolve();
      };

      this.ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          this.handleMessage(message);
        } catch (e) {
          this.onError(new Error(`Failed to parse WebSocket message: ${e}`));
        }
      };

      this.ws.onerror = (event) => {
        this.onError(new Error(`WebSocket error: ${event}`));
      };

      this.ws.onclose = () => {
        this.handleDisconnect();
      };

      // Timeout for connection
      setTimeout(() => {
        if (this.ws?.readyState !== WebSocket.OPEN) {
          reject(new Error('WebSocket connection timeout'));
        }
      }, this.config.timeout ?? 30000);
    });
  }

  /**
   * Subscribe to signals for a specific job.
   */
  subscribeToJob(
    jobId: string,
    onSignal: (signal: RTCSignal) => void,
    onWorkerReady: (pubkey: string) => void
  ): void {
    this.messageHandlers.set(jobId, onSignal);
    this.readyHandlers.set(jobId, onWorkerReady);

    // Tell server we're interested in this job
    this.send({
      type: 'subscribe',
      job_id: jobId,
    });
  }

  /**
   * Unsubscribe from a job's signals.
   */
  unsubscribeFromJob(jobId: string): void {
    this.messageHandlers.delete(jobId);
    this.readyHandlers.delete(jobId);

    this.send({
      type: 'unsubscribe',
      job_id: jobId,
    });
  }

  /**
   * Send a signal to the worker.
   */
  sendSignal(jobId: string, signal: RTCSignal): void {
    this.send({
      type: 'signal',
      job_id: jobId,
      signal,
    });
  }

  /**
   * Close the WebSocket connection.
   */
  disconnect(): void {
    this.ws?.close();
    this.ws = null;
    this.messageHandlers.clear();
    this.readyHandlers.clear();
  }

  /**
   * Check if connected.
   */
  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  private send(message: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      this.onError(new Error('WebSocket not connected'));
    }
  }

  private handleMessage(message: Record<string, unknown>): void {
    const type = message.type as string;
    const jobId = message.job_id as string;

    switch (type) {
      case 'webrtc_signal':
        const handler = this.messageHandlers.get(jobId);
        if (handler) {
          handler(message.signal as RTCSignal);
        }
        break;

      case 'worker_ready':
        const readyHandler = this.readyHandlers.get(jobId);
        if (readyHandler) {
          readyHandler(message.worker_pubkey as string);
        }
        break;

      case 'error':
        this.onError(new Error(message.message as string));
        break;

      case 'auth_success':
        // Authentication successful
        break;

      default:
        console.warn('Unknown WebSocket message type:', type);
    }
  }

  private handleDisconnect(): void {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
      setTimeout(() => this.connect().catch(this.onError), delay);
    } else {
      this.onError(new Error('WebSocket reconnection failed'));
    }
  }
}

/**
 * Create a coordinator API client.
 */
export function createCoordinatorApi(config: CoordinatorApiConfig): CoordinatorSignalingApi {
  return new CoordinatorSignalingApi(config);
}

/**
 * Create a WebSocket signaling client.
 */
export function createWebSocketClient(
  config: CoordinatorApiConfig,
  onError: (error: Error) => void
): WebSocketSignalingClient {
  return new WebSocketSignalingClient(config, onError);
}
