import { useMemo } from 'react';
import { cn } from '@/lib/cn';
import { ProgressBar } from '@/components/ui/ProgressBar';

export interface DownloadProgressProps {
  /** Downloaded bytes so far */
  downloadedBytes: number;
  /** Total bytes to download */
  totalBytes: number;
  /** Download speed in bytes per second */
  speedBps: number;
  /** Progress percentage (0-100) */
  progressPercent: number;
  /** Current download stage/status */
  stage?: 'downloading' | 'extracting' | 'verifying' | 'resuming' | 'complete' | 'error';
  /** Optional status message */
  message?: string;
  /** Show reassuring message for large downloads */
  showReassurance?: boolean;
  /** Custom reassurance message */
  reassuranceMessage?: string;
  /** Size variant */
  size?: 'sm' | 'md' | 'lg';
  /** Additional class names */
  className?: string;
}

/**
 * Formats bytes to human-readable string
 */
function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000_000) {
    return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  }
  if (bytes >= 1_000_000) {
    return `${(bytes / 1_000_000).toFixed(1)} MB`;
  }
  if (bytes >= 1_000) {
    return `${(bytes / 1_000).toFixed(0)} KB`;
  }
  return `${bytes} B`;
}

/**
 * Formats speed to human-readable string
 */
function formatSpeed(bps: number): string {
  if (bps >= 1_000_000_000) {
    return `${(bps / 1_000_000_000).toFixed(1)} GB/s`;
  }
  if (bps >= 1_000_000) {
    return `${(bps / 1_000_000).toFixed(1)} MB/s`;
  }
  if (bps >= 1_000) {
    return `${(bps / 1_000).toFixed(0)} KB/s`;
  }
  return `${bps} B/s`;
}

/**
 * Formats remaining time to human-readable string
 */
