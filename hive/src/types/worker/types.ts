/**
 * Worker Domain - Core Type Definitions
 *
 * This file contains all worker-related type definitions.
 * For type guards and validation, see ./validation.ts
 * For selectors and derived data, see ./selectors.ts
 * For display helpers, see ./formatters.ts
 */

import type { ConstraintViolationStatus } from '../constraints';

/**
 * Worker status represents the primary operational state of the worker.
 *
 * ## State Machine
 *
 * ```
 *                     ┌─────────────────────────────────────────────┐
 *                     │                                             │
 *                     ▼                                             │
 *     ┌──────────► disabled ◄──────────────────────────────────┐    │
 *     │               │                                        │    │
 *     │               │ start_worker()                         │    │
 *     │               ▼                                        │    │
 *     │           ┌──────┐                                     │    │
 *     │    ┌─────►│ idle │◄────────────────────┐               │    │
 *     │    │      └──────┘                     │               │    │
 *     │    │          │                        │               │    │
 *     │    │          │ job_assigned()         │ job_completed │    │
 *     │    │          ▼                        │               │    │
 *     │    │      ┌─────────┐                  │               │    │
 *     │    │      │ working │──────────────────┘               │    │
 *     │    │      └─────────┘                                  │    │
 *     │    │          │                                        │    │
 *     │    │          │ pause/gaming/constraint                │    │
 *     │    │          ▼                                        │    │
 *     │    │  ┌───────────────────────────────────────────┐    │    │
 *     │    │  │          Paused States                    │    │    │
 *     │    │  │  ┌────────┐  ┌────────┐  ┌──────────────┐ │    │    │
 *     │    │  │  │ paused │  │ gaming │  │ constraint   │ │    │    │
 *     │    │  │  └────────┘  └────────┘  │  violation   │ │    │    │
 *     │    │  │                          └──────────────┘ │    │    │
 *     │    │  └───────────────────────────────────────────┘    │    │
 *     │    │          │                                        │    │
 *     │    │          │ resume/disable_gaming/constraint_clear │    │
 *     │    └──────────┘                                        │    │
 *     │                                                        │    │
 *     │    error_occurred()                                    │    │
 *     │          │                                             │    │
 *     │          ▼                                             │    │
 *     │      ┌───────┐                                         │    │
 *     └──────│ error │─────────────────────────────────────────┘    │
 *            └───────┘                                              │
 *                │                                                  │
 *                └──────────────────────────────────────────────────┘
 * ```
 *
 * ## Status Descriptions
 *
 * - `initializing`: App is starting up (frontend-only, not used by backend)
 * - `idle`: Worker is ready and waiting for jobs
 * - `working`: Worker is actively processing a job
 * - `paused`: Worker is manually paused by user (is_paused must be true)
 * - `gaming`: Worker is paused for gaming mode (is_gaming_mode must be true)
 * - `constraintviolation`: Worker is paused due to temperature/GPU limit exceeded
 * - `draining`: Worker rejects new jobs but finishes its in-flight one before going offline
 * - `disabled`: Worker is not running
 * - `error`: Worker encountered an error
 */
export type WorkerStatus =
  | 'initializing'
  | 'idle'
  | 'working'
  | 'paused'
  | 'gaming'
  | 'constraintviolation'
  | 'draining'
  | 'disabled'
  | 'error';

export type PauseReason =
  | { type: 'gameDetected'; processName: string; windowTitle: string | null }
  | { type: 'scheduledDowntime' }
  | { type: 'temperatureLimit'; current: number; limit: number }
  | { type: 'userManualPause' }
  | { type: 'networkDisconnected' }
  | { type: 'insufficientVram' }
  | { type: 'fullscreenAppDetected'; appName: string | null };

/**
 * Current job being processed by the worker.
 * This is always present when status === 'working'.
 */
export interface CurrentJob {
  id: string;
  step: number;
  totalSteps: number;
  jobType: string;
  startedAt: number;
}

/**
 * Gaming mode data - always present when status === 'gaming'
 */
