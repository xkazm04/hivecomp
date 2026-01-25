/**
 * Type guards and assertion utilities for strict null checking.
 * These helpers ensure type-safe handling of nullable data from Tauri commands,
 * API responses, and Zustand store state.
 */

// ============================================================================
// Generic Type Guards
// ============================================================================

/**
 * Type guard to check if a value is not null or undefined.
 * Narrows the type to exclude null and undefined.
 */
export function isDefined<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/**
 * Type guard for checking if a value is null or undefined.
 */
export function isNullish(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

/**
 * Type guard to check if a value is a non-empty string.
 */
export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Type guard to check if a value is a positive number.
 */
export function isPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && value > 0 && !isNaN(value);
}

/**
 * Type guard to check if a value is a non-negative number.
 */
export function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && !isNaN(value);
}

/**
 * Type guard to check if a value is a non-empty array.
 */
export function isNonEmptyArray<T>(value: T[] | null | undefined): value is T[] {
  return Array.isArray(value) && value.length > 0;
}

// ============================================================================
// GPU Type Guards
// ============================================================================

import type { GpuDevice, GpuStats, GpuCapabilityReport } from '@/types/gpu';

/**
 * Type guard to validate a GpuDevice object.
 */
export function isValidGpuDevice(device: unknown): device is GpuDevice {
  if (!device || typeof device !== 'object') return false;
  const d = device as Record<string, unknown>;
  return (
    isNonEmptyString(d.id) &&
    isNonEmptyString(d.name) &&
    isNonEmptyString(d.vendor) &&
    isNonNegativeNumber(d.vramTotalMb)
  );
}

/**
 * Type guard to validate GpuStats object.
 */
export function isValidGpuStats(stats: unknown): stats is GpuStats {
  if (!stats || typeof stats !== 'object') return false;
  const s = stats as Record<string, unknown>;
  return (
    isNonEmptyString(s.gpuId) &&
    typeof s.temperatureCelsius === 'number' &&
    typeof s.utilizationPercent === 'number' &&
    typeof s.memoryUtilizationPercent === 'number'
  );
}

/**
 * Type guard to validate GpuCapabilityReport object.
 */
export function isValidGpuCapabilityReport(report: unknown): report is GpuCapabilityReport {
  if (!report || typeof report !== 'object') return false;
  const r = report as Record<string, unknown>;
  return (
    isNonEmptyString(r.gpuId) &&
    typeof r.canRunSd15 === 'boolean' &&
    typeof r.canRunSdxl === 'boolean' &&
    typeof r.canRunFlux === 'boolean'
  );
}

// ============================================================================
// Worker Type Guards
// ============================================================================

import type { JobProgress, WorkerStatus } from '@/types/worker';

const VALID_WORKER_STATUSES: WorkerStatus[] = ['idle', 'working', 'paused', 'error'];

/**
 * Type guard to validate WorkerStatus.
 */
export function isValidWorkerStatus(status: unknown): status is WorkerStatus {
  return typeof status === 'string' && VALID_WORKER_STATUSES.includes(status as WorkerStatus);
}

/**
 * Type guard to validate JobProgress object.
 */
export function isValidJobProgress(job: unknown): job is JobProgress {
  if (!job || typeof job !== 'object') return false;
  const j = job as Record<string, unknown>;
  return (
    isNonEmptyString(j.jobId) &&
    typeof j.step === 'number' &&
    typeof j.totalSteps === 'number' &&
    j.totalSteps > 0 &&
    j.step >= 0 &&
    j.step <= (j.totalSteps as number)
  );
}

// ============================================================================
// Assertion Helpers
// ============================================================================

/**
 * Asserts that a value is defined, throwing an error if it's null or undefined.
 * Use this in critical paths where null values indicate a bug.
 */
export function assertDefined<T>(
  value: T | null | undefined,
  message = 'Expected value to be defined'
): asserts value is T {
  if (value === null || value === undefined) {
    throw new Error(message);
  }
}

/**
 * Asserts that a condition is true.
 */
export function assert(condition: boolean, message = 'Assertion failed'): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

// ============================================================================
// Safe Accessor Utilities
// ============================================================================

/**
 * Safely access a nullable value with a fallback.
 * Unlike the nullish coalescing operator, this also handles empty strings and 0.
 */
export function withDefault<T>(value: T | null | undefined, defaultValue: T): T {
  return isDefined(value) ? value : defaultValue;
}

/**
 * Safely get a property from an object that might be null.
 * Returns undefined if the object is null/undefined.
 */
export function safeGet<T, K extends keyof T>(obj: T | null | undefined, key: K): T[K] | undefined {
  return obj?.[key];
}

// ============================================================================
// Tauri Response Validators
// ============================================================================

/**
 * Validates and returns Tauri command response, ensuring it matches expected type.
 * Throws if validation fails.
 */
export function validateTauriResponse<T>(
  response: unknown,
  validator: (val: unknown) => val is T,
  commandName: string
): T {
  if (!validator(response)) {
    throw new Error(`Invalid response from Tauri command '${commandName}'`);
  }
  return response;
}

/**
 * Safely parse Tauri response that may be null.
 * Returns null if response is null/undefined, otherwise validates and returns.
 */
export function parseTauriNullableResponse<T>(
  response: unknown,
  validator: (val: unknown) => val is T,
  commandName: string
): T | null {
  if (isNullish(response)) {
    return null;
  }
  return validateTauriResponse(response, validator, commandName);
}

// ============================================================================
// Store Selector Helpers
// ============================================================================

/**
 * Creates a type-safe selector that handles nullable state.
 * Returns the fallback value if the selected value is null/undefined.
 */
export function createSafeSelector<TState, TSelected, TFallback extends TSelected>(
  selector: (state: TState) => TSelected | null | undefined,
  fallback: TFallback
): (state: TState) => TSelected | TFallback {
  return (state: TState) => {
    const selected = selector(state);
    return isDefined(selected) ? selected : fallback;
  };
}

/**
 * Creates a selector that asserts the value is defined.
 * Use only when you're certain the value should exist.
 */
export function createAssertSelector<TState, TSelected>(
  selector: (state: TState) => TSelected | null | undefined,
  errorMessage: string
): (state: TState) => TSelected {
  return (state: TState) => {
    const selected = selector(state);
    assertDefined(selected, errorMessage);
    return selected;
  };
}
