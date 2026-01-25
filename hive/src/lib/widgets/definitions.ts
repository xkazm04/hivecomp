/**
 * Widget Definitions
 *
 * Registers all dashboard widgets with the widget registry.
 * Each widget is defined with metadata and a lazy loader function.
 */

import { widgetRegistry } from './registry';
import type { WidgetMetadata } from './types';

/**
 * Widget definitions with metadata and loaders.
 * Organized by category for maintainability.
 */

// ============================================================================
// CORE WIDGETS (Always loaded, critical for basic functionality)
// ============================================================================

const coreWidgets: Array<{ metadata: WidgetMetadata; loader: () => Promise<any> }> = [
  {
    metadata: {
      id: 'status-header',
      displayName: 'Status Header',
      category: 'core',
      priority: 'critical',
      description: 'Worker status and connection indicator',
      estimatedSizeKb: 8,
      beginnerMode: true,
    },
    loader: () =>
      import('@/components/dashboard/StatusHeader').then((m) => ({ default: m.StatusHeader })),
  },
  {
    metadata: {
      id: 'bottom-bar',
      displayName: 'Bottom Bar',
      category: 'core',
      priority: 'critical',
      description: 'Quick actions and status bar',
      estimatedSizeKb: 5,
      beginnerMode: true,
    },
    loader: () =>
      import('@/components/dashboard/BottomBar').then((m) => ({ default: m.BottomBar })),
  },
];

// ============================================================================
// EARNINGS WIDGETS
// ============================================================================

const earningsWidgets: Array<{ metadata: WidgetMetadata; loader: () => Promise<any> }> = [
  {
    metadata: {
      id: 'earnings',
      displayName: 'Earnings',
      category: 'earnings',
      priority: 'critical',
      description: 'Today, weekly, and all-time earnings with chart',
      estimatedSizeKb: 25,
      beginnerMode: true,
      defaultColSpan: 1,
    },
    loader: () =>
      import('@/components/dashboard/EarningsPanel').then((m) => ({ default: m.EarningsPanel })),
  },
  {
    metadata: {
      id: 'pricing',
      displayName: 'Pricing',
      category: 'earnings',
      priority: 'medium',
      description: 'Dynamic pricing information and rate controls',
      estimatedSizeKb: 15,
    },
    loader: () =>
      import('@/components/dashboard/PricingPanel').then((m) => ({ default: m.PricingPanel })),
  },
];

// ============================================================================
// MONITORING WIDGETS
// ============================================================================

const monitoringWidgets: Array<{ metadata: WidgetMetadata; loader: () => Promise<any> }> = [
  {
    metadata: {
      id: 'gpu-stats',
      displayName: 'GPU Stats',
      category: 'monitoring',
      priority: 'critical',
      description: 'GPU utilization, temperature, and memory gauges',
      estimatedSizeKb: 20,
      beginnerMode: true,
    },
    loader: () =>
      import('@/components/dashboard/GpuStatsWidget').then((m) => ({ default: m.GpuStatsWidget })),
  },
  {
    metadata: {
      id: 'activity-feed',
      displayName: 'Activity Feed',
      category: 'monitoring',
      priority: 'high',
      description: 'Real-time activity log',
      estimatedSizeKb: 12,
      beginnerMode: true,
    },
    loader: () =>
      import('@/components/dashboard/ActivityFeed').then((m) => ({ default: m.ActivityFeed })),
  },
  {
    metadata: {
      id: 'job-queue',
      displayName: 'Job Queue',
      category: 'monitoring',
      priority: 'high',
      description: 'Pending and active job queue',
      estimatedSizeKb: 22,
    },
    loader: () =>
      import('@/components/dashboard/JobQueuePanel').then((m) => ({ default: m.JobQueuePanel })),
  },
  {
    metadata: {
      id: 'benchmark',
      displayName: 'Benchmark',
      category: 'monitoring',
      priority: 'medium',
      description: 'GPU benchmark results and comparison',
      estimatedSizeKb: 18,
    },
    loader: () =>
      import('@/components/dashboard/BenchmarkPanel').then((m) => ({ default: m.BenchmarkPanel })),
  },
  {
    metadata: {
      id: 'optimization-advisor',
      displayName: 'Optimization Advisor',
      category: 'monitoring',
      priority: 'low',
      description: 'AI-powered optimization suggestions',
      estimatedSizeKb: 15,
    },
    loader: () =>
      import('@/components/dashboard/OptimizationAdvisor').then((m) => ({
        default: m.OptimizationAdvisor,
      })),
  },
  {
    metadata: {
      id: 'uptime-sla',
      displayName: 'Uptime SLA',
      category: 'monitoring',
      priority: 'medium',
      description: 'Uptime metrics and SLA tracking',
      estimatedSizeKb: 12,
    },
    loader: () =>
      import('@/components/dashboard/UptimeSLAPanel').then((m) => ({ default: m.UptimeSLAPanel })),
  },
];

