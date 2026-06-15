/**
 * P2P Retry Logic
 *
 * Implements exponential backoff and retry strategies for P2P connections.
 */

import {
  P2PError,
  P2PErrorCode,
  P2PRecoveryAction,
  createP2PError,
  ConnectionError,
} from './errors';

/**
 * Retry configuration options.
 */
export interface RetryConfig {
  /** Maximum number of retry attempts */
  maxAttempts: number;
  /** Initial delay in milliseconds */
  initialDelayMs: number;
  /** Maximum delay in milliseconds */
  maxDelayMs: number;
  /** Backoff multiplier (e.g., 2 for exponential) */
  backoffMultiplier: number;
  /** Add random jitter to delays */
  jitter: boolean;
  /** Jitter factor (0.0 - 1.0) */
  jitterFactor: number;
  /** Timeout for each attempt in milliseconds */
  attemptTimeoutMs?: number;
  /** Function to determine if error is retryable */
  isRetryable?: (error: P2PError) => boolean;
}

/**
 * Default retry configuration.
 */
export const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxAttempts: 5,
  initialDelayMs: 1000,
  maxDelayMs: 30000,
  backoffMultiplier: 2,
  jitter: true,
  jitterFactor: 0.3,
  attemptTimeoutMs: 30000,
};

/**
 * Aggressive retry config for critical operations.
 */
export const AGGRESSIVE_RETRY_CONFIG: RetryConfig = {
  maxAttempts: 10,
  initialDelayMs: 500,
  maxDelayMs: 60000,
  backoffMultiplier: 1.5,
  jitter: true,
  jitterFactor: 0.2,
  attemptTimeoutMs: 60000,
};

/**
 * Light retry config for non-critical operations.
 */
export const LIGHT_RETRY_CONFIG: RetryConfig = {
  maxAttempts: 3,
  initialDelayMs: 500,
  maxDelayMs: 5000,
  backoffMultiplier: 2,
  jitter: true,
  jitterFactor: 0.3,
  attemptTimeoutMs: 10000,
};

/**
 * Retry attempt information.
 */
export interface RetryAttempt {
  /** Attempt number (1-based) */
  attempt: number;
  /** Total attempts allowed */
  maxAttempts: number;
  /** Delay before this attempt (0 for first) */
  delayMs: number;
  /** Error from previous attempt (undefined for first) */
  previousError?: P2PError;
}

/**
 * Retry result.
 */
export interface RetryResult<T> {
  /** Whether the operation succeeded */
  success: boolean;
  /** Result value if successful */
  value?: T;
  /** Final error if failed */
  error?: P2PError;
  /** Total attempts made */
  totalAttempts: number;
  /** Total time spent in milliseconds */
  totalTimeMs: number;
  /** All errors encountered */
  errors: P2PError[];
}

/**
 * Callback types for retry events.
 */
export interface RetryCallbacks<T> {
  /** Called before each retry attempt */
  onRetry?: (attempt: RetryAttempt) => void;
  /** Called when an attempt fails */
  onAttemptFailed?: (error: P2PError, attempt: RetryAttempt) => void;
  /** Called when operation succeeds */
  onSuccess?: (value: T, totalAttempts: number) => void;
  /** Called when all retries exhausted */
  onExhausted?: (errors: P2PError[]) => void;
}

/**
 * Calculate delay for a given attempt with exponential backoff.
 */
export function calculateDelay(
  attempt: number,
  config: RetryConfig
): number {
  // First attempt has no delay
  if (attempt <= 1) return 0;

  // Calculate exponential delay
  let delay = config.initialDelayMs * Math.pow(config.backoffMultiplier, attempt - 2);

  // Cap at max delay
  delay = Math.min(delay, config.maxDelayMs);

  // Add jitter if enabled
  if (config.jitter) {
    const jitterRange = delay * config.jitterFactor;
    const jitter = (Math.random() * 2 - 1) * jitterRange; // -jitterRange to +jitterRange
    delay = Math.max(config.initialDelayMs / 2, delay + jitter);
  }

  return Math.round(delay);
}

/**
 * Sleep for a given duration.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Wrap a promise with a timeout.
 */
function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  errorMessage: string = 'Operation timed out'
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new ConnectionError(errorMessage, P2PErrorCode.CONNECTION_TIMEOUT));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

