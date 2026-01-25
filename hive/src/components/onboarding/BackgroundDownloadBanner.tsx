import { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/cn';
import { ProgressBar } from '@/components/ui/ProgressBar';
import {
  useBackgroundDownloadStore,
  getTotalProgress,
  getActiveDownloadCount,
  getTotalSpeed,
  getEstimatedTimeRemaining,
} from '@/stores';

/**
 * Formats bytes to human-readable string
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
    return `${Math.ceil(seconds)}s`;
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.ceil(seconds % 60);

  if (minutes < 60) {
    return `${minutes}m ${remainingSeconds}s`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return `${hours}h ${remainingMinutes}m`;
}

export interface BackgroundDownloadBannerProps {
  /** Whether to show compact version */
  compact?: boolean;
  /** Callback when all downloads complete */
  onAllComplete?: () => void;
  /** Additional class names */
  className?: string;
}

/**
 * Dropbox-style background download banner showing progress in system tray
 * and allowing users to continue setup while models download
 */
export function BackgroundDownloadBanner({
  compact = false,
  onAllComplete,
  className,
}: BackgroundDownloadBannerProps) {
  const activeDownloads = useBackgroundDownloadStore((s) => s.activeDownloads);
  const isBackgroundMode = useBackgroundDownloadStore((s) => s.isBackgroundMode);
  const allDownloadsComplete = useBackgroundDownloadStore((s) => s.allDownloadsComplete);

  const state = useBackgroundDownloadStore.getState();
  const totalProgress = useMemo(() => getTotalProgress(state), [activeDownloads]);
  const activeCount = useMemo(() => getActiveDownloadCount(state), [activeDownloads]);
  const totalSpeed = useMemo(() => getTotalSpeed(state), [activeDownloads]);
  const etaSeconds = useMemo(() => getEstimatedTimeRemaining(state), [activeDownloads]);

  // Notify when all downloads complete
  useMemo(() => {
    if (allDownloadsComplete && onAllComplete) {
      onAllComplete();
    }
  }, [allDownloadsComplete, onAllComplete]);

  // Don't show if no background downloads
  if (!isBackgroundMode || Object.keys(activeDownloads).length === 0) {
    return null;
  }

  const downloadList = Object.values(activeDownloads);
  const completedCount = downloadList.filter((d) => d.status === 'complete').length;
  const totalCount = downloadList.length;

  if (compact) {
    return (
      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          className={cn(
            'flex items-center gap-3 px-4 py-2 rounded-lg',
            'bg-comqute-surface/50 border border-comqute-border/50',
            className
          )}
          data-testid="background-download-banner-compact"
        >
          {/* Spinning indicator */}
          {activeCount > 0 && (
            <div
              className="w-4 h-4 border-2 border-comqute-cyan border-t-transparent rounded-full animate-spin"
              data-testid="download-spinner"
            />
          )}

          {/* Progress text */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-white font-medium">
                {activeCount > 0
                  ? `Downloading ${activeCount} model${activeCount > 1 ? 's' : ''}`
                  : 'Downloads complete'}
              </span>
              {totalSpeed > 0 && (
                <span className="text-comqute-cyan font-mono text-xs">
                  {formatSpeed(totalSpeed)}
                </span>
              )}
            </div>
          </div>

          {/* Progress percentage */}
          <div className="flex items-center gap-2">
            <span className="text-comqute-muted text-sm">{Math.round(totalProgress)}%</span>
            <div className="w-16">
              <ProgressBar value={totalProgress} size="sm" animated={activeCount > 0} />
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    );
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        className={cn(
          'p-4 rounded-xl',
          'bg-gradient-to-r from-comqute-surface/80 to-comqute-surface/60',
          'border border-comqute-border/50 backdrop-blur-sm',
          className
        )}
        data-testid="background-download-banner"
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            {/* Tray icon representation */}
            <div className="relative">
              <div className="w-10 h-10 rounded-lg bg-comqute-cyan/20 flex items-center justify-center">
                <svg viewBox="0 0 24 24" className="w-5 h-5 text-comqute-cyan">
                  <path fill="currentColor" d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
                </svg>
              </div>
              {/* Pulse indicator for active downloads */}
              {activeCount > 0 && (
                <div className="absolute -top-1 -right-1 w-3 h-3">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-comqute-cyan opacity-75 animate-ping" />
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-comqute-cyan" />
                </div>
              )}
            </div>

            <div>
              <h3 className="text-white font-medium">
                {allDownloadsComplete ? 'All downloads complete!' : `Downloading in background`}
              </h3>
              <p className="text-comqute-muted text-sm">
                {allDownloadsComplete
                  ? 'Your models are ready to use'
                  : `${completedCount}/${totalCount} models • Progress visible in system tray`}
              </p>
            </div>
          </div>

          {/* Speed and ETA */}
          {activeCount > 0 && (
            <div className="text-right">
              <div className="text-comqute-cyan font-mono text-sm">{formatSpeed(totalSpeed)}</div>
              <div className="text-comqute-muted text-xs">
                {etaSeconds < Infinity ? `${formatEta(etaSeconds)} remaining` : 'Calculating...'}
              </div>
            </div>
          )}
        </div>

        {/* Overall progress bar */}
        <div className="mb-3">
          <ProgressBar
            value={totalProgress}
            size="md"
            animated={activeCount > 0}
            data-testid="background-download-progress"
          />
        </div>

        {/* Individual download rows */}
        <div className="space-y-2">
          {downloadList.map((download) => (
            <div
              key={download.modelId}
              className="flex items-center gap-3 text-sm"
              data-testid={`download-item-${download.modelId}`}
            >
              {/* Status indicator */}
              <div className="flex-shrink-0">
                {download.status === 'complete' ? (
                  <svg
                    viewBox="0 0 20 20"
                    className="w-4 h-4 text-status-earning"
                    fill="currentColor"
                  >
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                      clipRule="evenodd"
                    />
                  </svg>
                ) : download.status === 'error' ? (
                  <svg
                    viewBox="0 0 20 20"
                    className="w-4 h-4 text-status-error"
                    fill="currentColor"
                  >
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                      clipRule="evenodd"
                    />
                  </svg>
                ) : (
                  <div className="w-4 h-4 border-2 border-comqute-cyan border-t-transparent rounded-full animate-spin" />
                )}
              </div>

              {/* Model name */}
              <span className="text-white flex-1 truncate">{download.modelName}</span>

              {/* Progress */}
              <div className="flex items-center gap-2">
                <span className="text-comqute-muted text-xs w-10 text-right">
                  {Math.round(download.progressPercent)}%
                </span>
                <div className="w-20">
                  <ProgressBar
                    value={download.progressPercent}
                    size="sm"
                    animated={download.status === 'downloading' || download.status === 'resuming'}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Success message when complete */}
        {allDownloadsComplete && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 pt-4 border-t border-comqute-border/50 flex items-center gap-2 text-status-earning"
          >
            <svg viewBox="0 0 20 20" className="w-5 h-5" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                clipRule="evenodd"
              />
            </svg>
            <span className="font-medium">Ready to start earning!</span>
          </motion.div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
