import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  WorkerStatus,
  JobProgress,
  PauseReason,
  DailyStatsSnapshot,
  DailyStatsConfig,
  StateInvariantViolation,
} from '@/types/worker';
import {
  validateWorkerStateInvariants,
  isGamingModeExpired as checkGamingModeExpired,
  getStatusAfterGamingExpires,
} from '@/types/worker';
import { isDefined } from '@/lib/type-guards';

/**
 * Get current date string in YYYY-MM-DD format using user's local timezone.
 * Uses Intl.DateTimeFormat for consistent timezone handling.
 */
export function getCurrentLocalDateString(): string {
  const now = new Date();
  // Use ISO format parts to build YYYY-MM-DD
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parse a YYYY-MM-DD date string into a Date object at midnight local time.
 */
export function parseDateString(dateStr: string): Date | null {
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [, year, month, day] = match;
  return new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10), 0, 0, 0, 0);
}

/**
 * Compare two date strings and return:
 * -1 if dateA < dateB (earlier)
 *  0 if dateA === dateB (same day)
 *  1 if dateA > dateB (later)
 */
export function compareDateStrings(dateA: string, dateB: string): -1 | 0 | 1 {
  const a = parseDateString(dateA);
  const b = parseDateString(dateB);
  if (!a || !b) return 0; // Fallback to equal if parsing fails
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Calculate milliseconds elapsed since midnight of a given date.
 */
export function getMillisSinceMidnight(dateStr: string, fromTimestamp: number): number {
  const midnight = parseDateString(dateStr);
  if (!midnight) return 0;
  return fromTimestamp - midnight.getTime();
}

/**
 * 24 hours in milliseconds - used to detect if more than a day has passed
 */
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

/**
 * One hour in milliseconds - threshold for detecting significant clock skew
 */
const ONE_HOUR_MS = 60 * 60 * 1000;

/**
 * Get the user's timezone identifier from the browser.
 */
export function getUserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return 'UTC';
  }
}

/**
 * Maximum number of historical daily stats to retain (30 days)
 */
const MAX_HISTORY_DAYS = 30;

/**
 * Worker state store interface.
 *
 * ## State Invariants
 *
 * The following invariants must be maintained:
 *
 * 1. If status === 'gaming', then isGamingMode must be true
 * 2. If isGamingMode is true, then gamingModeUntil must be set
 * 3. If status === 'paused', then isPaused must be true
 * 4. If status === 'working', then currentJob must be set
 * 5. If status === 'idle' and isPaused is true, this is inconsistent (should be 'paused')
 *
 * Use validateInvariants() to check state consistency.
 * Use checkAndFixInvariants() to auto-correct inconsistent state.
 */
interface WorkerState {
  status: WorkerStatus;
  currentJob: JobProgress | null;
  pauseReason: PauseReason | null;

  // Today's stats
  imagesGeneratedToday: number;
  activeTimeTodaySeconds: number;

  // Daily stats configuration and history
  dailyStatsConfig: DailyStatsConfig;
  dailyStatsHistory: DailyStatsSnapshot[];

  /**
   * Whether user has requested manual pause.
   * This flag persists across gaming mode transitions:
   * - If isPaused is true when gaming mode expires, status becomes 'paused'
   * - If isPaused is false when gaming mode expires, status becomes 'idle'
   */
  isPaused: boolean;

  /**
   * Whether gaming mode is currently active.
   * When true, gamingModeUntil must also be set.
   */
  isGamingMode: boolean;

  /**
   * Gaming mode expiration timestamp (Unix ms).
   * When current time exceeds this, gaming mode should auto-expire.
   * Must be set when isGamingMode is true.
   */
  gamingModeUntil: number | null;

  /**
   * Whether the worker is gracefully draining: no new jobs accepted,
   * current job is allowed to finish, then transition to offline (disabled).
   *
   * Mirrors Kubernetes node-drain, Heroku dyno-drain semantics.
   */
  isDraining: boolean;

  /**
   * Unix ms timestamp when drain was initiated. Used to compute elapsed
   * banner time. Null when not draining.
   */
  drainStartedAt: number | null;

  /**
   * Per-job inference timeout (seconds) captured at drain start to drive
   * the countdown ETA banner. Null when not draining.
   */
  drainTimeoutSeconds: number | null;