/**
 * Default function to check if an error is retryable.
 */
function defaultIsRetryable(error: P2PError): boolean {
  // Check if error indicates it's retryable
  if (!error.retryable) return false;

  // Check recovery action
  const retryableActions = [
    P2PRecoveryAction.RETRY,
    P2PRecoveryAction.RECONNECT,
    P2PRecoveryAction.REFRESH_CREDENTIALS,
  ];

  return retryableActions.includes(error.recoveryAction);
}

/**
 * Retry an async operation with exponential backoff.
 */
export async function retryWithBackoff<T>(
  operation: () => Promise<T>,
  config: Partial<RetryConfig> = {},
  callbacks: RetryCallbacks<T> = {}
): Promise<RetryResult<T>> {
  const fullConfig: RetryConfig = { ...DEFAULT_RETRY_CONFIG, ...config };
  const isRetryable = fullConfig.isRetryable ?? defaultIsRetryable;

  const errors: P2PError[] = [];
  const startTime = Date.now();
  let attempt = 0;

  while (attempt < fullConfig.maxAttempts) {
    attempt++;

    const delayMs = calculateDelay(attempt, fullConfig);
    const attemptInfo: RetryAttempt = {
      attempt,
      maxAttempts: fullConfig.maxAttempts,
      delayMs,
      previousError: errors[errors.length - 1],
    };

    // Wait before retry (except first attempt)
    if (delayMs > 0) {
      await sleep(delayMs);
    }

    // Notify retry callback
    callbacks.onRetry?.(attemptInfo);

    try {
      // Execute operation with optional timeout
      let result: T;
      if (fullConfig.attemptTimeoutMs) {
        result = await withTimeout(
          operation(),
          fullConfig.attemptTimeoutMs,
          `Operation timed out after ${fullConfig.attemptTimeoutMs}ms (attempt ${attempt})`
        );
      } else {
        result = await operation();
      }

      // Success
      callbacks.onSuccess?.(result, attempt);

      return {
        success: true,
        value: result,
        totalAttempts: attempt,
        totalTimeMs: Date.now() - startTime,
        errors,
      };
    } catch (error) {
      const p2pError = createP2PError(error, P2PErrorCode.CONNECTION_FAILED);
      errors.push(p2pError);

      callbacks.onAttemptFailed?.(p2pError, attemptInfo);

      // Check if we should retry
      if (!isRetryable(p2pError)) {
        break;
      }
    }
  }

  // All retries exhausted
  callbacks.onExhausted?.(errors);

  const lastError = errors[errors.length - 1] ?? new P2PError(
    'Unknown error',
    P2PErrorCode.CONNECTION_FAILED
  );

  return {
    success: false,
    error: lastError,
    totalAttempts: attempt,
    totalTimeMs: Date.now() - startTime,
    errors,
  };
}

/**
 * Circuit breaker states.
 */
export enum CircuitState {
  CLOSED = 'closed',
  OPEN = 'open',
  HALF_OPEN = 'half_open',
}

/**
 * Circuit breaker configuration.
 */
export interface CircuitBreakerConfig {
  /** Failure threshold to open circuit */
  failureThreshold: number;
  /** Time window for counting failures (ms) */
  failureWindowMs: number;
  /** Time to wait before testing (ms) */
  resetTimeoutMs: number;
  /** Success threshold to close circuit from half-open */
  successThreshold: number;
}

/**
 * Default circuit breaker config.
 */
export const DEFAULT_CIRCUIT_BREAKER_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 5,
  failureWindowMs: 60000,
  resetTimeoutMs: 30000,
  successThreshold: 2,
};

/**
 * Circuit breaker for preventing repeated failures.
 */
export class CircuitBreaker {
  private state: CircuitState = CircuitState.CLOSED;
  private failures: number[] = [];
  private lastFailureTime: number = 0;
  private successCount: number = 0;
  private config: CircuitBreakerConfig;

  constructor(config: Partial<CircuitBreakerConfig> = {}) {
    this.config = { ...DEFAULT_CIRCUIT_BREAKER_CONFIG, ...config };
  }

  /**
   * Get current state.
   */
  getState(): CircuitState {
    this.updateState();
    return this.state;
  }

