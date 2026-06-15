/**
 * P2P Connection Manager
 *
 * Manages WebRTC peer connections for P2P image exchange.
 * Handles signaling, ICE negotiation, and DataChannel communication.
 */

import {
  type RTCSignal,
  type P2PConnectionConfig,
  type P2PConnectionStats,
  type P2PConnectionEvents,
  type P2PHandshakeState,
  type TurnCredentialResponse,
  P2PConnectionState,
  ICEConnectionType,
  DEFAULT_P2P_CONFIG,
  getConnectionType,
  buildIceServerList,
  DEFAULT_STUN_SERVERS,
  CONNECTION_TIMEOUTS,
} from '@/types/p2p';

/**
 * P2P Connection Manager for Developer-side WebRTC.
 */
export class P2PConnectionManager {
  private peerConnection: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private state: P2PConnectionState = P2PConnectionState.DISCONNECTED;
  private stats: P2PConnectionStats;
  private handshakeState: P2PHandshakeState = {
    complete: false,
    sharedSecretDerived: false,
  };
  private iceCandidateQueue: RTCIceCandidate[] = [];
  private turnCredentials: TurnCredentialResponse | null = null;

  constructor(
    private jobId: string,
    private config: P2PConnectionConfig = DEFAULT_P2P_CONFIG,
    private events: Partial<P2PConnectionEvents> = {}
  ) {
    this.stats = {
      state: P2PConnectionState.DISCONNECTED,
      connectionType: ICEConnectionType.UNKNOWN,
      bytesSent: 0,
      bytesReceived: 0,
      packetsLost: 0,
    };
  }

  /**
   * Initialize the peer connection and create an offer.
   * Developer is always the initiator (creates offer).
   */
  async initialize(turnCredentials?: TurnCredentialResponse): Promise<RTCSessionDescriptionInit> {
    this.turnCredentials = turnCredentials ?? null;

    // Build ICE server list
    const iceServers = buildIceServerList(
      DEFAULT_STUN_SERVERS,
      turnCredentials
    );

    // Merge with config
    const rtcConfig: RTCConfiguration = {
      iceServers: [...this.config.iceServers, ...iceServers],
      iceCandidatePoolSize: 10,
    };

    // Create peer connection
    this.peerConnection = new RTCPeerConnection(rtcConfig);
    this.setupPeerConnectionHandlers();

    // Create data channel (Developer creates, Worker receives)
    this.dataChannel = this.peerConnection.createDataChannel('p2p-data', {
      ordered: true,
      maxRetransmits: 10,
    });
    this.setupDataChannelHandlers();

    // Update state
    this.setState(P2PConnectionState.CONNECTING);

    // Create offer
    const offer = await this.peerConnection.createOffer();
    await this.peerConnection.setLocalDescription(offer);

    return offer;
  }

  /**
   * Handle SDP answer from Worker.
   */
  async handleAnswer(answer: RTCSessionDescriptionInit): Promise<void> {
    if (!this.peerConnection) {
      throw new Error('Peer connection not initialized');
    }

    await this.peerConnection.setRemoteDescription(new RTCSessionDescription(answer));

    // Process queued ICE candidates
    for (const candidate of this.iceCandidateQueue) {
      await this.peerConnection.addIceCandidate(candidate);
    }
    this.iceCandidateQueue = [];
  }

