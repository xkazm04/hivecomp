import { type HTMLAttributes } from 'react';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  /** Shape variant of the skeleton */
  variant?: 'rectangle' | 'circle' | 'text';
  /** Width of the skeleton (CSS value) */
  width?: string | number;
  /** Height of the skeleton (CSS value) */
  height?: string | number;
  /** Whether to show shimmer animation */
  animate?: boolean;
}

/**
 * Skeleton loading placeholder component with shimmer animation.
 * Use to indicate loading state for content that will appear.
 */
export function Skeleton({
  variant = 'rectangle',
  width,
  height,
  animate = true,
  className = '',
  style,
  ...props
}: SkeletonProps) {
  const baseClasses = 'bg-comqute-surface/60';
  const animateClasses = animate ? 'animate-skeleton-shimmer' : '';

  const variantClasses = {
    rectangle: 'rounded-lg',
    circle: 'rounded-full',
    text: 'rounded',
  };

  const combinedStyle = {
    width: typeof width === 'number' ? `${width}px` : width,
    height: typeof height === 'number' ? `${height}px` : height,
    ...style,
  };

  return (
    <div
      className={`${baseClasses} ${variantClasses[variant]} ${animateClasses} ${className}`}
      style={combinedStyle}
      aria-hidden="true"
      data-testid="skeleton"
      {...props}
    />
  );
}

export interface SkeletonCircularGaugeProps {
  /** Size of the gauge in pixels */
  size?: number;
}

/**
 * Skeleton for CircularGauge component - matches the gauge layout exactly.
 */
export function SkeletonCircularGauge({ size = 80 }: SkeletonCircularGaugeProps) {
  return (
    <div className="flex flex-col items-center" data-testid="skeleton-circular-gauge">
      <Skeleton variant="circle" width={size} height={size} />
      <Skeleton variant="text" width={32} height={12} className="mt-2" />
      <Skeleton variant="text" width={40} height={16} className="mt-1" />
    </div>
  );
}

export interface SkeletonActivityItemProps {
  /** Width variation for variety */
  messageWidth?: string;
}

/**
 * Skeleton for ActivityFeed list items - matches the activity item layout.
 */
export function SkeletonActivityItem({ messageWidth = '60%' }: SkeletonActivityItemProps) {
  return (
    <div
      className="flex items-center gap-2 py-1 px-1 border-b border-gray-800 last:border-0"
      data-testid="skeleton-activity-item"
    >
      <Skeleton variant="circle" width={16} height={16} />
      <Skeleton variant="text" width={48} height={12} className="flex-shrink-0" />
      <Skeleton variant="text" height={14} className="flex-1" style={{ maxWidth: messageWidth }} />
    </div>
  );
}

/**
 * Skeleton for ActivityFeed - shows multiple placeholder items.
 */
export function SkeletonActivityFeed() {
  // Varying widths for visual variety
  const widths = ['70%', '55%', '80%', '45%', '65%'];

  return (
    <div className="space-y-2" data-testid="skeleton-activity-feed">
      {widths.map((width, index) => (
        <SkeletonActivityItem key={index} messageWidth={width} />
      ))}
    </div>
  );
}

/**
 * Skeleton for GpuStatsWidget - matches the three-gauge layout.
 */
export function SkeletonGpuStats() {
  return (
    <div className="flex justify-center gap-8" data-testid="skeleton-gpu-stats">
      <SkeletonCircularGauge size={80} />
      <SkeletonCircularGauge size={80} />
      <SkeletonCircularGauge size={80} />
    </div>
  );
}

/**
 * Skeleton for ModelsSection table row.
 */
export function SkeletonModelRow() {
  return (
    <div
      className="grid grid-cols-[1fr_70px_70px_90px_180px] gap-2 px-3 py-2.5"
      data-testid="skeleton-model-row"
    >
      <div className="flex flex-col justify-center gap-1">
        <Skeleton variant="text" width="60%" height={16} />
        <Skeleton variant="text" width="80%" height={12} />
      </div>
      <div className="flex items-center justify-end">
        <Skeleton variant="text" width={40} height={14} />
      </div>
      <div className="flex items-center justify-end">
        <Skeleton variant="text" width={36} height={14} />
      </div>
      <div className="flex items-center justify-end">
        <Skeleton variant="text" width={50} height={14} />
      </div>
      <div className="flex items-center justify-center">
        <Skeleton variant="rectangle" width={80} height={28} />
      </div>
    </div>
  );
}

/**
 * Skeleton for ModelsSection table - shows multiple placeholder rows.
 */
export function SkeletonModelsTable({ rows = 4 }: { rows?: number }) {
  return (
    <div data-testid="skeleton-models-table">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="border-b border-comqute-border/50 last:border-b-0">
          <SkeletonModelRow />
        </div>
      ))}
    </div>
  );
}

