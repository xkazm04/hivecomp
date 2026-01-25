import { useState, useCallback, useRef } from 'react';
import { invoke } from '@/lib/tauri';
import type { CommandResponse, CommandError, ErrorCode } from '@/types/generated';
import { isSuccessResponse, isErrorResponse } from '@/types/generated';
import { useToast, captureToastOrigin } from '@/hooks/useToast';
import type { ToastOrigin } from '@/components/ui/Toast';

/**
 * Recovery action that can be displayed as a clickable button in the error toast
 */
export interface RecoveryAction {
  /** Label for the button */
  label: string;
  /** Action to execute when clicked */
  action: () => void | Promise<void>;
}

/**
 * Error state exposed by the hook
 */
export interface CommandErrorState {
  /** Whether an error is currently present */
  hasError: boolean;
  /** The current error, if any */
  error: CommandError | null;
  /** Clear the current error state */
  clearError: () => void;
}

/**
 * Options for executing a command
 */
export interface ExecuteOptions<T> {
  /** Show toast notification on error (default: true) */
  showToast?: boolean;
  /** Custom error message to display instead of the default */
  customErrorMessage?: string;
  /** Toast duration in ms (default: 8000 for errors) */
  toastDuration?: number;
  /** Origin point for toast animation */
  toastOrigin?: ToastOrigin;
  /** Recovery actions to display as buttons */
  recoveryActions?: RecoveryAction[];
  /** Map error codes to custom recovery actions */
  errorCodeActions?: Partial<Record<ErrorCode, RecoveryAction[]>>;
  /** Callback on successful execution */
  onSuccess?: (data: T) => void;
  /** Callback on error */
  onError?: (error: CommandError) => void;
  /** Auto-retry on specific error codes */
  autoRetry?: {
    codes: ErrorCode[];
    maxAttempts: number;
    delayMs: number;
  };
}

/**
 * Result of a command execution
 */
export type ExecuteResult<T> = { success: true; data: T } | { success: false; error: CommandError };

/**
 * Hook return type
 */
export interface UseCommandErrorReturn {
  /** Current error state */
  errorState: CommandErrorState;
  /** Execute a Tauri command with automatic error handling */
  execute: <T>(
    command: string,
    args?: Record<string, unknown>,
    options?: ExecuteOptions<T>
  ) => Promise<ExecuteResult<T>>;
  /** Execute a command and show success toast on completion */
  executeWithSuccess: <T>(
    command: string,
    args: Record<string, unknown> | undefined,
    successMessage: string,
    options?: ExecuteOptions<T>
  ) => Promise<ExecuteResult<T>>;
  /** Retry the last failed command */
  retryLast: () => Promise<ExecuteResult<unknown> | null>;
  /** Toast utilities for manual toast management */
  toast: ReturnType<typeof useToast>;
}

/**
 * Format error message with context
 */
function formatErrorMessage(error: CommandError, customMessage?: string): string {
  if (customMessage) {
    return customMessage;
  }
  return error.userMessage || error.message;
}

/**
 * Hook that wraps Tauri invoke calls and automatically parses CommandError responses
 * to display user-friendly errors with recovery suggestions.
 *
 * Features:
 * - Automatic error parsing from backend CommandError responses
 * - Toast notifications with recovery suggestions
 * - Error state management
 * - Auto-retry functionality
 * - Success notifications
 * - Recovery actions as clickable buttons
 * - Auto-dismiss on retry success
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { errorState, execute, retryLast, toast } = useCommandError();
 *
 *   const handleDownload = async (e: MouseEvent) => {
 *     const result = await execute<string>('download_model', {
 *       modelId: 'sdxl-turbo',
 *       url: 'https://example.com/model.safetensors'
 *     }, {
 *       toastOrigin: captureToastOrigin(e),
 *       recoveryActions: [
 *         { label: 'Retry', action: () => retryLast() }
 *       ]
 *     });
 *
 *     if (result.success) {
 *       console.log('Downloaded to:', result.data);
 *     }
 *   };
 *
 *   return (
 *     <div>
 *       <button onClick={handleDownload}>Download Model</button>
 *       {errorState.hasError && (
 *         <p>Error: {errorState.error?.userMessage}</p>
 *       )}
 *       <ToastContainer toasts={toast.toasts} onDismiss={toast.removeToast} />
 *     </div>
 *   );
 * }
 * ```
 */