  /**
   * Handle ICE candidate from Worker.
   */
  async handleIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.peerConnection) {
      throw new Error('Peer connection not initialized');
    }

    const iceCandidate = new RTCIceCandidate(candidate);

    // Queue if remote description not set yet
    if (!this.peerConnection.remoteDescription) {
      this.iceCandidateQueue.push(iceCandidate);
    } else {
      await this.peerConnection.addIceCandidate(iceCandidate);
    }
  }

  /**
   * Handle incoming signaling message.
   */
  async handleSignal(signal: RTCSignal): Promise<void> {
    switch (signal.type) {
      case 'answer':
        await this.handleAnswer({ type: 'answer', sdp: signal.sdp });
        break;

      case 'ice_candidate':
        await this.handleIceCandidate({
          candidate: signal.candidate,
          sdpMid: signal.sdp_mid,
          sdpMLineIndex: signal.sdp_mline_index,
        });
        break;

      case 'ice_complete':
        // Worker finished gathering ICE candidates
        break;
    }
  }

  /**
   * Send binary data over the DataChannel.
   */
  send(data: ArrayBuffer | Uint8Array): void {
    if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
      throw new Error('DataChannel not open');
    }

    this.dataChannel.send(data);
    this.stats.bytesSent += data.byteLength;
  }

  /**
   * Send text data over the DataChannel.
   */
  sendText(text: string): void {
    if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
      throw new Error('DataChannel not open');
    }

    this.dataChannel.send(text);
    this.stats.bytesSent += text.length;
  }

  /**
   * Wait for the connection to be ready.
   */
  async waitForConnection(timeout: number = CONNECTION_TIMEOUTS.CONNECTION_TIMEOUT): Promise<void> {
    const originalOnStateChange = this.events.onStateChange;
    const originalOnOpen = this.events.onDataChannelOpen;

    let settled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
        timeoutId = undefined;
      }
      this.events.onStateChange = originalOnStateChange;
      this.events.onDataChannelOpen = originalOnOpen;
    };

    try {
      await new Promise<void>((resolve, reject) => {
        const finish = (err?: Error) => {
          if (settled) return;
          settled = true;
          cleanup();
          if (err) reject(err);
          else resolve();
        };

        timeoutId = setTimeout(() => finish(new Error('Connection timeout')), timeout);

        const checkReady = () => {
          if (settled) return;
          if (
            this.state === P2PConnectionState.CONNECTED &&
            this.dataChannel?.readyState === 'open'
          ) {
            finish();
          } else if (this.state === P2PConnectionState.FAILED) {
            finish(new Error('Connection failed'));
          }
        };

        // Check immediately
        checkReady();
        if (settled) return;

        // Also check on state changes (restored in cleanup)
        this.events.onStateChange = (state) => {
          originalOnStateChange?.(state);
          checkReady();
        };

        this.events.onDataChannelOpen = () => {
          originalOnOpen?.();
          checkReady();
        };
      });
    } catch (err) {
      cleanup();
      throw err;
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

    this.setState(P2PConnectionState.CLOSED);
    this.iceCandidateQueue = [];
  }

  /**
   * Get current connection state.
   */
  getState(): P2PConnectionState {
    return this.state;
  }

  /**
   * Get connection statistics.
   */
  getStats(): P2PConnectionStats {
    return { ...this.stats };
  }

  /**
   * Get handshake state.
   */
  getHandshakeState(): P2PHandshakeState {
    return { ...this.handshakeState };
  }

  /**
   * Check if connection is ready for data transfer.
   */
  isReady(): boolean {
    return (
      this.state === P2PConnectionState.CONNECTED &&
      this.dataChannel?.readyState === 'open'
    );
  }

  /**
   * Get the job ID this connection is for.
   */
  getJobId(): string {
    return this.jobId;
  }

  /**
   * Update connection statistics from WebRTC stats.
   */
  async updateStats(): Promise<void> {
    if (!this.peerConnection) return;

    const stats = await this.peerConnection.getStats();

    stats.forEach((report) => {
      if (report.type === 'candidate-pair' && report.state === 'succeeded') {
        // Get RTT
        if (report.currentRoundTripTime) {
          this.stats.rtt = Math.round(report.currentRoundTripTime * 1000);
        }

        // Get candidate types for connection type determination
        const localCandidate = stats.get(report.localCandidateId);
        const remoteCandidate = stats.get(report.remoteCandidateId);

        if (localCandidate && remoteCandidate) {
          this.stats.localCandidateType = localCandidate.candidateType;
          this.stats.remoteCandidateType = remoteCandidate.candidateType;
          this.stats.connectionType = getConnectionType(
            localCandidate.candidateType,
            remoteCandidate.candidateType
          );
        }
      }

      if (report.type === 'data-channel') {
        this.stats.bytesSent = report.bytesSent || this.stats.bytesSent;
        this.stats.bytesReceived = report.bytesReceived || this.stats.bytesReceived;
      }

      if (report.type === 'transport') {
        this.stats.packetsLost = report.packetsLost || 0;
      }
    });

    this.events.onStatsUpdate?.(this.stats);
  }

  /**
   * Set up peer connection event handlers.
   */
  private setupPeerConnectionHandlers(): void {
    if (!this.peerConnection) return;

    this.peerConnection.onicecandidate = (event) => {
      this.events.onIceCandidate?.(event.candidate);
    };

    this.peerConnection.oniceconnectionstatechange = () => {
      const iceState = this.peerConnection?.iceConnectionState;

      switch (iceState) {
        case 'checking':
          this.setState(P2PConnectionState.ICE_NEGOTIATING);
          break;
        case 'connected':
        case 'completed':
          this.setState(P2PConnectionState.CONNECTED);
          this.stats.connectedAt = Date.now();
          break;
        case 'failed':
          this.setState(P2PConnectionState.FAILED);
          break;
        case 'disconnected':
          this.setState(P2PConnectionState.DISCONNECTED);
          break;
        case 'closed':
          this.setState(P2PConnectionState.CLOSED);
          break;
      }
    };

    this.peerConnection.onconnectionstatechange = () => {
      const connState = this.peerConnection?.connectionState;

      if (connState === 'failed') {
        this.setState(P2PConnectionState.FAILED);
      }
    };

    // Start stats polling when connected
    this.peerConnection.oniceconnectionstatechange = () => {
      if (this.peerConnection?.iceConnectionState === 'connected') {
        this.startStatsPolling();
      }
    };
  }

  /**
   * Set up data channel event handlers.
   */
  private setupDataChannelHandlers(): void {
    if (!this.dataChannel) return;

    this.dataChannel.onopen = () => {
      this.events.onDataChannelOpen?.();
    };

    this.dataChannel.onclose = () => {
      this.events.onDataChannelClose?.();
    };

    this.dataChannel.onerror = (event) => {
      const error = event instanceof ErrorEvent ? event.error : new Error('DataChannel error');
      this.events.onDataChannelError?.(error);
    };

    this.dataChannel.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        this.stats.bytesReceived += event.data.byteLength;
        this.events.onMessage?.(event.data);
      } else if (typeof event.data === 'string') {
        // Convert string to ArrayBuffer for consistent handling
        const encoder = new TextEncoder();
        const buffer = encoder.encode(event.data).buffer;
        this.stats.bytesReceived += buffer.byteLength;
        this.events.onMessage?.(buffer);
      }
    };
  }

  /**
   * Update and emit state change.
   */
  private setState(newState: P2PConnectionState): void {
    if (this.state !== newState) {
      this.state = newState;
      this.stats.state = newState;
      this.events.onStateChange?.(newState);
    }
  }

  /**
   * Start polling for connection statistics.
   */
  private startStatsPolling(): void {
    const interval = setInterval(() => {
      if (this.state === P2PConnectionState.CONNECTED) {
        this.updateStats();
      } else {
        clearInterval(interval);
      }
    }, 1000);
  }
}

/**
 * Create a P2P connection manager instance.
 */
export function createP2PConnection(
  jobId: string,
  config?: Partial<P2PConnectionConfig>,
  events?: Partial<P2PConnectionEvents>
): P2PConnectionManager {
  const mergedConfig: P2PConnectionConfig = {
    ...DEFAULT_P2P_CONFIG,
    ...config,
  };

  return new P2PConnectionManager(jobId, mergedConfig, events);
}
