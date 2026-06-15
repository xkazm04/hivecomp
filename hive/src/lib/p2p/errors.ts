/**
 * P2P Error Handling System
 *
 * Comprehensive error types and handling strategies for P2P connections.
 */

/**
 * P2P error codes for categorization.
 */
export enum P2PErrorCode {
  // Connection errors (1xx)
  CONNECTION_FAILED = 100,
  CONNECTION_TIMEOUT = 101,
  CONNECTION_CLOSED = 102,
  ICE_FAILURE = 103,
  SIGNALING_FAILED = 104,
  DATACHANNEL_FAILED = 105,

  // Security errors (2xx)
  CRYPTO_INIT_FAILED = 200,
  KEY_DERIVATION_FAILED = 201,
  ENCRYPTION_FAILED = 202,
  DECRYPTION_FAILED = 203,
  HASH_VERIFICATION_FAILED = 204,
  INVALID_SIGNATURE = 205,

  // Protocol errors (3xx)
  INVALID_MESSAGE = 300,
  UNKNOWN_MESSAGE_TYPE = 301,
  SEQUENCE_MISMATCH = 302,
  CHUNK_MISSING = 303,
  CHUNK_REASSEMBLY_FAILED = 304,
  PROTOCOL_VERSION_MISMATCH = 305,

  // Transfer errors (4xx)
  TRANSFER_TIMEOUT = 400,
  TRANSFER_CANCELLED = 401,
  TRANSFER_INTERRUPTED = 402,
  CHUNK_SIZE_EXCEEDED = 403,
  DATA_CORRUPTED = 404,

  // Server errors (5xx)
  COORDINATOR_UNAVAILABLE = 500,
  COORDINATOR_TIMEOUT = 501,
  WORKER_UNAVAILABLE = 502,
  JOB_NOT_FOUND = 503,
  RATE_LIMITED = 504,

  // Client errors (6xx)
  INVALID_CONFIG = 600,
  NOT_INITIALIZED = 601,
  ALREADY_CONNECTED = 602,
  NOT_CONNECTED = 603,
  INVALID_STATE = 604,
}

/**
 * Severity levels for errors.
 */
export enum P2PErrorSeverity {
  /** Informational - not really an error */
  INFO = 'info',
  /** Warning - recoverable, non-critical */
  WARNING = 'warning',
  /** Error - requires attention */
  ERROR = 'error',
  /** Critical - system failure */
  CRITICAL = 'critical',
}

/**
 * Recovery action suggestions.
 */
export enum P2PRecoveryAction {
  /** No action needed */
  NONE = 'none',
  /** Retry the operation */
  RETRY = 'retry',
  /** Reconnect the P2P connection */
  RECONNECT = 'reconnect',
  /** Fall back to relay mode */
  FALLBACK_RELAY = 'fallback_relay',
  /** Refresh credentials and retry */
  REFRESH_CREDENTIALS = 'refresh_credentials',
  /** Abort and notify user */
  ABORT = 'abort',
}

/**
 * Base P2P error class.
 */
export class P2PError extends Error {
  readonly code: P2PErrorCode;
  readonly severity: P2PErrorSeverity;
  readonly recoveryAction: P2PRecoveryAction;
  readonly retryable: boolean;
  readonly timestamp: number;
  readonly context?: Record<string, unknown>;

