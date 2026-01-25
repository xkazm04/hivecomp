/**
 * Alert Correlation Engine
 *
 * Implements Datadog-style intelligent alert grouping and correlation.
 * Analyzes alerts to identify root causes, group related alerts,
 * and reduce alert fatigue during cascading failures.
 */

import type {
  UnifiedAlert,
  UnifiedAlertCategory,
  AlertSeverity,
  AlertGroup,
  RootCauseType,
  CorrelationRule,
  CorrelationMatch,
  CorrelationGraph,
  CorrelationNode,
  CorrelationEdge,
  RelatedIssue,
  RelatedIssuesData,
  SmartGroupingConfig,
  GroupingStats,
  AlertFilterOptions,
  BufferOverflowUnified,
  AvailabilityMismatchUnified,
} from '@/types/alert-correlation';
import { CORRELATION_RULES, DEFAULT_SMART_GROUPING_CONFIG } from '@/types/alert-correlation';
import type { OpportunityAlert } from '@/types/opportunity';
import type { BufferOverflowPayload, WorkerAvailabilityMismatchPayload } from '@/types/events';

// ============================================================================
// Alert Normalization - Convert various alert types to UnifiedAlert
// ============================================================================

/**
 * Generate tags for correlation matching from alert content
 */
function generateTags(
  sourceType: UnifiedAlert['sourceType'],
  category: UnifiedAlertCategory,
  message: string,
  additionalContext?: Record<string, unknown>
): string[] {
  const tags: string[] = [sourceType, category];

  // Extract keywords from message
  const keywords = message.toLowerCase().split(/\s+/);
  const relevantKeywords = keywords.filter((word) =>
    [
      'network',
      'buffer',
      'overflow',
      'timeout',
      'error',
      'failed',
      'dropped',
      'availability',
      'mismatch',
      'connection',
      'earnings',
      'opportunity',
      'demand',
      'spike',
      'critical',
    ].includes(word)
  );
  tags.push(...relevantKeywords);

  // Add context-based tags
  if (additionalContext) {
    if ('wasSuccessful' in additionalContext && additionalContext.wasSuccessful) {
      tags.push('lost-earnings');
    }
    if ('persistedToDisk' in additionalContext && additionalContext.persistedToDisk) {
      tags.push('recoverable');
    }
  }

  return [...new Set(tags)]; // Remove duplicates
}

/**
 * Convert OpportunityAlert to UnifiedAlert
 */
export function normalizeOpportunityAlert(alert: OpportunityAlert): UnifiedAlert {
  const severityMap: Record<string, AlertSeverity> = {
    urgent: 'critical',
    high: 'error',
    medium: 'warning',
    low: 'info',
  };

  const category: UnifiedAlertCategory =
    alert.type === 'demand_spike' ||
    alert.type === 'idle_earning' ||
    alert.type === 'optimal_window'
      ? 'opportunity'
      : alert.type === 'gaming_pause_suggest'
        ? 'system'
        : 'opportunity';

  return {
    id: alert.id,
    sourceType: 'opportunity',
    category,
    severity: severityMap[alert.priority] || 'info',
    title: alert.title,
    message: alert.message,
    timestamp: alert.detectedAt,
    isDismissed: alert.isDismissed,
    originalAlert: alert,
    tags: generateTags('opportunity', category, alert.message, { type: alert.type }),
  };
}

/**
 * Convert BufferOverflowPayload to UnifiedAlert
 */