/**
 * Skeleton for stats row (label on left, value on right)
 */
export function SkeletonStatRow({ className = '' }: { className?: string }) {
  return (
    <div
      className={`flex justify-between items-center py-1 ${className}`}
      data-testid="skeleton-stat-row"
    >
      <Skeleton variant="text" width="35%" height={14} />
      <Skeleton variant="text" width="25%" height={16} />
    </div>
  );
}

/**
 * Skeleton for EarningsPanel - matches the earnings layout.
 */
export function SkeletonEarningsPanel() {
  return (
    <div className="space-y-3" data-testid="skeleton-earnings-panel">
      {/* Today, Week, All Time stats */}
      <SkeletonStatRow />
      <SkeletonStatRow />
      <SkeletonStatRow />

      {/* Chart placeholder */}
      <div className="mt-4">
        <Skeleton variant="rectangle" width="100%" height={96} className="rounded-lg" />
        <div className="flex justify-center mt-2">
          <Skeleton variant="text" width="40%" height={12} />
        </div>
      </div>

      {/* Profitability section */}
      <div className="mt-4 p-3 rounded-lg bg-comqute-surface/30">
        <div className="flex justify-between items-center mb-2">
          <Skeleton variant="text" width="35%" height={14} />
          <Skeleton variant="text" width="20%" height={18} />
        </div>
        <Skeleton variant="text" width="80%" height={12} className="mt-2" />
      </div>
    </div>
  );
}

/**
 * Skeleton for NetworkHealthPanel - matches the network metrics layout.
 */
export function SkeletonNetworkHealthPanel() {
  return (
    <div className="space-y-2" data-testid="skeleton-network-health-panel">
      {/* Metrics rows */}
      {Array.from({ length: 5 }).map((_, i) => (
        <SkeletonStatRow key={i} />
      ))}

      {/* Buttons */}
      <div className="border-t border-gray-700 mt-4 pt-4 space-y-2">
        <div className="flex gap-2">
          <Skeleton variant="rectangle" width="50%" height={32} />
          <Skeleton variant="rectangle" width="50%" height={32} />
        </div>
        <Skeleton variant="rectangle" width="100%" height={32} />
      </div>
    </div>
  );
}

/**
 * Skeleton for JobQueuePanel - matches the job queue layout.
 */
export function SkeletonJobQueuePanel() {
  return (
    <div className="space-y-4" data-testid="skeleton-job-queue-panel">
      {/* Queue depth bar */}
      <div className="space-y-2">
        <div className="flex justify-between">
          <Skeleton variant="text" width="30%" height={14} />
          <Skeleton variant="text" width="25%" height={12} />
        </div>
        <Skeleton variant="rectangle" width="100%" height={8} className="rounded-full" />
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-4 gap-2 pt-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="text-center space-y-1">
            <Skeleton variant="text" width="60%" height={24} className="mx-auto" />
            <Skeleton variant="text" width="80%" height={10} className="mx-auto" />
          </div>
        ))}
      </div>

      {/* Recommendation box */}
      <Skeleton variant="rectangle" width="100%" height={48} className="rounded-lg" />

      {/* Job items */}
      <div className="space-y-2">
        <Skeleton variant="text" width="30%" height={10} />
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center justify-between py-2 px-3 bg-gray-800/30 rounded-lg"
          >
            <div className="flex items-center gap-3">
              <Skeleton variant="rectangle" width={48} height={20} className="rounded" />
              <div className="space-y-1">
                <Skeleton variant="text" width={80} height={14} />
                <Skeleton variant="text" width={100} height={10} />
              </div>
            </div>
            <Skeleton variant="text" width={50} height={14} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Generic panel loading skeleton - for any dashboard panel.
 */
export function SkeletonPanel({
  rows = 4,
  showChart = false,
  showButtons = false,
}: {
  rows?: number;
  showChart?: boolean;
  showButtons?: boolean;
}) {
  return (
    <div className="space-y-3" data-testid="skeleton-panel">
      {/* Stats rows */}
      {Array.from({ length: rows }).map((_, i) => (
        <SkeletonStatRow key={i} />
      ))}

      {/* Optional chart */}
      {showChart && (
        <div className="mt-4">
          <Skeleton variant="rectangle" width="100%" height={80} className="rounded-lg" />
        </div>
      )}

      {/* Optional buttons */}
      {showButtons && (
        <div className="mt-4 pt-4 border-t border-gray-700 flex gap-2">
          <Skeleton variant="rectangle" width="50%" height={32} />
          <Skeleton variant="rectangle" width="50%" height={32} />
        </div>
      )}
    </div>
  );
}
