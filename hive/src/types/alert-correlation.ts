/**
 * Smart Alert Grouping & Correlation Types
 *
 * Implements Datadog-style intelligent alert grouping that correlates
 * related alerts (e.g., buffer overflow + availability mismatch happening simultaneously).
 * Groups alerts by root cause, shows correlation graphs, and reduces alert fatigue.
 */

import type { OpportunityPriority, OpportunityType, OpportunityAlert } from './opportunity';

// ============================================================================
// Core Alert Types for Correlation
// ============================================================================

/**
 * Unified alert category for correlation purposes
 */
export type UnifiedAlertCategory =
  | 'network' // Network-related issues (buffer overflow, connectivity)
  | 'availability' // Worker availability issues
  | 'opportunity' // Earning opportunities
  | 'performance' // Performance-related alerts
  | 'system'; // System/configuration issues

/**
 * Alert severity levels for grouping priority
 */
export type AlertSeverity = 'info' | 'warning' | 'error' | 'critical';

/**
 * Base unified alert interface for all correlatable alerts
 */
export interface UnifiedAlert {
  /** Unique alert ID */
  id: string;
  /** Source type of the alert */
  sourceType: 'opportunity' | 'buffer-overflow' | 'availability-mismatch';
  /** Category for correlation */
  category: UnifiedAlertCategory;
  /** Severity level */
  severity: AlertSeverity;
  /** Alert title */
  title: string;
  /** Detailed message */
  message: string;
  /** When the alert was detected */
  timestamp: number;
  /** Whether dismissed */
  isDismissed: boolean;
  /** Original alert data */
  originalAlert: OpportunityAlert | BufferOverflowUnified | AvailabilityMismatchUnified;
  /** Tags for correlation matching */
  tags: string[];
}

/**
 * Unified buffer overflow alert for correlation
 */
export interface BufferOverflowUnified {
  id: string;
  type: 'buffer-overflow';
  droppedJobId: string;
  wasSuccessful: boolean;
  bufferSize: number;
  maxBufferSize: number;
  totalDroppedThisSession: number;
  timestamp: number;
  persistedToDisk: boolean;
  dismissed: boolean;
}

/**
 * Unified availability mismatch alert for correlation
 */
export interface AvailabilityMismatchUnified {
  id: string;
  type: 'availability-mismatch';
  reason: string;
  uiStatus: string;
  reportedStatus: string;
  timestamp: number;
  occurrenceCount: number;
  dismissed: boolean;
}

// ============================================================================
// Alert Grouping Types
// ============================================================================

/**
 * Root cause categories for alert grouping
 */
export type RootCauseType =
  | 'network_outage' // Network connectivity issues
  | 'buffer_saturation' // Buffer overflow from backpressure
  | 'configuration_error' // Configuration/setup issues
  | 'resource_exhaustion' // System resource issues
  | 'market_opportunity' // Market/earning opportunities
  | 'cascading_failure' // Multiple related failures
  | 'unknown'; // Uncategorized

/**
 * Alert group - collection of correlated alerts with shared root cause
 */
export interface AlertGroup {
  /** Unique group ID */
  id: string;
  /** Group title (derived from root cause) */
  title: string;
  /** Group description */
  description: string;
  /** Identified root cause */
  rootCause: RootCauseType;
  /** All alerts in this group */
  alerts: UnifiedAlert[];
  /** Primary (most important) alert in the group */
  primaryAlert: UnifiedAlert;
  /** Group severity (highest severity in group) */
  severity: AlertSeverity;
  /** Total alert count */
  alertCount: number;
  /** When the group was first created */
  createdAt: number;
  /** When the group was last updated */
  updatedAt: number;
  /** Whether the entire group is dismissed */
  isDismissed: boolean;
  /** Whether the group is expanded in UI */
  isExpanded: boolean;
  /** Correlation strength score (0-1) */
  correlationScore: number;
  /** Time window for correlation (ms) */
  timeWindowMs: number;
}

// ============================================================================
// Correlation Engine Types
// ============================================================================

