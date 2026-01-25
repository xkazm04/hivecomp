import { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/cn';
import { Tooltip } from '@/components/ui/Tooltip';
import {
  useConnectionHistoryStore,
  selectTimelineSegments,
  selectSummary,
  type TimelineSegment,
  type ConnectionSummary,
} from '@/stores/connection-history-store';
import { getQualityColor, getQualityBgColor, getQualityLabel } from '@/stores';
import type { ConnectionQuality, WebSocketConnectionQuality } from '@/types/network-health';

interface ConnectionStatusTimelineProps {
  /** Custom class name */
  className?: string;
  /** Show expanded details by default */
  defaultExpanded?: boolean;
  /** Callback when segment is clicked */
  onSegmentClick?: (segment: TimelineSegment) => void;
}

/**
 * Gets the background color for a segment based on quality
 */
function getSegmentColor(quality: ConnectionQuality | WebSocketConnectionQuality): string {
  switch (quality) {
    case 'excellent':
      return 'bg-emerald-500';
    case 'good':
      return 'bg-green-500';
    case 'fair':
    case 'degraded':
      return 'bg-yellow-500';
    case 'poor':
      return 'bg-orange-500';
    case 'offline':
      return 'bg-red-500';
    default:
      return 'bg-gray-500';
  }
}

/**
 * Gets the hover color for a segment
 */
function getSegmentHoverColor(quality: ConnectionQuality | WebSocketConnectionQuality): string {
  switch (quality) {
    case 'excellent':
      return 'hover:bg-emerald-400';
    case 'good':
      return 'hover:bg-green-400';
    case 'fair':
    case 'degraded':
      return 'hover:bg-yellow-400';
    case 'poor':
      return 'hover:bg-orange-400';
    case 'offline':
      return 'hover:bg-red-400';
    default:
      return 'hover:bg-gray-400';
  }
}

/**
 * Formats a timestamp to a readable time string
 */
function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Formats duration in a human-readable way
 */
function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) {
    const remainingMinutes = minutes % 60;
    return `${hours}h ${remainingMinutes}m`;
  }
  return `${minutes}m`;
}

/**
 * Formats earnings impact
 */
function formatEarningsImpact(cents: number): string {
  const dollars = Math.abs(cents) / 100;
  const sign = cents < 0 ? '-' : '';
  return `${sign}$${dollars.toFixed(2)}`;
}

/**
 * Gets time axis labels for the 24-hour timeline
 */
function getTimeAxisLabels(): { label: string; position: number }[] {
  const now = Date.now();
  const labels: { label: string; position: number }[] = [];

  // Every 4 hours
  for (let i = 0; i <= 24; i += 4) {
    const time = now - (24 - i) * 60 * 60 * 1000;
    labels.push({
      label: formatTime(time),
      position: (i / 24) * 100,
    });
  }

  return labels;
}

/**
 * Segment tooltip content
 */