  // Actions
  setStatus: (status: WorkerStatus) => void;
  setCurrentJob: (job: JobProgress | null) => void;
  setPauseReason: (reason: PauseReason | null) => void;
  updateJobProgress: (step: number, totalSteps: number) => void;
  incrementImages: (count?: number) => void;
  incrementActiveTime: (seconds: number) => void;

  /**
   * Pause the worker manually.
   * If in gaming mode, sets isPaused flag (worker returns to paused when gaming ends).
   */
  pause: () => void;

  /**
   * Resume from manual pause.
   * If in gaming mode, clears isPaused flag (worker returns to idle when gaming ends).
   * Does NOT exit gaming mode - use disableGamingMode() for that.
   */
  resume: () => void;

  /**
   * Enable gaming mode for specified duration.
   * Preserves isPaused flag for when gaming mode expires.
   */
  enableGamingMode: (durationMinutes: number) => void;

  /**
   * Disable gaming mode before expiration.
   * Transitions to 'paused' if isPaused is true, otherwise 'idle'.
   */
  disableGamingMode: () => void;

  /**
   * Check and handle gaming mode expiration.
   * Should be called periodically (e.g., every second).
   * @returns true if gaming mode was expired and state was updated
   */
  checkGamingModeExpiration: () => boolean;

  /**
   * Begin graceful drain. The worker stops accepting new jobs. If a job is
   * currently in flight, status stays as 'working' but isDraining is true so
   * the UI shows the banner; when that job completes the worker transitions
   * to 'disabled'. If no job is running, the worker transitions to 'disabled'
   * immediately on the next setCurrentJob(null) tick (or callers may call
   * finalizeDrain() directly).
   *
   * @param timeoutSeconds inference timeout of the current job (for ETA)
   */
  startDrain: (timeoutSeconds: number) => void;

  /**
   * Cancel a drain in progress. Worker returns to idle/working/paused
   * depending on whether a job is still in flight and isPaused.
   */
  cancelDrain: () => void;

  /**
   * Transition a draining worker to 'disabled' (offline). Called once the
   * in-flight job finishes (e.g. from setCurrentJob(null)) or by the user
   * if they want to give up waiting.
   */
  finalizeDrain: () => void;

  /**
   * Validate state invariants.
   * @returns Array of violations found (empty = valid state)
   */
  validateInvariants: () => StateInvariantViolation[];

  /**
   * Check and fix any invariant violations.
   * @returns Array of violations that were fixed (empty = no fixes needed)
   */
  checkAndFixInvariants: () => StateInvariantViolation[];

  // Daily stats management
  resetDailyStats: () => void;
  checkAndResetDailyStats: () => boolean;
  getDailyStatsHistory: () => DailyStatsSnapshot[];

  /**
   * Force sync daily stats on app startup.
   * Handles scenarios where the app wasn't running at midnight.
   * Should be called once when the app initializes.
   * @returns true if stats were reset, false otherwise
   */
  syncDailyStatsOnStartup: () => boolean;
}

// ============================================================================
// Type-Safe Selectors
// ============================================================================

/**
 * Check if there is an active job in progress.
 */
export function hasActiveJob(state: WorkerState): boolean {
  return isDefined(state.currentJob);
}

/**
 * Get the current job's progress percentage (0-100), or 0 if no job.
 */
export function getJobProgressPercent(state: WorkerState): number {
  const job = state.currentJob;
  if (!isDefined(job) || job.totalSteps === 0) return 0;
  return Math.round((job.step / job.totalSteps) * 100);
}

/**
 * Get the current job's ID, or null if no active job.
 */
export function getCurrentJobId(state: WorkerState): string | null {
  return state.currentJob?.jobId ?? null;
}

/**
 * Get the current job's model ID, or null if no active job.
 */
export function getCurrentJobModelId(state: WorkerState): string | null {
  return state.currentJob?.modelId ?? null;
}

/**
 * Check if the worker is currently paused for any reason.
 */
export function isWorkerPaused(state: WorkerState): boolean {
  return state.isPaused || state.status === 'paused';
}

/**
 * Check if gaming mode is active and not expired.
 */
export function isGamingModeActive(state: WorkerState): boolean {
  if (!state.isGamingMode) return false;
  const until = state.gamingModeUntil;
  if (!isDefined(until)) return state.isGamingMode;
  return Date.now() < until;
}

/**
 * Get the remaining gaming mode time in minutes, or 0 if not active.
 */
