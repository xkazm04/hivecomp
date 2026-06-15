import { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusDot } from '@/components/ui/StatusDot';
import {
  useJobQueueStore,
  formatQueueDepth,
  formatWaitTime,
  getQueueDepthColor,
  formatRate,
} from '@/stores';
import { useJobDetailsStore, createBaseJobDetails } from '@/stores/job-details-store';
import { useScrollRevealList } from '@/hooks/useScrollReveal';
import { ExpandableJobCard } from './ExpandableJobCard';
import type { JobDetails } from '@/types/job-details';

function QueueDepthIndicator({ depth }: { depth: number }) {
  const percentage = Math.min((depth / 8) * 100, 100);
  const colorClass = getQueueDepthColor(depth);

  return (
    <div className="flex items-center gap-density-xs" data-testid="queue-depth-indicator">
      <div className="flex-1 h-2 bg-gray-700 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-500 ${
            depth > 3 ? 'bg-orange-500' : depth > 1.5 ? 'bg-yellow-500' : 'bg-green-500'
          }`}
          style={{ width: `${percentage}%` }}
        />
      </div>
      <span className={`text-fluid-sm font-medium ${colorClass}`}>{formatQueueDepth(depth)}</span>
    </div>
  );
}

function QueueStatItem({
  label,
  value,
  subValue,
  testId,
}: {
  label: string;
  value: string | number;
  subValue?: string;
  testId: string;
}) {
  return (
    <div className="text-center" data-testid={testId}>
      <div className="text-fluid-lg font-bold text-white font-mono">{value}</div>
      <div className="text-[10px] text-gray-500 uppercase tracking-wide">{label}</div>
      {subValue && <div className="text-[9px] text-gray-600">{subValue}</div>}
    </div>
  );
}

/** Get priority dot color */
function getPriorityDotColor(priority: string): 'purple' | 'cyan' | 'amber' | 'gray' {
  switch (priority.toLowerCase()) {
    case 'premium':
      return 'purple';
    case 'high':
      return 'cyan';
    case 'normal':
      return 'amber';
    default:
      return 'gray';
  }
}

function JobQueueItem({
  job,
  itemRef,
  style,
  onAccept,
  isAccepting,
}: {
  job: {
    jobId: string;
    modelName: string;
    creditReward: number;
    priority: string;
    queuePosition: number | null;
    estimatedWaitSeconds: number | null;
  };
  itemRef?: (el: HTMLDivElement | null) => void;
  style?: React.CSSProperties;
  onAccept?: (jobId: string) => void;
  isAccepting?: boolean;
}) {
  return (
    <div
      ref={itemRef}
      className="flex items-start gap-1.5 py-1.5 px-1.5 bg-gray-800/30 rounded"
      data-testid={`queue-job-${job.jobId}`}
      style={style}
    >
      {/* Priority dot */}
      <StatusDot variant={getPriorityDotColor(job.priority)} size="sm" className="mt-1.5" />

      {/* Main content */}
      <div className="flex-1 min-w-0">
        {/* Row 1: Model name + reward */}
        <div className="flex items-center justify-between gap-1">
          <span className="text-[11px] text-white font-medium truncate">{job.modelName}</span>
          <span className="text-[11px] font-mono text-hive-yellow flex-shrink-0">
            {formatRate(job.creditReward)}
          </span>
        </div>
        {/* Row 2: Queue position + priority type */}
        <div className="flex items-center justify-between gap-1 mt-0.5">
          <span className="text-[9px] text-gray-500">
            {job.queuePosition ? `#${job.queuePosition}` : 'Waiting'}
            {job.estimatedWaitSeconds && ` · ~${formatWaitTime(job.estimatedWaitSeconds)}`}
          </span>
          <span className="text-[8px] text-gray-600 uppercase tracking-wide">{job.priority}</span>
        </div>
      </div>

      {/* Accept button */}
      {onAccept && (
        <button
          onClick={() => onAccept(job.jobId)}
          disabled={isAccepting}
          className={`px-2 py-1 text-[10px] font-medium rounded transition-colors flex-shrink-0 ${
            isAccepting
              ? 'bg-gray-700 text-gray-400 cursor-not-allowed'
              : 'bg-cyan-600 hover:bg-cyan-500 text-white'
          }`}
          data-testid={`accept-job-${job.jobId}`}
        >
          {isAccepting ? (
            <span className="flex items-center gap-1">
              <Spinner size="xs" />
              <span>...</span>
            </span>
          ) : (
            'Accept'
          )}
        </button>
      )}
    </div>
  );
}