export function normalizeBufferOverflowAlert(
  payload: BufferOverflowPayload,
  id: string
): UnifiedAlert {
  const unified: BufferOverflowUnified = {
    id,
    type: 'buffer-overflow',
    droppedJobId: payload.dropped_job_id,
    wasSuccessful: payload.was_successful,
    bufferSize: payload.buffer_size,
    maxBufferSize: payload.max_buffer_size,
    totalDroppedThisSession: payload.total_dropped_this_session,
    timestamp: payload.timestamp,
    persistedToDisk: payload.persisted_to_disk,
    dismissed: false,
  };

  return {
    id,
    sourceType: 'buffer-overflow',
    category: 'network',
    severity: payload.was_successful ? 'critical' : 'error',
    title: payload.was_successful ? 'Lost Earnings: Buffer Overflow' : 'Buffer Overflow',
    message: `Job ${payload.dropped_job_id} dropped. Buffer at ${payload.buffer_size}/${payload.max_buffer_size}. Total dropped: ${payload.total_dropped_this_session}`,
    timestamp: payload.timestamp * 1000, // Convert to ms
    isDismissed: false,
    originalAlert: unified,
    tags: generateTags('buffer-overflow', 'network', 'buffer overflow dropped', {
      wasSuccessful: payload.was_successful,
      persistedToDisk: payload.persisted_to_disk,
    }),
  };
}

/**
 * Convert WorkerAvailabilityMismatchPayload to UnifiedAlert
 */
export function normalizeAvailabilityMismatchAlert(
  payload: WorkerAvailabilityMismatchPayload,
  id: string
): UnifiedAlert {
  const unified: AvailabilityMismatchUnified = {
    id,
    type: 'availability-mismatch',
    reason: payload.reason,
    uiStatus: payload.ui_status,
    reportedStatus: payload.reported_status,
    timestamp: payload.timestamp,
    occurrenceCount: payload.occurrence_count,
    dismissed: false,
  };

  return {
    id,
    sourceType: 'availability-mismatch',
    category: 'availability',
    severity: payload.occurrence_count > 5 ? 'error' : 'warning',
    title: 'Availability Mismatch',
    message: `${payload.reason}. UI: ${payload.ui_status}, Reported: ${payload.reported_status}`,
    timestamp: payload.timestamp * 1000, // Convert to ms
    isDismissed: false,
    originalAlert: unified,
    tags: generateTags('availability-mismatch', 'availability', payload.reason),
  };
}

// ============================================================================
// Correlation Scoring
// ============================================================================

/**
 * Calculate correlation score between two alerts
 */
export function calculateCorrelationScore(
  alert1: UnifiedAlert,
  alert2: UnifiedAlert,
  rule: CorrelationRule
): number {
  let score = 0;
  let maxScore = 0;

  // Time proximity score (40% weight)
  const timeDiff = Math.abs(alert1.timestamp - alert2.timestamp);
  const timeScore = Math.max(0, 1 - timeDiff / rule.timeWindowMs);
  score += timeScore * 0.4;
  maxScore += 0.4;

  // Source type match (20% weight)
  if (
    rule.sourceTypes.includes(alert1.sourceType) &&
    rule.sourceTypes.includes(alert2.sourceType)
  ) {
    score += 0.2;
  }
  maxScore += 0.2;

  // Category match (20% weight)
  if (rule.categories.includes(alert1.category) && rule.categories.includes(alert2.category)) {
    score += 0.2;
  }
  maxScore += 0.2;

  // Tag overlap (20% weight)
  const commonTags = alert1.tags.filter(
    (tag) => alert2.tags.includes(tag) && rule.correlationTags.includes(tag)
  );
  const tagScore = commonTags.length / Math.max(rule.correlationTags.length, 1);
  score += tagScore * 0.2;
  maxScore += 0.2;

  return maxScore > 0 ? score / maxScore : 0;
}

/**
 * Find correlation matches for a set of alerts
 */
