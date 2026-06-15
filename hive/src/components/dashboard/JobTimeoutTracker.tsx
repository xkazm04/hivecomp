import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useJobStore, cancelCurrentJob } from '@/stores';
import { MODEL_CATALOG, type ModelType } from '@/lib/model-catalog';

/**
 * Calculates expected completion time based on model complexity
 */
function getExpectedDurationSeconds(modelId: string, timeoutSeconds: number): number {
  // Find model in catalog to determine complexity
  const model = MODEL_CATALOG.find((m) => m.id === modelId || modelId.includes(m.type));
  const modelType: ModelType | undefined = model?.type;

  // Base expected generation times per model type (in seconds), keyed on the
  // live `ModelType` union from model-catalog.ts. Typed as
  // `Record<ModelType, number>` so a future catalog change fails compilation
  // instead of silently falling through to the timeout-based default.
  const expectedTimes: Record<ModelType, number> = {
    'sd35-medium': 35,
    'sd35-large': 60,
    'sd35-large-turbo': 20,
    'flux-schnell': 25,
    'flux-dev': 60,
    'flux-2-dev': 90,
  };

  // Use model-specific time or default to 30% of timeout
  const baseDuration = modelType ? expectedTimes[modelType] : timeoutSeconds * 0.3;

  // Cap at 80% of timeout to leave buffer
  return Math.min(baseDuration, timeoutSeconds * 0.8);
}

/**
 * Formats seconds into human-readable duration
 */
