import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { createLogger } from '@/lib/logger';

const logger = createLogger('ErrorBoundary');

export interface ErrorBoundaryProps {
  /** Child components to wrap */
  children: ReactNode;
  /** Fallback UI to show when error occurs (optional) */
  fallback?: ReactNode;
  /** Custom error handler */
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  /** Name for this boundary (for logging) */
  name?: string;
  /** Whether to show a compact error display */
  compact?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

/**
 * Error boundary component that catches JavaScript errors in child components.
 * Displays a fallback UI and logs errors for debugging.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    const { name = 'Unknown', onError } = this.props;

    // Log the error
    logger.error(`Error in ${name}:`, error.message);
    logger.error('Component stack:', errorInfo.componentStack);

    // Update state with error info
    this.setState({ errorInfo });

    // Call custom error handler if provided
    if (onError) {
      onError(error, errorInfo);
    }
  }

  handleReset = (): void => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
    });
  };

  render(): ReactNode {
    const { hasError, error, errorInfo } = this.state;
    const { children, fallback, compact = false, name } = this.props;

    if (hasError) {
      // Use custom fallback if provided
      if (fallback) {
        return fallback;
      }

      // Compact error display for smaller components
      if (compact) {
        return (
          <div
            className="p-3 rounded-lg bg-red-900/20 border border-red-700/50"
            data-testid="error-boundary-compact"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <svg
                  className="w-4 h-4 text-red-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  />
                </svg>
                <span className="text-red-300 text-sm">Something went wrong</span>
              </div>
              <Button size="sm" variant="ghost" onClick={this.handleReset}>
                Retry
              </Button>
            </div>
          </div>
        );
      }

      // Full error display
      return (
        <Card
          className="border-red-700/50 bg-red-900/10"
          data-testid="error-boundary-full"
          role="alert"
          aria-live="assertive"
        >
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-red-400">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
              Something went wrong
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-gray-300">
              {name ? `The ${name} component` : 'A component'} encountered an error and
              couldn&apos;t be displayed.
            </p>

            {/* Error details (collapsed by default in production) */}
            <details className="group">
              <summary className="cursor-pointer text-sm text-gray-400 hover:text-gray-300">
                View error details
              </summary>
              <div className="mt-2 p-3 rounded bg-gray-900/50 border border-gray-700">
                <p className="text-red-400 text-sm font-mono break-words">{error?.message}</p>
                {errorInfo?.componentStack && (
                  <pre className="mt-2 text-xs text-gray-500 overflow-auto max-h-32">
                    {errorInfo.componentStack}
                  </pre>
                )}
              </div>
            </details>

            <div className="flex gap-2">
              <Button
                variant="primary"
                onClick={this.handleReset}
                data-testid="error-boundary-retry"
              >
                Try Again
              </Button>
              <Button
                variant="ghost"
                onClick={() => window.location.reload()}
                data-testid="error-boundary-reload"
              >
                Reload Page
              </Button>
            </div>
          </CardContent>
        </Card>
      );
    }

    return children;
  }
}

/**
 * Higher-order component to wrap a component with an error boundary.
 */
export function withErrorBoundary<P extends object>(
  WrappedComponent: React.ComponentType<P>,
  boundaryProps?: Omit<ErrorBoundaryProps, 'children'>
): React.FC<P> {
  const WithErrorBoundary: React.FC<P> = (props) => (
    <ErrorBoundary {...boundaryProps}>
      <WrappedComponent {...props} />
    </ErrorBoundary>
  );

  WithErrorBoundary.displayName = `withErrorBoundary(${WrappedComponent.displayName || WrappedComponent.name || 'Component'})`;

  return WithErrorBoundary;
}

/**
 * Panel-specific error boundary with compact styling.
 */
export function PanelErrorBoundary({
  children,
  name,
}: {
  children: ReactNode;
  name: string;
}): React.ReactNode {
  return (
    <ErrorBoundary name={name} compact>
      {children}
    </ErrorBoundary>
  );
}

/**
 * Route-level error boundary with full error display.
 */
export function RouteErrorBoundary({
  children,
  name,
}: {
  children: ReactNode;
  name: string;
}): React.ReactNode {
  return <ErrorBoundary name={name}>{children}</ErrorBoundary>;
}