export function findCorrelationMatches(
  alerts: UnifiedAlert[],
  rules: CorrelationRule[] = CORRELATION_RULES,
  config: SmartGroupingConfig = DEFAULT_SMART_GROUPING_CONFIG
): CorrelationMatch[] {
  const matches: CorrelationMatch[] = [];

  for (const rule of rules) {
    // Filter alerts that could match this rule
    const candidateAlerts = alerts.filter(
      (alert) =>
        rule.sourceTypes.includes(alert.sourceType) || rule.categories.includes(alert.category)
    );

    if (candidateAlerts.length < 2) continue;

    // Find groups of correlated alerts
    const correlatedGroups: UnifiedAlert[][] = [];
    const processed = new Set<string>();

    for (const alert of candidateAlerts) {
      if (processed.has(alert.id)) continue;

      const group: UnifiedAlert[] = [alert];
      processed.add(alert.id);

      for (const otherAlert of candidateAlerts) {
        if (processed.has(otherAlert.id)) continue;

        const score = calculateCorrelationScore(alert, otherAlert, rule);
        if (score >= config.minCorrelationScore) {
          group.push(otherAlert);
          processed.add(otherAlert.id);
        }
      }

      if (group.length >= 2) {
        correlatedGroups.push(group);
      }
    }

    // Create correlation matches
    for (const group of correlatedGroups) {
      const avgScore =
        group.reduce((sum, alert, _, arr) => {
          let totalScore = 0;
          for (const other of arr) {
            if (other.id !== alert.id) {
              totalScore += calculateCorrelationScore(alert, other, rule);
            }
          }
          return sum + totalScore / (arr.length - 1);
        }, 0) / group.length;

      if (avgScore >= rule.minCorrelationScore) {
        matches.push({
          rule,
          alerts: group,
          score: avgScore,
          rootCause: rule.rootCause,
        });
      }
    }
  }

  // Sort by priority and score
  return matches.sort((a, b) => {
    const priorityDiff = b.rule.priority - a.rule.priority;
    if (priorityDiff !== 0) return priorityDiff;
    return b.score - a.score;
  });
}

// ============================================================================
// Alert Grouping
// ============================================================================

/**
 * Get severity from alert
 */
function getHighestSeverity(alerts: UnifiedAlert[]): AlertSeverity {
  const severityOrder: AlertSeverity[] = ['info', 'warning', 'error', 'critical'];
  let highest: AlertSeverity = 'info';

  for (const alert of alerts) {
    if (severityOrder.indexOf(alert.severity) > severityOrder.indexOf(highest)) {
      highest = alert.severity;
    }
  }

  return highest;
}

/**
 * Get root cause title
 */
function getRootCauseTitle(rootCause: RootCauseType): string {
  const titles: Record<RootCauseType, string> = {
    network_outage: 'Network Connectivity Issue',
    buffer_saturation: 'Buffer Saturation',
    configuration_error: 'Configuration Issue',
    resource_exhaustion: 'Resource Exhaustion',
    market_opportunity: 'Earning Opportunities',
    cascading_failure: 'Cascading System Failure',
    unknown: 'Related Alerts',
  };
  return titles[rootCause];
}

/**
 * Get root cause description
 */
function getRootCauseDescription(rootCause: RootCauseType, alertCount: number): string {
  const descriptions: Record<RootCauseType, string> = {
    network_outage: `Network issues affecting ${alertCount} operations`,
    buffer_saturation: `Buffer overflow with ${alertCount} related events`,
    configuration_error: `Configuration problems detected in ${alertCount} alerts`,
    resource_exhaustion: `System resources constrained affecting ${alertCount} operations`,
    market_opportunity: `${alertCount} related earning opportunities detected`,
    cascading_failure: `System cascade affecting ${alertCount} components`,
    unknown: `${alertCount} potentially related alerts`,
  };
  return descriptions[rootCause];
}

/**
 * Create alert groups from correlation matches
 */
