/**
 * Constraint violation type - what kind of constraint was exceeded
 */
export type ConstraintViolationType = 'temperature_exceeded' | 'gpu_utilization_exceeded';

/**
 * Enforcement action taken when constraint is violated
 */
export type EnforcementAction = 'none' | 'warning' | 'throttled' | 'paused';

/**
 * Current constraint violation status
 */
export interface ConstraintViolationStatus {
  /** Whether any constraint is currently violated */
  isViolated: boolean;
  /** Type of violation (if any) */
  violationType: ConstraintViolationType | null;
  /** Current enforcement action being taken */
  enforcementAction: EnforcementAction;
  /** Current value that triggered violation (temperature in °C or utilization %) */
  currentValue: number | null;
  /** Threshold that was exceeded */
  thresholdValue: number | null;
  /** Resume threshold (with hysteresis applied) */
  resumeThreshold: number | null;
  /** Timestamp when violation started (Unix ms) */
  violationStartedAt: number | null;
  /** Seconds remaining in grace period (0 if grace period expired) */
  gracePeriodRemainingSeconds: number;
  /** Human-readable description of current status */
  statusMessage: string;
}

/**
 * Configuration for constraint enforcement behavior
 */
export interface ConstraintEnforcementConfig {
  /** Grace period in seconds before enforcement kicks in after violation detected */
  gracePeriodSeconds: number;
  /** Hysteresis offset for temperature (resume at max_temp - hysteresis) */
  temperatureHysteresisCelsius: number;
  /** Hysteresis offset for GPU utilization percentage */
  gpuUtilizationHysteresisPercent: number;
  /** Warning threshold as percentage of limit (e.g., 90 means warn at 90% of limit) */
  warningThresholdPercent: number;
  /** Whether to abort current job on violation or let it finish */
  abortCurrentJobOnViolation: boolean;
  /** Minimum seconds between violation checks */
  checkIntervalSeconds: number;
}

/**
 * Result of a constraint check
 */
export interface ConstraintCheckResult {
  /** Whether constraints are satisfied */
  constraintsSatisfied: boolean;
  /** Type of violation if any */
  violationType: ConstraintViolationType | null;
  /** Recommended action based on current state */
  recommendedAction: EnforcementAction;
  /** Current temperature reading */
  currentTemperature: number | null;
  /** Current GPU utilization reading */
  currentGpuUtilization: number | null;
  /** Whether this is a new violation (just started) */
  isNewViolation: boolean;
  /** Whether we can resume from previous violation */
  canResume: boolean;
}

/**
 * Extended worker constraints with enforcement configuration
 */
export interface WorkerConstraintsExtended {
  /** Maximum GPU utilization percentage (0-100) */
  maxGpuPercent: number;
  /** Maximum GPU temperature in Celsius */
  maxTemperature: number;
  /** Whether to auto-pause during fullscreen apps */
  pauseOnFullscreen: boolean;
  /** Process names to pause for (e.g., game executables) */
  pauseForProcesses: string[];
  /** Grace period in seconds before enforcement kicks in */
  gracePeriodSeconds: number;
  /** Temperature hysteresis (resume at max_temp - hysteresis) */
  temperatureHysteresisCelsius: number;
  /** GPU utilization hysteresis */
  gpuUtilizationHysteresisPercent: number;
  /** Whether to abort current job on violation */
  abortJobOnViolation: boolean;
}
