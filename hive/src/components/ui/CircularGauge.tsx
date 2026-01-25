import { memo, useMemo } from 'react';
import { cn } from '@/lib/cn';

export interface CircularGaugeProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  unit?: string;
  variant?: 'default' | 'success' | 'warning' | 'danger';
  /** Optional test ID for automated testing */
  testId?: string;
}

const variants = {
  default: 'stroke-hive-yellow',
  success: 'stroke-status-earning',
  warning: 'stroke-status-paused',
  danger: 'stroke-status-error',
} as const;

function CircularGaugeComponent({
  value,
  max = 100,
  size = 80,
  strokeWidth = 8,
  label,
  unit = '',
  variant = 'default',
  testId,
}: CircularGaugeProps) {
  // Memoize SVG geometry calculations - only recompute when size or strokeWidth changes
  const { radius, circumference, center } = useMemo(() => {
    const r = (size - strokeWidth) / 2;
    return {
      radius: r,
      circumference: r * 2 * Math.PI,
      center: size / 2,
    };
  }, [size, strokeWidth]);

  // Memoize percentage and stroke offset calculations - only recompute when value/max changes
  const { percentage, strokeDashoffset, roundedValue } = useMemo(() => {
    const pct = Math.min(100, Math.max(0, (value / max) * 100));
    return {
      percentage: pct,
      strokeDashoffset: circumference - (pct / 100) * circumference,
      roundedValue: Math.round(value),
    };
  }, [value, max, circumference]);

  // Memoize variant selection based on percentage
  const finalVariant = useMemo(() => {
    if (variant !== 'default') return variant;
    // Auto-select variant based on value for temperature-like gauges
    if (percentage < 60) return 'success';
    if (percentage < 80) return 'warning';
    return 'danger';
  }, [variant, percentage]);

  return (
    <div
      className="relative inline-flex items-center justify-center"
      data-testid={testId || 'circular-gauge'}
    >
      <svg width={size} height={size} className="transform -rotate-90">
        {/* Background circle */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={strokeWidth}
          fill="none"
          className="stroke-hive-dark"
          data-testid={testId ? `${testId}-background` : 'circular-gauge-background'}
        />
        {/* Value circle */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          className={cn('transition-all duration-500 ease-out', variants[finalVariant])}
          style={{
            strokeDasharray: circumference,
            strokeDashoffset,
          }}
          data-testid={testId ? `${testId}-value` : 'circular-gauge-value'}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="text-lg font-bold text-white"
          data-testid={testId ? `${testId}-display` : 'circular-gauge-display'}
        >
          {roundedValue}
          {unit && <span className="text-sm font-normal text-gray-400">{unit}</span>}
        </span>
        {label && <span className="text-xs text-gray-500">{label}</span>}
      </div>
    </div>
  );
}

// Custom comparison function to skip re-renders when rounded values haven't changed
function arePropsEqual(prevProps: CircularGaugeProps, nextProps: CircularGaugeProps): boolean {
  // Check if dimensions or visual props changed
  if (
    prevProps.size !== nextProps.size ||
    prevProps.strokeWidth !== nextProps.strokeWidth ||
    prevProps.label !== nextProps.label ||
    prevProps.unit !== nextProps.unit ||
    prevProps.variant !== nextProps.variant ||
    prevProps.max !== nextProps.max ||
    prevProps.testId !== nextProps.testId
  ) {
    return false;
  }

  // For value, only re-render if the rounded value has changed
  // This prevents unnecessary re-renders when value changes within the same integer range
  const prevRounded = Math.round(prevProps.value);
  const nextRounded = Math.round(nextProps.value);

  return prevRounded === nextRounded;
}

// Export memoized component with custom comparison
export const CircularGauge = memo(CircularGaugeComponent, arePropsEqual);
