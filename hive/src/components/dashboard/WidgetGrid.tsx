/**
 * Widget Grid
 *
 * Dynamic grid component for rendering lazy-loaded widgets
 * with layout management and visibility-based loading.
 */

import { useCallback, memo } from 'react';
import { LazyWidget } from '@/lib/widgets';
import { useWidgetVisibility } from '@/lib/widgets/hooks/useWidgetVisibility';
import { PanelErrorBoundary } from '@/components/ErrorBoundary';
import { SkeletonPanel } from '@/components/ui/Skeleton';
import type { WidgetInstance } from '@/lib/widgets';
import type { CardProminence } from '@/components/ui/Card';

/**
 * Props for a single widget cell.
 */
interface WidgetCellProps {
  widget: WidgetInstance;
  /** Whether to use visibility-based loading */
  lazyVisibility?: boolean;
}

/**
 * Individual widget cell with visibility tracking.
 */
const WidgetCell = memo(function WidgetCell({ widget, lazyVisibility = true }: WidgetCellProps) {
  const { ref, hasBeenVisible } = useWidgetVisibility<HTMLDivElement>({
    widgetId: widget.id,
    preloadOnVisible: true,
    rootMargin: '200px', // Preload slightly before entering viewport
  });

  // Determine if widget should render
  const shouldRender = !lazyVisibility || hasBeenVisible;

  return (
    <div
      ref={lazyVisibility ? ref : undefined}
      className="flex flex-col h-full"
      data-testid={`widget-cell-${widget.id}`}
      data-widget-id={widget.id}
    >
      {shouldRender ? (
        <PanelErrorBoundary name={widget.id}>
          <LazyWidget
            id={widget.id}
            prominence={widget.prominence}
            loadingFallback={
              <div className="h-full animate-pulse">
                <SkeletonPanel rows={3} />
              </div>
            }
          />
        </PanelErrorBoundary>
      ) : (
        <div className="h-full min-h-[120px] animate-pulse">
          <SkeletonPanel rows={3} />
        </div>
      )}
    </div>
  );
});

/**
 * Props for the widget grid.
 */
export interface WidgetGridProps {
  /** Widgets to render */
  widgets: WidgetInstance[];
  /** Number of columns */
  columns: number;
  /** Gap between widgets (Tailwind class) */
  gap?: string;
  /** Whether to use visibility-based lazy loading */
  lazyVisibility?: boolean;
  /** Additional class names */
  className?: string;
}

/**
 * Widget Grid component.
 *
 * Renders a grid of lazy-loaded widgets organized by columns.
 * Supports visibility-based loading for performance optimization.
 *
 * @example
 * ```tsx
 * <WidgetGrid
 *   widgets={[
 *     { id: 'earnings', col: 0, visible: true, prominence: 'primary' },
 *     { id: 'gpu-stats', col: 1, visible: true, prominence: 'secondary' },
 *   ]}
 *   columns={3}
 * />
 * ```
 */