/**
 * Correlation rule definition
 */
export interface CorrelationRule {
  /** Rule ID */
  id: string;
  /** Rule name */
  name: string;
  /** Rule description */
  description: string;
  /** Source types that trigger this rule */
  sourceTypes: UnifiedAlert['sourceType'][];
  /** Categories to match */
  categories: UnifiedAlertCategory[];
  /** Tags that indicate correlation */
  correlationTags: string[];
  /** Time window for correlation (ms) */
  timeWindowMs: number;
  /** Minimum correlation score to group */
  minCorrelationScore: number;
  /** Root cause this rule identifies */
  rootCause: RootCauseType;
  /** Priority weight for this rule */
  priority: number;
}

/**
 * Correlation match result
 */
export interface CorrelationMatch {
  /** Rule that matched */
  rule: CorrelationRule;
  /** Matched alerts */
  alerts: UnifiedAlert[];
  /** Correlation score */
  score: number;
  /** Suggested root cause */
  rootCause: RootCauseType;
}

/**
 * Alert correlation graph node
 */
export interface CorrelationNode {
  /** Alert ID */
  alertId: string;
  /** Node position X (for visualization) */
  x: number;
  /** Node position Y (for visualization) */
  y: number;
  /** Node size based on severity */
  size: number;
  /** Node color based on category */
  color: string;
  /** Alert data */
  alert: UnifiedAlert;
}

/**
 * Alert correlation graph edge
 */
export interface CorrelationEdge {
  /** Source alert ID */
  source: string;
  /** Target alert ID */
  target: string;
  /** Edge weight (correlation strength) */
  weight: number;
  /** Correlation type label */
  label: string;
}

/**
 * Correlation graph for visualization
 */
export interface CorrelationGraph {
  /** Graph nodes */
  nodes: CorrelationNode[];
  /** Graph edges */
  edges: CorrelationEdge[];
  /** Whether graph is ready for rendering */
  isReady: boolean;
}

// ============================================================================
// Related Issues Types
// ============================================================================

/**
 * Related issue within a time window
 */
export interface RelatedIssue {
  /** Related alert */
  alert: UnifiedAlert;
  /** Relationship type */
  relationship: 'cause' | 'effect' | 'concurrent' | 'similar';
  /** Relationship strength (0-1) */
  strength: number;
  /** Time offset from primary alert (ms) */
  timeOffsetMs: number;
  /** Human-readable relationship description */
  description: string;
}

/**
 * Related issues section data
 */
export interface RelatedIssuesData {
  /** Primary alert being viewed */
  primaryAlert: UnifiedAlert;
  /** Related issues found */
  relatedIssues: RelatedIssue[];
  /** Time window searched (ms) */
  timeWindowMs: number;
  /** Total related issues found */
  totalCount: number;
  /** Whether more related issues exist beyond the display limit */
  hasMore: boolean;
}

// ============================================================================
// Smart Grouping Configuration
// ============================================================================

/**
 * Smart grouping preferences
 */
export interface SmartGroupingConfig {
  /** Whether smart grouping is enabled */
  enabled: boolean;
  /** Default time window for correlation (ms) */
  defaultTimeWindowMs: number;
  /** Minimum correlation score to group */
  minCorrelationScore: number;
  /** Maximum alerts to show per group when collapsed */
  maxCollapsedAlerts: number;
  /** Whether to auto-expand critical groups */
  autoExpandCritical: boolean;
  /** Whether to show correlation graph */
  showCorrelationGraph: boolean;
  /** Whether to show related issues section */
  showRelatedIssues: boolean;
  /** Maximum related issues to show */
  maxRelatedIssues: number;
}

/**
 * Default smart grouping configuration
 */
export const DEFAULT_SMART_GROUPING_CONFIG: SmartGroupingConfig = {
  enabled: true,
  defaultTimeWindowMs: 5 * 60 * 1000, // 5 minutes
  minCorrelationScore: 0.5,
  maxCollapsedAlerts: 3,
  autoExpandCritical: true,
  showCorrelationGraph: true,
  showRelatedIssues: true,
  maxRelatedIssues: 5,
};

