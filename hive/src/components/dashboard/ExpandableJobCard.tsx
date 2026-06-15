import { useState, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/cn';
import { Tooltip } from '@/components/ui/Tooltip';
import { StatusDot } from '@/components/ui/StatusDot';
import { Spinner } from '@/components/ui/Spinner';
import { useClipboard } from '@/hooks/useClipboard';
import { formatWaitTime, formatRate } from '@/stores';
import type {
  JobDetails,
  JobLogEntry,
  JobOutput,
  JobGpuMetrics,
  JobInferenceParams,
  JobErrorTrace,
  JobCardState,
} from '@/types/job-details';
import type { QueuedJobStatus } from '@/types/job-queue';

// ============================================================================
// Types & Constants
// ============================================================================

type TabType = 'logs' | 'params' | 'metrics' | 'output';

const TAB_LABELS: Record<TabType, string> = {
  logs: 'Logs',
  params: 'Parameters',
  metrics: 'GPU Metrics',
  output: 'Output',
};

const LOG_LEVEL_STYLES: Record<JobLogEntry['level'], string> = {
  debug: 'text-gray-500',
  info: 'text-cyan-400',
  warn: 'text-yellow-400',
  error: 'text-red-400',
};

/** Map job status to StatusDot variant */
function getStatusDotVariant(
  status: QueuedJobStatus
): 'gray' | 'cyan' | 'green' | 'red' | 'amber' | 'purple' {
  switch (status) {
    case 'processing':
      return 'cyan';
    case 'completed':
      return 'green';
    case 'failed':
      return 'red';
    case 'cancelled':
      return 'amber';
    case 'assigned':
      return 'purple';
    default:
      return 'gray';
  }
}

// ============================================================================
// Sub-components
// ============================================================================

interface CopyButtonProps {
  text: string;
  label: string;
  className?: string;
}

function CopyButton({ text, label, className }: CopyButtonProps) {
  const { copied, copyToClipboard } = useClipboard(2000);

  return (
    <Tooltip content={copied ? 'Copied!' : `Copy ${label}`} placement="top">
      <button
        onClick={(e) => {
          e.stopPropagation();
          copyToClipboard(text);
        }}
        className={cn(
          'p-1 rounded transition-colors',
          'hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500',
          copied && 'text-green-400',
          className
        )}
        data-testid={`copy-${label.toLowerCase().replace(/\s+/g, '-')}-btn`}
        aria-label={`Copy ${label}`}
      >
        {copied ? (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        ) : (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
            />
          </svg>
        )}
      </button>
    </Tooltip>
  );
}

interface ChevronIconProps {
  isExpanded: boolean;
  className?: string;
}

function ChevronIcon({ isExpanded, className }: ChevronIconProps) {
  return (
    <motion.svg
      animate={{ rotate: isExpanded ? 180 : 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className={cn('w-4 h-4 text-gray-400', className)}
      viewBox="0 0 12 12"
      fill="none"
    >
      <path
        d="M2.5 4.5L6 8L9.5 4.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </motion.svg>
  );
}

interface TabButtonProps {
  tab: TabType;
  activeTab: TabType;
  onClick: (tab: TabType) => void;
  hasContent?: boolean;
  hasError?: boolean;
}

function TabButton({
  tab,
  activeTab,
  onClick,
  hasContent = true,
  hasError = false,
}: TabButtonProps) {
  const isActive = tab === activeTab;

  return (
    <button
      onClick={() => onClick(tab)}
      className={cn(
        'px-3 py-1.5 text-fluid-xs font-medium rounded-t transition-colors relative',
        isActive
          ? 'bg-gray-800/80 text-white border-b-2 border-cyan-500'
          : 'text-gray-400 hover:text-gray-300 hover:bg-gray-800/40',
        !hasContent && 'opacity-50'
      )}
      data-testid={`tab-${tab}-btn`}
      aria-selected={isActive}
      role="tab"
    >
      {TAB_LABELS[tab]}
      {hasError && <span className="absolute -top-1 -right-1 w-2 h-2 bg-red-500 rounded-full" />}
    </button>
  );
}

interface LogsPanelProps {
  logs: JobLogEntry[];
  autoScroll: boolean;
  onToggleAutoScroll: () => void;
}

function LogsPanel({ logs, autoScroll, onToggleAutoScroll }: LogsPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { copyToClipboard, copied } = useClipboard();

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const formatLogTimestamp = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  };

  const allLogsText = logs
    .map(
      (log) => `[${formatLogTimestamp(log.timestamp)}] [${log.level.toUpperCase()}] ${log.message}`
    )
    .join('\n');

  if (logs.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-gray-500 text-fluid-sm">
        No logs available
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="absolute top-2 right-2 flex items-center gap-density-xs z-10">
        <Tooltip content={autoScroll ? 'Disable auto-scroll' : 'Enable auto-scroll'}>
          <button
            onClick={onToggleAutoScroll}
            className={cn(
              'p-1 rounded transition-colors',
              autoScroll ? 'bg-cyan-500/20 text-cyan-400' : 'text-gray-500 hover:text-gray-300'
            )}
            data-testid="logs-auto-scroll-btn"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 14l-7 7m0 0l-7-7m7 7V3"
              />
            </svg>
          </button>
        </Tooltip>
        <CopyButton text={allLogsText} label="logs" />
      </div>

      <div
        ref={scrollRef}
        className="font-mono text-fluid-xs overflow-auto max-h-48 p-3 bg-gray-900/50 rounded-lg custom-scrollbar"
        data-testid="logs-container"
      >
        {logs.map((log, index) => (
          <div
            key={index}
            className="flex gap-density-xs py-0.5 hover:bg-white/5"
            data-testid={`log-entry-${index}`}
          >
            <span className="text-gray-500 tabular-nums shrink-0">
              {formatLogTimestamp(log.timestamp)}
            </span>
            <span className={cn('uppercase w-12 shrink-0', LOG_LEVEL_STYLES[log.level])}>
              [{log.level}]
            </span>
            {log.source && <span className="text-purple-400 shrink-0">[{log.source}]</span>}
            <span className="text-gray-300 break-all">{log.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ParamsPanelProps {
  params?: JobInferenceParams;
}

function ParamsPanel({ params }: ParamsPanelProps) {
  const { copyToClipboard, copied } = useClipboard();

  if (!params) {
    return (
      <div className="flex items-center justify-center h-32 text-gray-500 text-fluid-sm">
        No parameters available
      </div>
    );
  }

  const paramsJson = JSON.stringify(params, null, 2);

  return (
    <div className="relative">
      <div className="absolute top-2 right-2 z-10">
        <CopyButton text={paramsJson} label="parameters" />
      </div>

      <div className="p-3 bg-gray-900/50 rounded-lg max-h-48 overflow-auto custom-scrollbar">
        <table className="w-full text-fluid-xs">
          <tbody>
            {Object.entries(params).map(([key, value]) => (
              <tr key={key} className="border-b border-gray-800/50 last:border-0">
                <td className="py-1.5 pr-4 text-gray-400 font-medium whitespace-nowrap align-top">
                  {key}
                </td>
                <td className="py-1.5 text-gray-300 font-mono break-all">
                  {typeof value === 'object' ? (
                    <pre className="text-[10px] bg-gray-800/50 p-1 rounded">
                      {JSON.stringify(value, null, 2)}
                    </pre>
                  ) : (
                    String(value)
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface MetricsPanelProps {
  metrics?: JobGpuMetrics;
  tokensProcessed?: number;
  tokensPerSecond?: number;
  inputTokens?: number;
  outputTokens?: number;
  durationMs?: number;
}

function MetricsPanel({
  metrics,
  tokensProcessed,
  tokensPerSecond,
  inputTokens,
  outputTokens,
  durationMs,
}: MetricsPanelProps) {
  if (!metrics && !tokensProcessed) {
    return (
      <div className="flex items-center justify-center h-32 text-gray-500 text-fluid-sm">
        No metrics available
      </div>
    );
  }

  const MetricItem = ({
    label,
    value,
    peak,
    unit,
    color = 'cyan',
  }: {
    label: string;
    value: number | string;
    peak?: number;
    unit?: string;
    color?: 'cyan' | 'fuchsia' | 'green' | 'yellow';
  }) => {
    const colorClasses = {
      cyan: 'text-cyan-400',
      fuchsia: 'text-fuchsia-400',
      green: 'text-green-400',
      yellow: 'text-yellow-400',
    };

    return (
      <div className="p-2 bg-gray-800/50 rounded">
        <div className="text-[10px] text-gray-500 uppercase tracking-wide mb-1">{label}</div>
        <div className={cn('text-fluid-lg font-semibold tabular-nums', colorClasses[color])}>
          {value}
          {unit && <span className="text-fluid-xs text-gray-500 ml-0.5">{unit}</span>}
        </div>
        {peak !== undefined && (
          <div className="text-[10px] text-gray-500">
            Peak: {peak}
            {unit}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="p-3 bg-gray-900/50 rounded-lg">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-density-xs">
        {metrics && (
          <>
            <MetricItem
              label="GPU Utilization"
              value={metrics.avgUtilization.toFixed(1)}
              peak={metrics.peakUtilization}
              unit="%"
              color="cyan"
            />
            <MetricItem
              label="VRAM Usage"
              value={Math.round(metrics.avgVramMb)}
              peak={Math.round(metrics.peakVramMb)}
              unit="MB"
              color="fuchsia"
            />
            <MetricItem
              label="Temperature"
              value={Math.round(metrics.avgTempCelsius)}
              peak={Math.round(metrics.peakTempCelsius)}
              unit="°C"
              color={metrics.avgTempCelsius > 80 ? 'yellow' : 'green'}
            />
            <MetricItem
              label="Power Draw"
              value={Math.round(metrics.avgPowerWatts)}
              peak={Math.round(metrics.peakPowerWatts)}
              unit="W"
              color="cyan"
            />
          </>
        )}
        {tokensPerSecond !== undefined && (
          <MetricItem label="Speed" value={tokensPerSecond.toFixed(1)} unit="tok/s" color="green" />
        )}
        {tokensProcessed !== undefined && (
          <MetricItem label="Tokens" value={tokensProcessed} color="cyan" />
        )}
        {inputTokens !== undefined && (
          <MetricItem label="Input Tokens" value={inputTokens} color="fuchsia" />
        )}
        {outputTokens !== undefined && (
          <MetricItem label="Output Tokens" value={outputTokens} color="green" />
        )}
        {durationMs !== undefined && (
          <MetricItem
            label="Duration"
            value={(durationMs / 1000).toFixed(2)}
            unit="s"
            color="cyan"
          />
        )}
      </div>
    </div>
  );
}

interface OutputTerminalProps {
  output: JobOutput[];
  autoScroll: boolean;
  onToggleAutoScroll: () => void;
}

function OutputTerminal({ output, autoScroll, onToggleAutoScroll }: OutputTerminalProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { copyToClipboard } = useClipboard();

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [output, autoScroll]);

  const allOutputText = output.map((o) => o.content).join('');

  if (output.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-gray-500 text-fluid-sm font-mono">
        $ _<span className="animate-pulse">▋</span>
      </div>
    );
  }

  return (
    <div className="relative">
      {/* Terminal header */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-gray-800 rounded-t-lg border-b border-gray-700">
        <div className="flex items-center gap-density-xs">
          <div className="flex gap-1.5">
            <span className="w-3 h-3 rounded-full bg-red-500/70" />
            <span className="w-3 h-3 rounded-full bg-yellow-500/70" />
            <span className="w-3 h-3 rounded-full bg-green-500/70" />
          </div>
          <span className="text-fluid-xs text-gray-400 font-mono">stdout / stderr</span>
        </div>
        <div className="flex items-center gap-density-xs">
          <Tooltip content={autoScroll ? 'Disable auto-scroll' : 'Enable auto-scroll'}>
            <button
              onClick={onToggleAutoScroll}
              className={cn(
                'p-1 rounded transition-colors',
                autoScroll ? 'bg-cyan-500/20 text-cyan-400' : 'text-gray-500 hover:text-gray-300'
              )}
              data-testid="output-auto-scroll-btn"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 14l-7 7m0 0l-7-7m7 7V3"
                />
              </svg>
            </button>
          </Tooltip>
          <CopyButton text={allOutputText} label="output" />
        </div>
      </div>

      {/* Terminal content */}
      <div
        ref={scrollRef}
        className="font-mono text-fluid-xs p-3 bg-gray-900 rounded-b-lg overflow-auto max-h-48 custom-scrollbar"
        data-testid="output-terminal"
      >
        {output.map((entry, index) => (
          <span
            key={index}
            className={cn(
              'whitespace-pre-wrap',
              entry.type === 'stderr' ? 'text-red-400' : 'text-green-300'
            )}
          >
            {entry.content}
          </span>
        ))}
        <span className="animate-pulse text-green-400">▋</span>
      </div>
    </div>
  );
}

interface ErrorTracePanelProps {
  errorTrace: JobErrorTrace;
  /** Number of attempts already made (shown next to the retry action) */
  retryCount?: number;
  /** Invoked when the worker retries a recoverable failed job */
  onRetry?: () => void;
  /** A retry request is currently in flight */
  isRetrying?: boolean;
}

function ErrorTracePanel({ errorTrace, retryCount = 0, onRetry, isRetrying }: ErrorTracePanelProps) {
  const { copyToClipboard } = useClipboard();
  const fullError = `${errorTrace.errorType}: ${errorTrace.message}\n\n${errorTrace.stackTrace || ''}`;
  const canRetry = errorTrace.recoverable && !!onRetry;

  return (
    <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg space-y-density-sm">
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-density-xs">
            <svg
              className="w-4 h-4 text-red-400"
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
            <span className="text-red-400 font-medium text-fluid-sm">{errorTrace.errorType}</span>
            {!errorTrace.recoverable && (
              <span className="px-1.5 py-0.5 bg-red-500/20 text-red-300 text-[10px] rounded">
                Non-recoverable
              </span>
            )}
          </div>
          <p className="text-gray-300 text-fluid-sm mt-1">{errorTrace.message}</p>
        </div>
        <CopyButton text={fullError} label="error" className="text-red-400" />
      </div>

      {errorTrace.stackTrace && (
        <div className="mt-2">
          <div className="text-[10px] text-gray-500 uppercase tracking-wide mb-1">Stack Trace</div>
          <pre className="font-mono text-[10px] text-gray-400 bg-gray-900/50 p-2 rounded overflow-x-auto max-h-24 custom-scrollbar">
            {errorTrace.stackTrace}
          </pre>
        </div>
      )}

      {errorTrace.suggestedResolution && (
        <div className="pt-2 border-t border-red-500/20">
          <div className="flex items-center gap-density-xs text-cyan-400 text-fluid-xs">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M13 10V3L4 14h7v7l9-11h-7z"
              />
            </svg>
            <span className="font-medium">Suggested Resolution:</span>
          </div>
          <p className="text-gray-300 text-fluid-xs mt-1">{errorTrace.suggestedResolution}</p>
        </div>
      )}

      {/* Retry action — only for recoverable failures */}
      {canRetry && (
        <div className="flex items-center gap-density-sm pt-2 border-t border-red-500/20">
          <button
            onClick={onRetry}
            disabled={isRetrying}
            className={cn(
              'px-2.5 py-1 text-fluid-xs font-medium rounded transition-colors flex items-center gap-1',
              isRetrying
                ? 'bg-gray-700 text-gray-400 cursor-not-allowed'
                : 'bg-cyan-600 hover:bg-cyan-500 text-white'
            )}
            data-testid="retry-job-btn"
          >
            {isRetrying ? (
              <>
                <Spinner size="xs" />
                <span>Retrying…</span>
              </>
            ) : (
              <>
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                <span>Retry job</span>
              </>
            )}
          </button>
          {retryCount > 0 && (
            <span className="text-fluid-xs text-yellow-500" data-testid="retry-attempt-count">
              Attempt {retryCount + 1}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

interface ExpandableJobCardProps {
  job: JobDetails;
  defaultExpanded?: boolean;
  onToggle?: (isExpanded: boolean) => void;
  onAccept?: (jobId: string) => void;
  isAccepting?: boolean;
  /** Retry a recoverable failed job (re-queues it) */
  onRetry?: (jobId: string) => void;
  /** A retry request is in flight for this job */
  isRetrying?: boolean;
  /** Dismiss a terminal-state job from the queue list */
  onDismiss?: (jobId: string) => void;
  /** A dismiss is in flight for this job */
  isDismissing?: boolean;
  /** Real job-detail telemetry is being fetched from the backend */
  isLoadingDetails?: boolean;
  /** Error message if the job-detail fetch failed (null when none) */
  detailsError?: string | null;
  className?: string;
  itemRef?: (el: HTMLDivElement | null) => void;
  style?: React.CSSProperties;
}

export function ExpandableJobCard({
  job,
  defaultExpanded = false,
  onToggle,
  onAccept,
  isAccepting,
  onRetry,
  isRetrying,
  onDismiss,
  isDismissing,
  isLoadingDetails = false,
  detailsError = null,
  className,
  itemRef,
  style,
}: ExpandableJobCardProps) {
  const [state, setState] = useState<JobCardState>({
    isExpanded: defaultExpanded,
    activeTab: job.errorTrace ? 'logs' : 'params',
    autoScrollLogs: true,
    autoScrollOutput: true,
  });

  const toggleExpand = useCallback(() => {
    setState((prev) => {
      const newExpanded = !prev.isExpanded;
      onToggle?.(newExpanded);
      return { ...prev, isExpanded: newExpanded };
    });
  }, [onToggle]);

  const setActiveTab = useCallback((tab: TabType) => {
    setState((prev) => ({ ...prev, activeTab: tab }));
  }, []);

  const toggleAutoScrollLogs = useCallback(() => {
    setState((prev) => ({ ...prev, autoScrollLogs: !prev.autoScrollLogs }));
  }, []);

  const toggleAutoScrollOutput = useCallback(() => {
    setState((prev) => ({ ...prev, autoScrollOutput: !prev.autoScrollOutput }));
  }, []);

  const handleAccept = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation(); // Don't expand the card when clicking accept
      onAccept?.(job.jobId);
    },
    [onAccept, job.jobId]
  );

  const handleRetry = useCallback(() => {
    onRetry?.(job.jobId);
  }, [onRetry, job.jobId]);

  const handleDismiss = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation(); // Don't expand the card when dismissing
      onDismiss?.(job.jobId);
    },
    [onDismiss, job.jobId]
  );

  const hasFailed = job.status === 'failed';
  const isProcessing = job.status === 'processing';
  const canAccept = job.status === 'waiting' && onAccept;
  // Terminal jobs can be cleared from the list (keeps the queue tidy).
  const isTerminal =
    job.status === 'failed' || job.status === 'completed' || job.status === 'cancelled';
  const canDismiss = isTerminal && !!onDismiss;

  // Whether any real telemetry has been populated for this job. When false,
  // the tab panels would all show their empty states — so for terminal jobs
  // (where telemetry is expected but absent) we show a single clean
  // "no details available" message instead of four empty tabs.
  const hasTelemetry =
    job.logs.length > 0 ||
    job.output.length > 0 ||
    !!job.inferenceParams ||
    !!job.gpuMetrics ||
    !!job.errorTrace ||
    job.tokensProcessed !== undefined;

  return (
    <div
      ref={itemRef}
      className={cn(
        'rounded-lg border transition-all duration-200',
        'bg-gray-800/50 border-hive-border',
        state.isExpanded && 'border-cyan-500/30 shadow-lg shadow-cyan-500/5',
        hasFailed && 'border-red-500/30',
        isProcessing && 'border-cyan-500/20 activity-glow-working',
        className
      )}
      style={style}
      data-testid={`expandable-job-${job.jobId}`}
    >
      {/* Header - Always visible */}
      <button
        onClick={toggleExpand}
        className="w-full flex items-start gap-1.5 py-1.5 px-2 cursor-pointer group"
        data-testid="job-card-header-btn"
        aria-expanded={state.isExpanded}
        aria-controls={`job-details-${job.jobId}`}
      >
        {/* Status dot */}
        <StatusDot variant={getStatusDotVariant(job.status)} size="sm" className="mt-1.5" />

        {/* Main content */}
        <div className="flex-1 min-w-0 text-left">
          {/* Row 1: Model name + reward */}
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] text-white font-medium truncate">{job.modelName}</span>
            <span className="text-[11px] font-mono text-hive-yellow flex-shrink-0">
              {formatRate(job.creditReward)}
            </span>
          </div>
          {/* Row 2: Queue info + priority type */}
          <div className="flex items-center justify-between gap-1 mt-0.5">
            <span className="text-[9px] text-gray-500">
              {job.status !== 'waiting' && job.status !== 'assigned' ? (
                <>
                  {job.status.charAt(0).toUpperCase() + job.status.slice(1)}
                  {job.durationMs && ` · ${(job.durationMs / 1000).toFixed(1)}s`}
                </>
              ) : (
                <>
                  {job.queuePosition ? `#${job.queuePosition}` : 'Waiting'}
                  {job.estimatedWaitSeconds && ` · ~${formatWaitTime(job.estimatedWaitSeconds)}`}
                </>
              )}
            </span>
            <span className="text-[8px] text-gray-600 uppercase tracking-wide">
              {job.priority}
            </span>
          </div>
        </div>

        {/* Accept button (for waiting jobs) */}
        {canAccept && (
          <button
            onClick={handleAccept}
            disabled={isAccepting}
            className={cn(
              'px-2 py-1 text-[10px] font-medium rounded transition-colors flex-shrink-0',
              isAccepting
                ? 'bg-gray-700 text-gray-400 cursor-not-allowed'
                : 'bg-cyan-600 hover:bg-cyan-500 text-white'
            )}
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

        {/* Dismiss button (for terminal jobs — clears the row) */}
        {canDismiss && (
          <Tooltip content="Dismiss job" placement="top">
            <button
              onClick={handleDismiss}
              disabled={isDismissing}
              className={cn(
                'p-1 rounded transition-colors flex-shrink-0',
                isDismissing
                  ? 'text-gray-600 cursor-not-allowed'
                  : 'text-gray-500 hover:text-gray-300 hover:bg-white/10'
              )}
              data-testid={`dismiss-job-${job.jobId}`}
              aria-label="Dismiss job"
            >
              {isDismissing ? (
                <Spinner size="xs" />
              ) : (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              )}
            </button>
          </Tooltip>
        )}

        {/* Expand chevron */}
        <ChevronIcon
          isExpanded={state.isExpanded}
          className="mt-1 group-hover:text-gray-300 transition-colors"
        />
      </button>

      {/* Expanded content */}
      <AnimatePresence>
        {state.isExpanded && (
          <motion.div
            id={`job-details-${job.jobId}`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="overflow-hidden"
          >
            <div className="px-3 pb-3 space-y-density-sm">
              {/* Detail fetch error (real backend call failed) */}
              {detailsError && !job.errorTrace && (
                <div
                  className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg flex items-start gap-density-xs"
                  data-testid="job-details-error"
                  role="alert"
                >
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
                  <div className="min-w-0">
                    <div className="text-red-400 font-medium text-fluid-sm">
                      Couldn’t load job details
                    </div>
                    <p className="text-gray-400 text-fluid-xs mt-0.5 break-words">{detailsError}</p>
                  </div>
                </div>
              )}

              {/* Error trace (if failed) */}
              {job.errorTrace && (
                <ErrorTracePanel
                  errorTrace={job.errorTrace}
                  retryCount={job.retryCount}
                  onRetry={hasFailed && onRetry ? handleRetry : undefined}
                  isRetrying={isRetrying}
                />
              )}

              {/* Metadata row */}
              <div className="flex flex-wrap gap-density-md text-fluid-xs text-gray-400 py-2 border-t border-gray-700/50">
                <div className="flex items-center gap-1">
                  <span className="text-gray-500">Job ID:</span>
                  <span className="font-mono">{job.jobId}</span>
                  <CopyButton text={job.jobId} label="Job ID" />
                </div>
                {job.requestId && (
                  <div className="flex items-center gap-1">
                    <span className="text-gray-500">Request:</span>
                    <span className="font-mono">{job.requestId.slice(0, 12)}...</span>
                    <CopyButton text={job.requestId} label="Request ID" />
                  </div>
                )}
                {job.workerNodeId && (
                  <div>
                    <span className="text-gray-500">Worker:</span>{' '}
                    <span className="font-mono">{job.workerNodeId.slice(0, 8)}</span>
                  </div>
                )}
                {job.retryCount > 0 && (
                  <div>
                    <span className="text-yellow-500">Retries:</span> {job.retryCount}
                  </div>
                )}
              </div>

              {isLoadingDetails && !hasTelemetry ? (
                // Real telemetry is being fetched — show a skeleton, not fake data
                <div
                  className="flex items-center justify-center gap-density-xs h-32 text-gray-500 text-fluid-sm"
                  data-testid="job-details-loading"
                >
                  <Spinner size="sm" />
                  <span>Loading job details…</span>
                </div>
              ) : !hasTelemetry && !detailsError ? (
                // Fetch resolved but the backend has no telemetry for this job yet.
                // Show a clean empty state instead of fabricated logs/metrics.
                <div
                  className="flex items-center justify-center h-32 text-gray-500 text-fluid-sm text-center px-4"
                  data-testid="job-details-empty"
                >
                  No execution details available for this job yet.
                </div>
              ) : (
                <>
                  {/* Tabs */}
                  <div className="flex gap-1 border-b border-gray-700" role="tablist">
                    <TabButton
                      tab="logs"
                      activeTab={state.activeTab}
                      onClick={setActiveTab}
                      hasContent={job.logs.length > 0}
                      hasError={job.logs.some((l) => l.level === 'error')}
                    />
                    <TabButton
                      tab="params"
                      activeTab={state.activeTab}
                      onClick={setActiveTab}
                      hasContent={!!job.inferenceParams}
                    />
                    <TabButton
                      tab="metrics"
                      activeTab={state.activeTab}
                      onClick={setActiveTab}
                      hasContent={!!job.gpuMetrics || !!job.tokensProcessed}
                    />
                    <TabButton
                      tab="output"
                      activeTab={state.activeTab}
                      onClick={setActiveTab}
                      hasContent={job.output.length > 0}
                    />
                  </div>

                  {/* Tab content */}
                  <div role="tabpanel" data-testid={`tab-content-${state.activeTab}`}>
                    {state.activeTab === 'logs' && (
                      <LogsPanel
                        logs={job.logs}
                        autoScroll={state.autoScrollLogs}
                        onToggleAutoScroll={toggleAutoScrollLogs}
                      />
                    )}
                    {state.activeTab === 'params' && <ParamsPanel params={job.inferenceParams} />}
                    {state.activeTab === 'metrics' && (
                      <MetricsPanel
                        metrics={job.gpuMetrics}
                        tokensProcessed={job.tokensProcessed}
                        tokensPerSecond={job.tokensPerSecond}
                        inputTokens={job.inputTokens}
                        outputTokens={job.outputTokens}
                        durationMs={job.durationMs}
                      />
                    )}
                    {state.activeTab === 'output' && (
                      <OutputTerminal
                        output={job.output}
                        autoScroll={state.autoScrollOutput}
                        onToggleAutoScroll={toggleAutoScrollOutput}
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default ExpandableJobCard;