  constructor(
    message: string,
    code: P2PErrorCode,
    options?: {
      severity?: P2PErrorSeverity;
      recoveryAction?: P2PRecoveryAction;
      retryable?: boolean;
      context?: Record<string, unknown>;
      cause?: Error;
    }
  ) {
    super(message);
    this.name = 'P2PError';
    this.code = code;
    this.severity = options?.severity ?? this.inferSeverity(code);
    this.recoveryAction = options?.recoveryAction ?? this.inferRecoveryAction(code);
    this.retryable = options?.retryable ?? this.inferRetryable(code);
    this.timestamp = Date.now();
    this.context = options?.context;

    if (options?.cause) {
      this.cause = options.cause;
    }

    // Capture stack trace
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, P2PError);
    }
  }

  private inferSeverity(code: P2PErrorCode): P2PErrorSeverity {
    const criticalCodes = [
      P2PErrorCode.CRYPTO_INIT_FAILED,
      P2PErrorCode.DATA_CORRUPTED,
      P2PErrorCode.HASH_VERIFICATION_FAILED,
    ];

    const warningCodes = [
      P2PErrorCode.CONNECTION_TIMEOUT,
      P2PErrorCode.TRANSFER_TIMEOUT,
      P2PErrorCode.RATE_LIMITED,
    ];

    if (criticalCodes.includes(code)) return P2PErrorSeverity.CRITICAL;
    if (warningCodes.includes(code)) return P2PErrorSeverity.WARNING;
    return P2PErrorSeverity.ERROR;
  }

  private inferRecoveryAction(code: P2PErrorCode): P2PRecoveryAction {
    // Connection errors - try reconnect
    if (code >= 100 && code < 200) {
      return P2PRecoveryAction.RECONNECT;
    }

    // Security errors - abort (can't recover safely)
    if (code >= 200 && code < 300) {
      return P2PRecoveryAction.ABORT;
    }

    // Protocol errors - retry might help
    if (code >= 300 && code < 400) {
      return P2PRecoveryAction.RETRY;
    }

    // Transfer errors - retry or reconnect
    if (code >= 400 && code < 500) {
      if (code === P2PErrorCode.TRANSFER_CANCELLED) {
        return P2PRecoveryAction.NONE;
      }
      return P2PRecoveryAction.RETRY;
    }

    // Server errors
    if (code >= 500 && code < 600) {
      if (code === P2PErrorCode.COORDINATOR_UNAVAILABLE) {
        return P2PRecoveryAction.FALLBACK_RELAY;
      }
      return P2PRecoveryAction.RETRY;
    }

    // Client errors - usually need user action
    return P2PRecoveryAction.NONE;
  }

  private inferRetryable(code: P2PErrorCode): boolean {
    const nonRetryableCodes = [
      P2PErrorCode.CRYPTO_INIT_FAILED,
      P2PErrorCode.INVALID_CONFIG,
      P2PErrorCode.TRANSFER_CANCELLED,
      P2PErrorCode.HASH_VERIFICATION_FAILED,
      P2PErrorCode.DATA_CORRUPTED,
    ];

    return !nonRetryableCodes.includes(code);
  }

  /**
   * Convert to a plain object for serialization.
   */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      severity: this.severity,
      recoveryAction: this.recoveryAction,
      retryable: this.retryable,
      timestamp: this.timestamp,
      context: this.context,
      stack: this.stack,
    };
  }
}

// === Specific error classes ===

/**
 * Connection-related errors.
 */
export class ConnectionError extends P2PError {
  constructor(
    message: string,
    code: P2PErrorCode = P2PErrorCode.CONNECTION_FAILED,
    options?: { context?: Record<string, unknown>; cause?: Error }
  ) {
    super(message, code, {
      ...options,
      recoveryAction: P2PRecoveryAction.RECONNECT,
    });
    this.name = 'ConnectionError';
  }
}

/**
 * Security-related errors.
 */
export class SecurityError extends P2PError {
  constructor(
    message: string,
    code: P2PErrorCode = P2PErrorCode.ENCRYPTION_FAILED,
    options?: { context?: Record<string, unknown>; cause?: Error }
  ) {
    super(message, code, {
      ...options,
      severity: P2PErrorSeverity.CRITICAL,
      recoveryAction: P2PRecoveryAction.ABORT,
      retryable: false,
    });
    this.name = 'SecurityError';
  }
}

/**
 * Protocol-related errors.
 */
export class ProtocolError extends P2PError {
  constructor(
    message: string,
    code: P2PErrorCode = P2PErrorCode.INVALID_MESSAGE,
    options?: { context?: Record<string, unknown>; cause?: Error }
  ) {
    super(message, code, {
      ...options,
      recoveryAction: P2PRecoveryAction.RETRY,
    });
    this.name = 'ProtocolError';
  }
}

/**
 * Transfer-related errors.
 */