export function useCommandError(): UseCommandErrorReturn {
  const [error, setError] = useState<CommandError | null>(null);
  const toast = useToast();

  // Track last command for retry functionality
  const lastCommandRef = useRef<{
    command: string;
    args?: Record<string, unknown>;
    options?: ExecuteOptions<unknown>;
  } | null>(null);

  // Track toast ID for auto-dismiss on retry success
  const errorToastIdRef = useRef<string | null>(null);

  const clearError = useCallback(() => {
    setError(null);
    // Dismiss error toast if present
    if (errorToastIdRef.current) {
      toast.removeToast(errorToastIdRef.current);
      errorToastIdRef.current = null;
    }
  }, [toast]);

  const execute = useCallback(
    async <T>(
      command: string,
      args?: Record<string, unknown>,
      options: ExecuteOptions<T> = {}
    ): Promise<ExecuteResult<T>> => {
      const {
        showToast = true,
        customErrorMessage,
        toastDuration = 8000,
        toastOrigin,
        recoveryActions = [],
        errorCodeActions = {},
        onSuccess,
        onError,
        autoRetry,
      } = options;

      // Store command for potential retry
      lastCommandRef.current = { command, args, options: options as ExecuteOptions<unknown> };

      // Clear previous error
      setError(null);
      if (errorToastIdRef.current) {
        toast.removeToast(errorToastIdRef.current);
        errorToastIdRef.current = null;
      }

      let attempts = 0;
      const maxAttempts = autoRetry?.maxAttempts ?? 1;

      while (attempts < maxAttempts) {
        attempts++;

        try {
          const response = await invoke<CommandResponse<T>>(command, args);

          if (isSuccessResponse(response)) {
            onSuccess?.(response.data);
            return { success: true, data: response.data };
          }

          if (isErrorResponse(response)) {
            const errorData = response.error;

            // Check if we should auto-retry this error code
            if (autoRetry && autoRetry.codes.includes(errorData.code) && attempts < maxAttempts) {
              await new Promise((resolve) => setTimeout(resolve, autoRetry.delayMs));
              continue;
            }

            // Set error state
            setError(errorData);
            onError?.(errorData);

            // Show error toast with recovery suggestions
            if (showToast) {
              const message = formatErrorMessage(errorData, customErrorMessage);

              // Combine default recovery actions with error-code-specific ones
              const codeSpecificActions = errorCodeActions[errorData.code] ?? [];
              const allActions = [...recoveryActions, ...codeSpecificActions];

              // Build toast message with recovery suggestions
              let fullMessage = message;
              if (errorData.recoverySuggestions.length > 0 && allActions.length === 0) {
                // Show first recovery suggestion as hint if no action buttons
                fullMessage = `${message}\n\nTip: ${errorData.recoverySuggestions[0]}`;
              }

              // Create toast with undo action for first recovery action if available
              const primaryAction = allActions[0];
              const toastId = toast.addToast({
                message: fullMessage,
                variant: 'error',
                duration: toastDuration,
                origin: toastOrigin,
                undoAction: primaryAction?.action,
                undoLabel: primaryAction?.label,
              });
              errorToastIdRef.current = toastId;
            }

            return { success: false, error: errorData };
          }

          // Fallback for unexpected response format
          const fallbackError: CommandError = {
            code: 'UNKNOWN',
            codeValue: 9999,
            message: 'Unexpected response format',
            userMessage: 'An unexpected error occurred',
            recoverySuggestions: ['Try restarting the application'],
            operation: command,
            timestamp: Date.now(),
          };

          setError(fallbackError);
          onError?.(fallbackError);

          if (showToast) {
            const toastId = toast.addToast({
              message: fallbackError.userMessage,
              variant: 'error',
              duration: toastDuration,
              origin: toastOrigin,
            });
            errorToastIdRef.current = toastId;
          }

          return { success: false, error: fallbackError };
        } catch (err) {
          // Handle network/invoke errors
          const errorMessage = err instanceof Error ? err.message : String(err);

          // Try to parse as CommandError JSON
          let parsedError: CommandError | null = null;
          try {
            parsedError = JSON.parse(errorMessage) as CommandError;
          } catch {
            // Not JSON, use raw message
          }

          const errorData: CommandError = parsedError ?? {
            code: 'INTERNAL_ERROR',
            codeValue: 9001,
            message: errorMessage,
            userMessage: 'A connection error occurred',
            recoverySuggestions: [
              'Check your internet connection',
              'Try restarting the application',
            ],
            operation: command,
            timestamp: Date.now(),
          };

          // Check if we should auto-retry
          if (autoRetry && autoRetry.codes.includes(errorData.code) && attempts < maxAttempts) {
            await new Promise((resolve) => setTimeout(resolve, autoRetry.delayMs));
            continue;
          }

          setError(errorData);
          onError?.(errorData);

          if (showToast) {
            const message = formatErrorMessage(errorData, customErrorMessage);
            const toastId = toast.addToast({
              message,
              variant: 'error',
              duration: toastDuration,
              origin: toastOrigin,
            });
            errorToastIdRef.current = toastId;
          }

          return { success: false, error: errorData };
        }
      }

      // Should never reach here, but TypeScript needs this
      const timeoutError: CommandError = {
        code: 'INTERNAL_ERROR',
        codeValue: 9001,
        message: 'Max retry attempts exceeded',
        userMessage: 'Operation failed after multiple attempts',
        recoverySuggestions: ['Try again later'],
        operation: command,
        timestamp: Date.now(),
      };
      return { success: false, error: timeoutError };
    },
    [toast]
  );

  const executeWithSuccess = useCallback(
    async <T>(
      command: string,
      args: Record<string, unknown> | undefined,
      successMessage: string,
      options: ExecuteOptions<T> = {}
    ): Promise<ExecuteResult<T>> => {
      const result = await execute<T>(command, args, options);

      if (result.success) {
        toast.addToast({
          message: successMessage,
          variant: 'success',
          duration: 4000,
          origin: options.toastOrigin,
        });
      }

      return result;
    },
    [execute, toast]
  );

  const retryLast = useCallback(async (): Promise<ExecuteResult<unknown> | null> => {
    const lastCommand = lastCommandRef.current;
    if (!lastCommand) {
      return null;
    }

    // Clear the error toast before retry
    if (errorToastIdRef.current) {
      toast.removeToast(errorToastIdRef.current);
      errorToastIdRef.current = null;
    }

    return execute(lastCommand.command, lastCommand.args, lastCommand.options);
  }, [execute, toast]);

  const errorState: CommandErrorState = {
    hasError: error !== null,
    error,
    clearError,
  };

  return {
    errorState,
    execute,
    executeWithSuccess,
    retryLast,
    toast,
  };
}

/**
 * Helper to create common recovery actions
 */
export const createRecoveryActions = {
  retry: (retryFn: () => Promise<unknown>): RecoveryAction => ({
    label: 'Retry',
    action: async () => {
      await retryFn();
    },
  }),

  openSettings: (settingsNavigator: () => void): RecoveryAction => ({
    label: 'Open Settings',
    action: settingsNavigator,
  }),

  downloadEngine: (downloadFn: () => Promise<void>): RecoveryAction => ({
    label: 'Download Engine',
    action: downloadFn,
  }),

  reconnect: (reconnectFn: () => Promise<void>): RecoveryAction => ({
    label: 'Reconnect',
    action: reconnectFn,
  }),

  checkDrivers: (openDriverPage: () => void): RecoveryAction => ({
    label: 'Check Drivers',
    action: openDriverPage,
  }),
};

// Re-export utilities for convenience
export { captureToastOrigin };