function formatDuration(seconds: number): string {
  if (seconds < 0) return '0s';

  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);

  if (mins > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${secs}s`;
}

/**
 * Determines status based on elapsed time vs expected time
 */
type JobStatus = 'normal' | 'warning' | 'critical';

function getJobStatus(
  elapsedSeconds: number,
  expectedSeconds: number,
  timeoutSeconds: number
): JobStatus {
  // Critical: exceeded timeout or at 90% of timeout
  if (elapsedSeconds >= timeoutSeconds * 0.9) {
    return 'critical';
  }
  // Warning: exceeded expected time by 50%
  if (elapsedSeconds > expectedSeconds * 1.5) {
    return 'warning';
  }
  return 'normal';
}

/**
 * Gets status message based on job state
 */
function getStatusMessage(status: JobStatus, expectedSeconds: number): string {
  switch (status) {
    case 'critical':
      return 'Job may be stuck - consider canceling';
    case 'warning':
      return `Taking longer than expected (expected ~${formatDuration(expectedSeconds)})`;
    default:
      return 'Processing...';
  }
}

/**
 * Circular progress indicator for job timeout
 */
function CircularProgress({
  progress,
  status,
  size = 80,
}: {
  progress: number;
  status: JobStatus;
  size?: number;
}) {
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (progress / 100) * circumference;

  const strokeColor = {
    normal: 'stroke-cyan-500',
    warning: 'stroke-amber-500',
    critical: 'stroke-red-500',
  }[status];

  const bgColor = {
    normal: 'stroke-gray-700',
    warning: 'stroke-amber-900/30',
    critical: 'stroke-red-900/30',
  }[status];

  return (
    <svg
      width={size}
      height={size}
      className="transform -rotate-90"
      data-testid="job-timeout-progress"
    >
      {/* Background circle */}
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        strokeWidth={strokeWidth}
        className={bgColor}
      />
      {/* Progress circle */}
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        className={`${strokeColor} transition-all duration-1000`}
      />
    </svg>
  );
}

export interface JobTimeoutTrackerProps {
  className?: string;
}

/**
 * Custom hook to calculate elapsed seconds from a start timestamp
 * Updates every second while a job is active
 */
function useElapsedSeconds(jobStartedAt: number | null): number {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (!jobStartedAt) {
      // Reset happens on next render via initial state
      return;
    }

    const updateElapsed = () => {
      const elapsed = Math.floor((Date.now() - jobStartedAt) / 1000);
      setElapsedSeconds(elapsed);
    };

    // Initial update via interval callback (not direct setState)
    updateElapsed();

    // Update every second
    const interval = setInterval(updateElapsed, 1000);

    return () => clearInterval(interval);
  }, [jobStartedAt]);

  // Return 0 if no job is active
  return jobStartedAt ? elapsedSeconds : 0;
}

/**
 * JobTimeoutTracker - Shows elapsed time, expected completion, and abort option
 *
 * Displays when a job is in progress with:
 * - Elapsed time counter
 * - Expected completion estimate based on model complexity
 * - Visual progress indicator
 * - Warning when exceeding expected time
 * - Manual cancel button with confirmation
 */
export function JobTimeoutTracker({ className = '' }: JobTimeoutTrackerProps) {
  const { currentJob, jobStartedAt, isCancelling } = useJobStore();
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const previousJobId = useRef<string | null>(null);

  // Track elapsed time
  const elapsedSeconds = useElapsedSeconds(jobStartedAt);

  // Calculate expected and timeout values
  const timeoutSeconds = currentJob?.timeout_seconds ?? 300;
  const expectedSeconds = useMemo(
    () => (currentJob ? getExpectedDurationSeconds(currentJob.model, timeoutSeconds) : 30),
    [currentJob, timeoutSeconds]
  );

  // Reset cancel confirmation when job changes (using ref to track)
  const currentJobId = currentJob?.job_id ?? null;
  if (currentJobId !== previousJobId.current) {
    previousJobId.current = currentJobId;
    if (showCancelConfirm) {
      setShowCancelConfirm(false);
    }
  }

  // Handle cancel button click
  const handleCancelClick = useCallback(() => {
    if (showCancelConfirm) {
      cancelCurrentJob();
      setShowCancelConfirm(false);
    } else {
      setShowCancelConfirm(true);
    }
  }, [showCancelConfirm]);

  // Handle dismiss cancel confirmation
  const handleDismissCancel = useCallback(() => {
    setShowCancelConfirm(false);
  }, []);

  // Don't render if no job is active
  if (!currentJob) {
    return null;
  }

  const status = getJobStatus(elapsedSeconds, expectedSeconds, timeoutSeconds);
  const progress = Math.min((elapsedSeconds / timeoutSeconds) * 100, 100);
  const remainingToTimeout = Math.max(timeoutSeconds - elapsedSeconds, 0);
  const statusMessage = getStatusMessage(status, expectedSeconds);

  const statusColors = {
    normal: 'border-cyan-500/30 bg-cyan-900/10',
    warning: 'border-amber-500/30 bg-amber-900/10',
    critical: 'border-red-500/30 bg-red-900/10 animate-pulse',
  };

  const textColors = {
    normal: 'text-cyan-400',
    warning: 'text-amber-400',
    critical: 'text-red-400',
  };

  return (
    <Card
      className={`${statusColors[status]} ${className}`}
      data-testid="job-timeout-tracker"
      role="timer"
      aria-label="Job progress tracker"
      aria-live="polite"
    >
      <CardContent className="p-4">
        <div className="flex items-center gap-density-md">
          {/* Progress circle with elapsed time */}
          <div className="relative flex-shrink-0">
            <CircularProgress progress={progress} status={status} size={72} />
            <div className="absolute inset-0 flex items-center justify-center">
              <span
                className={`text-sm font-bold ${textColors[status]}`}
                data-testid="job-elapsed-time"
              >
                {formatDuration(elapsedSeconds)}
              </span>
            </div>
          </div>

          {/* Job info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-density-xs mb-1">
              <span className="text-sm font-medium text-white truncate">{currentJob.model}</span>
              <span className="text-xs text-gray-500">Job #{currentJob.job_id.slice(0, 8)}</span>
            </div>

            {/* Status message */}
            <p className={`text-xs ${textColors[status]} mb-2`} data-testid="job-status-message">
              {statusMessage}
            </p>

            {/* Time details */}
            <div className="flex items-center gap-density-md text-xs text-gray-400">
              <div data-testid="job-expected-time">
                <span className="text-gray-500">Expected:</span>{' '}
                <span className="text-gray-300">~{formatDuration(expectedSeconds)}</span>
              </div>
              <div data-testid="job-timeout-remaining">
                <span className="text-gray-500">Timeout in:</span>{' '}
                <span className={remainingToTimeout < 30 ? 'text-red-400' : 'text-gray-300'}>
                  {formatDuration(remainingToTimeout)}
                </span>
              </div>
            </div>
          </div>

          {/* Cancel button */}
          <div className="flex-shrink-0">
            {showCancelConfirm ? (
              <div className="flex flex-col gap-1">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={handleCancelClick}
                  isLoading={isCancelling}
                  data-testid="job-cancel-confirm-btn"
                >
                  Confirm Cancel
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleDismissCancel}
                  disabled={isCancelling}
                  data-testid="job-cancel-dismiss-btn"
                >
                  Keep Running
                </Button>
              </div>
            ) : (
              <Button
                variant={status === 'critical' ? 'danger' : 'secondary'}
                size="sm"
                onClick={handleCancelClick}
                disabled={isCancelling}
                data-testid="job-cancel-btn"
              >
                {status === 'critical' ? 'Cancel Job' : 'Something Wrong?'}
              </Button>
            )}
          </div>
        </div>

        {/* Warning banner for critical status */}
        {status === 'critical' && (
          <div
            className="mt-3 p-2 rounded bg-red-900/30 border border-red-500/30"
            data-testid="job-critical-warning"
          >
            <div className="flex items-start gap-density-xs">
              <svg
                className="w-4 h-4 text-red-400 mt-0.5 flex-shrink-0"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
              <div>
                <p className="text-sm text-red-300 font-medium">Job may be stuck</p>
                <p className="text-xs text-red-400/80 mt-0.5">
                  This job has exceeded its expected duration. If your GPU appears frozen or the
                  process is unresponsive, canceling will free up resources.
                </p>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
