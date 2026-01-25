import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { debouncedStorage } from '@/lib/debounced-storage';
import { invoke } from '@/lib/tauri';
import { createLogger } from '@/lib/logger';

const logger = createLogger('UptimeSLAStore');

// ============================================================================
// Types
// ============================================================================

/** Reliability grade based on monthly uptime percentage */
export type ReliabilityGrade = 'A' | 'B' | 'C' | 'D' | 'F';

/** Daily uptime record */
export interface DailyUptimeRecord {
  /** Date string in YYYY-MM-DD format */
  date: string;
  /** Hours online during this day */
  hoursOnline: number;
  /** Total potential hours (usually 24) */
  totalHours: number;
  /** Whether the node was online at all */
  wasOnline: boolean;
}

/** Weekly uptime summary */
export interface WeeklyUptimeSummary {
  /** Week number (ISO week) */
  weekNumber: number;
  /** Year */
  year: number;
  /** Total hours online */
  hoursOnline: number;
  /** Total possible hours */
  totalHours: number;
  /** Uptime percentage */
  uptimePercent: number;
}

/** Monthly uptime summary */
export interface MonthlyUptimeSummary {
  /** Month (1-12) */
  month: number;
  /** Year */
  year: number;
  /** Total hours online */
  hoursOnline: number;
  /** Total possible hours */
  totalHours: number;
  /** Uptime percentage */
  uptimePercent: number;
  /** Reliability grade */
  grade: ReliabilityGrade;
}

/** Uptime SLA state */
interface UptimeSLAState {
  // Current status
  isOnline: boolean;
  lastOnlineTimestamp: number | null;
  sessionStartTimestamp: number | null;

  // Streak tracking
  currentStreak: number;
  longestStreak: number;
  lastStreakDate: string | null;

  // Daily records (last 30 days)
  dailyRecords: DailyUptimeRecord[];

  // Aggregated stats
  todayHoursOnline: number;
  thisWeekHoursOnline: number;
  thisMonthHoursOnline: number;
  monthlyUptimePercent: number;
  reliabilityGrade: ReliabilityGrade;

  // Priority job access
  hasPriorityAccess: boolean;
  priorityAccessThreshold: number; // Minimum uptime % for priority access

  // Loading state
  isLoading: boolean;
  error: string | null;
  lastUpdatedAt: number | null;

