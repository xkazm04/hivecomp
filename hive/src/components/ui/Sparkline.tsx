import { memo, useMemo } from 'react';
import { cn } from '@/lib/cn';

export interface SparklineProps {
  /** Array of data points (values) to display */
  data: number[];
  /** Width of the sparkline in pixels */
  width?: number;
  /** Height of the sparkline in pixels */
  height?: number;
  /** Stroke width for the line */
  strokeWidth?: number;
  /** Color variant */
  variant?: 'default' | 'success' | 'warning' | 'danger';
  /** Minimum value for the Y-axis (defaults to data min) */
  min?: number;
  /** Maximum value for the Y-axis (defaults to data max) */
  max?: number;
  /** Whether to show a filled area under the line */
  filled?: boolean;
  /** Whether to show the current value dot */
  showCurrentDot?: boolean;
  /** Optional test ID for automated testing */
  testId?: string;
  /** Optional class name for container */
  className?: string;
}

const variantColors = {
  default: {
    stroke: 'rgba(34, 211, 238, 0.9)', // comqute-cyan
    fill: 'rgba(34, 211, 238, 0.15)',
    dot: 'rgba(34, 211, 238, 1)',
  },
  success: {
    stroke: 'rgba(16, 185, 129, 0.9)', // status-earning
    fill: 'rgba(16, 185, 129, 0.15)',
    dot: 'rgba(16, 185, 129, 1)',
  },
  warning: {
    stroke: 'rgba(250, 204, 21, 0.9)', // status-paused
    fill: 'rgba(250, 204, 21, 0.15)',
    dot: 'rgba(250, 204, 21, 1)',
  },
  danger: {
    stroke: 'rgba(239, 68, 68, 0.9)', // status-error
    fill: 'rgba(239, 68, 68, 0.15)',
    dot: 'rgba(239, 68, 68, 1)',
  },
} as const;

function SparklineComponent({
  data,
  width = 100,
  height = 24,
  strokeWidth = 1.5,
  variant = 'default',
  min: minProp,
  max: maxProp,
  filled = true,
  showCurrentDot = true,
  testId,
  className,
}: SparklineProps) {
  // Calculate path and bounds
  const { pathD, fillPathD, lastPoint, effectiveMin, effectiveMax } = useMemo(() => {
    if (data.length === 0) {
      return { pathD: '', fillPathD: '', lastPoint: null, effectiveMin: 0, effectiveMax: 100 };
    }

    // Calculate min/max from data if not provided
    const dataMin = Math.min(...data);
    const dataMax = Math.max(...data);

    // Add padding to avoid flat lines when values are constant
    const range = dataMax - dataMin;
    const padding = range === 0 ? 10 : range * 0.1;

    const effMin = minProp ?? Math.max(0, dataMin - padding);
    const effMax = maxProp ?? dataMax + padding;
    const valueRange = effMax - effMin || 1;

    // Padding for the SVG to prevent clipping
    const paddingX = strokeWidth;
    const paddingY = strokeWidth + (showCurrentDot ? 3 : 0);
    const drawWidth = width - paddingX * 2;
    const drawHeight = height - paddingY * 2;

    // Generate path points
    const points: { x: number; y: number }[] = data.map((value, index) => {
      const x = paddingX + (index / Math.max(1, data.length - 1)) * drawWidth;
      const normalizedValue = (value - effMin) / valueRange;
      const y = paddingY + drawHeight - normalizedValue * drawHeight;
      return { x, y };
    });

    // Build the SVG path
    let pathD = '';
    if (points.length > 0) {
      pathD = `M ${points[0].x} ${points[0].y}`;
      for (let i = 1; i < points.length; i++) {
        pathD += ` L ${points[i].x} ${points[i].y}`;
      }
    }

    // Build filled area path (closes to bottom)
    let fillPathD = '';
    if (filled && points.length > 0) {
      fillPathD = pathD;
      fillPathD += ` L ${points[points.length - 1].x} ${height - paddingY}`;
      fillPathD += ` L ${points[0].x} ${height - paddingY}`;
      fillPathD += ' Z';
    }

    const lastPoint = points.length > 0 ? points[points.length - 1] : null;

    return { pathD, fillPathD, lastPoint, effectiveMin: effMin, effectiveMax: effMax };
  }, [data, width, height, strokeWidth, minProp, maxProp, filled, showCurrentDot]);

  const colors = variantColors[variant];

  if (data.length === 0) {
    return (
      <div
        className={cn('flex items-center justify-center', className)}
        style={{ width, height }}
        data-testid={testId || 'sparkline-empty'}
      >
        <span className="text-xs text-comqute-muted">--</span>
      </div>
    );
  }

  return (
    <svg
      width={width}
      height={height}
      className={cn('overflow-visible', className)}
      data-testid={testId || 'sparkline'}
      role="img"
      aria-label={`Sparkline showing ${data.length} data points ranging from ${effectiveMin.toFixed(0)} to ${effectiveMax.toFixed(0)}`}
    >
      {/* Gradient definition for filled area */}
      {filled && (
        <defs>
          <linearGradient id={`sparkline-gradient-${variant}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={colors.fill} stopOpacity={1} />
            <stop offset="100%" stopColor={colors.fill} stopOpacity={0} />
          </linearGradient>
        </defs>
      )}

      {/* Filled area under the line */}
      {filled && fillPathD && (
        <path
          d={fillPathD}
          fill={`url(#sparkline-gradient-${variant})`}
          data-testid={testId ? `${testId}-fill` : 'sparkline-fill'}
        />
      )}

      {/* Main line */}
      {pathD && (
        <path
          d={pathD}
          fill="none"
          stroke={colors.stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="transition-all duration-300 ease-out"
          data-testid={testId ? `${testId}-line` : 'sparkline-line'}
        />
      )}

      {/* Current value dot */}
      {showCurrentDot && lastPoint && (
        <circle
          cx={lastPoint.x}
          cy={lastPoint.y}
          r={3}
          fill={colors.dot}
          className="animate-pulse"
          data-testid={testId ? `${testId}-dot` : 'sparkline-dot'}
        />
      )}
    </svg>
  );
}

// Custom comparison to avoid unnecessary re-renders
function arePropsEqual(prevProps: SparklineProps, nextProps: SparklineProps): boolean {
  // Check simple props
  if (
    prevProps.width !== nextProps.width ||
    prevProps.height !== nextProps.height ||
    prevProps.strokeWidth !== nextProps.strokeWidth ||
    prevProps.variant !== nextProps.variant ||
    prevProps.min !== nextProps.min ||
    prevProps.max !== nextProps.max ||
    prevProps.filled !== nextProps.filled ||
    prevProps.showCurrentDot !== nextProps.showCurrentDot ||
    prevProps.testId !== nextProps.testId ||
    prevProps.className !== nextProps.className
  ) {
    return false;
  }

  // Deep compare data array
  if (prevProps.data.length !== nextProps.data.length) {
    return false;
  }

  // For sparklines, we only care about visible changes
  // Compare last few values and overall trend
  const len = prevProps.data.length;
  for (let i = 0; i < len; i++) {
    if (Math.round(prevProps.data[i]) !== Math.round(nextProps.data[i])) {
      return false;
    }
  }

  return true;
}

export const Sparkline = memo(SparklineComponent, arePropsEqual);