export function createAlertGroups(
  alerts: UnifiedAlert[],
  config: SmartGroupingConfig = DEFAULT_SMART_GROUPING_CONFIG
): AlertGroup[] {
  if (!config.enabled || alerts.length === 0) {
    // Return each alert as its own group
    return alerts.map((alert) => ({
      id: `group-${alert.id}`,
      title: alert.title,
      description: alert.message,
      rootCause: 'unknown' as RootCauseType,
      alerts: [alert],
      primaryAlert: alert,
      severity: alert.severity,
      alertCount: 1,
      createdAt: alert.timestamp,
      updatedAt: alert.timestamp,
      isDismissed: alert.isDismissed,
      isExpanded: true,
      correlationScore: 1,
      timeWindowMs: config.defaultTimeWindowMs,
    }));
  }

  const matches = findCorrelationMatches(alerts, CORRELATION_RULES, config);
  const groupedAlertIds = new Set<string>();
  const groups: AlertGroup[] = [];

  // Create groups from correlation matches
  for (const match of matches) {
    // Skip alerts already grouped
    const ungroupedAlerts = match.alerts.filter((alert) => !groupedAlertIds.has(alert.id));

    if (ungroupedAlerts.length < 2) continue;

    // Mark these alerts as grouped
    ungroupedAlerts.forEach((alert) => groupedAlertIds.add(alert.id));

    // Find primary alert (highest severity, most recent)
    const sortedAlerts = [...ungroupedAlerts].sort((a, b) => {
      const severityOrder: AlertSeverity[] = ['info', 'warning', 'error', 'critical'];
      const severityDiff = severityOrder.indexOf(b.severity) - severityOrder.indexOf(a.severity);
      if (severityDiff !== 0) return severityDiff;
      return b.timestamp - a.timestamp;
    });

    const primaryAlert = sortedAlerts[0];
    const now = Date.now();

    groups.push({
      id: `group-${match.rule.id}-${now}`,
      title: getRootCauseTitle(match.rootCause),
      description: getRootCauseDescription(match.rootCause, ungroupedAlerts.length),
      rootCause: match.rootCause,
      alerts: ungroupedAlerts,
      primaryAlert,
      severity: getHighestSeverity(ungroupedAlerts),
      alertCount: ungroupedAlerts.length,
      createdAt: Math.min(...ungroupedAlerts.map((a) => a.timestamp)),
      updatedAt: Math.max(...ungroupedAlerts.map((a) => a.timestamp)),
      isDismissed: ungroupedAlerts.every((a) => a.isDismissed),
      isExpanded: config.autoExpandCritical && getHighestSeverity(ungroupedAlerts) === 'critical',
      correlationScore: match.score,
      timeWindowMs: match.rule.timeWindowMs,
    });
  }

  // Create individual groups for ungrouped alerts
  for (const alert of alerts) {
    if (groupedAlertIds.has(alert.id)) continue;

    groups.push({
      id: `group-${alert.id}`,
      title: alert.title,
      description: alert.message,
      rootCause: 'unknown',
      alerts: [alert],
      primaryAlert: alert,
      severity: alert.severity,
      alertCount: 1,
      createdAt: alert.timestamp,
      updatedAt: alert.timestamp,
      isDismissed: alert.isDismissed,
      isExpanded: true,
      correlationScore: 1,
      timeWindowMs: config.defaultTimeWindowMs,
    });
  }

  // Sort groups by severity and recency
  return groups.sort((a, b) => {
    const severityOrder: AlertSeverity[] = ['info', 'warning', 'error', 'critical'];
    const severityDiff = severityOrder.indexOf(b.severity) - severityOrder.indexOf(a.severity);
    if (severityDiff !== 0) return severityDiff;
    return b.updatedAt - a.updatedAt;
  });
}

// ============================================================================
// Correlation Graph Generation
// ============================================================================

/**
 * Get color for alert category
 */
function getCategoryColor(category: UnifiedAlertCategory): string {
  const colors: Record<UnifiedAlertCategory, string> = {
    network: '#f87171', // red-400
    availability: '#fbbf24', // amber-400
    opportunity: '#34d399', // emerald-400
    performance: '#60a5fa', // blue-400
    system: '#a78bfa', // violet-400
  };
  return colors[category];
}

/**
 * Get node size for severity
 */
function getSeveritySize(severity: AlertSeverity): number {
  const sizes: Record<AlertSeverity, number> = {
    info: 20,
    warning: 25,
    error: 30,
    critical: 40,
  };
  return sizes[severity];
}

/**
 * Generate correlation graph for visualization
 */