function ModelQueueRow({
  model,
  itemRef,
  style,
}: {
  model: {
    modelId: string;
    modelName: string;
    queueLength: number;
    avgRewardCents: number;
    avgWaitTimeSeconds: number;
    isEnabled: boolean;
    workerPosition: number | null;
  };
  itemRef?: (el: HTMLDivElement | null) => void;
  style?: React.CSSProperties;
}) {
  return (
    <div
      ref={itemRef}
      className={`flex items-center justify-between py-1.5 px-2 rounded ${
        model.isEnabled ? 'bg-gray-800/30' : 'bg-gray-900/30 opacity-50'
      }`}
      data-testid={`model-queue-${model.modelId}`}
      style={style}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <StatusDot variant={model.isEnabled ? 'green' : 'gray'} size="sm" />
        <div className="min-w-0">
          <div className="text-fluid-sm text-white truncate">{model.modelName}</div>
          <div className="text-[10px] text-gray-500">
            {model.workerPosition ? `#${model.workerPosition}` : 'Not in queue'}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 text-fluid-sm flex-shrink-0">
        <div className="text-center">
          <div className="text-white font-mono text-[11px]">{model.queueLength}</div>
          <div className="text-[9px] text-gray-600">jobs</div>
        </div>
        <div className="text-center">
          <div className="text-hive-yellow font-mono text-[11px]">
            {formatRate(model.avgRewardCents)}
          </div>
          <div className="text-[9px] text-gray-600">avg</div>
        </div>
        <div className="text-center">
          <div className="text-gray-400 font-mono text-[11px]">
            {formatWaitTime(model.avgWaitTimeSeconds)}
          </div>
          <div className="text-[9px] text-gray-600">wait</div>
        </div>
      </div>
    </div>
  );
}

type ViewMode = 'simple' | 'detailed';

interface JobQueuePanelProps {
  prominence?: CardProminence;
  /** Default view mode */
  defaultViewMode?: ViewMode;
}

