/**
 * Worker Domain - Validation & Type Guards
 *
 * This file contains type guards for runtime type narrowing
 * and state validation utilities.
 */

import type {
  WorkerStatus,
  WorkerStateLegacy,
  WorkerStateUnion,
  WorkerStateIdle,
  WorkerStateWorking,
  WorkerStatePaused,
  WorkerStateGaming,
  WorkerStateConstraintViolation,
  WorkerStateDisabled,
  WorkerStateError,
  WorkerStateInitializing,
  JobProgress,
} from './types';

// =============================================================================
// TYPE GUARDS - For runtime narrowing when needed
// =============================================================================

/**
 * Type guard to check if worker is in idle state.
 */
export function isWorkerIdle(state: WorkerStateLegacy): state is WorkerStateIdle {
  return state.status === 'idle';
}

/**
 * Type guard to check if worker is working.
 */
export function isWorkerWorking(state: WorkerStateLegacy): state is WorkerStateWorking {
  return state.status === 'working' && state.currentJob !== null;
}

/**
 * Type guard to check if worker is paused.
 */
export function isWorkerPaused(state: WorkerStateLegacy): state is WorkerStatePaused {
  return state.status === 'paused';
}

/**
 * Type guard to check if worker is in gaming mode.
 */
export function isWorkerGaming(state: WorkerStateLegacy): state is WorkerStateGaming {
  return state.status === 'gaming' && state.gamingModeExpiresAt !== null;
}

/**
 * Type guard to check if worker is in constraint violation.
 */
export function isWorkerConstraintViolation(
  state: WorkerStateLegacy
): state is WorkerStateConstraintViolation {
  return state.status === 'constraintviolation' && state.constraintViolation !== null;
}

/**
 * Type guard to check if worker is disabled.
 */
export function isWorkerDisabled(state: WorkerStateLegacy): state is WorkerStateDisabled {
  return state.status === 'disabled';
}

/**
 * Type guard to check if worker is in error state.
 */
export function isWorkerError(state: WorkerStateLegacy): state is WorkerStateError {
  return state.status === 'error' && state.lastError !== null;
}

/**
 * Type guard to check if worker is initializing.
 */
export function isWorkerInitializing(state: WorkerStateLegacy): state is WorkerStateInitializing {
  return state.status === 'initializing';
}

/**
 * Convert a legacy worker state to the discriminated union type.
 * Returns the appropriately narrowed type based on the status.
 */
export function toWorkerStateUnion(state: WorkerStateLegacy): WorkerStateUnion {
  switch (state.status) {
    case 'idle':
      return state as WorkerStateIdle;
    case 'working':
      if (state.currentJob === null) {
        // Invalid state - recover to idle
        return { ...state, status: 'idle', currentJob: null } as WorkerStateIdle;
      }
      return state as WorkerStateWorking;
    case 'paused':
      return state as WorkerStatePaused;
    case 'gaming':
      if (state.gamingModeExpiresAt === null) {
        // Invalid state - recover to idle or paused
        if (state.isPaused) {
          return { ...state, status: 'paused' } as WorkerStatePaused;
        }
        return { ...state, status: 'idle' } as WorkerStateIdle;
      }
      return state as WorkerStateGaming;
    case 'constraintviolation':
      return state as WorkerStateConstraintViolation;
    case 'disabled':
      return state as WorkerStateDisabled;
    case 'error':
      return state as WorkerStateError;
    case 'initializing':
    default:
      return state as WorkerStateInitializing;
  }
}

// =============================================================================
// STATE INVARIANTS AND VALIDATION
// =============================================================================

/**
 * Represents a violation of worker state invariants.
 * These should never occur in normal operation but can help detect bugs.
 */
export type StateInvariantViolation =
  | 'gamingStatusWithoutFlag' // status === 'gaming' but isGamingMode === false
  | 'gamingModeWithoutExpiration' // isGamingMode === true but gamingModeUntil is null
  | 'pausedStatusWithoutFlag' // status === 'paused' but isPaused === false
  | 'workingStatusWithoutJob' // status === 'working' but currentJob is null
  | 'idleStatusWithPausedFlag'; // status === 'idle' but isPaused === true

/**
 * State validity table for reference:
 *
 * | status             | isPaused | isGamingMode | Valid? | Notes                           |
 * |--------------------|----------|--------------|--------|---------------------------------|
 * | idle               | false    | false        | ✓      | Normal idle state               |
 * | idle               | true     | false        | ✗      | Should be 'paused'              |
 * | working            | false    | false        | ✓      | Normal working state            |
 * | working            | true     | false        | ✓      | Pause pending after job         |
 * | working            | false    | true         | ✓      | Gaming pending after job        |
 * | paused             | true     | false        | ✓      | Normal paused state             |
 * | paused             | false    | false        | ✗      | Invariant violation             |
 * | gaming             | false    | true         | ✓      | Normal gaming mode              |
 * | gaming             | true     | true         | ✓      | Will return to paused           |
 * | gaming             | false    | false        | ✗      | Invariant violation             |
 * | constraintviolation| any      | any          | ✓      | Hardware safety override        |
 * | disabled           | any      | any          | ✓      | Worker not running              |
 * | error              | any      | any          | ✓      | Worker in error state           |
 */

/**
 * Validate worker state invariants and return any violations found.
 *
 * @param status - Current worker status
 * @param isPaused - Whether worker is manually paused
 * @param isGamingMode - Whether gaming mode is active
 * @param gamingModeUntil - Gaming mode expiration timestamp (or null)
 * @param currentJob - Current job being processed (or null)
 * @returns Array of invariant violations found (empty = valid state)
 */
export function validateWorkerStateInvariants(
  status: WorkerStatus,
  isPaused: boolean,
  isGamingMode: boolean,
  gamingModeUntil: number | null,
  currentJob: JobProgress | null
): StateInvariantViolation[] {
  const violations: StateInvariantViolation[] = [];

  // Gaming status requires gaming mode flag
  if (status === 'gaming' && !isGamingMode) {
    violations.push('gamingStatusWithoutFlag');
  }

  // Gaming mode requires expiration timestamp
  if (isGamingMode && gamingModeUntil === null) {
    violations.push('gamingModeWithoutExpiration');
  }

  // Paused status requires paused flag
  if (status === 'paused' && !isPaused) {
    violations.push('pausedStatusWithoutFlag');
  }

  // Working status requires a current job
  if (status === 'working' && currentJob === null) {
    violations.push('workingStatusWithoutJob');
  }

  // Idle status with paused flag is inconsistent
  if (status === 'idle' && isPaused) {
    violations.push('idleStatusWithPausedFlag');
  }

  return violations;
}