export function generateCorrelationGraph(
  group: AlertGroup,
  config: SmartGroupingConfig = DEFAULT_SMART_GROUPING_CONFIG
): CorrelationGraph {
  if (!config.showCorrelationGraph || group.alerts.length < 2) {
    return { nodes: [], edges: [], isReady: false };
  }

  const nodes: CorrelationNode[] = [];
  const edges: CorrelationEdge[] = [];

  // Calculate node positions in a circular layout
  const centerX = 150;
  const centerY = 150;
  const radius = 100;
  const angleStep = (2 * Math.PI) / group.alerts.length;

  // Create nodes
  group.alerts.forEach((alert, index) => {
    const angle = angleStep * index - Math.PI / 2;
    nodes.push({
      alertId: alert.id,
      x: centerX + radius * Math.cos(angle),
      y: centerY + radius * Math.sin(angle),
      size: getSeveritySize(alert.severity),
      color: getCategoryColor(alert.category),
      alert,
    });
  });

  // Create edges between correlated alerts
  for (let i = 0; i < group.alerts.length; i++) {
    for (let j = i + 1; j < group.alerts.length; j++) {
      const alert1 = group.alerts[i];
      const alert2 = group.alerts[j];

      // Find best matching rule for edge weight
      let bestScore = 0;
      for (const rule of CORRELATION_RULES) {
        const score = calculateCorrelationScore(alert1, alert2, rule);
        if (score > bestScore) {
          bestScore = score;
        }
      }

      if (bestScore > 0) {
        edges.push({
          source: alert1.id,
          target: alert2.id,
          weight: bestScore,
          label: bestScore > 0.8 ? 'Strong' : bestScore > 0.5 ? 'Medium' : 'Weak',
        });
      }
    }
  }

  return { nodes, edges, isReady: true };
}

// ============================================================================
// Related Issues
// ============================================================================

/**
 * Determine relationship type between alerts
 */
function determineRelationship(
  primary: UnifiedAlert,
  related: UnifiedAlert
): RelatedIssue['relationship'] {
  const timeDiff = related.timestamp - primary.timestamp;

  // If related alert happened before primary
  if (timeDiff < 0) {
    // Could be a cause if it's a more severe alert
    if (
      ['critical', 'error'].includes(related.severity) &&
      ['warning', 'info'].includes(primary.severity)
    ) {
      return 'cause';
    }
    return 'concurrent';
  }

  // If related alert happened after primary
  if (timeDiff > 0) {
    // Could be an effect if primary is more severe
    if (
      ['critical', 'error'].includes(primary.severity) &&
      ['warning', 'info'].includes(related.severity)
    ) {
      return 'effect';
    }
    return 'concurrent';
  }

  // Same category usually means similar
  if (primary.category === related.category) {
    return 'similar';
  }

  return 'concurrent';
}

/**
 * Get relationship description
 */
function getRelationshipDescription(
  relationship: RelatedIssue['relationship'],
  related: UnifiedAlert
): string {
  switch (relationship) {
    case 'cause':
      return `May have triggered this alert: ${related.title}`;
    case 'effect':
      return `Possibly caused by the primary alert: ${related.title}`;
    case 'concurrent':
      return `Occurred around the same time: ${related.title}`;
    case 'similar':
      return `Similar issue detected: ${related.title}`;
  }
}

/**
 * Find related issues for a primary alert
 */