  /**
   * Check if operation is allowed.
   */
  isAllowed(): boolean {
    this.updateState();
    return this.state !== CircuitState.OPEN;
  }

  /**
   * Record a successful operation.
   */
  recordSuccess(): void {
    if (this.state === CircuitState.HALF_OPEN) {
      this.successCount++;
      if (this.successCount >= this.config.successThreshold) {
        this.state = CircuitState.CLOSED;
        this.failures = [];
        this.successCount = 0;
      }
    } else {
      this.failures = [];
      this.successCount = 0;
    }
  }

  /**
   * Record a failed operation.
   */
  recordFailure(): void {
    const now = Date.now();
    this.failures.push(now);
    this.lastFailureTime = now;

    // Clean old failures
    const cutoff = now - this.config.failureWindowMs;
    this.failures = this.failures.filter((t) => t >= cutoff);

    // Check if threshold exceeded
    if (this.failures.length >= this.config.failureThreshold) {
      this.state = CircuitState.OPEN;
      this.successCount = 0;
    }
  }

  /**
   * Force reset the circuit breaker.
   */
  reset(): void {
    this.state = CircuitState.CLOSED;
    this.failures = [];
    this.lastFailureTime = 0;
    this.successCount = 0;
  }

  private updateState(): void {
    if (this.state === CircuitState.OPEN) {
      const timeSinceLastFailure = Date.now() - this.lastFailureTime;
      if (timeSinceLastFailure >= this.config.resetTimeoutMs) {
        this.state = CircuitState.HALF_OPEN;
        this.successCount = 0;
      }
    }
  }
}

/**
 * Retry manager for managing multiple retryable operations.
 */
export class RetryManager {
  private configs: Map<string, RetryConfig> = new Map();
  private circuitBreakers: Map<string, CircuitBreaker> = new Map();

  /**
   * Set retry config for an operation type.
   */
  setConfig(operationType: string, config: Partial<RetryConfig>): void {
    this.configs.set(operationType, { ...DEFAULT_RETRY_CONFIG, ...config });
  }

  /**
   * Get retry config for an operation type.
   */
  getConfig(operationType: string): RetryConfig {
    return this.configs.get(operationType) ?? DEFAULT_RETRY_CONFIG;
  }

  /**
   * Get or create circuit breaker for an operation type.
   */
  getCircuitBreaker(operationType: string): CircuitBreaker {
    if (!this.circuitBreakers.has(operationType)) {
      this.circuitBreakers.set(operationType, new CircuitBreaker());
    }
    return this.circuitBreakers.get(operationType)!;
  }

  /**
   * Execute operation with retry and circuit breaker.
   */
  async execute<T>(
    operationType: string,
    operation: () => Promise<T>,
    callbacks?: RetryCallbacks<T>
  ): Promise<RetryResult<T>> {
    const circuitBreaker = this.getCircuitBreaker(operationType);

    // Check circuit breaker
    if (!circuitBreaker.isAllowed()) {
      return {
        success: false,
        error: new ConnectionError(
          'Circuit breaker is open - too many recent failures',
          P2PErrorCode.CONNECTION_FAILED,
          { context: { operationType, state: circuitBreaker.getState() } }
        ),
        totalAttempts: 0,
        totalTimeMs: 0,
        errors: [],
      };
    }

    const config = this.getConfig(operationType);
    const result = await retryWithBackoff(operation, config, callbacks);

    // Update circuit breaker
    if (result.success) {
      circuitBreaker.recordSuccess();
    } else {
      circuitBreaker.recordFailure();
    }

    return result;
  }

  /**
   * Reset all circuit breakers.
   */
  resetAll(): void {
    for (const breaker of this.circuitBreakers.values()) {
      breaker.reset();
    }
  }
}

/**
 * Create a default retry manager instance.
 */
export function createRetryManager(): RetryManager {
  const manager = new RetryManager();

  // Configure different operation types
  manager.setConfig('connect', AGGRESSIVE_RETRY_CONFIG);
  manager.setConfig('signaling', DEFAULT_RETRY_CONFIG);
  manager.setConfig('transfer', LIGHT_RETRY_CONFIG);
  manager.setConfig('api', DEFAULT_RETRY_CONFIG);

  return manager;
}
