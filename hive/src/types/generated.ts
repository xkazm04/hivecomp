// This file contains TypeScript types for the standardized command response pattern.
// Generated from Rust types using specta Type derive.
// Domain-specific types remain in their respective files (gpu.ts, worker.ts, etc.)

// =============================================================================
// Error Codes
// =============================================================================

/** Error codes for consistent error identification across the application */
export type ErrorCode =
  | 'GPU_NOT_DETECTED'
  | 'GPU_NOT_FOUND'
  | 'GPU_INCOMPATIBLE'
  | 'GPU_DRIVER_ERROR'
  | 'GPU_MEMORY_INSUFFICIENT'
  | 'GPU_NVML_INIT_FAILED'
  | 'MODEL_NOT_FOUND'
  | 'MODEL_DOWNLOAD_FAILED'
  | 'MODEL_DOWNLOAD_CANCELLED'
  | 'MODEL_CORRUPTED'
  | 'MODEL_INCOMPATIBLE'
  | 'MODEL_DELETE_FAILED'
  | 'INFERENCE_TIMEOUT'
  | 'INFERENCE_FAILED'
  | 'INFERENCE_BINARY_NOT_FOUND'
  | 'INFERENCE_PROCESS_FAILED'
  | 'INFERENCE_OUTPUT_MISSING'
  | 'INFERENCE_DECRYPTION_FAILED'
  | 'INFERENCE_ENCRYPTION_FAILED'
  | 'NETWORK_DISCONNECTED'
  | 'NETWORK_TIMEOUT'
  | 'NETWORK_COORDINATOR_UNREACHABLE'
  | 'NETWORK_REGISTRATION_FAILED'
  | 'NETWORK_AUTHENTICATION_FAILED'
  | 'NETWORK_WEB_SOCKET_ERROR'
  | 'NETWORK_PAYLOAD_FETCH_FAILED'
  | 'NETWORK_RESULT_UPLOAD_FAILED'
  | 'ENGINE_NOT_INSTALLED'
  | 'ENGINE_DOWNLOAD_FAILED'
  | 'ENGINE_EXTRACTION_FAILED'
  | 'ENGINE_UNSUPPORTED_BACKEND'
  | 'ENGINE_REMOVAL_FAILED'
  | 'ENGINE_CHECKSUM_MISMATCH'
  | 'FILE_SYSTEM_DIRECTORY_CREATE_FAILED'
  | 'FILE_SYSTEM_FILE_NOT_FOUND'
  | 'FILE_SYSTEM_READ_FAILED'
  | 'FILE_SYSTEM_WRITE_FAILED'
  | 'FILE_SYSTEM_DELETE_FAILED'
  | 'FILE_SYSTEM_PERMISSION_DENIED'
  | 'CONFIG_NOT_FOUND'
  | 'CONFIG_INVALID'
  | 'CONFIG_SAVE_FAILED'
  | 'CONFIG_LOAD_FAILED'
  | 'JOB_VALIDATION_FAILED'
  | 'JOB_STALE'
  | 'JOB_CANCELLED'
  | 'JOB_TIMEOUT'
  | 'JOB_KEY_EXCHANGE_FAILED'
  | 'INTERNAL_ERROR'
  | 'NOT_IMPLEMENTED'
  | 'INVALID_INPUT'
  | 'UNKNOWN';

// =============================================================================
// Command Response Types
// =============================================================================

/** Standardized error information for the frontend */
export interface CommandError {
  /** Error code enum value (e.g., "GPU_NOT_FOUND") */
  code: ErrorCode;
  /** Numeric error code for programmatic handling */
  codeValue: number;
  /** Human-readable error message */
  message: string;
  /** User-friendly error description */
  userMessage: string;
  /** Suggested recovery actions */
  recoverySuggestions: string[];
  /** The operation that was being performed */
  operation: string;
  /** Timestamp when the error occurred (Unix milliseconds) */
  timestamp: number;
  /** Additional context details */
  details?: Record<string, string>;
}

/**
 * Standardized command response wrapper.
 *
 * All Tauri commands return this type to ensure consistent
 * frontend-backend communication.
 */
export interface CommandResponse<T> {
  /** Whether the operation succeeded */
  success: boolean;
  /** The response data (present on success) */
  data?: T;
  /** Error information (present on failure) */
  error?: CommandError;
}

/** Empty response type for commands that don't return data */
export type EmptyResponse = CommandResponse<null>;

// =============================================================================
// Type Guards
// =============================================================================

/** Type guard to check if a response is successful */
export function isSuccessResponse<T>(
  response: CommandResponse<T>
): response is CommandResponse<T> & { data: T } {
  return response.success && response.data !== undefined;
}

/** Type guard to check if a response is an error */
export function isErrorResponse<T>(
  response: CommandResponse<T>
): response is CommandResponse<T> & { error: CommandError } {
  return !response.success && response.error !== undefined;
}

/** Get error message from a command response */
export function getErrorMessage<T>(response: CommandResponse<T>): string {
  if (isErrorResponse(response)) {
    return response.error.userMessage || response.error.message;
  }
  return 'Unknown error';
}

/** Get recovery suggestions from a command response */
export function getRecoverySuggestions<T>(response: CommandResponse<T>): string[] {
  if (isErrorResponse(response)) {
    return response.error.recoverySuggestions;
  }
  return [];
}