// ============================================================================
// MARKET WIDGETS
// ============================================================================

const marketWidgets: Array<{ metadata: WidgetMetadata; loader: () => Promise<any> }> = [
  {
    metadata: {
      id: 'spot-bid',
      displayName: 'Spot Bidding',
      category: 'market',
      priority: 'high',
      description: 'AWS-style spot bidding panel',
      estimatedSizeKb: 18,
    },
    loader: () =>
      import('@/components/dashboard/SpotBidPanel').then((m) => ({ default: m.SpotBidPanel })),
  },
  {
    metadata: {
      id: 'spot-history',
      displayName: 'Spot History',
      category: 'market',
      priority: 'medium',
      description: 'Historical spot price chart',
      estimatedSizeKb: 20,
    },
    loader: () =>
      import('@/components/dashboard/SpotHistoryChart').then((m) => ({
        default: m.SpotHistoryChart,
      })),
  },
  {
    metadata: {
      id: 'bid-assistant',
      displayName: 'Bid Assistant',
      category: 'market',
      priority: 'medium',
      description: 'AI-powered bid recommendations',
      estimatedSizeKb: 16,
    },
    loader: () =>
      import('@/components/dashboard/BidAssistant').then((m) => ({ default: m.BidAssistant })),
  },
  {
    metadata: {
      id: 'market-heatmap',
      displayName: 'Market Heat Map',
      category: 'market',
      priority: 'low',
      description: 'Visual market demand heatmap',
      estimatedSizeKb: 22,
    },
    loader: () =>
      import('@/components/dashboard/MarketHeatMap').then((m) => ({ default: m.MarketHeatMap })),
  },
  {
    metadata: {
      id: 'opportunity-alerts',
      displayName: 'Opportunity Alerts',
      category: 'market',
      priority: 'medium',
      description: 'High-value job opportunity notifications',
      estimatedSizeKb: 14,
    },
    loader: () =>
      import('@/components/dashboard/OpportunityAlertsPanel').then((m) => ({
        default: m.OpportunityAlertsPanel,
      })),
  },
  {
    metadata: {
      id: 'smart-scheduler',
      displayName: 'Smart Scheduler',
      category: 'market',
      priority: 'low',
      description: 'Intelligent job scheduling',
      estimatedSizeKb: 15,
    },
    loader: () =>
      import('@/components/dashboard/SmartScheduler').then((m) => ({ default: m.SmartScheduler })),
  },
  {
    metadata: {
      id: 'priority-settings',
      displayName: 'Priority Settings',
      category: 'market',
      priority: 'low',
      description: 'Job priority configuration',
      estimatedSizeKb: 10,
    },
    loader: () =>
      import('@/components/dashboard/PrioritySettingsPanel').then((m) => ({
        default: m.PrioritySettingsPanel,
      })),
  },
];

// ============================================================================
// NETWORK WIDGETS
// ============================================================================

const networkWidgets: Array<{ metadata: WidgetMetadata; loader: () => Promise<any> }> = [
  {
    metadata: {
      id: 'network-health',
      displayName: 'Network Health',
      category: 'network',
      priority: 'high',
      description: 'Network connection status and diagnostics',
      estimatedSizeKb: 16,
      beginnerMode: true,
    },
    loader: () =>
      import('@/components/dashboard/NetworkHealthPanel').then((m) => ({
        default: m.NetworkHealthPanel,
      })),
  },
  {
    metadata: {
      id: 'network-comparison',
      displayName: 'Network Comparison',
      category: 'network',
      priority: 'low',
      description: 'Compare your performance to network averages',
      estimatedSizeKb: 14,
    },
    loader: () =>
      import('@/components/dashboard/NetworkComparison').then((m) => ({
        default: m.NetworkComparison,
      })),
  },
];

// ============================================================================
// ALERTS WIDGETS
// ============================================================================