export function findRelatedIssues(
  primaryAlert: UnifiedAlert,
  allAlerts: UnifiedAlert[],
  config: SmartGroupingConfig = DEFAULT_SMART_GROUPING_CONFIG
): RelatedIssuesData {
  if (!config.showRelatedIssues) {
    return {
      primaryAlert,
      relatedIssues: [],
      timeWindowMs: config.defaultTimeWindowMs,
      totalCount: 0,
      hasMore: false,
    };
  }

  const relatedIssues: RelatedIssue[] = [];
  const timeWindow = config.defaultTimeWindowMs;

  for (const alert of allAlerts) {
    if (alert.id === primaryAlert.id) continue;

    const timeDiff = alert.timestamp - primaryAlert.timestamp;
    if (Math.abs(timeDiff) > timeWindow) continue;

    // Calculate relationship strength based on correlation rules
    let maxScore = 0;
    for (const rule of CORRELATION_RULES) {
      const score = calculateCorrelationScore(primaryAlert, alert, rule);
      if (score > maxScore) {
        maxScore = score;
      }
    }

    if (maxScore >= config.minCorrelationScore * 0.5) {
      // Lower threshold for related issues
      const relationship = determineRelationship(primaryAlert, alert);
      relatedIssues.push({
        alert,
        relationship,
        strength: maxScore,
        timeOffsetMs: timeDiff,
        description: getRelationshipDescription(relationship, alert),
      });
    }
  }

  // Sort by strength and time proximity
  relatedIssues.sort((a, b) => {
    const strengthDiff = b.strength - a.strength;
    if (Math.abs(strengthDiff) > 0.1) return strengthDiff;
    return Math.abs(a.timeOffsetMs) - Math.abs(b.timeOffsetMs);
  });

  const limitedIssues = relatedIssues.slice(0, config.maxRelatedIssues);

  return {
    primaryAlert,
    relatedIssues: limitedIssues,
    timeWindowMs: timeWindow,
    totalCount: relatedIssues.length,
    hasMore: relatedIssues.length > config.maxRelatedIssues,
  };
}

// ============================================================================
// Statistics
// ============================================================================

/**
 * Calculate grouping statistics
 */
export function calculateGroupingStats(
  alerts: UnifiedAlert[],
  groups: AlertGroup[]
): GroupingStats {
  const totalAlerts = alerts.length;
  const groupCount = groups.length;
  const groupedAlerts = groups.reduce((sum, g) => sum + g.alertCount, 0);
  const reductionPercent =
    totalAlerts > 0 ? Math.round(((totalAlerts - groupCount) / totalAlerts) * 100) : 0;
  const avgAlertsPerGroup = groupCount > 0 ? groupedAlerts / groupCount : 0;

  // Find most common root cause
  const rootCauseCounts = new Map<RootCauseType, number>();
  for (const group of groups) {
    rootCauseCounts.set(group.rootCause, (rootCauseCounts.get(group.rootCause) || 0) + 1);
  }

  let topRootCause: RootCauseType = 'unknown';
  let maxCount = 0;
  for (const [cause, count] of rootCauseCounts) {
    if (count > maxCount) {
      maxCount = count;
      topRootCause = cause;
    }
  }

  return {
    totalAlerts,
    groupCount,
    reductionPercent,
    avgAlertsPerGroup: Math.round(avgAlertsPerGroup * 10) / 10,
    topRootCause,
  };
}

// ============================================================================
// Filtering
// ============================================================================

/**
 * Filter alerts based on options
 */
export function filterAlerts(alerts: UnifiedAlert[], options: AlertFilterOptions): UnifiedAlert[] {
  return alerts.filter((alert) => {
    // Severity filter
    if (options.severities && !options.severities.includes(alert.severity)) {
      return false;
    }

    // Category filter
    if (options.categories && !options.categories.includes(alert.category)) {
      return false;
    }

    // Source type filter
    if (options.sourceTypes && !options.sourceTypes.includes(alert.sourceType)) {
      return false;
    }

    // Time range filter
    if (options.timeRange) {
      if (alert.timestamp < options.timeRange.start || alert.timestamp > options.timeRange.end) {
        return false;
      }
    }

    // Dismissed filter
    if (!options.showDismissed && alert.isDismissed) {
      return false;
    }

    return true;
  });
}

/**
 * Filter groups based on root cause
 */
export function filterGroupsByRootCause(
  groups: AlertGroup[],
  rootCauses: RootCauseType[]
): AlertGroup[] {
  return groups.filter((group) => rootCauses.includes(group.rootCause));
}