export interface GamingModeData {
  /** When gaming mode expires (Unix ms) */
  expiresAt: number;
  /** Whether user has requested pause during gaming */
  pendingPause: boolean;
}

// =============================================================================
// DISCRIMINATED UNION TYPES - TypeScript can narrow these automatically
// =============================================================================

/**
 * Worker state when idle - ready to accept jobs.
 * No job, no gaming mode, no pause flag set.
 */
export interface WorkerStateIdle {
  status: 'idle';
  currentJob: null;
  isPaused: false;
  isGamingMode: false;
  gamingModeExpiresAt: null;
  imagesGeneratedToday: number;
  activeTimeTodaySeconds: number;
  lastError: null;
  constraintViolation: null;
}

/**
 * Worker state when working - processing a job.
 * Always has a current job. May have pending pause or gaming mode.
 */
export interface WorkerStateWorking {
  status: 'working';
  currentJob: CurrentJob;
  isPaused: boolean; // true if pause was requested during job
  isGamingMode: boolean; // true if gaming mode was requested during job
  gamingModeExpiresAt: number | null; // set if isGamingMode is true
  imagesGeneratedToday: number;
  activeTimeTodaySeconds: number;
  lastError: null;
  constraintViolation: null;
}

/**
 * Worker state when paused - manually paused by user.
 * No job, pause flag is true.
 */
export interface WorkerStatePaused {
  status: 'paused';
  currentJob: null;
  isPaused: true;
  isGamingMode: false;
  gamingModeExpiresAt: null;
  imagesGeneratedToday: number;
  activeTimeTodaySeconds: number;
  lastError: null;
  constraintViolation: null;
}

/**
 * Worker state when in gaming mode - time-limited pause.
 * Always has gaming mode data with expiration.
 */
export interface WorkerStateGaming {
  status: 'gaming';
  currentJob: null;
  isPaused: boolean; // true if pause was requested during gaming
  isGamingMode: true;
  gamingModeExpiresAt: number; // always present in gaming state
  imagesGeneratedToday: number;
  activeTimeTodaySeconds: number;
  lastError: null;
  constraintViolation: null;
}

/**
 * Worker state when in constraint violation - hardware safety pause.
 * Always has constraint violation data.
 */
export interface WorkerStateConstraintViolation {
  status: 'constraintviolation';
  currentJob: null;
  isPaused: boolean; // underlying pause state
  isGamingMode: boolean; // underlying gaming mode state
  gamingModeExpiresAt: number | null; // set if isGamingMode is true
  imagesGeneratedToday: number;
  activeTimeTodaySeconds: number;
  lastError: null;
  constraintViolation: ConstraintViolationStatus;
}

/**
 * Worker state when disabled - not running.
 */
export interface WorkerStateDisabled {
  status: 'disabled';
  currentJob: null;
  isPaused: false;
  isGamingMode: false;
  gamingModeExpiresAt: null;
  imagesGeneratedToday: number;
  activeTimeTodaySeconds: number;
  lastError: null;
  constraintViolation: null;
}

/**
 * Worker state when in error - needs recovery.
 * Always has error message.
 */
export interface WorkerStateError {
  status: 'error';
  currentJob: null;
  isPaused: boolean; // underlying pause state to restore after error
  isGamingMode: false;
  gamingModeExpiresAt: null;
  imagesGeneratedToday: number;
  activeTimeTodaySeconds: number;
  lastError: string; // always present in error state
  constraintViolation: null;
}

/**
 * Worker state when draining - no new jobs accepted, current job finishing.
 * Has drainStartedAt and drainTimeoutSeconds for ETA computation.
 */
export interface WorkerStateDraining {
  status: 'draining';
  currentJob: CurrentJob | null;
  isPaused: boolean;
  isGamingMode: false;
  gamingModeExpiresAt: null;
  imagesGeneratedToday: number;
  activeTimeTodaySeconds: number;
  lastError: null;
  constraintViolation: null;
}

/**
 * Worker state when initializing - frontend-only state during app startup.
 */