export function getGamingModeRemainingMinutes(state: WorkerState): number {
  if (!state.isGamingMode) return 0;
  const until = state.gamingModeUntil;
  if (!isDefined(until)) return 0;
  const remaining = until - Date.now();
  return Math.max(0, Math.ceil(remaining / 60000));
}

/**
 * Get the pause reason type, or null if not paused.
 */
export function getPauseReasonType(state: WorkerState): string | null {
  return state.pauseReason?.type ?? null;
}

/**
 * Check if there is any daily work (images generated or active time).
 */
export function hasDailyWork(state: WorkerState): boolean {
  return state.imagesGeneratedToday > 0 || state.activeTimeTodaySeconds > 0;
}

/**
 * Get the active time today formatted as HH:MM:SS.
 */
export function getActiveTimeFormatted(state: WorkerState): string {
  const totalSeconds = state.activeTimeTodaySeconds;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

export const useWorkerStore = create<WorkerState>()(
  persist(
    (set, get) => ({
      status: 'idle',
      currentJob: null,
      pauseReason: null,
      imagesGeneratedToday: 0,
      activeTimeTodaySeconds: 0,
      isPaused: false,
      isGamingMode: false,
      gamingModeUntil: null,
      isDraining: false,
      drainStartedAt: null,
      drainTimeoutSeconds: null,

      // Initialize daily stats config with current date and timezone
      dailyStatsConfig: {
        timezone: getUserTimezone(),
        lastResetDate: getCurrentLocalDateString(),
        lastResetCheckTimestamp: Date.now(),
      },
      dailyStatsHistory: [],

      setStatus: (status) => set({ status }),

      setCurrentJob: (job) => {
        const state = get();
        // During drain, finishing the current job transitions to disabled.
        if (!job && state.isDraining) {
          set({
            currentJob: null,
            isDraining: false,
            drainStartedAt: null,
            drainTimeoutSeconds: null,
            status: 'disabled',
          });
          return;
        }
        set({
          currentJob: job,
          status: job ? 'working' : state.isPaused ? 'paused' : 'idle',
        });
      },

      setPauseReason: (reason) => set({ pauseReason: reason }),

      updateJobProgress: (step, totalSteps) => {
        const job = get().currentJob;
        if (job) {
          set({
            currentJob: { ...job, step, totalSteps },
          });
        }
      },

      incrementImages: (count = 1) =>
        set((state) => ({
          imagesGeneratedToday: state.imagesGeneratedToday + count,
        })),

      incrementActiveTime: (seconds) =>
        set((state) => ({
          activeTimeTodaySeconds: state.activeTimeTodaySeconds + seconds,
        })),

      pause: () => {
        const state = get();
        // During gaming mode, set isPaused flag but keep status as gaming
        // Worker will transition to paused when gaming mode expires
        if (state.status === 'gaming') {
          set({
            isPaused: true,
            pauseReason: { type: 'userManualPause' },
          });
        } else {
          set({
            isPaused: true,
            status: 'paused',
            pauseReason: { type: 'userManualPause' },
          });
        }
      },

      resume: () => {
        const state = get();
        // During gaming mode, clear isPaused flag but keep status as gaming
        // Worker will transition to idle when gaming mode expires
        if (state.status === 'gaming') {
          set({
            isPaused: false,
            pauseReason: null,
          });
        } else {
          set({
            isPaused: false,
            status: 'idle',
            pauseReason: null,
          });
        }
      },

      enableGamingMode: (durationMinutes) => {
        // Preserve isPaused flag - don't reset it
        // When gaming mode expires, status will be based on isPaused
        set({
          isGamingMode: true,
          gamingModeUntil: Date.now() + durationMinutes * 60 * 1000,
          status: 'gaming',
          // Keep existing isPaused value
        });
      },

      disableGamingMode: () => {
        const state = get();
        // Transition based on isPaused flag
        const nextStatus = getStatusAfterGamingExpires(state.isPaused);
        set({
          isGamingMode: false,
          gamingModeUntil: null,
          status: nextStatus,
          pauseReason: state.isPaused ? { type: 'userManualPause' } : null,
        });
      },

      checkGamingModeExpiration: () => {
        const state = get();
        if (!checkGamingModeExpired(state.isGamingMode, state.gamingModeUntil)) {
          return false;
        }

        // Gaming mode has expired - transition based on isPaused
        const nextStatus = getStatusAfterGamingExpires(state.isPaused);
        set({
          isGamingMode: false,
          gamingModeUntil: null,
          status: nextStatus,
          pauseReason: state.isPaused ? { type: 'userManualPause' } : null,
        });
        return true;
      },

      startDrain: (timeoutSeconds) => {
        const state = get();
        // If there is no active job, go offline immediately - no need to wait.
        if (!isDefined(state.currentJob)) {
          set({
            isDraining: false,
            drainStartedAt: null,
            drainTimeoutSeconds: null,
            status: 'disabled',
            isPaused: false,
            pauseReason: null,
          });
          return;
        }
        // Job in flight - keep status as 'working' so the progress bar stays
        // visible, but isDraining tells the UI to surface the drain banner.
        set({
          isDraining: true,
          drainStartedAt: Date.now(),
          drainTimeoutSeconds: timeoutSeconds,
          // Also clear gaming mode if it was pending - drain takes priority.
          isGamingMode: false,
          gamingModeUntil: null,
        });
      },

      cancelDrain: () => {
        const state = get();
        if (!state.isDraining) return;
        set({
          isDraining: false,
          drainStartedAt: null,
          drainTimeoutSeconds: null,
          // status stays as-is (still 'working' if job in flight, else idle)
          status: state.currentJob ? 'working' : state.isPaused ? 'paused' : 'idle',
        });
      },

      finalizeDrain: () => {
        set({
          isDraining: false,
          drainStartedAt: null,
          drainTimeoutSeconds: null,
          currentJob: null,
          status: 'disabled',
        });
      },

      validateInvariants: () => {
        const state = get();
        return validateWorkerStateInvariants(
          state.status,
          state.isPaused,
          state.isGamingMode,
          state.gamingModeUntil,
          state.currentJob
        );
      },

      checkAndFixInvariants: () => {
        const state = get();
        const violations = validateWorkerStateInvariants(
          state.status,
          state.isPaused,
          state.isGamingMode,
          state.gamingModeUntil,
          state.currentJob
        );

        if (violations.length === 0) {
          return [];
        }

        // Fix violations
        const updates: Partial<WorkerState> = {};

        for (const violation of violations) {
          switch (violation) {
            case 'gamingStatusWithoutFlag':
              // status is gaming but isGamingMode is false
              updates.status = state.isPaused ? 'paused' : 'idle';
              break;
            case 'gamingModeWithoutExpiration':
              // isGamingMode is true but no expiration
              updates.isGamingMode = false;
              updates.gamingModeUntil = null;
              if (state.status === 'gaming') {
                updates.status = state.isPaused ? 'paused' : 'idle';
              }
              break;
            case 'pausedStatusWithoutFlag':
              // status is paused but isPaused is false
              updates.isPaused = true;
              updates.pauseReason = { type: 'userManualPause' };
              break;
            case 'workingStatusWithoutJob':
              // status is working but no job
              updates.status = state.isPaused ? 'paused' : state.isGamingMode ? 'gaming' : 'idle';
              break;
            case 'idleStatusWithPausedFlag':
              // status is idle but isPaused is true
              updates.status = 'paused';
              break;
          }
        }

        set(updates);
        return violations;
      },

      /**
       * Manually reset daily stats. Archives current stats to history if there's data.
       */
      resetDailyStats: () => {
        const state = get();
        const currentDate = getCurrentLocalDateString();

        // Only archive if there's actual data to save
        if (state.imagesGeneratedToday > 0 || state.activeTimeTodaySeconds > 0) {
          const snapshot: DailyStatsSnapshot = {
            date: state.dailyStatsConfig.lastResetDate,
            imagesGenerated: state.imagesGeneratedToday,
            activeTimeSeconds: state.activeTimeTodaySeconds,
            finalizedAt: Date.now(),
          };

          // Add to history, keeping only the most recent days
          const updatedHistory = [snapshot, ...state.dailyStatsHistory].slice(0, MAX_HISTORY_DAYS);

          set({
            imagesGeneratedToday: 0,
            activeTimeTodaySeconds: 0,
            dailyStatsHistory: updatedHistory,
            dailyStatsConfig: {
              ...state.dailyStatsConfig,
              lastResetDate: currentDate,
              lastResetCheckTimestamp: Date.now(),
            },
          });
        } else {
          // No data to archive, just update the reset date
          set({
            imagesGeneratedToday: 0,
            activeTimeTodaySeconds: 0,
            dailyStatsConfig: {
              ...state.dailyStatsConfig,
              lastResetDate: currentDate,
              lastResetCheckTimestamp: Date.now(),
            },
          });
        }
      },

      /**
       * Check if daily stats should be reset based on date change.
       * Handles timezone-aware day boundaries, DST transitions, and clock changes.
       *
       * Reset triggers:
       * 1. Date string has changed (normal midnight rollover)
       * 2. Current date is EARLIER than last reset date (clock went backward across day boundary)
       * 3. More than 24 hours elapsed since last reset (handles DST and app not running at midnight)
       *
       * @returns true if stats were reset, false otherwise
       */
      checkAndResetDailyStats: () => {
        const state = get();
        const currentDate = getCurrentLocalDateString();
        const currentTimestamp = Date.now();
        const lastResetDate = state.dailyStatsConfig.lastResetDate;
        const lastResetCheckTimestamp = state.dailyStatsConfig.lastResetCheckTimestamp;

        // Compare dates to detect if current date is different from last reset date
        const dateComparison = compareDateStrings(currentDate, lastResetDate);

        // Calculate time elapsed since last reset check
        const timeSinceLastCheck = currentTimestamp - lastResetCheckTimestamp;

        // Calculate time elapsed since midnight of last reset date
        const timeSinceLastResetMidnight = getMillisSinceMidnight(lastResetDate, currentTimestamp);

        // Helper function to archive stats and reset
        const archiveAndReset = (archiveDate: string) => {
          if (state.imagesGeneratedToday > 0 || state.activeTimeTodaySeconds > 0) {
            const snapshot: DailyStatsSnapshot = {
              date: archiveDate,
              imagesGenerated: state.imagesGeneratedToday,
              activeTimeSeconds: state.activeTimeTodaySeconds,
              finalizedAt: currentTimestamp,
            };

            const updatedHistory = [snapshot, ...state.dailyStatsHistory].slice(
              0,
              MAX_HISTORY_DAYS
            );

            set({
              imagesGeneratedToday: 0,
              activeTimeTodaySeconds: 0,
              dailyStatsHistory: updatedHistory,
              dailyStatsConfig: {
                timezone: getUserTimezone(),
                lastResetDate: currentDate,
                lastResetCheckTimestamp: currentTimestamp,
              },
            });
          } else {
            // No data to archive, just update config
            set({
              imagesGeneratedToday: 0,
              activeTimeTodaySeconds: 0,
              dailyStatsConfig: {
                timezone: getUserTimezone(),
                lastResetDate: currentDate,
                lastResetCheckTimestamp: currentTimestamp,
              },
            });
          }
        };

        // Trigger 1: Date has moved forward (normal midnight rollover)
        if (dateComparison === 1) {
          archiveAndReset(lastResetDate);
          return true;
        }

        // Trigger 2: Current date is BEFORE last reset date (clock went backward across day boundary)
        // This can happen during DST "fall back" or manual clock adjustment
        // Force reset to maintain consistency - better to lose today's partial stats than corrupt data
        if (dateComparison === -1) {
          // Archive with current date since the "last reset date" is now in the future
          archiveAndReset(currentDate);
          return true;
        }

        // Trigger 3: Same date string, but check if >24 hours elapsed
        // This handles edge cases like:
        // - DST transitions where 23 or 25 hours pass in a "day"
        // - App not running when the date actually changed
        // - Clock jumping forward past midnight and back within same date
        if (timeSinceLastResetMidnight >= TWENTY_FOUR_HOURS_MS) {
          archiveAndReset(lastResetDate);
          return true;
        }

        // Trigger 4: Significant backward clock skew detected (>1 hour backward from last check)
        // This doesn't trigger a reset but updates the timezone in case it changed
        if (timeSinceLastCheck < -ONE_HOUR_MS) {
          set({
            dailyStatsConfig: {
              ...state.dailyStatsConfig,
              timezone: getUserTimezone(),
              lastResetCheckTimestamp: currentTimestamp,
            },
          });
          return false;
        }

        // Normal check - just update the timestamp
        set({
          dailyStatsConfig: {
            ...state.dailyStatsConfig,
            lastResetCheckTimestamp: currentTimestamp,
          },
        });

        return false;
      },

      /**
       * Get the historical daily stats, sorted by date descending (most recent first).
       */
      getDailyStatsHistory: () => {
        return get().dailyStatsHistory;
      },

      /**
       * Force sync daily stats on app startup.
       * This method should be called once when the app initializes to handle scenarios
       * where the app wasn't running at midnight or across DST transitions.
       *
       * It performs a more aggressive check than checkAndResetDailyStats:
       * - Always checks elapsed time since last reset
       * - Handles timezone changes that may have occurred while app was closed
       * - Ensures data integrity after system sleep/hibernate
       *
       * @returns true if stats were reset, false otherwise
       */
      syncDailyStatsOnStartup: () => {
        const state = get();
        const currentDate = getCurrentLocalDateString();
        const currentTimestamp = Date.now();
        const currentTimezone = getUserTimezone();
        const lastResetDate = state.dailyStatsConfig.lastResetDate;
        const storedTimezone = state.dailyStatsConfig.timezone;

        // Check if timezone has changed (user traveled or system timezone updated)
        const timezoneChanged = currentTimezone !== storedTimezone;

        // Compare dates
        const dateComparison = compareDateStrings(currentDate, lastResetDate);

        // Calculate time elapsed since midnight of last reset date
        const timeSinceLastResetMidnight = getMillisSinceMidnight(lastResetDate, currentTimestamp);

        // Helper function to archive stats and reset
        const archiveAndReset = (archiveDate: string) => {
          if (state.imagesGeneratedToday > 0 || state.activeTimeTodaySeconds > 0) {
            const snapshot: DailyStatsSnapshot = {
              date: archiveDate,
              imagesGenerated: state.imagesGeneratedToday,
              activeTimeSeconds: state.activeTimeTodaySeconds,
              finalizedAt: currentTimestamp,
            };

            const updatedHistory = [snapshot, ...state.dailyStatsHistory].slice(
              0,
              MAX_HISTORY_DAYS
            );

            set({
              imagesGeneratedToday: 0,
              activeTimeTodaySeconds: 0,
              dailyStatsHistory: updatedHistory,
              dailyStatsConfig: {
                timezone: currentTimezone,
                lastResetDate: currentDate,
                lastResetCheckTimestamp: currentTimestamp,
              },
            });
          } else {
            set({
              imagesGeneratedToday: 0,
              activeTimeTodaySeconds: 0,
              dailyStatsConfig: {
                timezone: currentTimezone,
                lastResetDate: currentDate,
                lastResetCheckTimestamp: currentTimestamp,
              },
            });
          }
        };

        // Trigger 1: Date has moved forward
        if (dateComparison === 1) {
          archiveAndReset(lastResetDate);
          return true;
        }

        // Trigger 2: Current date is BEFORE last reset date (clock went backward)
        if (dateComparison === -1) {
          archiveAndReset(currentDate);
          return true;
        }

        // Trigger 3: Same date, but >24 hours elapsed (handles DST and missed resets)
        if (timeSinceLastResetMidnight >= TWENTY_FOUR_HOURS_MS) {
          archiveAndReset(lastResetDate);
          return true;
        }

        // Trigger 4: Timezone changed while app was closed
        // Update timezone but don't reset stats if we're still in the same calendar day
        if (timezoneChanged) {
          set({
            dailyStatsConfig: {
              ...state.dailyStatsConfig,
              timezone: currentTimezone,
              lastResetCheckTimestamp: currentTimestamp,
            },
          });
        } else {
          // Just update the check timestamp
          set({
            dailyStatsConfig: {
              ...state.dailyStatsConfig,
              lastResetCheckTimestamp: currentTimestamp,
            },
          });
        }

        return false;
      },
    }),
    {
      name: 'gpu-hive-worker',
      partialize: (state) => ({
        isPaused: state.isPaused,
        isGamingMode: state.isGamingMode,
        gamingModeUntil: state.gamingModeUntil,
        // Drain state is intentionally NOT persisted - a relaunched app
        // should rejoin the network in idle, not stuck in drain.
        // Persist daily stats for continuity across app restarts
        imagesGeneratedToday: state.imagesGeneratedToday,
        activeTimeTodaySeconds: state.activeTimeTodaySeconds,
        dailyStatsConfig: state.dailyStatsConfig,
        dailyStatsHistory: state.dailyStatsHistory,
      }),
    }
  )
);
