/**
 * Lazy Widget Component
 *
 * Wrapper component that provides Suspense boundaries and error handling
 * for lazy-loaded widgets. Supports skeleton fallbacks and load tracking.
 */

import { Suspense, useEffect, useCallback, memo, useState, type ReactNode } from 'react';
import { widgetRegistry } from './registry';
import { useWidgetStore } from './store';
import type { WidgetProps, WidgetRegistration } from './types';
import { SkeletonPanel } from '@/components/ui/Skeleton';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { createLogger } from '@/lib/logger';

const logger = createLogger('LazyWidget');

/**
 * Default loading fallback with skeleton.
 */
function DefaultLoadingFallback({ name }: { name?: string }) {
  return (
    <Card className="h-full animate-pulse" data-testid={`widget-loading-${name ?? 'unknown'}`}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="text-comqute-muted">{name ?? 'Loading...'}</span>
          <span className="w-4 h-4 border-2 border-comqute-cyan border-t-transparent rounded-full animate-spin" />
        </CardTitle>
      </CardHeader>
      <CardContent>
        <SkeletonPanel rows={3} />
      </CardContent>
    </Card>
  );
}

/**
 * Error fallback component.
 */
function ErrorFallback({
  name,
  error,
  onRetry,
}: {
  name?: string;
  error?: string;
  onRetry?: () => void;
}) {
  return (
    <Card
      className="h-full border-red-700/50 bg-red-900/10"
      data-testid={`widget-error-${name ?? 'unknown'}`}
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
          Failed to load {name ?? 'widget'}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && (
          <p className="text-sm text-red-300/70 font-mono truncate" title={error}>
            {error}
          </p>
        )}
        {onRetry && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onRetry}
            className="text-red-400 hover:text-red-300"
            data-testid={`widget-retry-${name ?? 'unknown'}`}
          >
            Try Again
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Props for LazyWidget component.
 */
export interface LazyWidgetProps extends WidgetProps {
  /** Widget ID from registry */
  id: string;
  /** Custom loading fallback */
  loadingFallback?: ReactNode;
  /** Custom error fallback */
  errorFallback?: ReactNode;
  /** Whether to track load state in store */
  trackLoadState?: boolean;
  /** Callback when widget loads */
  onLoad?: () => void;
  /** Callback when widget errors */
  onError?: (error: Error) => void;
}

/**
 * Inner component that handles the actual lazy loading.
 */
const LazyWidgetInner = memo(function LazyWidgetInner({
  id,
  prominence,
  className,
  registration,
  onLoad,
}: {
  id: string;
  prominence?: WidgetProps['prominence'];
  className?: string;
  registration: WidgetRegistration;
  onLoad?: () => void;
}) {
  const Component = registration.Component;

  useEffect(() => {
    onLoad?.();
  }, [onLoad]);

  if (!Component) {
    logger.error(`Widget "${id}" has no Component`);
    return null;
  }

  return <Component prominence={prominence} className={className} />;
});

/**
 * Lazy Widget component.
 *
 * Wraps a widget from the registry with Suspense and error handling.
 * Automatically tracks load state and provides skeleton fallbacks.
 *
 * @example
 * ```tsx
 * <LazyWidget id="earnings" prominence="primary" />
 * ```
 */
export const LazyWidget = memo(function LazyWidget({
  id,
  prominence,
  className,
  loadingFallback,
  errorFallback,
  trackLoadState = true,
  onLoad,
  onError,
}: LazyWidgetProps) {
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>();
  const setLoading = useWidgetStore((s) => s.setLoading);
  const setLoaded = useWidgetStore((s) => s.setLoaded);
  const setError = useWidgetStore((s) => s.setError);

  // Get registration from registry
  const registration = widgetRegistry.get(id);

  // Track loading state
  useEffect(() => {
    if (trackLoadState) {
      setLoading(id);
    }
  }, [id, trackLoadState, setLoading]);

  const handleLoad = useCallback(() => {
    if (trackLoadState) {
      setLoaded(id);
    }
    onLoad?.();
  }, [id, trackLoadState, setLoaded, onLoad]);

  const handleError = useCallback(
    (error: Error) => {
      setHasError(true);
      setErrorMessage(error.message);
      if (trackLoadState) {
        setError(id, error.message);
      }
      onError?.(error);
      logger.error(`Widget "${id}" failed to load:`, error);
    },
    [id, trackLoadState, setError, onError]
  );

  const handleRetry = useCallback(() => {
    setHasError(false);
    setErrorMessage(undefined);
    if (trackLoadState) {
      setLoading(id);
    }
  }, [id, trackLoadState, setLoading]);

  // Widget not found
  if (!registration) {
    logger.warn(`Widget "${id}" not found in registry`);
    return errorFallback ?? <ErrorFallback name={id} error={`Widget "${id}" is not registered`} />;
  }

  // Error state
  if (hasError) {
    return (
      errorFallback ?? (
        <ErrorFallback
          name={registration.metadata.displayName}
          error={errorMessage}
          onRetry={handleRetry}
        />
      )
    );
  }

  // Render with Suspense
  return (
    <Suspense
      fallback={
        loadingFallback ??
        registration.fallback ?? <DefaultLoadingFallback name={registration.metadata.displayName} />
      }
    >
      <LazyWidgetErrorBoundary onError={handleError}>
        <LazyWidgetInner
          id={id}
          prominence={prominence}
          className={className}
          registration={registration}
          onLoad={handleLoad}
        />
      </LazyWidgetErrorBoundary>
    </Suspense>
  );
});

/**
 * Simple error boundary for lazy widgets.
 */
import { Component, type ErrorInfo } from 'react';

interface LazyWidgetErrorBoundaryProps {
  children: ReactNode;
  onError: (error: Error) => void;
}

interface LazyWidgetErrorBoundaryState {
  hasError: boolean;
}

class LazyWidgetErrorBoundary extends Component<
  LazyWidgetErrorBoundaryProps,
  LazyWidgetErrorBoundaryState
> {
  constructor(props: LazyWidgetErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): LazyWidgetErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    logger.error('LazyWidget error:', error, errorInfo);
    this.props.onError(error);
  }

  render() {
    if (this.state.hasError) {
      // Let parent handle the error UI
      return null;
    }
    return this.props.children;
  }
}

export { DefaultLoadingFallback, ErrorFallback };