export const WidgetGrid = memo(function WidgetGrid({
  widgets,
  columns,
  gap = 'gap-4',
  lazyVisibility = true,
  className = '',
}: WidgetGridProps) {
  // Group widgets by column
  const getColumnWidgets = useCallback(
    (colIndex: number) => {
      return widgets
        .filter((w) => w.visible && w.col === colIndex)
        .sort((a, b) => (a.row ?? 0) - (b.row ?? 0));
    },
    [widgets]
  );

  // Set columns via inline style so Tailwind v4 JIT (no safelist) can't purge
  // a dynamic `grid-cols-${columns}` class; column count is fully data-driven.
  return (
    <div
      className={`grid ${gap} h-full ${className}`}
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      data-testid="widget-grid"
      role="region"
      aria-label="Dashboard widgets"
    >
      {Array.from({ length: columns }, (_, colIndex) => {
        const columnWidgets = getColumnWidgets(colIndex);

        return (
          <div
            key={`col-${colIndex}`}
            className="flex flex-col gap-4 h-full"
            data-testid={`widget-column-${colIndex}`}
          >
            {columnWidgets.map((widget) => (
              <div key={widget.id} className="flex-1">
                <WidgetCell widget={widget} lazyVisibility={lazyVisibility} />
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
});

/**
 * Beginner mode widget grid with simplified layout.
 */
export interface BeginnerWidgetGridProps {
  /** Additional class names */
  className?: string;
}

export const BeginnerWidgetGrid = memo(function BeginnerWidgetGrid({
  className = '',
}: BeginnerWidgetGridProps) {
  // Beginner mode widgets - hardcoded for simplicity
  const beginnerWidgets: WidgetInstance[] = [
    { id: 'earnings', col: 0, visible: true, prominence: 'primary' as CardProminence },
    { id: 'gpu-stats', col: 1, row: 0, visible: true, prominence: 'secondary' as CardProminence },
    {
      id: 'activity-feed',
      col: 1,
      row: 1,
      visible: true,
      prominence: 'tertiary' as CardProminence,
    },
    { id: 'network-health', col: 2, visible: true, prominence: 'secondary' as CardProminence },
  ];

  return (
    <div
      className={`max-w-5xl mx-auto h-full flex flex-col gap-4 ${className}`}
      data-testid="beginner-mode-layout"
    >
      <WidgetGrid widgets={beginnerWidgets} columns={3} lazyVisibility={false} />
    </div>
  );
});

/**
 * Advanced mode widget grid with full layout.
 */
export interface AdvancedWidgetGridProps {
  /** Additional class names */
  className?: string;
}

export const AdvancedWidgetGrid = memo(function AdvancedWidgetGrid({
  className = '',
}: AdvancedWidgetGridProps) {
  // Advanced mode widgets
  const advancedWidgets: WidgetInstance[] = [
    // Column 0 - Job Queue
    { id: 'job-queue', col: 0, visible: true, prominence: 'primary' as CardProminence },
    // Column 1 - Benchmark & Network Comparison
    { id: 'benchmark', col: 1, row: 0, visible: true, prominence: 'secondary' as CardProminence },
    {
      id: 'network-comparison',
      col: 1,
      row: 1,
      visible: true,
      prominence: 'tertiary' as CardProminence,
    },
    // Column 2 - Bid Assistant, Market Heat & Opportunities
    {
      id: 'bid-assistant',
      col: 2,
      row: 0,
      visible: true,
      prominence: 'secondary' as CardProminence,
    },
    {
      id: 'market-heatmap',
      col: 2,
      row: 1,
      visible: true,
      prominence: 'tertiary' as CardProminence,
    },
    {
      id: 'opportunity-alerts',
      col: 2,
      row: 2,
      visible: true,
      prominence: 'tertiary' as CardProminence,
    },
    // Column 3 - Network, Activity & Optimization
    {
      id: 'network-health',
      col: 3,
      row: 0,
      visible: true,
      prominence: 'secondary' as CardProminence,
    },
    {
      id: 'activity-feed',
      col: 3,
      row: 1,
      visible: true,
      prominence: 'tertiary' as CardProminence,
    },
    {
      id: 'optimization-advisor',
      col: 3,
      row: 2,
      visible: true,
      prominence: 'tertiary' as CardProminence,
    },
    // Column 4 - Spot Bidding & History
    { id: 'spot-bid', col: 4, row: 0, visible: true, prominence: 'primary' as CardProminence },
    {
      id: 'spot-history',
      col: 4,
      row: 1,
      visible: true,
      prominence: 'secondary' as CardProminence,
    },
    // Column 5 - Pricing, Scheduler & Priority
    { id: 'pricing', col: 5, row: 0, visible: true, prominence: 'secondary' as CardProminence },
    {
      id: 'smart-scheduler',
      col: 5,
      row: 1,
      visible: true,
      prominence: 'tertiary' as CardProminence,
    },
    {
      id: 'priority-settings',
      col: 5,
      row: 2,
      visible: true,
      prominence: 'tertiary' as CardProminence,
    },
    // Column 6 - Earnings, Uptime, Reputation & GPU
    { id: 'earnings', col: 6, row: 0, visible: true, prominence: 'primary' as CardProminence },
    { id: 'uptime-sla', col: 6, row: 1, visible: true, prominence: 'secondary' as CardProminence },
    { id: 'reputation', col: 6, row: 2, visible: true, prominence: 'tertiary' as CardProminence },
    { id: 'gpu-stats', col: 6, row: 3, visible: true, prominence: 'secondary' as CardProminence },
  ];

  return (
    <WidgetGrid widgets={advancedWidgets} columns={7} lazyVisibility={true} className={className} />
  );
});

export default WidgetGrid;
