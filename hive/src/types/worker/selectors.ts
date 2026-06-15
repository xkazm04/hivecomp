/**
 * Worker Domain - Selectors & Derived Data
 *
 * This file contains functions for deriving data from worker state.
 * These are pure functions that compute derived values.
 */

import type { WorkerStatus } from './types';

/**
 * Check if gaming mode has expired.
 *
 * @param isGamingMode - Whether gaming mode is active
 * @param gamingModeUntil - Gaming mode expiration timestamp (or null)
 * @returns true if gaming mode is active and has expired
 */
export function isGamingModeExpired(
  isGamingMode: boolean,
  gamingModeUntil: number | null
): boolean {
  if (!isGamingMode) return false;
  if (gamingModeUntil === null) return true; // Missing expiration = expired
  return Date.now() > gamingModeUntil;
}

/**
 * Determine the next status when gaming mode expires.
 *
 * @param isPaused - Whether the worker is also manually paused
 * @returns The status to transition to
 */
export function getStatusAfterGamingExpires(isPaused: boolean): WorkerStatus {
  return isPaused ? 'paused' : 'idle';
}

/**
 * Check if worker is in any pause-like state.
 * Useful for UI to show pause indicators consistently.
 */
export function isEffectivelyPaused(status: WorkerStatus): boolean {
  return status === 'paused' || status === 'gaming' || status === 'constraintviolation';
}

/**
 * Check if worker can accept new jobs.
 * Draining workers explicitly do not accept new jobs even though they may have
 * an in-flight one finishing.
 */
export function canAcceptJobs(status: WorkerStatus): boolean {
  return status === 'idle';
}

/**
 * Check if worker is gracefully draining (finishing current job, then going offline).
 */
export function isDraining(status: WorkerStatus): boolean {
  return status === 'draining';
}

/**
 * Check if worker is in an active state (working or idle and ready).
 */
export function isWorkerActive(status: WorkerStatus): boolean {
  return status === 'idle' || status === 'working';
}

/**
 * Check if worker needs attention (error or constraint violation).
 */
export function needsAttention(status: WorkerStatus): boolean {
  return status === 'error' || status === 'constraintviolation';
}

/**
 * Check if worker is in a transitional state.
 */
export function isTransitionalState(status: WorkerStatus): boolean {
  return status === 'initializing';
}

/**
 * Get remaining gaming mode time in milliseconds.
 * Returns 0 if not in gaming mode or already expired.
 */
export function getGamingModeRemainingMs(
  isGamingMode: boolean,
  gamingModeExpiresAt: number | null
): number {
  if (!isGamingMode || gamingModeExpiresAt === null) return 0;
  const remaining = gamingModeExpiresAt - Date.now();
  return Math.max(0, remaining);
}

/**
 * Calculate job completion percentage.
 */
export function getJobCompletionPercent(step: number, totalSteps: number): number {
  if (totalSteps <= 0) return 0;
  return Math.min(100, Math.round((step / totalSteps) * 100));
}

/**
 * Get elapsed time since job started in milliseconds.
 */
export function getJobElapsedMs(startedAt: number): number {
  return Math.max(0, Date.now() - startedAt);
}