export function JobQueuePanel({ prominence, defaultViewMode = 'detailed' }: JobQueuePanelProps) {
  const [viewMode, setViewMode] = useState<ViewMode>(defaultViewMode);

  const {
    queueStats,
    modelQueues,
    visibleJobs,
    queueDepthAnalysis,
    isLoading,
    isAcceptingJob,
    isRetryingJob,
    isDismissingJob,
    error,
    lastRefreshedAt,
    fetchQueueStats,
    fetchModelQueues,
    fetchVisibleJobs,
    fetchQueueDepthAnalysis,
    acceptJob,
    retryJob,
    dismissJob,
    refreshAll,
  } = useJobQueueStore();

  const handleRetry = useCallback(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleAcceptJob = useCallback(
    async (jobId: string) => {
      try {
        await acceptJob(jobId);
      } catch {
        // Error is already logged in the store
      }
    },
    [acceptJob]
  );

  const handleRetryJob = useCallback(
    async (jobId: string) => {
      try {
        await retryJob(jobId);
      } catch {
        // Error is already surfaced via the store's `error` banner
      }
    },
    [retryJob]
  );

  const handleDismissJob = useCallback(
    (jobId: string) => {
      dismissJob(jobId);
    },
    [dismissJob]
  );

  const { expandedJobIds, setExpanded, jobDetailsCache, loadingJobIds, errors } =
    useJobDetailsStore();

  // Build JobDetails for display from REAL data only.
  // Base view comes from the queued job; richer telemetry (logs, metrics,
  // tokens, error trace) is merged in from the store's cache once the real
  // `get_job_details` fetch (triggered on expand) resolves. No fabrication —
  // unfilled fields render as clean "no data" states in the card.
  const jobDetailsMap = useMemo(() => {
    const map = new Map<string, JobDetails>();
    visibleJobs.forEach((job) => {
      const base = createBaseJobDetails(job);
      const real = jobDetailsCache.get(job.jobId);
      map.set(job.jobId, real ? { ...base, ...real } : base);
    });
    return map;
  }, [visibleJobs, jobDetailsCache]);

  const handleJobToggle = useCallback(
    (jobId: string, isExpanded: boolean) => {
      setExpanded(jobId, isExpanded);
    },
    [setExpanded]
  );

  const toggleViewMode = useCallback(() => {
    setViewMode((prev) => (prev === 'simple' ? 'detailed' : 'simple'));
  }, []);

  const { registerItem: registerJobItem, getItemStyle: getJobItemStyle } = useScrollRevealList({
    threshold: 0.1,
    staggerDelay: 30,
  });

  const { registerItem: registerModelItem, getItemStyle: getModelItemStyle } = useScrollRevealList({
    threshold: 0.1,
    staggerDelay: 30,
  });

  useEffect(() => {
    // Initial fetch
    fetchQueueStats();
    fetchModelQueues();
    fetchVisibleJobs();
    fetchQueueDepthAnalysis();

    // Set up refresh interval (every 15 seconds)
    const interval = setInterval(() => {
      fetchQueueStats();
      fetchVisibleJobs();
      fetchQueueDepthAnalysis();
    }, 15000);

    // Refresh model queues less frequently (every 60 seconds)
    const modelInterval = setInterval(() => {
      fetchModelQueues();
    }, 60000);

    return () => {
      clearInterval(interval);
      clearInterval(modelInterval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sort jobs by priority and queue position
  const sortedJobs = useMemo(() => {
    const priorityOrder = { premium: 0, high: 1, normal: 2, low: 3 };
    return [...visibleJobs].sort((a, b) => {
      const priorityDiff =
        (priorityOrder[a.priority as keyof typeof priorityOrder] || 3) -
        (priorityOrder[b.priority as keyof typeof priorityOrder] || 3);
      if (priorityDiff !== 0) return priorityDiff;
      return (a.queuePosition || 999) - (b.queuePosition || 999);
    });
  }, [visibleJobs]);

  const lastUpdated = lastRefreshedAt ? new Date(lastRefreshedAt).toLocaleTimeString() : 'Never';

  // First load = a fetch is in flight and we've never successfully refreshed.
  const isInitialLoading = isLoading && lastRefreshedAt === null;

  return (
    <Card
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="job-queue-panel"
      role="region"
      aria-label="Job queue status"
      aria-roledescription="job-queue-monitor"
      aria-live="polite"
    >
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-density-xs">
            <svg
              className="w-5 h-5 text-cyan-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
              />
            </svg>
            <span>Job Queue</span>
            {isLoading && <Spinner size="sm" />}
          </div>
          <div className="flex items-center gap-density-sm">
            {/* View mode toggle */}
            <button
              onClick={toggleViewMode}
              className="flex items-center gap-1.5 px-2 py-1 text-xs text-gray-400 hover:text-gray-300 bg-gray-800/50 hover:bg-gray-700/50 rounded transition-colors"
              data-testid="view-mode-toggle-btn"
              aria-label={`Switch to ${viewMode === 'simple' ? 'detailed' : 'simple'} view`}
            >
              {viewMode === 'detailed' ? (
                <>
                  <svg
                    className="w-3.5 h-3.5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M4 6h16M4 10h16M4 14h16M4 18h16"
                    />
                  </svg>
                  <span>Simple</span>
                </>
              ) : (
                <>
                  <svg
                    className="w-3.5 h-3.5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z"
                    />
                  </svg>
                  <span>Detailed</span>
                </>
              )}
            </button>
            <span className="text-xs text-gray-500 font-normal">Updated {lastUpdated}</span>
          </div>
        </CardTitle>
      </CardHeader>

      <CardContent className="flex-1 overflow-auto scrollbar-thin space-y-3">
        {/* Error banner — distinguishes "coordinator unreachable" from "no work" */}
        {error && (
          <div
            className="flex items-start gap-2 p-2 rounded bg-red-900/20 border border-red-500/30"
            data-testid="queue-error-banner"
            role="alert"
          >
            <svg
              className="w-3.5 h-3.5 text-red-400 mt-0.5 flex-shrink-0"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01M5.07 19h13.86c1.54 0 2.5-1.67 1.73-3L13.73 4a2 2 0 00-3.46 0L3.34 16c-.77 1.33.19 3 1.73 3z"
              />
            </svg>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-red-300 font-medium">Couldn’t reach the queue</div>
              <div className="text-[10px] text-gray-400 break-words">{error}</div>
            </div>
            <button
              onClick={handleRetry}
              disabled={isLoading}
              className={`px-2 py-1 text-[10px] font-medium rounded transition-colors flex-shrink-0 ${
                isLoading
                  ? 'bg-gray-700 text-gray-400 cursor-not-allowed'
                  : 'bg-red-600 hover:bg-red-500 text-white'
              }`}
              data-testid="queue-error-retry"
            >
              {isLoading ? (
                <span className="flex items-center gap-1">
                  <Spinner size="xs" />
                  <span>...</span>
                </span>
              ) : (
                'Retry'
              )}
            </button>
          </div>
        )}

        {/* Queue Depth Overview */}
        {queueStats && (
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-[11px] text-gray-500 uppercase tracking-wide">Queue Depth</span>
              <span className="text-[10px] text-gray-600 font-mono">
                {queueStats.totalQueueLength} total
              </span>
            </div>
            <QueueDepthIndicator depth={queueStats.queueDepth} />

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-4 gap-2 pt-1">
              <QueueStatItem
                label="Queue"
                value={queueStats.relevantQueueLength}
                subValue="for you"
                testId="relevant-queue-length"
              />
              <QueueStatItem
                label="Position"
                value={queueStats.workerQueuePosition || '-'}
                testId="worker-position"
              />
              <QueueStatItem
                label="Wait"
                value={
                  queueStats.estimatedTimeToNextJob
                    ? formatWaitTime(queueStats.estimatedTimeToNextJob)
                    : '-'
                }
                subValue="est."
                testId="estimated-wait"
              />
              <QueueStatItem
                label="Jobs/hr"
                value={queueStats.jobsPerHour.toFixed(1)}
                testId="jobs-per-hour"
              />
            </div>
          </div>
        )}

        {/* AI Recommendation */}
        {queueDepthAnalysis && (
          <div
            className="p-2 rounded bg-cyan-900/20 border border-cyan-500/30"
            data-testid="queue-recommendation"
          >
            <div className="flex items-start gap-1.5">
              <svg
                className="w-3.5 h-3.5 text-cyan-400 mt-0.5 flex-shrink-0"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M13 10V3L4 14h7v7l9-11h-7z"
                />
              </svg>
              <div className="min-w-0">
                <div className="text-[11px] text-cyan-300 font-medium">
                  {queueDepthAnalysis.recommendation
                    .replace(/_/g, ' ')
                    .replace(/\b\w/g, (l) => l.toUpperCase())}
                </div>
                <div className="text-[10px] text-gray-400 line-clamp-2">
                  {queueDepthAnalysis.suggestedAction}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Upcoming Jobs */}
        <div>
          <SectionHeader
            label={`Upcoming Jobs (${sortedJobs.length})`}
            status={sortedJobs.length > 0 ? 'active' : 'idle'}
            align="left"
            compact
          />
          <div className="space-y-1">
            {sortedJobs.length > 0 ? (
              viewMode === 'detailed' ? (
                // Detailed view with expandable cards
                sortedJobs.slice(0, 4).map((job, index) => {
                  const jobDetails = jobDetailsMap.get(job.jobId);
                  if (!jobDetails) return null;
                  return (
                    <ExpandableJobCard
                      key={job.jobId}
                      job={jobDetails}
                      defaultExpanded={expandedJobIds.has(job.jobId)}
                      onToggle={(isExpanded) => handleJobToggle(job.jobId, isExpanded)}
                      onAccept={handleAcceptJob}
                      isAccepting={isAcceptingJob === job.jobId}
                      onRetry={handleRetryJob}
                      isRetrying={isRetryingJob === job.jobId}
                      onDismiss={handleDismissJob}
                      isDismissing={isDismissingJob === job.jobId}
                      isLoadingDetails={loadingJobIds.has(job.jobId)}
                      detailsError={errors.get(job.jobId) ?? null}
                      itemRef={registerJobItem(job.jobId, index)}
                      style={getJobItemStyle(job.jobId)}
                    />
                  );
                })
              ) : (
                // Simple view with compact items
                sortedJobs
                  .slice(0, 4)
                  .map((job, index) => (
                    <JobQueueItem
                      key={job.jobId}
                      job={job}
                      itemRef={registerJobItem(job.jobId, index)}
                      style={getJobItemStyle(job.jobId)}
                      onAccept={handleAcceptJob}
                      isAccepting={isAcceptingJob === job.jobId}
                    />
                  ))
              )
            ) : isInitialLoading ? (
              // First load, no data yet — show a skeleton, not "empty".
              <div
                className="space-y-1"
                data-testid="queue-jobs-loading"
                aria-label="Loading jobs"
              >
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-10 bg-gray-800/40 rounded animate-pulse"
                    aria-hidden="true"
                  />
                ))}
              </div>
            ) : error ? (
              // Fetch failed — don't claim the queue is empty.
              <div
                className="text-center text-gray-500 text-fluid-sm py-4"
                data-testid="queue-jobs-error"
              >
                Couldn’t load jobs — see the error above.
              </div>
            ) : (
              // Loaded successfully with zero jobs — genuinely empty.
              <div
                className="text-center text-gray-500 text-fluid-sm py-4"
                data-testid="queue-jobs-empty"
              >
                Queue is clear — you’ll be notified when jobs arrive
              </div>
            )}
          </div>
        </div>

        {/* Model Breakdown */}
        <div>
          <SectionHeader label="Queue by Model" align="left" compact />
          <div className="space-y-1">
            {modelQueues
              .filter((m) => m.isEnabled)
              .slice(0, 4)
              .map((model, index) => (
                <ModelQueueRow
                  key={model.modelId}
                  model={model}
                  itemRef={registerModelItem(model.modelId, index)}
                  style={getModelItemStyle(model.modelId)}
                />
              ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