  // Actions
  setOnline: (online: boolean) => void;
  startSession: () => void;
  endSession: () => void;
  updateTodayHours: (hours: number) => void;
  recordDailyUptime: (record: DailyUptimeRecord) => void;
  calculateMonthlyStats: () => void;
  calculateStreak: () => void;
  fetchUptimeStats: () => Promise<void>;
  resetStats: () => void;
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Calculate reliability grade from uptime percentage
 * A: 99%+ (Elite reliability)
 * B: 95-98.99% (High reliability)
 * C: 90-94.99% (Good reliability)
 * D: 80-89.99% (Fair reliability)
 * F: Below 80% (Poor reliability)
 */
export function getReliabilityGrade(uptimePercent: number): ReliabilityGrade {
  if (uptimePercent >= 99) return 'A';
  if (uptimePercent >= 95) return 'B';
  if (uptimePercent >= 90) return 'C';
  if (uptimePercent >= 80) return 'D';
  return 'F';
}

/**
 * Get color class for reliability grade
 */
export function getGradeColor(grade: ReliabilityGrade): string {
  switch (grade) {
    case 'A':
      return 'text-emerald-400';
    case 'B':
      return 'text-green-400';
    case 'C':
      return 'text-yellow-400';
    case 'D':
      return 'text-orange-400';
    case 'F':
      return 'text-red-400';
  }
}

/**
 * Get background color class for reliability grade
 */
export function getGradeBgColor(grade: ReliabilityGrade): string {
  switch (grade) {
    case 'A':
      return 'bg-emerald-500/20';
    case 'B':
      return 'bg-green-500/20';
    case 'C':
      return 'bg-yellow-500/20';
    case 'D':
      return 'bg-orange-500/20';
    case 'F':
      return 'bg-red-500/20';
  }
}

/**
 * Get border color class for reliability grade
 */
export function getGradeBorderColor(grade: ReliabilityGrade): string {
  switch (grade) {
    case 'A':
      return 'border-emerald-500/50';
    case 'B':
      return 'border-green-500/50';
    case 'C':
      return 'border-yellow-500/50';
    case 'D':
      return 'border-orange-500/50';
    case 'F':
      return 'border-red-500/50';
  }
}

/**
 * Get label for reliability grade
 */
export function getGradeLabel(grade: ReliabilityGrade): string {
  switch (grade) {
    case 'A':
      return 'Elite';
    case 'B':
      return 'High';
    case 'C':
      return 'Good';
    case 'D':
      return 'Fair';
    case 'F':
      return 'Poor';
  }
}

/**
 * Format uptime percentage with appropriate precision
 */
export function formatUptimePercent(percent: number): string {
  if (percent >= 99.99) return '99.99+%';
  if (percent >= 99) return percent.toFixed(2) + '%';
  if (percent >= 90) return percent.toFixed(1) + '%';
  return Math.round(percent) + '%';
}

/**
 * Format streak days with appropriate pluralization
 */
export function formatStreakDays(days: number): string {
  if (days === 0) return 'No streak';
  if (days === 1) return '1 day';
  return `${days} days`;
}

/**
 * Get current date string in YYYY-MM-DD format
 */
function getCurrentDateString(): string {
  const now = new Date();
  return now.toISOString().split('T')[0];
}

/**
 * Calculate hours elapsed since timestamp
 */
function getHoursSince(timestamp: number): number {
  const now = Date.now();
  const diff = now - timestamp;
  return diff / (1000 * 60 * 60);
}

// ============================================================================
// Raw backend types (snake_case)
// ============================================================================

interface RawUptimeStats {
  is_online: boolean;
  last_online_timestamp: number | null;
  current_streak: number;
  longest_streak: number;
  today_hours_online: number;
  this_week_hours_online: number;
  this_month_hours_online: number;
  monthly_uptime_percent: number;
  has_priority_access: boolean;
  daily_records: Array<{
    date: string;
    hours_online: number;
    total_hours: number;
    was_online: boolean;
  }>;
}

// ============================================================================
// Store
// ============================================================================

export const useUptimeSLAStore = create<UptimeSLAState>()(
  persist(
    (set, get) => ({
      // Initial state
      isOnline: false,
      lastOnlineTimestamp: null,
      sessionStartTimestamp: null,

      currentStreak: 0,
      longestStreak: 0,
      lastStreakDate: null,

      dailyRecords: [],

      todayHoursOnline: 0,
      thisWeekHoursOnline: 0,
      thisMonthHoursOnline: 0,
      monthlyUptimePercent: 0,
      reliabilityGrade: 'C',

      hasPriorityAccess: false,
      priorityAccessThreshold: 95, // 95% uptime required for priority access

      isLoading: false,
      error: null,
      lastUpdatedAt: null,

      // Actions
      setOnline: (online) => {
        const state = get();
        const now = Date.now();

        if (online && !state.isOnline) {
          // Coming online
          set({
            isOnline: true,
            lastOnlineTimestamp: now,
            sessionStartTimestamp: now,
          });
        } else if (!online && state.isOnline) {
          // Going offline
          if (state.sessionStartTimestamp) {
            const sessionHours = getHoursSince(state.sessionStartTimestamp);
            const newTodayHours = state.todayHoursOnline + sessionHours;
            set({
              isOnline: false,
              todayHoursOnline: newTodayHours,
              sessionStartTimestamp: null,
            });
          } else {
            set({ isOnline: false, sessionStartTimestamp: null });
          }
        }
      },

      startSession: () => {
        set({
          isOnline: true,
          sessionStartTimestamp: Date.now(),
          lastOnlineTimestamp: Date.now(),
        });
      },

      endSession: () => {
        const state = get();
        if (state.sessionStartTimestamp) {
          const sessionHours = getHoursSince(state.sessionStartTimestamp);
          set({
            isOnline: false,
            todayHoursOnline: state.todayHoursOnline + sessionHours,
            sessionStartTimestamp: null,
          });
        } else {
          set({ isOnline: false });
        }
      },

      updateTodayHours: (hours) => {
        set({ todayHoursOnline: hours });
      },

      recordDailyUptime: (record) => {
        const state = get();
        const existingIndex = state.dailyRecords.findIndex((r) => r.date === record.date);
        let newRecords: DailyUptimeRecord[];

        if (existingIndex >= 0) {
          // Update existing record
          newRecords = [...state.dailyRecords];
          newRecords[existingIndex] = record;
        } else {
          // Add new record, keep only last 30 days
          newRecords = [...state.dailyRecords, record]
            .sort((a, b) => b.date.localeCompare(a.date))
            .slice(0, 30);
        }

        set({ dailyRecords: newRecords });
        get().calculateMonthlyStats();
        get().calculateStreak();
      },

      calculateMonthlyStats: () => {
        const state = get();
        const now = new Date();
        const currentMonth = now.getMonth();
        const currentYear = now.getFullYear();

        // Filter records for current month
        const monthRecords = state.dailyRecords.filter((record) => {
          const recordDate = new Date(record.date);
          return recordDate.getMonth() === currentMonth && recordDate.getFullYear() === currentYear;
        });

        // Calculate totals
        let totalHoursOnline = 0;
        let totalPossibleHours = 0;

        for (const record of monthRecords) {
          totalHoursOnline += record.hoursOnline;
          totalPossibleHours += record.totalHours;
        }

        // Add current session time if online
        if (state.isOnline && state.sessionStartTimestamp) {
          totalHoursOnline += getHoursSince(state.sessionStartTimestamp);
        }

        // Calculate week total
        const weekAgo = new Date();
        weekAgo.setDate(weekAgo.getDate() - 7);
        const weekRecords = state.dailyRecords.filter((r) => new Date(r.date) >= weekAgo);
        const weekHours = weekRecords.reduce((sum, r) => sum + r.hoursOnline, 0);

        // Calculate percentage
        const uptimePercent =
          totalPossibleHours > 0 ? (totalHoursOnline / totalPossibleHours) * 100 : 0;
        const grade = getReliabilityGrade(uptimePercent);
        const hasPriority = uptimePercent >= state.priorityAccessThreshold;

        set({
          thisMonthHoursOnline: totalHoursOnline,
          thisWeekHoursOnline: weekHours,
          monthlyUptimePercent: Math.min(uptimePercent, 100),
          reliabilityGrade: grade,
          hasPriorityAccess: hasPriority,
          lastUpdatedAt: Date.now(),
        });
      },

      calculateStreak: () => {
        const state = get();
        const today = getCurrentDateString();

        // Sort records by date descending
        const sortedRecords = [...state.dailyRecords].sort((a, b) => b.date.localeCompare(a.date));

        let streak = 0;
        let expectedDate = new Date();

        for (const record of sortedRecords) {
          const recordDate = new Date(record.date);
          const expectedDateStr = expectedDate.toISOString().split('T')[0];

          if (record.date === expectedDateStr && record.wasOnline) {
            streak++;
            expectedDate.setDate(expectedDate.getDate() - 1);
          } else if (record.date === expectedDateStr && !record.wasOnline) {
            // Streak broken
            break;
          } else if (record.date < expectedDateStr) {
            // Gap in records, check if we missed a day
            break;
          }
        }

        // If currently online today, ensure we count today
        if (state.isOnline && streak === 0) {
          streak = 1;
        }

        const longestStreak = Math.max(streak, state.longestStreak);

        set({
          currentStreak: streak,
          longestStreak: longestStreak,
          lastStreakDate: streak > 0 ? today : state.lastStreakDate,
        });
      },

      fetchUptimeStats: async () => {
        set({ isLoading: true, error: null });

        try {
          const rawStats = await invoke<RawUptimeStats>('get_uptime_stats');

          // Map daily records
          const dailyRecords: DailyUptimeRecord[] = rawStats.daily_records.map((r) => ({
            date: r.date,
            hoursOnline: r.hours_online,
            totalHours: r.total_hours,
            wasOnline: r.was_online,
          }));

          const uptimePercent = rawStats.monthly_uptime_percent;
          const grade = getReliabilityGrade(uptimePercent);

          set({
            isOnline: rawStats.is_online,
            lastOnlineTimestamp: rawStats.last_online_timestamp,
            currentStreak: rawStats.current_streak,
            longestStreak: Math.max(rawStats.current_streak, get().longestStreak),
            todayHoursOnline: rawStats.today_hours_online,
            thisWeekHoursOnline: rawStats.this_week_hours_online,
            thisMonthHoursOnline: rawStats.this_month_hours_online,
            monthlyUptimePercent: uptimePercent,
            reliabilityGrade: grade,
            hasPriorityAccess: rawStats.has_priority_access,
            dailyRecords: dailyRecords,
            isLoading: false,
            lastUpdatedAt: Date.now(),
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          logger.error('Failed to fetch uptime stats:', error);

          // On error, calculate from local data
          get().calculateMonthlyStats();
          get().calculateStreak();

          set({
            isLoading: false,
            error: message,
          });
        }
      },

      resetStats: () => {
        set({
          isOnline: false,
          lastOnlineTimestamp: null,
          sessionStartTimestamp: null,
          currentStreak: 0,
          longestStreak: 0,
          lastStreakDate: null,
          dailyRecords: [],
          todayHoursOnline: 0,
          thisWeekHoursOnline: 0,
          thisMonthHoursOnline: 0,
          monthlyUptimePercent: 0,
          reliabilityGrade: 'C',
          hasPriorityAccess: false,
          error: null,
        });
      },
    }),
    {
      name: 'gpu-hive-uptime-sla',
      storage: debouncedStorage,
      partialize: (state) => ({
        currentStreak: state.currentStreak,
        longestStreak: state.longestStreak,
        lastStreakDate: state.lastStreakDate,
        dailyRecords: state.dailyRecords,
        todayHoursOnline: state.todayHoursOnline,
        thisWeekHoursOnline: state.thisWeekHoursOnline,
        thisMonthHoursOnline: state.thisMonthHoursOnline,
        monthlyUptimePercent: state.monthlyUptimePercent,
        reliabilityGrade: state.reliabilityGrade,
        hasPriorityAccess: state.hasPriorityAccess,
        lastUpdatedAt: state.lastUpdatedAt,
      }),
    }
  )
);

// ============================================================================
// Selectors
// ============================================================================

export const selectMonthlyUptimePercent = (state: UptimeSLAState) => state.monthlyUptimePercent;
export const selectReliabilityGrade = (state: UptimeSLAState) => state.reliabilityGrade;
export const selectCurrentStreak = (state: UptimeSLAState) => state.currentStreak;
export const selectLongestStreak = (state: UptimeSLAState) => state.longestStreak;
export const selectHasPriorityAccess = (state: UptimeSLAState) => state.hasPriorityAccess;
export const selectIsOnline = (state: UptimeSLAState) => state.isOnline;
export const selectDailyRecords = (state: UptimeSLAState) => state.dailyRecords;

// ============================================================================
// Hooks
// ============================================================================

export const useMonthlyUptimePercent = () => useUptimeSLAStore(selectMonthlyUptimePercent);
export const useReliabilityGrade = () => useUptimeSLAStore(selectReliabilityGrade);
export const useCurrentStreak = () => useUptimeSLAStore(selectCurrentStreak);
export const useLongestStreak = () => useUptimeSLAStore(selectLongestStreak);
export const useHasPriorityAccess = () => useUptimeSLAStore(selectHasPriorityAccess);
export const useIsUptimeOnline = () => useUptimeSLAStore(selectIsOnline);
export const useDailyRecords = () => useUptimeSLAStore(selectDailyRecords);
