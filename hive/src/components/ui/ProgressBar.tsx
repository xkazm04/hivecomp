import { forwardRef, useId } from 'react';
import { cn } from '@/lib/cn';

export interface ProgressBarProps extends React.HTMLAttributes<HTMLDivElement> {
  value: number;
  max?: number;
  showLabel?: boolean;
  showIcon?: boolean;
  variant?: 'default' | 'success' | 'warning' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  animated?: boolean;
}

// Variant icons for color-blind accessibility
const VariantIcons = {
  default: null,
  // Checkmark for success
  success: (className: string) => (
    <svg className={className} viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="M2.5 6l2.5 2.5 4.5-4.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  // Warning/alert for warning state
  warning: (className: string) => (
    <svg className={className} viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M6 3v3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="6" cy="8.5" r="0.75" fill="currentColor" />
    </svg>
  ),
  // X for danger/error
  danger: (className: string) => (
    <svg className={className} viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
};

// Variant labels for accessibility
const variantLabels: Record<string, string> = {
  default: 'Progress',
  success: 'Success',
  warning: 'Warning',
  danger: 'Error',
};

export const ProgressBar = forwardRef<HTMLDivElement, ProgressBarProps>(
  (
    {
      className,
      value,
      max = 100,
      showLabel = false,
      showIcon = false,
      variant = 'default',
      size = 'md',
      animated = false,
      ...props
    },
    ref
  ) => {
    const patternId = useId();
    const percentage = Math.min(100, Math.max(0, (value / max) * 100));
    const IconComponent = VariantIcons[variant];

    const variants = {
      default: 'bg-hive-yellow',
      success: 'bg-status-earning',
      warning: 'bg-status-paused',
      danger: 'bg-status-error',
    };

    const variantTextColors = {
      default: 'text-hive-yellow',
      success: 'text-status-earning',
      warning: 'text-status-paused',
      danger: 'text-status-error',
    };

    // Pattern styles for color-blind accessibility (works in grayscale)
    const patternStyles = {
      default: null,
      success: 'diagonal-stripes',
      warning: 'dots',
      danger: 'cross-hatch',
    };

    const sizes = {
      sm: 'h-1',
      md: 'h-2',
      lg: 'h-3',
    };

    const iconSizes = {
      sm: 'w-2.5 h-2.5',
      md: 'w-3 h-3',
      lg: 'w-4 h-4',
    };

    return (
      <div
        className={cn('w-full', className)}
        ref={ref}
        role="progressbar"
        aria-valuenow={Math.round(percentage)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${variantLabels[variant]}: ${Math.round(percentage)}% complete`}
        data-testid={`progress-bar-${variant}`}
        {...props}
      >
        {/* SVG Pattern Definitions */}
        <svg width="0" height="0" className="absolute">
          <defs>
            {/* Diagonal stripes pattern for success */}
            <pattern
              id={`${patternId}-diagonal-stripes`}
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="2" height="6" fill="currentColor" fillOpacity="0.3" />
            </pattern>
            {/* Dots pattern for warning */}
            <pattern id={`${patternId}-dots`} width="4" height="4" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" fill="currentColor" fillOpacity="0.3" />
            </pattern>
            {/* Cross-hatch pattern for danger */}
            <pattern
              id={`${patternId}-cross-hatch`}
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M0 0L6 6M6 0L0 6"
                stroke="currentColor"
                strokeWidth="1"
                strokeOpacity="0.3"
              />
            </pattern>
          </defs>
        </svg>

        <div className="flex items-center gap-2">
          {/* Icon indicator */}
          {showIcon && IconComponent && (
            <span className={cn(variantTextColors[variant], iconSizes[size], 'flex-shrink-0')}>
              {IconComponent('w-full h-full')}
            </span>
          )}

          {/* Progress bar track */}
          <div
            className={cn('flex-1 bg-hive-dark rounded-full overflow-hidden relative', sizes[size])}
          >
            {/* Background fill */}
            <div
              className={cn(
                'h-full rounded-full transition-all duration-300 ease-out relative',
                variants[variant],
                animated && 'animate-pulse'
              )}
              style={{ width: `${percentage}%` }}
            >
              {/* Pattern overlay for non-default variants */}
              {patternStyles[variant] && (
                <svg className="absolute inset-0 w-full h-full" preserveAspectRatio="none">
                  <rect
                    width="100%"
                    height="100%"
                    fill={`url(#${patternId}-${patternStyles[variant]})`}
                    className={variantTextColors[variant]}
                  />
                </svg>
              )}
            </div>
          </div>
        </div>

        {showLabel && (
          <div
            className={cn(
              'mt-1 text-sm text-right flex items-center justify-end gap-1',
              variantTextColors[variant]
            )}
          >
            {IconComponent && <span className="w-3 h-3">{IconComponent('w-full h-full')}</span>}
            <span className="text-gray-400">{Math.round(percentage)}%</span>
          </div>
        )}
      </div>
    );
  }
);

ProgressBar.displayName = 'ProgressBar';
