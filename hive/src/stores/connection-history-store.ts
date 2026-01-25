import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { debouncedStorage } from '@/lib/debounced-storage';
import type { ConnectionQuality, WebSocketConnectionQuality } from '@/types/network-health';
import { createLogger } from '@/lib/logger';

const logger = createLogger('ConnectionHistoryStore');

/**
 * A single connection quality record for the timeline
 */
export interface ConnectionHistoryRecord {
  /** Timestamp when this record was created */
  timestamp: number;
  /** Connection quality at this point */
  quality: ConnectionQuality | WebSocketConnectionQuality;
  /** Average latency in ms */
  latencyMs: number;
  /** Stability score (0-100) */
  stabilityScore: number;
  /** Was there a job opportunity missed due to poor connection? */
  missedOpportunity: boolean;
  /** Estimated earnings impact in cents (negative = lost earnings) */
  earningsImpactCents: number;
  /** Duration in ms this quality level persisted */
  durationMs: number;
}

/**
 * Aggregated segment for timeline display
 */
export interface TimelineSegment {
  /** Start timestamp */
  startTime: number;
  /** End timestamp */
  endTime: number;
  /** Dominant quality during this segment */
  quality: ConnectionQuality | WebSocketConnectionQuality;
  /** Average latency during segment */
  avgLatencyMs: number;
  /** Number of missed opportunities during segment */
  missedOpportunities: number;
  /** Total earnings impact during segment */
  totalEarningsImpactCents: number;
  /** Percentage of time at each quality level */
  qualityBreakdown: Record<string, number>;
}

/**
 * Summary statistics for connection quality over a period
 */
export interface ConnectionSummary {
  /** Total time monitored in ms */
  totalTimeMs: number;
  /** Time at each quality level in ms */
  timeByQuality: Record<string, number>;
  /** Total missed opportunities */
  totalMissedOpportunities: number;
  /** Total earnings impact in cents */
  totalEarningsImpactCents: number;
  /** Average latency */
  avgLatencyMs: number;
  /** Peak latency */
  peakLatencyMs: number;
  /** Average stability score */
  avgStabilityScore: number;
  /** Uptime percentage (time not offline) */
  uptimePercent: number;
}

interface ConnectionHistoryState {
  /** Raw history records (last 24 hours) */
  history: ConnectionHistoryRecord[];
  /** Aggregated timeline segments for display */
  timelineSegments: TimelineSegment[];
  /** Summary statistics */
  summary: ConnectionSummary | null;
  /** Is currently recording */
  isRecording: boolean;
  /** Last update timestamp */
  lastUpdated: number | null;
  /** Current quality being tracked */
  currentQuality: ConnectionQuality | WebSocketConnectionQuality | null;
  /** Current segment start time */
  currentSegmentStart: number | null;

  // Actions
  recordQualityChange: (
    quality: ConnectionQuality | WebSocketConnectionQuality,
    latencyMs: number,
    stabilityScore: number
  ) => void;
  recordMissedOpportunity: (estimatedEarningsCents: number, reason: string) => void;
  computeTimelineSegments: (intervalMinutes?: number) => void;
  computeSummary: (periodHours?: number) => void;
  pruneOldRecords: () => void;
  clearHistory: () => void;
  startRecording: () => void;
  stopRecording: () => void;
}

// Maximum history retention (24 hours)
const MAX_HISTORY_AGE_MS = 24 * 60 * 60 * 1000;
// Default segment interval (15 minutes)
const DEFAULT_SEGMENT_INTERVAL_MS = 15 * 60 * 1000;

/**
 * Maps quality levels to a numeric score for comparison
 */
function qualityToScore(quality: ConnectionQuality | WebSocketConnectionQuality): number {
  switch (quality) {
    case 'excellent':
      return 5;
    case 'good':
      return 4;
    case 'fair':
    case 'degraded':
      return 3;
    case 'poor':
      return 2;
    case 'offline':
      return 1;
    default:
      return 0;
  }
}

/**
 * Gets the dominant quality from a set of records
 */
function getDominantQuality(
  records: ConnectionHistoryRecord[]
): ConnectionQuality | WebSocketConnectionQuality {
  if (records.length === 0) return 'offline';

  const qualityTime: Record<string, number> = {};
  for (const record of records) {
    qualityTime[record.quality] = (qualityTime[record.quality] || 0) + record.durationMs;
  }

  let dominant = records[0].quality;
  let maxTime = 0;
  for (const [quality, time] of Object.entries(qualityTime)) {
    if (time > maxTime) {
      maxTime = time;
      dominant = quality as ConnectionQuality;
    }
  }

  return dominant;
}