export interface WorkerStateInitializing {
  status: 'initializing';
  currentJob: null;
  isPaused: false;
  isGamingMode: false;
  gamingModeExpiresAt: null;
  imagesGeneratedToday: number;
  activeTimeTodaySeconds: number;
  lastError: null;
  constraintViolation: null;
}

/**
 * Discriminated union of all worker states.
 * TypeScript can narrow this automatically based on the status field.
 *
 * @example
 * ```typescript
 * function handleWorkerState(state: WorkerStateUnion) {
 *   switch (state.status) {
 *     case 'idle':
 *       // state is narrowed to WorkerStateIdle
 *       // state.currentJob is null (known at compile time)
 *       break;
 *     case 'working':
 *       // state is narrowed to WorkerStateWorking
 *       // state.currentJob is CurrentJob (known at compile time)
 *       console.log(`Processing job ${state.currentJob.id}`);
 *       break;
 *     case 'gaming':
 *       // state is narrowed to WorkerStateGaming
 *       // state.gamingModeExpiresAt is number (known at compile time)
 *       const remaining = state.gamingModeExpiresAt - Date.now();
 *       break;
 *     case 'error':
 *       // state is narrowed to WorkerStateError
 *       // state.lastError is string (known at compile time)
 *       console.error(state.lastError);
 *       break;
 *   }
 * }
 * ```
 */
export type WorkerStateUnion =
  | WorkerStateIdle
  | WorkerStateWorking
  | WorkerStatePaused
  | WorkerStateGaming
  | WorkerStateConstraintViolation
  | WorkerStateDraining
  | WorkerStateDisabled
  | WorkerStateError
  | WorkerStateInitializing;

// =============================================================================
// LEGACY COMPATIBILITY - Flat WorkerState interface
// =============================================================================

/**
 * Legacy flat worker state interface.
 * Kept for backward compatibility - new code should use WorkerStateUnion.
 *
 * @deprecated Use WorkerStateUnion for better type safety with discriminated unions.
 */
export interface WorkerStateLegacy {
  status: WorkerStatus;
  currentJob: CurrentJob | null;
  isPaused: boolean;
  isGamingMode: boolean;
  gamingModeExpiresAt: number | null;
  imagesGeneratedToday: number;
  activeTimeTodaySeconds: number;
  lastError: string | null;
  constraintViolation: ConstraintViolationStatus | null;
}

// Type alias for backward compatibility
export type WorkerState = WorkerStateLegacy;

// =============================================================================
// ADDITIONAL WORKER TYPES
// =============================================================================

export interface JobProgress {
  jobId: string;
  modelId: string;
  step: number;
  totalSteps: number;
  startedAt: number;
}

export type Weekday =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export interface TimeRange {
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
}

export interface UserSchedule {
  enabled: boolean;
  enabledDays: Weekday[];
  activeHours: TimeRange | null;
  onlyWhenIdle: boolean;
  onlyOnAcPower: boolean;
}

export interface ResourceConstraints {
  maxGpuTempCelsius: number;
  maxGpuUtilization: number;
  maxVramPercent: number;
  maxDiskGb: number;
  maxBandwidthMbps: number | null;
}

export type OperationMode = 'gamer' | 'maximum' | 'scheduled' | 'manual';

/**
 * Daily stats snapshot for historical tracking.
 * Date is stored as YYYY-MM-DD string in user's local timezone.
 */
export interface DailyStatsSnapshot {
  /** Date in YYYY-MM-DD format (user's local timezone) */
  date: string;
  /** Number of images generated on this day */
  imagesGenerated: number;
  /** Active work time in seconds */
  activeTimeSeconds: number;
  /** Timestamp when this snapshot was finalized */
  finalizedAt: number;
}

/**
 * Configuration for daily stats reset behavior
 */
export interface DailyStatsConfig {
  /** User's timezone identifier (e.g., 'America/Los_Angeles') - derived from browser */
  timezone: string;
  /** Last date stats were reset (YYYY-MM-DD in user's local timezone) */
  lastResetDate: string;
  /** Timestamp of last reset check (used to detect clock changes) */
  lastResetCheckTimestamp: number;
}
