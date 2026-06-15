/**
 * P2P Connection Status Component
 *
 * Displays real-time P2P connection status, progress, and transfer information.
 */

import { useMemo } from 'react';
import {
  type P2PConnectionStats,
  type P2PProgressPayload,
  type P2PTransferState,
  P2PConnectionState,
  ICEConnectionType,
} from '@/types/p2p';
import { useP2PHealth, useTransferProgress } from '@/hooks/useP2PConnection';

interface P2PConnectionStatusProps {
  /** Current connection state */
  connectionState: P2PConnectionState;
  /** Connection type (how peers are connected) */
  connectionType: ICEConnectionType;
  /** Connection statistics */
  stats: P2PConnectionStats | null;
  /** Current progress during generation */
  progress: P2PProgressPayload | null;
  /** Transfer state for chunked transfers */
  transferState: P2PTransferState | null;
  /** Error message if any */
  error: string | null;
  /** Compact display mode */
  compact?: boolean;
}

/**
 * Connection state indicator dot.
 */
function ConnectionDot({ state }: { state: P2PConnectionState }) {
  const colorClass = useMemo(() => {
    switch (state) {
      case P2PConnectionState.CONNECTED:
        return 'bg-green-500';
      case P2PConnectionState.CONNECTING:
      case P2PConnectionState.ICE_NEGOTIATING:
        return 'bg-yellow-500 animate-pulse';
      case P2PConnectionState.FAILED:
        return 'bg-red-500';
      case P2PConnectionState.DISCONNECTED:
      case P2PConnectionState.CLOSED:
      default:
        return 'bg-gray-400';
    }
  }, [state]);

  return <span className={`inline-block w-2 h-2 rounded-full ${colorClass}`} />;
}

/**
 * Connection type badge.
 */
