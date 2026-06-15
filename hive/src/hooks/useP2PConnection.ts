/**
 * useP2PConnection Hook
 *
 * React hook for managing P2P WebRTC connections in the Tauri app.
 * Provides state management and event handling for P2P image exchange.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { listen, emit } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';

import {
  type P2PConnectionStats,
  type P2PProgressPayload,
  type P2PTransferState,
  type RTCSignal,
  P2PConnectionState,
  ICEConnectionType,
  calculateTransferProgress,
} from '@/types/p2p';

/**
 * P2P connection hook state.
 */
export interface P2PConnectionHookState {
  /** Current connection state */
  connectionState: P2PConnectionState;
  /** How the connection was established */
  connectionType: ICEConnectionType;
  /** Connection statistics */
  stats: P2PConnectionStats | null;
  /** Current progress (during generation) */
  progress: P2PProgressPayload | null;
  /** Image transfer state */
  transferState: P2PTransferState | null;
  /** Received image data (assembled from chunks) */
  imageData: Uint8Array | null;
  /** Error message if any */
  error: string | null;
  /** Whether currently connecting */
  isConnecting: boolean;
  /** Whether connected and ready */
  isReady: boolean;
}

/**
 * P2P connection hook actions.
 */
export interface P2PConnectionHookActions {
  /** Initialize P2P connection for a job */
  connect: (jobId: string) => Promise<void>;
  /** Disconnect from P2P connection */
  disconnect: () => Promise<void>;
  /** Send prompt to worker */
  sendPrompt: (encryptedPrompt: Uint8Array, nonce: string) => Promise<void>;
  /** Abort current operation */
  abort: () => Promise<void>;
  /** Clear error state */
  clearError: () => void;
  /** Reset state */
  reset: () => void;
}

/**
 * Initial state for the hook.
 */
const initialState: P2PConnectionHookState = {
  connectionState: P2PConnectionState.DISCONNECTED,
  connectionType: ICEConnectionType.UNKNOWN,
  stats: null,
  progress: null,
  transferState: null,
  imageData: null,
  error: null,
  isConnecting: false,
  isReady: false,
};

/**
 * Hook for managing P2P WebRTC connections.
 *
 * @param jobId - Optional job ID to auto-connect
 * @returns State and actions for P2P connection management
 */