function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return 'Calculating...';
  }

  if (seconds < 60) {
    return `${Math.ceil(seconds)}s remaining`;
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.ceil(seconds % 60);

  if (minutes < 60) {
    if (remainingSeconds > 0) {
      return `${minutes}m ${remainingSeconds}s remaining`;
    }
    return `${minutes}m remaining`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  if (remainingMinutes > 0) {
    return `${hours}h ${remainingMinutes}m remaining`;
  }
  return `${hours}h remaining`;
}

/**
 * Get stage display text
 */
function getStageText(stage: DownloadProgressProps['stage']): string {
  switch (stage) {
    case 'downloading':
      return 'Downloading';
    case 'extracting':
      return 'Extracting';
    case 'verifying':
      return 'Verifying';
    case 'resuming':
      return 'Resuming';
    case 'complete':
      return 'Complete';
    case 'error':
      return 'Error';
    default:
      return 'Downloading';
  }
}

export function DownloadProgress({
  downloadedBytes,
  totalBytes,
  speedBps,
  progressPercent,
  stage = 'downloading',
  message,
  showReassurance = false,
  reassuranceMessage = 'This only happens once',
  size = 'md',
  className,
}: DownloadProgressProps) {
  // Calculate ETA
  const etaSeconds = useMemo(() => {
    if (speedBps <= 0 || totalBytes <= downloadedBytes) {
      return Infinity;
    }
    const remainingBytes = totalBytes - downloadedBytes;
    return remainingBytes / speedBps;
  }, [downloadedBytes, totalBytes, speedBps]);

  const isActive = stage === 'downloading' || stage === 'resuming';
  const showSpeed = isActive && speedBps > 0;
  const showEta = isActive && speedBps > 0 && etaSeconds < Infinity;

  const sizeClasses = {
    sm: 'text-xs',
    md: 'text-sm',
    lg: 'text-base',
  };

  return (
    <div className={cn('w-full', className)} data-testid="download-progress" data-stage={stage}>
      {/* Header: Stage and Speed */}
      <div className={cn('flex items-center justify-between mb-2', sizeClasses[size])}>
        <div className="flex items-center gap-2">
          {/* Animated spinner for active downloads */}
          {isActive && (
            <div
              className="w-4 h-4 border-2 border-comqute-cyan border-t-transparent rounded-full animate-spin"
              data-testid="download-progress-spinner"
            />
          )}
          <span className="text-white font-medium" data-testid="download-progress-stage">
            {getStageText(stage)}
          </span>
        </div>
        {showSpeed && (
          <span className="text-comqute-cyan font-mono" data-testid="download-progress-speed">
            {formatSpeed(speedBps)}
          </span>
        )}
      </div>

      {/* Progress Bar */}
      <ProgressBar
        value={progressPercent}
        size={size}
        animated={isActive}
        data-testid="download-progress-bar"
      />

      {/* Footer: Size progress and ETA */}
      <div className={cn('flex items-center justify-between mt-2', sizeClasses[size])}>
        <span className="text-comqute-muted" data-testid="download-progress-size">
          {formatBytes(downloadedBytes)} / {formatBytes(totalBytes)}
        </span>
        <div className="flex items-center gap-3">
          <span className="text-white font-medium" data-testid="download-progress-percent">
            {Math.round(progressPercent)}%
          </span>
          {showEta && (
            <span className="text-comqute-muted" data-testid="download-progress-eta">
              {formatEta(etaSeconds)}
            </span>
          )}
        </div>
      </div>

      {/* Status Message */}
      {message && (
        <p
          className={cn('text-comqute-muted text-center mt-2', sizeClasses[size])}
          data-testid="download-progress-message"
        >
          {message}
        </p>
      )}

      {/* Reassurance Message */}
      {showReassurance && (
        <div
          className={cn(
            'flex items-center justify-center gap-2 mt-3 pt-3 border-t border-comqute-border/50',
            sizeClasses[size]
          )}
          data-testid="download-progress-reassurance"
        >
          <svg
            viewBox="0 0 20 20"
            className="w-4 h-4 text-comqute-cyan flex-shrink-0"
            fill="currentColor"
          >
            <path
              fillRule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
              clipRule="evenodd"
            />
          </svg>
          <span className="text-comqute-cyan">{reassuranceMessage}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Compact inline progress display for table rows
 */
export interface InlineDownloadProgressProps {
  downloadedBytes: number;
  totalBytes: number;
  speedBps: number;
  progressPercent: number;
  stage?: 'downloading' | 'resuming' | 'verifying' | 'complete' | 'cancelled' | 'error';
  showEta?: boolean;
  className?: string;
}

export function InlineDownloadProgress({
  downloadedBytes,
  totalBytes,
  speedBps,
  progressPercent,
  stage = 'downloading',
  showEta = true,
  className,
}: InlineDownloadProgressProps) {
  // Calculate ETA
  const etaSeconds = useMemo(() => {
    if (speedBps <= 0 || totalBytes <= downloadedBytes) {
      return Infinity;
    }
    const remainingBytes = totalBytes - downloadedBytes;
    return remainingBytes / speedBps;
  }, [downloadedBytes, totalBytes, speedBps]);

  const isActive = stage === 'downloading' || stage === 'resuming';
  const displayEta = showEta && isActive && speedBps > 0 && etaSeconds < Infinity;

  return (
    <div className={cn('w-full', className)} data-testid="inline-download-progress">
      {/* Top row: percentage and ETA */}
      <div className="flex items-center justify-between text-xs mb-1">
        <div className="flex items-center gap-1.5">
          <span className="text-comqute-muted">{Math.round(progressPercent)}%</span>
          {isActive && speedBps > 0 && (
            <span className="text-comqute-cyan font-mono text-[10px]">{formatSpeed(speedBps)}</span>
          )}
        </div>
        {displayEta && (
          <span className="text-comqute-muted text-[10px]" data-testid="inline-progress-eta">
            {formatEta(etaSeconds)}
          </span>
        )}
      </div>
      {/* Progress bar */}
      <ProgressBar value={progressPercent} size="sm" animated={isActive} />
    </div>
  );
}