const alertWidgets: Array<{ metadata: WidgetMetadata; loader: () => Promise<any> }> = [
  {
    metadata: {
      id: 'thermal-throttle-warning',
      displayName: 'Thermal Warning',
      category: 'alerts',
      priority: 'critical',
      description: 'GPU thermal throttling alerts',
      estimatedSizeKb: 6,
      beginnerMode: true,
    },
    loader: () =>
      import('@/components/dashboard/ThermalThrottleWarning').then((m) => ({
        default: m.ThermalThrottleWarning,
      })),
  },
  {
    metadata: {
      id: 'buffer-overflow-alert',
      displayName: 'Buffer Alert',
      category: 'alerts',
      priority: 'critical',
      description: 'Memory buffer overflow warnings',
      estimatedSizeKb: 5,
      beginnerMode: true,
    },
    loader: () =>
      import('@/components/dashboard/BufferOverflowAlert').then((m) => ({
        default: m.BufferOverflowAlert,
      })),
  },
  {
    metadata: {
      id: 'availability-mismatch-alert',
      displayName: 'Availability Alert',
      category: 'alerts',
      priority: 'high',
      description: 'Worker availability mismatch warnings',
      estimatedSizeKb: 5,
    },
    loader: () =>
      import('@/components/dashboard/AvailabilityMismatchAlert').then((m) => ({
        default: m.AvailabilityMismatchAlert,
      })),
  },
  {
    metadata: {
      id: 'opportunity-toast',
      displayName: 'Opportunity Toast',
      category: 'alerts',
      priority: 'medium',
      description: 'Toast notifications for opportunities',
      estimatedSizeKb: 8,
    },
    loader: () =>
      import('@/components/dashboard/OpportunityToast').then((m) => ({
        default: m.OpportunityToast,
      })),
  },
  {
    metadata: {
      id: 'job-timeout-tracker',
      displayName: 'Job Timeout Tracker',
      category: 'alerts',
      priority: 'high',
      description: 'Track and warn about job timeouts',
      estimatedSizeKb: 8,
    },
    loader: () =>
      import('@/components/dashboard/JobTimeoutTracker').then((m) => ({
        default: m.JobTimeoutTracker,
      })),
  },
];

// ============================================================================
// ANALYTICS WIDGETS
// ============================================================================

const analyticsWidgets: Array<{ metadata: WidgetMetadata; loader: () => Promise<any> }> = [
  {
    metadata: {
      id: 'reputation',
      displayName: 'Reputation',
      category: 'analytics',
      priority: 'medium',
      description: 'Worker reputation score and history',
      estimatedSizeKb: 15,
    },
    loader: () =>
      import('@/components/reputation/ReputationPanel').then((m) => ({
        default: m.ReputationPanel,
      })),
  },
];

// ============================================================================
// REGISTER ALL WIDGETS
// ============================================================================

/**
 * Register all widgets with the registry.
 * Called once during app initialization.
 */
export function registerAllWidgets(): void {
  const allWidgets = [
    ...coreWidgets,
    ...earningsWidgets,
    ...monitoringWidgets,
    ...marketWidgets,
    ...networkWidgets,
    ...alertWidgets,
    ...analyticsWidgets,
  ];

  for (const { metadata, loader } of allWidgets) {
    widgetRegistry.register(metadata, loader);
  }
}

/**
 * Get list of widget IDs for a specific category.
 */
export function getWidgetIdsByCategory(category: string): string[] {
  return widgetRegistry.getByCategory(category as any).map((r) => r.metadata.id);
}

/**
 * Get beginner mode widget IDs.
 */
export function getBeginnerModeWidgetIds(): string[] {
  return widgetRegistry.getBeginnerModeWidgets().map((r) => r.metadata.id);
}

/**
 * Get total estimated bundle size.
 */
export function getEstimatedBundleSize(): number {
  return widgetRegistry.getStats().estimatedTotalSizeKb;
}

// Export widget ID constants for type-safe references
export const WIDGET_IDS = {
  // Core
  STATUS_HEADER: 'status-header',
  BOTTOM_BAR: 'bottom-bar',

  // Earnings
  EARNINGS: 'earnings',
  PRICING: 'pricing',

  // Monitoring
  GPU_STATS: 'gpu-stats',
  ACTIVITY_FEED: 'activity-feed',
  JOB_QUEUE: 'job-queue',
  BENCHMARK: 'benchmark',
  OPTIMIZATION_ADVISOR: 'optimization-advisor',
  UPTIME_SLA: 'uptime-sla',

  // Market
  SPOT_BID: 'spot-bid',
  SPOT_HISTORY: 'spot-history',
  BID_ASSISTANT: 'bid-assistant',
  MARKET_HEATMAP: 'market-heatmap',
  OPPORTUNITY_ALERTS: 'opportunity-alerts',
  SMART_SCHEDULER: 'smart-scheduler',
  PRIORITY_SETTINGS: 'priority-settings',

  // Network
  NETWORK_HEALTH: 'network-health',
  NETWORK_COMPARISON: 'network-comparison',

  // Alerts
  THERMAL_THROTTLE_WARNING: 'thermal-throttle-warning',
  BUFFER_OVERFLOW_ALERT: 'buffer-overflow-alert',
  AVAILABILITY_MISMATCH_ALERT: 'availability-mismatch-alert',
  OPPORTUNITY_TOAST: 'opportunity-toast',
  JOB_TIMEOUT_TRACKER: 'job-timeout-tracker',

  // Analytics
  REPUTATION: 'reputation',
} as const;

export type WidgetId = (typeof WIDGET_IDS)[keyof typeof WIDGET_IDS];