export function useP2PConnection(jobId?: string): P2PConnectionHookState & P2PConnectionHookActions {
  const [state, setState] = useState<P2PConnectionHookState>(initialState);
  const currentJobId = useRef<string | null>(null);
  const imageChunks = useRef<Map<number, Uint8Array>>(new Map());
  const unlisteners = useRef<Array<() => void>>([]);

  /**
   * Set up event listeners for P2P events from Tauri backend.
   */
  const setupEventListeners = useCallback(async (jid: string) => {
    // Clean up previous listeners
    for (const unlisten of unlisteners.current) {
      unlisten();
    }
    unlisteners.current = [];

    // Connection state changes
    const unlistenState = await listen<{ state: string; connection_type?: string }>(
      `p2p:state:${jid}`,
      (event) => {
        const newState = event.payload.state as P2PConnectionState;
        const connType = (event.payload.connection_type as ICEConnectionType) || ICEConnectionType.UNKNOWN;

        setState((prev) => ({
          ...prev,
          connectionState: newState,
          connectionType: connType,
          isConnecting: newState === P2PConnectionState.CONNECTING || newState === P2PConnectionState.ICE_NEGOTIATING,
          isReady: newState === P2PConnectionState.CONNECTED,
        }));
      }
    );
    unlisteners.current.push(unlistenState);

    // Progress updates
    const unlistenProgress = await listen<P2PProgressPayload>(
      `p2p:progress:${jid}`,
      (event) => {
        setState((prev) => ({
          ...prev,
          progress: event.payload,
        }));
      }
    );
    unlisteners.current.push(unlistenProgress);

    // Image chunks
    const unlistenImageChunk = await listen<{ index: number; data: number[]; total_chunks: number }>(
      `p2p:image_chunk:${jid}`,
      (event) => {
        const { index, data, total_chunks } = event.payload;
        const chunk = new Uint8Array(data);
        imageChunks.current.set(index, chunk);

        // Update transfer state
        const bytesReceived = Array.from(imageChunks.current.values()).reduce(
          (sum, c) => sum + c.length,
          0
        );

        setState((prev) => ({
          ...prev,
          transferState: {
            direction: 'receiving',
            dataType: 'image',
            totalChunks: total_chunks,
            chunksTransferred: imageChunks.current.size,
            totalBytes: 0, // Updated when complete
            bytesTransferred: bytesReceived,
            startedAt: prev.transferState?.startedAt || Date.now(),
            transferRate: 0,
          },
        }));
      }
    );
    unlisteners.current.push(unlistenImageChunk);

    // Image complete
    const unlistenImageComplete = await listen<{
      total_size: number;
      total_chunks: number;
      hash: string;
      generation_time_ms: number;
    }>(`p2p:image_complete:${jid}`, (event) => {
      const { total_chunks } = event.payload;

      // Assemble image from chunks
      if (imageChunks.current.size === total_chunks) {
        const totalSize = Array.from(imageChunks.current.values()).reduce(
          (sum, c) => sum + c.length,
          0
        );
        const assembled = new Uint8Array(totalSize);
        let offset = 0;

        for (let i = 0; i < total_chunks; i++) {
          const chunk = imageChunks.current.get(i);
          if (chunk) {
            assembled.set(chunk, offset);
            offset += chunk.length;
          }
        }

        setState((prev) => ({
          ...prev,
          imageData: assembled,
          transferState: null,
          progress: { stage: 'decoding', message: 'Complete' },
        }));
      }
    });
    unlisteners.current.push(unlistenImageComplete);

    // Stats updates
    const unlistenStats = await listen<P2PConnectionStats>(
      `p2p:stats:${jid}`,
      (event) => {
        setState((prev) => ({
          ...prev,
          stats: event.payload,
        }));
      }
    );
    unlisteners.current.push(unlistenStats);

    // Errors
    const unlistenError = await listen<{ message: string; code?: number }>(
      `p2p:error:${jid}`,
      (event) => {
        setState((prev) => ({
          ...prev,
          error: event.payload.message,
          isConnecting: false,
        }));
      }
    );
    unlisteners.current.push(unlistenError);
  }, []);

  /**
   * Connect to P2P for a job.
   */
  const connect = useCallback(async (jid: string) => {
    // Clean up previous connection
    if (currentJobId.current) {
      await invoke('p2p_disconnect', { jobId: currentJobId.current }).catch(() => {});
    }

    currentJobId.current = jid;
    imageChunks.current.clear();

    setState((prev) => ({
      ...prev,
      connectionState: P2PConnectionState.CONNECTING,
      isConnecting: true,
      error: null,
      imageData: null,
      progress: null,
      transferState: null,
    }));

    // Set up event listeners
    await setupEventListeners(jid);

    try {
      // Invoke Tauri command to initiate P2P connection
      await invoke('p2p_connect', { jobId: jid });
    } catch (e) {
      setState((prev) => ({
        ...prev,
        connectionState: P2PConnectionState.FAILED,
        isConnecting: false,
        error: e instanceof Error ? e.message : String(e),
      }));
    }
  }, [setupEventListeners]);

  /**
   * Disconnect from P2P.
   */
  const disconnect = useCallback(async () => {
    if (!currentJobId.current) return;

    try {
      await invoke('p2p_disconnect', { jobId: currentJobId.current });
    } catch (e) {
      console.warn('P2P disconnect error:', e);
    }

    // Clean up
    for (const unlisten of unlisteners.current) {
      unlisten();
    }
    unlisteners.current = [];
    currentJobId.current = null;
    imageChunks.current.clear();

    setState(initialState);
  }, []);

  /**
   * Send encrypted prompt to worker.
   */
  const sendPrompt = useCallback(async (encryptedPrompt: Uint8Array, nonce: string) => {
    if (!currentJobId.current) {
      throw new Error('Not connected');
    }

    await invoke('p2p_send_prompt', {
      jobId: currentJobId.current,
      encryptedPrompt: Array.from(encryptedPrompt),
      nonce,
    });

    setState((prev) => ({
      ...prev,
      transferState: {
        direction: 'sending',
        dataType: 'prompt',
        totalChunks: Math.ceil(encryptedPrompt.length / 65536),
        chunksTransferred: 0,
        totalBytes: encryptedPrompt.length,
        bytesTransferred: 0,
        startedAt: Date.now(),
        transferRate: 0,
      },
    }));
  }, []);

  /**
   * Abort current operation.
   */
  const abort = useCallback(async () => {
    if (!currentJobId.current) return;

    try {
      await invoke('p2p_abort', { jobId: currentJobId.current });
    } catch (e) {
      console.warn('P2P abort error:', e);
    }
  }, []);

  /**
   * Clear error state.
   */
  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  /**
   * Reset state.
   */
  const reset = useCallback(() => {
    imageChunks.current.clear();
    setState(initialState);
  }, []);

  // Auto-connect if jobId provided
  useEffect(() => {
    if (jobId) {
      connect(jobId);
    }

    return () => {
      disconnect();
    };
  }, [jobId, connect, disconnect]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      for (const unlisten of unlisteners.current) {
        unlisten();
      }
    };
  }, []);

  return {
    ...state,
    connect,
    disconnect,
    sendPrompt,
    abort,
    clearError,
    reset,
  };
}

/**
 * Hook for monitoring P2P connection health.
 */
export function useP2PHealth(stats: P2PConnectionStats | null) {
  const [health, setHealth] = useState<'good' | 'degraded' | 'poor'>('good');

  useEffect(() => {
    if (!stats) {
      setHealth('good');
      return;
    }

    // Evaluate health based on RTT and connection type
    if (stats.rtt && stats.rtt > 1000) {
      setHealth('poor');
    } else if (stats.rtt && stats.rtt > 500) {
      setHealth('degraded');
    } else if (stats.connectionType === ICEConnectionType.RELAY) {
      setHealth('degraded');
    } else {
      setHealth('good');
    }
  }, [stats]);

  return health;
}

/**
 * Hook for formatting transfer progress.
 */
export function useTransferProgress(transferState: P2PTransferState | null) {
  if (!transferState) {
    return {
      progress: 0,
      bytesFormatted: '0 B',
      rateFormatted: '0 B/s',
      etaFormatted: '--',
    };
  }

  const progress = calculateTransferProgress(transferState);

  const formatBytes = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const formatRate = (bytesPerSec: number): string => {
    return `${formatBytes(bytesPerSec)}/s`;
  };

  const formatEta = (seconds?: number): string => {
    if (!seconds || seconds <= 0) return '--';
    if (seconds < 60) return `${Math.round(seconds)}s`;
    return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
  };

  return {
    progress,
    bytesFormatted: `${formatBytes(transferState.bytesTransferred)} / ${formatBytes(transferState.totalBytes || transferState.bytesTransferred)}`,
    rateFormatted: formatRate(transferState.transferRate),
    etaFormatted: formatEta(transferState.etaSeconds),
  };
}