function ConnectionTypeBadge({ type }: { type: ICEConnectionType }) {
  const { label, colorClass } = useMemo(() => {
    switch (type) {
      case ICEConnectionType.HOST:
        return { label: 'Direct', colorClass: 'bg-green-100 text-green-800' };
      case ICEConnectionType.SRFLX:
        return { label: 'STUN', colorClass: 'bg-blue-100 text-blue-800' };
      case ICEConnectionType.PRFLX:
        return { label: 'Peer', colorClass: 'bg-blue-100 text-blue-800' };
      case ICEConnectionType.RELAY:
        return { label: 'TURN', colorClass: 'bg-yellow-100 text-yellow-800' };
      default:
        return { label: 'Unknown', colorClass: 'bg-gray-100 text-gray-800' };
    }
  }, [type]);

  if (type === ICEConnectionType.UNKNOWN) return null;

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${colorClass}`}>
      {label}
    </span>
  );
}

/**
 * Progress bar component.
 */
function ProgressBar({
  value,
  max = 100,
  label,
  showPercentage = true,
}: {
  value: number;
  max?: number;
  label?: string;
  showPercentage?: boolean;
}) {
  const percentage = Math.min(100, Math.round((value / max) * 100));

  return (
    <div className="w-full">
      {(label || showPercentage) && (
        <div className="flex justify-between text-xs text-gray-600 mb-1">
          {label && <span>{label}</span>}
          {showPercentage && <span>{percentage}%</span>}
        </div>
      )}
      <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
        <div
          className="h-full bg-blue-500 transition-all duration-300 ease-out"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

/**
 * Generation progress display.
 */
function GenerationProgress({ progress }: { progress: P2PProgressPayload }) {
  const { label, percentage } = useMemo(() => {
    switch (progress.stage) {
      case 'loading':
        return { label: 'Loading model...', percentage: 10 };
      case 'generating':
        const stepProgress = progress.current_step && progress.total_steps
          ? (progress.current_step / progress.total_steps) * 80
          : 0;
        return {
          label: `Generating${progress.current_step ? ` (${progress.current_step}/${progress.total_steps})` : ''}`,
          percentage: 10 + stepProgress,
        };
      case 'decoding':
        return { label: 'Decoding image...', percentage: 95 };
      default:
        return { label: progress.message || 'Processing...', percentage: 50 };
    }
  }, [progress]);

  return (
    <div className="space-y-1">
      <ProgressBar value={percentage} label={label} />
      {progress.eta_seconds && progress.eta_seconds > 0 && (
        <div className="text-xs text-gray-500">
          ETA: {progress.eta_seconds < 60
            ? `${progress.eta_seconds}s`
            : `${Math.floor(progress.eta_seconds / 60)}m ${progress.eta_seconds % 60}s`}
        </div>
      )}
    </div>
  );
}

/**
 * Transfer progress display.
 */
function TransferProgress({ transferState }: { transferState: P2PTransferState }) {
  const { progress, bytesFormatted, rateFormatted, etaFormatted } = useTransferProgress(transferState);

  const label = transferState.direction === 'sending'
    ? `Sending ${transferState.dataType}...`
    : `Receiving ${transferState.dataType}...`;

  return (
    <div className="space-y-1">
      <ProgressBar value={progress} label={label} />
      <div className="flex justify-between text-xs text-gray-500">
        <span>{bytesFormatted}</span>
        <span>{rateFormatted}</span>
        <span>ETA: {etaFormatted}</span>
      </div>
    </div>
  );
}

/**
 * Connection statistics display.
 */
function ConnectionStats({ stats }: { stats: P2PConnectionStats }) {
  return (
    <div className="grid grid-cols-3 gap-2 text-xs text-gray-600">
      <div>
        <span className="text-gray-400">RTT:</span>{' '}
        <span className="font-mono">{stats.rtt ? `${stats.rtt}ms` : '--'}</span>
      </div>
      <div>
        <span className="text-gray-400">Sent:</span>{' '}
        <span className="font-mono">{formatBytes(stats.bytesSent)}</span>
      </div>
      <div>
        <span className="text-gray-400">Recv:</span>{' '}
        <span className="font-mono">{formatBytes(stats.bytesReceived)}</span>
      </div>
    </div>
  );
}

/**
 * Format bytes to human readable string.
 */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

/**
 * Get human-readable connection state label.
 */
function getStateLabel(state: P2PConnectionState): string {
  switch (state) {
    case P2PConnectionState.DISCONNECTED:
      return 'Disconnected';
    case P2PConnectionState.CONNECTING:
      return 'Connecting...';
    case P2PConnectionState.ICE_NEGOTIATING:
      return 'Negotiating...';
    case P2PConnectionState.CONNECTED:
      return 'Connected';
    case P2PConnectionState.FAILED:
      return 'Failed';
    case P2PConnectionState.CLOSED:
      return 'Closed';
    default:
      return 'Unknown';
  }
}

/**
 * P2P Connection Status Component.
 */
export function P2PConnectionStatus({
  connectionState,
  connectionType,
  stats,
  progress,
  transferState,
  error,
  compact = false,
}: P2PConnectionStatusProps) {
  const health = useP2PHealth(stats);

  if (compact) {
    return (
      <div className="flex items-center gap-2 text-sm">
        <ConnectionDot state={connectionState} />
        <span className="text-gray-700">{getStateLabel(connectionState)}</span>
        <ConnectionTypeBadge type={connectionType} />
        {stats?.rtt && (
          <span className="text-gray-500 font-mono text-xs">{stats.rtt}ms</span>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4 space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ConnectionDot state={connectionState} />
          <span className="font-medium text-gray-900">{getStateLabel(connectionState)}</span>
          <ConnectionTypeBadge type={connectionType} />
        </div>
        {health !== 'good' && (
          <span className={`text-xs px-2 py-1 rounded ${
            health === 'degraded' ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-800'
          }`}>
            {health === 'degraded' ? 'Slow' : 'Poor'}
          </span>
        )}
      </div>

      {/* Error display */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded p-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Progress display */}
      {progress && connectionState === P2PConnectionState.CONNECTED && (
        <GenerationProgress progress={progress} />
      )}

      {/* Transfer display */}
      {transferState && (
        <TransferProgress transferState={transferState} />
      )}

      {/* Statistics */}
      {stats && connectionState === P2PConnectionState.CONNECTED && (
        <ConnectionStats stats={stats} />
      )}
    </div>
  );
}

export default P2PConnectionStatus;
