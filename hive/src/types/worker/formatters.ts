/**
 * Worker Domain - Formatters & Display Helpers
 *
 * This file contains functions for formatting worker data for display.
 */

import type { WorkerStatus, OperationMode, Weekday } from './types';

/**
 * Get human-readable label for worker status.
 */
export function formatWorkerStatus(status: WorkerStatus): string {
  switch (status) {
    case 'initializing':
      return 'Initializing';
    case 'idle':
      return 'Idle';
    case 'working':
      return 'Working';
    case 'paused':
      return 'Paused';
    case 'gaming':
      return 'Gaming Mode';
    case 'constraintviolation':
      return 'Constraint Violation';
    case 'draining':
      return 'Draining';
    case 'disabled':
      return 'Disabled';
    case 'error':
      return 'Error';
    default:
      return 'Unknown';
  }
}

/**
 * Get short description for worker status.
 */
export function getStatusDescription(status: WorkerStatus): string {
  switch (status) {
    case 'initializing':
      return 'Starting up...';
    case 'idle':
      return 'Ready for jobs';
    case 'working':
      return 'Processing job';
    case 'paused':
      return 'Manually paused';
    case 'gaming':
      return 'Paused for gaming';
    case 'constraintviolation':
      return 'Hardware limit exceeded';
    case 'draining':
      return 'Finishing current job, then going offline';
    case 'disabled':
      return 'Not running';
    case 'error':
      return 'Error occurred';
    default:
      return 'Unknown state';
  }
}

/**
 * Get color for worker status (for UI indicators).
 */
export function getStatusColor(status: WorkerStatus): string {
  switch (status) {
    case 'idle':
      return 'green';
    case 'working':
      return 'blue';
    case 'paused':
      return 'yellow';
    case 'gaming':
      return 'purple';
    case 'constraintviolation':
      return 'orange';
    case 'draining':
      return 'amber';
    case 'disabled':
      return 'gray';
    case 'error':
      return 'red';
    case 'initializing':
      return 'gray';
    default:
      return 'gray';
  }
}

/**
 * Format operation mode for display.
 */
export function formatOperationMode(mode: OperationMode): string {
  switch (mode) {
    case 'gamer':
      return 'Gamer Mode';
    case 'maximum':
      return 'Maximum Earnings';
    case 'scheduled':
      return 'Scheduled';
    case 'manual':
      return 'Manual Control';
    default:
      return 'Unknown';
  }
}

/**
 * Get description for operation mode.
 */
export function getOperationModeDescription(mode: OperationMode): string {
  switch (mode) {
    case 'gamer':
      return 'Auto-pauses when gaming is detected';
    case 'maximum':
      return 'Runs continuously for maximum earnings';
    case 'scheduled':
      return 'Runs according to your schedule';
    case 'manual':
      return 'You control when to run';
    default:
      return '';
  }
}

/**
 * Format weekday for display.
 */
export function formatWeekday(day: Weekday): string {
  return day.charAt(0).toUpperCase() + day.slice(1);
}

/**
 * Format weekday to short form (3 letters).
 */
export function formatWeekdayShort(day: Weekday): string {
  return day.slice(0, 3).charAt(0).toUpperCase() + day.slice(1, 3);
}

/**
 * Format active time duration in human-readable format.
 */
export function formatActiveTime(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`;
  }
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    return `${mins}m`;
  }
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (mins > 0) {
    return `${hours}h ${mins}m`;
  }
  return `${hours}h`;
}

/**
 * Format gaming mode remaining time.
 */
export function formatGamingModeRemaining(expiresAt: number | null): string {
  if (expiresAt === null) return '';

  const remaining = expiresAt - Date.now();
  if (remaining <= 0) return 'Expired';

  const minutes = Math.ceil(remaining / 60000);
  if (minutes < 60) {
    return `${minutes}m remaining`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMins = minutes % 60;
  if (remainingMins > 0) {
    return `${hours}h ${remainingMins}m remaining`;
  }
  return `${hours}h remaining`;
}

/**
 * Format time range for schedule display.
 */
export function formatTimeRange(
  startHour: number,
  startMinute: number,
  endHour: number,
  endMinute: number
): string {
  const formatTime = (hour: number, minute: number): string => {
    const h = hour.toString().padStart(2, '0');
    const m = minute.toString().padStart(2, '0');
    return `${h}:${m}`;
  };

  return `${formatTime(startHour, startMinute)} - ${formatTime(endHour, endMinute)}`;
}

/**
 * Format job progress as a string.
 */
export function formatJobProgress(step: number, totalSteps: number): string {
  return `Step ${step} of ${totalSteps}`;
}

/**
 * Format job elapsed time.
 */
export function formatJobElapsed(startedAt: number): string {
  const elapsed = Date.now() - startedAt;
  const seconds = Math.floor(elapsed / 1000);

  if (seconds < 60) {
    return `${seconds}s`;
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}m ${remainingSeconds}s`;
}