export const useConnectionHistoryStore = create<ConnectionHistoryState>()(
  persist(
    (set, get) => ({
      history: [],
      timelineSegments: [],
      summary: null,
      isRecording: false,
      lastUpdated: null,
      currentQuality: null,
      currentSegmentStart: null,

      recordQualityChange: (quality, latencyMs, stabilityScore) => {
        const now = Date.now();
        const state = get();

        if (!state.isRecording) return;

        // Calculate duration of previous quality level
        let durationMs = 0;
        if (state.currentSegmentStart !== null && state.currentQuality !== null) {
          durationMs = now - state.currentSegmentStart;
        }

        // If quality changed, finalize the previous segment
        if (state.currentQuality !== quality && state.currentQuality !== null) {
          const newRecord: ConnectionHistoryRecord = {
            timestamp: state.currentSegmentStart || now,
            quality: state.currentQuality,
            latencyMs,
            stabilityScore,
            missedOpportunity: false,
            earningsImpactCents: 0,
            durationMs,
          };

          set((s) => ({
            history: [...s.history, newRecord],
            currentQuality: quality,
            currentSegmentStart: now,
            lastUpdated: now,
          }));

          // Prune old records and recompute timeline
          get().pruneOldRecords();
          get().computeTimelineSegments();
          get().computeSummary();
        } else if (state.currentQuality === null) {
          // First record
          set({
            currentQuality: quality,
            currentSegmentStart: now,
            lastUpdated: now,
          });
        }
      },

      recordMissedOpportunity: (estimatedEarningsCents, reason) => {
        const now = Date.now();
        const state = get();

        logger.info(
          `Missed opportunity recorded: ${reason}, estimated earnings: ${estimatedEarningsCents} cents`
        );

        // Find the most recent record and mark it
        const history = [...state.history];
        if (history.length > 0) {
          const lastRecord = history[history.length - 1];
          history[history.length - 1] = {
            ...lastRecord,
            missedOpportunity: true,
            earningsImpactCents: lastRecord.earningsImpactCents - estimatedEarningsCents,
          };
        } else if (state.currentQuality !== null) {
          // Create a new record for the current segment
          const newRecord: ConnectionHistoryRecord = {
            timestamp: now,
            quality: state.currentQuality,
            latencyMs: 0,
            stabilityScore: 0,
            missedOpportunity: true,
            earningsImpactCents: -estimatedEarningsCents,
            durationMs: 0,
          };
          history.push(newRecord);
        }

        set({ history, lastUpdated: now });
        get().computeTimelineSegments();
        get().computeSummary();
      },

      computeTimelineSegments: (intervalMinutes = 15) => {
        const state = get();
        const now = Date.now();
        const intervalMs = intervalMinutes * 60 * 1000;
        const startTime = now - MAX_HISTORY_AGE_MS;

        const segments: TimelineSegment[] = [];
        let segmentStart = startTime;

        while (segmentStart < now) {
          const segmentEnd = Math.min(segmentStart + intervalMs, now);

          // Find records that fall within this segment
          const segmentRecords = state.history.filter(
            (r) => r.timestamp >= segmentStart && r.timestamp < segmentEnd
          );

          if (segmentRecords.length > 0) {
            const qualityBreakdown: Record<string, number> = {};
            let totalDuration = 0;
            let totalLatency = 0;
            let missedCount = 0;
            let earningsImpact = 0;

            for (const record of segmentRecords) {
              qualityBreakdown[record.quality] =
                (qualityBreakdown[record.quality] || 0) + record.durationMs;
              totalDuration += record.durationMs;
              totalLatency += record.latencyMs * record.durationMs;
              if (record.missedOpportunity) missedCount++;
              earningsImpact += record.earningsImpactCents;
            }

            // Normalize quality breakdown to percentages
            for (const quality of Object.keys(qualityBreakdown)) {
              qualityBreakdown[quality] = (qualityBreakdown[quality] / totalDuration) * 100;
            }

            segments.push({
              startTime: segmentStart,
              endTime: segmentEnd,
              quality: getDominantQuality(segmentRecords),
              avgLatencyMs: totalDuration > 0 ? totalLatency / totalDuration : 0,
              missedOpportunities: missedCount,
              totalEarningsImpactCents: earningsImpact,
              qualityBreakdown,
            });
          } else {
            // No records for this segment - assume offline
            segments.push({
              startTime: segmentStart,
              endTime: segmentEnd,
              quality: 'offline',
              avgLatencyMs: 0,
              missedOpportunities: 0,
              totalEarningsImpactCents: 0,
              qualityBreakdown: { offline: 100 },
            });
          }

          segmentStart = segmentEnd;
        }

        set({ timelineSegments: segments });
      },

      computeSummary: (periodHours = 24) => {
        const state = get();
        const now = Date.now();
        const periodMs = periodHours * 60 * 60 * 1000;
        const startTime = now - periodMs;

        const relevantRecords = state.history.filter((r) => r.timestamp >= startTime);

        if (relevantRecords.length === 0) {
          set({ summary: null });
          return;
        }

        const timeByQuality: Record<string, number> = {};
        let totalTimeMs = 0;
        let totalLatency = 0;
        let peakLatencyMs = 0;
        let totalStability = 0;
        let missedCount = 0;
        let earningsImpact = 0;

        for (const record of relevantRecords) {
          timeByQuality[record.quality] = (timeByQuality[record.quality] || 0) + record.durationMs;
          totalTimeMs += record.durationMs;
          totalLatency += record.latencyMs * record.durationMs;
          peakLatencyMs = Math.max(peakLatencyMs, record.latencyMs);
          totalStability += record.stabilityScore * record.durationMs;
          if (record.missedOpportunity) missedCount++;
          earningsImpact += record.earningsImpactCents;
        }

        const offlineTime = timeByQuality['offline'] || 0;
        const uptimePercent =
          totalTimeMs > 0 ? ((totalTimeMs - offlineTime) / totalTimeMs) * 100 : 100;

        set({
          summary: {
            totalTimeMs,
            timeByQuality,
            totalMissedOpportunities: missedCount,
            totalEarningsImpactCents: earningsImpact,
            avgLatencyMs: totalTimeMs > 0 ? totalLatency / totalTimeMs : 0,
            peakLatencyMs,
            avgStabilityScore: totalTimeMs > 0 ? totalStability / totalTimeMs : 0,
            uptimePercent,
          },
        });
      },

      pruneOldRecords: () => {
        const now = Date.now();
        const cutoff = now - MAX_HISTORY_AGE_MS;

        set((state) => ({
          history: state.history.filter((r) => r.timestamp >= cutoff),
        }));
      },

      clearHistory: () => {
        set({
          history: [],
          timelineSegments: [],
          summary: null,
          currentQuality: null,
          currentSegmentStart: null,
        });
      },

      startRecording: () => {
        set({ isRecording: true });
        logger.info('Connection history recording started');
      },

      stopRecording: () => {
        const state = get();
        const now = Date.now();

        // Finalize current segment
        if (state.currentQuality !== null && state.currentSegmentStart !== null) {
          const durationMs = now - state.currentSegmentStart;
          const newRecord: ConnectionHistoryRecord = {
            timestamp: state.currentSegmentStart,
            quality: state.currentQuality,
            latencyMs: 0,
            stabilityScore: 0,
            missedOpportunity: false,
            earningsImpactCents: 0,
            durationMs,
          };

          set((s) => ({
            history: [...s.history, newRecord],
            isRecording: false,
            currentQuality: null,
            currentSegmentStart: null,
          }));
        } else {
          set({ isRecording: false });
        }

        logger.info('Connection history recording stopped');
      },
    }),
    {
      name: 'gpu-hive-connection-history',
      storage: debouncedStorage,
      partialize: (state) => ({
        history: state.history,
        lastUpdated: state.lastUpdated,
      }),
    }
  )
);

// Selectors
export const selectTimelineSegments = (state: ConnectionHistoryState) => state.timelineSegments;
export const selectSummary = (state: ConnectionHistoryState) => state.summary;
export const selectIsRecording = (state: ConnectionHistoryState) => state.isRecording;
export const selectMissedOpportunities = (state: ConnectionHistoryState) =>
  state.history.filter((r) => r.missedOpportunity);
export const selectPoorConnectionPeriods = (state: ConnectionHistoryState) =>
  state.timelineSegments.filter((s) => s.quality === 'poor' || s.quality === 'offline');
export const selectTotalEarningsImpact = (state: ConnectionHistoryState) =>
  state.summary?.totalEarningsImpactCents || 0;
