/**
 * Worker Domain Module
 *
 * This module contains all worker-related types, validation, selectors, and formatters.
 *
 * @example
 * ```typescript
 * // Import types
 * import { WorkerState, WorkerStatus } from '@/types/worker';
 *
 * // Import specific utilities
 * import { isWorkerIdle, validateWorkerStateInvariants } from '@/types/worker/validation';
 * import { formatWorkerStatus, getStatusColor } from '@/types/worker/formatters';
 * import { isEffectivelyPaused, canAcceptJobs } from '@/types/worker/selectors';
 * ```
 */

// Re-export all types
export * from './types';

// Re-export validation utilities
export * from './validation';

// Re-export selectors
export * from './selectors';

// Re-export formatters
export * from './formatters';