export class TransferError extends P2PError {
  constructor(
    message: string,
    code: P2PErrorCode = P2PErrorCode.TRANSFER_INTERRUPTED,
    options?: { context?: Record<string, unknown>; cause?: Error }
  ) {
    super(message, code, options);
    this.name = 'TransferError';
  }
}

// === Error handling utilities ===

/**
 * Error handler callback type.
 */
export type ErrorHandler = (error: P2PError) => void;

/**
 * Error aggregator for tracking error patterns.
 */
export class ErrorAggregator {
  private errors: P2PError[] = [];
  private maxErrors: number;
  private handlers: Map<P2PErrorCode, ErrorHandler[]> = new Map();
  private globalHandlers: ErrorHandler[] = [];

  constructor(maxErrors: number = 100) {
    this.maxErrors = maxErrors;
  }

  /**
   * Record an error.
   */
  record(error: P2PError): void {
    // Trim if necessary
    if (this.errors.length >= this.maxErrors) {
      this.errors.shift();
    }

    this.errors.push(error);

    // Notify handlers
    this.notifyHandlers(error);
  }

  /**
   * Register error handler for specific code.
   */
  onError(code: P2PErrorCode, handler: ErrorHandler): () => void {
    if (!this.handlers.has(code)) {
      this.handlers.set(code, []);
    }
    this.handlers.get(code)!.push(handler);

    return () => {
      const handlers = this.handlers.get(code);
      if (handlers) {
        const index = handlers.indexOf(handler);
        if (index > -1) {
          handlers.splice(index, 1);
        }
      }
    };
  }

  /**
   * Register global error handler.
   */
  onAnyError(handler: ErrorHandler): () => void {
    this.globalHandlers.push(handler);

    return () => {
      const index = this.globalHandlers.indexOf(handler);
      if (index > -1) {
        this.globalHandlers.splice(index, 1);
      }
    };
  }

  /**
   * Get errors by code.
   */
  getByCode(code: P2PErrorCode): P2PError[] {
    return this.errors.filter((e) => e.code === code);
  }

  /**
   * Get errors by severity.
   */
  getBySeverity(severity: P2PErrorSeverity): P2PError[] {
    return this.errors.filter((e) => e.severity === severity);
  }

  /**
   * Get recent errors within a time window.
   */
  getRecent(windowMs: number = 60000): P2PError[] {
    const cutoff = Date.now() - windowMs;
    return this.errors.filter((e) => e.timestamp >= cutoff);
  }

  /**
   * Get error frequency for a specific code.
   */
  getFrequency(code: P2PErrorCode, windowMs: number = 60000): number {
    const cutoff = Date.now() - windowMs;
    return this.errors.filter((e) => e.code === code && e.timestamp >= cutoff).length;
  }

  /**
   * Check if error rate exceeds threshold.
   */
  isThresholdExceeded(code: P2PErrorCode, threshold: number, windowMs: number = 60000): boolean {
    return this.getFrequency(code, windowMs) >= threshold;
  }

  /**
   * Get all errors.
   */
  getAll(): P2PError[] {
    return [...this.errors];
  }

  /**
   * Clear all errors.
   */
  clear(): void {
    this.errors = [];
  }

  private notifyHandlers(error: P2PError): void {
    // Code-specific handlers
    const handlers = this.handlers.get(error.code);
    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(error);
        } catch (e) {
          console.error('Error in error handler:', e);
        }
      }
    }

    // Global handlers
    for (const handler of this.globalHandlers) {
      try {
        handler(error);
      } catch (e) {
        console.error('Error in global error handler:', e);
      }
    }
  }
}

/**
 * Create an error from an unknown value.
 */
export function createP2PError(error: unknown, defaultCode: P2PErrorCode): P2PError {
  if (error instanceof P2PError) {
    return error;
  }

  if (error instanceof Error) {
    return new P2PError(error.message, defaultCode, { cause: error });
  }

  return new P2PError(String(error), defaultCode);
}

/**
 * Wrap an async function with error handling.
 */
export function withP2PErrorHandling<T>(
  fn: () => Promise<T>,
  defaultCode: P2PErrorCode
): Promise<T> {
  return fn().catch((error) => {
    throw createP2PError(error, defaultCode);
  });
}
