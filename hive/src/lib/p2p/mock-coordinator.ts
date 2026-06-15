/**
 * Mock Coordinator for P2P Testing
 *
 * Simulates coordinator signaling behavior for local testing without a real server.
 * Useful for development and integration tests.
 */

import {
  type RTCSignal,
  type PendingSignalsResponse,
  type TurnCredentialResponse,
  type P2PJobSubmission,
  type P2PJobResponse,
  P2PConnectionMode,
  DEFAULT_STUN_SERVERS,
  TURN_CREDENTIAL_TTL,
  generateTurnUsername,
} from '@/types/p2p';

/**
 * Mock job state.
 */
interface MockJob {
  id: string;
  submission: P2PJobSubmission;
  workerPubkey?: string;
  workerReady: boolean;
  pendingSignals: RTCSignal[];
  turnCredentials?: TurnCredentialResponse;
  status: 'pending' | 'assigned' | 'connected' | 'completed' | 'failed';
}

/**
 * Mock Coordinator for local testing.
 */
export class MockCoordinator {
  private jobs: Map<string, MockJob> = new Map();
  private jobCounter = 0;
  private signalListeners: Map<string, (signal: RTCSignal) => void> = new Map();
  private workerReadyListeners: Map<string, (pubkey: string) => void> = new Map();

  /**
   * Submit a job (simulates coordinator job queue).
   */
  submitJob(submission: P2PJobSubmission): P2PJobResponse {
    const jobId = `mock_job_${++this.jobCounter}`;

    const job: MockJob = {
      id: jobId,
      submission,
      workerReady: false,
      pendingSignals: [],
      status: 'pending',
    };

    this.jobs.set(jobId, job);

    // Simulate worker assignment after a short delay
    setTimeout(() => this.simulateWorkerAssignment(jobId), 100);

    return {
      job_id: jobId,
      connection_mode: submission.connection_mode,
      webrtc_ready: false,
      ice_servers: DEFAULT_STUN_SERVERS.map((url) => ({ urls: [url] })),
    };
  }

  /**
   * Get pending signals for a job (polling mode).
   */
  getSignals(jobId: string): PendingSignalsResponse {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job not found: ${jobId}`);
    }

    const signals = [...job.pendingSignals];
    job.pendingSignals = []; // Clear after reading

    return {
      job_id: jobId,
      signals,
      worker_ready: job.workerReady,
      worker_pubkey: job.workerPubkey,
    };
  }

  /**
   * Send a signal to the worker.
   */
  sendSignal(jobId: string, signal: RTCSignal): void {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job not found: ${jobId}`);
    }

    // In a real coordinator, this would be relayed via WebSocket
    // For mock, we simulate the worker receiving and responding
    this.simulateWorkerResponse(jobId, signal);
  }

  /**
   * Subscribe to signals for a job.
   */
  subscribeToSignals(
    jobId: string,
    onSignal: (signal: RTCSignal) => void,
    onWorkerReady: (pubkey: string) => void
  ): () => void {
    this.signalListeners.set(jobId, onSignal);
    this.workerReadyListeners.set(jobId, onWorkerReady);

    // Check if worker is already ready
    const job = this.jobs.get(jobId);
    if (job?.workerReady && job.workerPubkey) {
      setTimeout(() => onWorkerReady(job.workerPubkey!), 10);
    }

    return () => {
      this.signalListeners.delete(jobId);
      this.workerReadyListeners.delete(jobId);
    };
  }

  /**
   * Get TURN credentials for a job.
   */
  getTurnCredentials(jobId: string): TurnCredentialResponse {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job not found: ${jobId}`);
    }

    // Generate mock TURN credentials
    const username = generateTurnUsername(jobId);
    const expiresAt = Math.floor(Date.now() / 1000) + TURN_CREDENTIAL_TTL;

    const credentials: TurnCredentialResponse = {
      username,
      credential: `mock_credential_${jobId}`, // In real impl: HMAC-SHA1
      ttl: TURN_CREDENTIAL_TTL,
      urls: ['turn:localhost:3478', 'turns:localhost:5349'],
      expires_at: expiresAt,
    };

    job.turnCredentials = credentials;
    return credentials;
  }

  /**
   * Complete a job.
   */
  completeJob(jobId: string, success: boolean): void {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job not found: ${jobId}`);
    }

    job.status = success ? 'completed' : 'failed';
  }

  /**
   * Get job status.
   */
  getJobStatus(jobId: string): MockJob | undefined {
    return this.jobs.get(jobId);
  }

  /**
   * Clear all jobs.
   */
  reset(): void {
    this.jobs.clear();
    this.signalListeners.clear();
    this.workerReadyListeners.clear();
    this.jobCounter = 0;
  }

  /**
   * Simulate worker being assigned to job.
   */
  private simulateWorkerAssignment(jobId: string): void {
    const job = this.jobs.get(jobId);
    if (!job) return;

    job.status = 'assigned';
    job.workerPubkey = `mock_worker_pubkey_${jobId}`;
    job.workerReady = true;

    // Notify listener
    const listener = this.workerReadyListeners.get(jobId);
    if (listener) {
      listener(job.workerPubkey);
    }
  }

  /**
   * Simulate worker responding to developer signals.
   */
  private simulateWorkerResponse(jobId: string, developerSignal: RTCSignal): void {
    const job = this.jobs.get(jobId);
    if (!job) return;

    const listener = this.signalListeners.get(jobId);
    if (!listener) return;

    // Simulate worker response based on signal type
    switch (developerSignal.type) {
      case 'offer':
        // Worker creates answer
        setTimeout(() => {
          listener({
            type: 'answer',
            sdp: this.createMockSdpAnswer(developerSignal.sdp),
          });

          // Then send some ICE candidates
          setTimeout(() => {
            listener({
              type: 'ice_candidate',
              candidate: 'candidate:1 1 UDP 2122252543 192.168.1.100 50000 typ host',
              sdp_mid: '0',
              sdp_mline_index: 0,
            });
          }, 50);

          setTimeout(() => {
            listener({ type: 'ice_complete' });
          }, 100);
        }, 50);
        break;

      case 'ice_candidate':
        // Worker acknowledges ICE candidate (no response needed)
        break;

      case 'ice_complete':
        // ICE gathering complete
        job.status = 'connected';
        break;
    }
  }

  /**
   * Create a mock SDP answer.
   */
  private createMockSdpAnswer(offerSdp: string): string {
    // In a real implementation, this would be generated by WebRTC
    // For mock purposes, we just modify the offer slightly
    return offerSdp
      .replace('a=setup:actpass', 'a=setup:active')
      .replace('o=- ', 'o=mock-worker ');
  }
}

/**
 * Create a mock coordinator instance.
 */
export function createMockCoordinator(): MockCoordinator {
  return new MockCoordinator();
}

/**
 * Global mock coordinator for tests.
 */
let globalMockCoordinator: MockCoordinator | null = null;

/**
 * Get or create the global mock coordinator.
 */
export function getGlobalMockCoordinator(): MockCoordinator {
  if (!globalMockCoordinator) {
    globalMockCoordinator = new MockCoordinator();
  }
  return globalMockCoordinator;
}

/**
 * Reset the global mock coordinator.
 */
export function resetGlobalMockCoordinator(): void {
  if (globalMockCoordinator) {
    globalMockCoordinator.reset();
  }
}