// ============================================================================
// Correlation Rules - Predefined rules for alert grouping
// ============================================================================

/**
 * Predefined correlation rules
 */
export const CORRELATION_RULES: CorrelationRule[] = [
  {
    id: 'network-cascade',
    name: 'Network Cascade',
    description: 'Buffer overflow and availability issues from network outage',
    sourceTypes: ['buffer-overflow', 'availability-mismatch'],
    categories: ['network', 'availability'],
    correlationTags: ['network', 'buffer', 'connectivity', 'timeout'],
    timeWindowMs: 5 * 60 * 1000, // 5 minutes
    minCorrelationScore: 0.7,
    rootCause: 'network_outage',
    priority: 10,
  },
  {
    id: 'buffer-saturation',
    name: 'Buffer Saturation',
    description: 'Multiple buffer overflow events indicating saturation',
    sourceTypes: ['buffer-overflow'],
    categories: ['network'],
    correlationTags: ['buffer', 'overflow', 'dropped'],
    timeWindowMs: 2 * 60 * 1000, // 2 minutes
    minCorrelationScore: 0.8,
    rootCause: 'buffer_saturation',
    priority: 9,
  },
  {
    id: 'availability-cascade',
    name: 'Availability Cascade',
    description: 'Repeated availability mismatch events',
    sourceTypes: ['availability-mismatch'],
    categories: ['availability'],
    correlationTags: ['availability', 'mismatch', 'worker'],
    timeWindowMs: 10 * 60 * 1000, // 10 minutes
    minCorrelationScore: 0.6,
    rootCause: 'configuration_error',
    priority: 8,
  },
  {
    id: 'opportunity-cluster',
    name: 'Opportunity Cluster',
    description: 'Multiple related earning opportunities',
    sourceTypes: ['opportunity'],
    categories: ['opportunity'],
    correlationTags: ['earnings', 'opportunity', 'demand'],
    timeWindowMs: 15 * 60 * 1000, // 15 minutes
    minCorrelationScore: 0.5,
    rootCause: 'market_opportunity',
    priority: 5,
  },
  {
    id: 'cascading-failure',
    name: 'Cascading Failure',
    description: 'Multiple system failures across categories',
    sourceTypes: ['buffer-overflow', 'availability-mismatch', 'opportunity'],
    categories: ['network', 'availability', 'system'],
    correlationTags: ['error', 'failure', 'critical'],
    timeWindowMs: 3 * 60 * 1000, // 3 minutes
    minCorrelationScore: 0.6,
    rootCause: 'cascading_failure',
    priority: 10,
  },
];

// ============================================================================
// Utility Types
// ============================================================================

/**
 * Alert grouping statistics
 */
export interface GroupingStats {
  /** Total ungrouped alerts */
  totalAlerts: number;
  /** Number of groups created */
  groupCount: number;
  /** Alerts reduced by grouping (percentage) */
  reductionPercent: number;
  /** Average alerts per group */
  avgAlertsPerGroup: number;
  /** Most common root cause */
  topRootCause: RootCauseType;
}

/**
 * Time range for alert filtering
 */
export interface AlertTimeRange {
  /** Start timestamp */
  start: number;
  /** End timestamp */
  end: number;
  /** Preset label if using a preset */
  preset?: 'last-5m' | 'last-15m' | 'last-1h' | 'last-24h' | 'custom';
}

/**
 * Alert filter options
 */
export interface AlertFilterOptions {
  /** Filter by severity */
  severities?: AlertSeverity[];
  /** Filter by category */
  categories?: UnifiedAlertCategory[];
  /** Filter by source type */
  sourceTypes?: UnifiedAlert['sourceType'][];
  /** Filter by root cause */
  rootCauses?: RootCauseType[];
  /** Filter by time range */
  timeRange?: AlertTimeRange;
  /** Show dismissed alerts */
  showDismissed?: boolean;
}