function SegmentTooltip({ segment }: { segment: TimelineSegment }) {
  const duration = segment.endTime - segment.startTime;
  const qualityLabel = getQualityLabel(segment.quality as ConnectionQuality);

  return (
    <div className="text-fluid-xs space-y-1.5 min-w-[180px]">
      <div className="font-medium border-b border-gray-600 pb-1.5">
        {formatTime(segment.startTime)} - {formatTime(segment.endTime)}
      </div>

      <div className="flex justify-between">
        <span className="text-gray-400">Quality:</span>
        <span className={getQualityColor(segment.quality as ConnectionQuality)}>
          {qualityLabel}
        </span>
      </div>

      <div className="flex justify-between">
        <span className="text-gray-400">Duration:</span>
        <span>{formatDuration(duration)}</span>
      </div>

      {segment.avgLatencyMs > 0 && (
        <div className="flex justify-between">
          <span className="text-gray-400">Avg Latency:</span>
          <span>{Math.round(segment.avgLatencyMs)}ms</span>
        </div>
      )}

      {segment.missedOpportunities > 0 && (
        <div className="flex justify-between text-red-400">
          <span>Missed Jobs:</span>
          <span>{segment.missedOpportunities}</span>
        </div>
      )}

      {segment.totalEarningsImpactCents !== 0 && (
        <div className="flex justify-between text-red-400">
          <span>Earnings Impact:</span>
          <span>{formatEarningsImpact(segment.totalEarningsImpactCents)}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Summary panel showing aggregated statistics
 */
function SummaryPanel({ summary }: { summary: ConnectionSummary }) {
  const uptimeClass =
    summary.uptimePercent >= 99
      ? 'text-green-400'
      : summary.uptimePercent >= 95
        ? 'text-yellow-400'
        : 'text-red-400';

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      className="mt-3 pt-3 border-t border-hive-border/50"
    >
      <div className="grid grid-cols-2 gap-3 text-fluid-xs">
        <div>
          <div className="text-gray-400 mb-0.5">Uptime (24h)</div>
          <div className={cn('font-medium', uptimeClass)}>{summary.uptimePercent.toFixed(1)}%</div>
        </div>

        <div>
          <div className="text-gray-400 mb-0.5">Avg Latency</div>
          <div className="font-medium">{Math.round(summary.avgLatencyMs)}ms</div>
        </div>

        <div>
          <div className="text-gray-400 mb-0.5">Peak Latency</div>
          <div className="font-medium">{Math.round(summary.peakLatencyMs)}ms</div>
        </div>

        <div>
          <div className="text-gray-400 mb-0.5">Stability Score</div>
          <div className="font-medium">{Math.round(summary.avgStabilityScore)}/100</div>
        </div>

        {summary.totalMissedOpportunities > 0 && (
          <div className="col-span-2 p-2 rounded-lg bg-red-500/10 border border-red-500/30">
            <div className="flex justify-between items-center">
              <div>
                <div className="text-red-400 font-medium">
                  {summary.totalMissedOpportunities} Missed Opportunities
                </div>
                <div className="text-gray-400 text-[10px]">Due to poor connection quality</div>
              </div>
              {summary.totalEarningsImpactCents !== 0 && (
                <div className="text-red-400 font-medium text-fluid-sm">
                  {formatEarningsImpact(summary.totalEarningsImpactCents)}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Quality breakdown legend */}
      <div className="mt-3 flex flex-wrap gap-2">
        {Object.entries(summary.timeByQuality).map(([quality, timeMs]) => {
          const percentage = (timeMs / summary.totalTimeMs) * 100;
          if (percentage < 1) return null;

          return (
            <div key={quality} className="flex items-center gap-1.5 text-[10px]">
              <div
                className={cn(
                  'w-2.5 h-2.5 rounded-sm',
                  getSegmentColor(quality as ConnectionQuality)
                )}
              />
              <span className="text-gray-400">
                {getQualityLabel(quality as ConnectionQuality)}: {percentage.toFixed(0)}%
              </span>
            </div>
          );
        })}
      </div>
    </motion.div>
  );
}

/**
 * Discord-style connection status timeline showing quality over last 24 hours
 */
export function ConnectionStatusTimeline({
  className,
  defaultExpanded = false,
  onSegmentClick,
}: ConnectionStatusTimelineProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [hoveredSegment, setHoveredSegment] = useState<TimelineSegment | null>(null);

  const timelineSegments = useConnectionHistoryStore(selectTimelineSegments);
  const summary = useConnectionHistoryStore(selectSummary);
  const computeTimelineSegments = useConnectionHistoryStore((s) => s.computeTimelineSegments);
  const computeSummary = useConnectionHistoryStore((s) => s.computeSummary);
  const startRecording = useConnectionHistoryStore((s) => s.startRecording);
  const isRecording = useConnectionHistoryStore((s) => s.isRecording);

  // Start recording on mount
  useEffect(() => {
    if (!isRecording) {
      startRecording();
    }
    // Compute initial segments
    computeTimelineSegments();
    computeSummary();

    // Refresh every minute
    const interval = setInterval(() => {
      computeTimelineSegments();
      computeSummary();
    }, 60000);

    return () => clearInterval(interval);
  }, [isRecording, startRecording, computeTimelineSegments, computeSummary]);

  const timeAxisLabels = useMemo(() => getTimeAxisLabels(), []);

  const handleSegmentClick = useCallback(
    (segment: TimelineSegment) => {
      onSegmentClick?.(segment);
      setIsExpanded(true);
    },
    [onSegmentClick]
  );

  const toggleExpanded = useCallback(() => {
    setIsExpanded((prev) => !prev);
  }, []);

  // Calculate if we have any issues worth highlighting
  const hasIssues = summary && (summary.totalMissedOpportunities > 0 || summary.uptimePercent < 95);

  return (
    <div className={cn('rounded-lg p-3', className)} data-testid="connection-status-timeline">
      {/* Header */}
      <button
        onClick={toggleExpanded}
        className="w-full flex items-center justify-between mb-2 group cursor-pointer"
        data-testid="connection-timeline-header-btn"
        aria-expanded={isExpanded}
        aria-controls="timeline-details"
      >
        <div className="flex items-center gap-2">
          <span className="text-fluid-sm font-medium text-gray-300">Connection History (24h)</span>
          {hasIssues && (
            <span className="px-1.5 py-0.5 text-[10px] font-medium bg-red-500/20 text-red-400 rounded">
              Issues Detected
            </span>
          )}
        </div>
        <motion.div
          animate={{ rotate: isExpanded ? 180 : 0 }}
          transition={{ duration: 0.2 }}
          className="text-gray-500 group-hover:text-gray-300"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
            <path
              d="M2.5 4.5L6 8L9.5 4.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </svg>
        </motion.div>
      </button>

      {/* Timeline bar */}
      <div className="relative">
        {/* Segments */}
        <div
          className="flex h-6 rounded-md overflow-hidden bg-gray-800/50"
          data-testid="connection-timeline-bar"
          role="group"
          aria-label="Connection quality timeline"
        >
          {timelineSegments.length > 0 ? (
            timelineSegments.map((segment, index) => {
              const width = ((segment.endTime - segment.startTime) / (24 * 60 * 60 * 1000)) * 100;
              const hasMissed = segment.missedOpportunities > 0;

              return (
                <Tooltip key={index} content={<SegmentTooltip segment={segment} />} placement="top">
                  <button
                    className={cn(
                      'relative transition-all duration-150 cursor-pointer',
                      getSegmentColor(segment.quality),
                      getSegmentHoverColor(segment.quality),
                      hoveredSegment === segment && 'ring-2 ring-white/50 z-10'
                    )}
                    style={{ width: `${Math.max(width, 0.5)}%` }}
                    onClick={() => handleSegmentClick(segment)}
                    onMouseEnter={() => setHoveredSegment(segment)}
                    onMouseLeave={() => setHoveredSegment(null)}
                    data-testid={`timeline-segment-${index}`}
                    aria-label={`${getQualityLabel(segment.quality as ConnectionQuality)} from ${formatTime(segment.startTime)} to ${formatTime(segment.endTime)}`}
                  >
                    {/* Missed opportunity indicator */}
                    {hasMissed && (
                      <div
                        className="absolute top-0.5 right-0.5 w-2 h-2 bg-white rounded-full animate-pulse"
                        title={`${segment.missedOpportunities} missed opportunities`}
                      />
                    )}
                  </button>
                </Tooltip>
              );
            })
          ) : (
            // Empty state - no data yet
            <div className="flex-1 flex items-center justify-center text-fluid-xs text-gray-500">
              Collecting connection data...
            </div>
          )}
        </div>

        {/* Time axis */}
        <div className="flex justify-between mt-1.5 text-[10px] text-gray-500">
          {timeAxisLabels.map((label, index) => (
            <span
              key={index}
              className="tabular-nums"
              style={{
                position: index === 0 ? 'static' : 'absolute',
                left: index === 0 ? undefined : `${label.position}%`,
                transform: index === 0 ? undefined : 'translateX(-50%)',
              }}
            >
              {label.label}
            </span>
          ))}
        </div>
      </div>

      {/* Expanded details */}
      <AnimatePresence>
        {isExpanded && summary && (
          <div id="timeline-details">
            <SummaryPanel summary={summary} />
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default ConnectionStatusTimeline;
