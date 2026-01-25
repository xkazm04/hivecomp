/**
 * AlertGroup Component
 *
 * Displays a grouped collection of correlated alerts in a Datadog-style format.
 * Includes expandable group header, individual alert items, and correlation graph.
 */

import { useCallback, useState, useMemo } from 'react';
import { cn } from '@/lib/cn';
import type {
  AlertGroup as AlertGroupType,
  UnifiedAlert,
  CorrelationGraph,
  AlertSeverity,
  RootCauseType,
} from '@/types/alert-correlation';

// ============================================================================
// Icons
// ============================================================================

function ChevronIcon({
  isExpanded,
  className = 'w-4 h-4',
}: {
  isExpanded: boolean;
  className?: string;
}) {
  return (
    <svg
      className={cn(className, 'transition-transform duration-200', isExpanded ? 'rotate-180' : '')}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  );
}

function NetworkIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.905 10.236-3.905 14.14 0M1.394 9.393c5.857-5.857 15.355-5.857 21.213 0"
      />
    </svg>
  );
}

function AlertIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
      />
    </svg>
  );
}

function OpportunityIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
      />
    </svg>
  );
}

function CascadeIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"
      />
    </svg>
  );
}

function SettingsIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
      />
    </svg>
  );
}

// ============================================================================
// Helper Functions
// ============================================================================

function getRootCauseIcon(rootCause: RootCauseType) {
  switch (rootCause) {
    case 'network_outage':
    case 'buffer_saturation':
      return NetworkIcon;
    case 'configuration_error':
      return SettingsIcon;
    case 'market_opportunity':
      return OpportunityIcon;
    case 'cascading_failure':
      return CascadeIcon;
    default:
      return AlertIcon;
  }
}

function getSeverityStyles(severity: AlertSeverity) {
  switch (severity) {
    case 'critical':
      return {
        bg: 'bg-red-900/40 border-red-500/50',
        text: 'text-red-400',
        badge: 'bg-red-500/20 text-red-300',
        icon: 'text-red-400',
      };
    case 'error':
      return {
        bg: 'bg-orange-900/30 border-orange-500/40',
        text: 'text-orange-400',
        badge: 'bg-orange-500/20 text-orange-300',
        icon: 'text-orange-400',
      };
    case 'warning':
      return {
        bg: 'bg-amber-900/30 border-amber-500/40',
        text: 'text-amber-400',
        badge: 'bg-amber-500/20 text-amber-300',
        icon: 'text-amber-400',
      };
    default:
      return {
        bg: 'bg-blue-900/30 border-blue-500/40',
        text: 'text-blue-400',
        badge: 'bg-blue-500/20 text-blue-300',
        icon: 'text-blue-400',
      };
  }
}

function formatTimeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

// ============================================================================
// Alert Item Component
// ============================================================================

interface AlertItemProps {
  alert: UnifiedAlert;
  onDismiss: (id: string) => void;
  onSelect: (id: string) => void;
  isSelected: boolean;
}

function AlertItem({ alert, onDismiss, onSelect, isSelected }: AlertItemProps) {
  const styles = getSeverityStyles(alert.severity);

  return (
    <div
      className={cn(
        'p-2 rounded-lg border transition-all duration-200',
        isSelected ? 'ring-1 ring-comqute-cyan' : '',
        styles.bg
      )}
      data-testid={`alert-item-${alert.id}`}
    >
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span
              className={cn('px-1.5 py-0.5 rounded text-[9px] font-bold uppercase', styles.badge)}
            >
              {alert.sourceType.replace('-', ' ')}
            </span>
            <span className="text-[10px] text-gray-500">{formatTimeAgo(alert.timestamp)}</span>
          </div>
          <h4 className="text-fluid-xs font-medium text-white truncate">{alert.title}</h4>
          <p className="text-[10px] text-gray-400 mt-0.5 line-clamp-1">{alert.message}</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onSelect(alert.id)}
            className="p-1 rounded hover:bg-white/10 transition-colors"
            title="View related issues"
            data-testid={`view-related-${alert.id}-btn`}
          >
            <svg
              className="w-3.5 h-3.5 text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
              />
            </svg>
          </button>
          <button
            onClick={() => onDismiss(alert.id)}
            className="p-1 rounded hover:bg-white/10 transition-colors"
            title="Dismiss"
            data-testid={`dismiss-alert-${alert.id}-btn`}
          >
            <svg
              className="w-3.5 h-3.5 text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Correlation Graph Component
// ============================================================================

interface CorrelationGraphViewProps {
  graph: CorrelationGraph;
}

function CorrelationGraphView({ graph }: CorrelationGraphViewProps) {
  if (!graph.isReady || graph.nodes.length < 2) {
    return null;
  }

  return (
    <div
      className="mt-density-sm p-3 bg-comqute-darker/50 rounded-lg"
      data-testid="correlation-graph"
    >
      <div className="flex items-center gap-2 mb-density-xs">
        <svg
          className="w-4 h-4 text-comqute-cyan"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01"
          />
        </svg>
        <span className="text-fluid-xs font-medium text-gray-300">Correlation Graph</span>
      </div>
      <svg className="w-full h-40" viewBox="0 0 300 300">
        {/* Draw edges */}
        {graph.edges.map((edge, index) => {
          const source = graph.nodes.find((n) => n.alertId === edge.source);
          const target = graph.nodes.find((n) => n.alertId === edge.target);
          if (!source || !target) return null;

          return (
            <line
              key={`edge-${index}`}
              x1={source.x}
              y1={source.y}
              x2={target.x}
              y2={target.y}
              stroke={`rgba(34, 211, 238, ${edge.weight * 0.5})`}
              strokeWidth={edge.weight * 3}
              strokeDasharray={edge.weight < 0.5 ? '4 2' : 'none'}
            />
          );
        })}

        {/* Draw nodes */}
        {graph.nodes.map((node) => (
          <g key={node.alertId}>
            <circle
              cx={node.x}
              cy={node.y}
              r={node.size / 2}
              fill={node.color}
              opacity={0.8}
              className="transition-all duration-200 hover:opacity-100"
            />
            <circle
              cx={node.x}
              cy={node.y}
              r={node.size / 2 + 2}
              fill="none"
              stroke={node.color}
              strokeWidth={1}
              opacity={0.4}
            />
          </g>
        ))}
      </svg>

      {/* Legend */}
      <div className="flex items-center justify-center gap-4 mt-density-xs text-[10px] text-gray-500">
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 rounded-full bg-red-400" />
          <span>Network</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 rounded-full bg-amber-400" />
          <span>Availability</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>Opportunity</span>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Main AlertGroup Component
// ============================================================================

interface AlertGroupProps {
  group: AlertGroupType;
  graph?: CorrelationGraph | null;
  selectedAlertId?: string | null;
  onToggleExpand: (groupId: string) => void;
  onDismissGroup: (groupId: string) => void;
  onDismissAlert: (alertId: string) => void;
  onSelectAlert: (alertId: string) => void;
  maxCollapsedAlerts?: number;
}

export function AlertGroup({
  group,
  graph,
  selectedAlertId,
  onToggleExpand,
  onDismissGroup,
  onDismissAlert,
  onSelectAlert,
  maxCollapsedAlerts = 3,
}: AlertGroupProps) {
  const styles = getSeverityStyles(group.severity);
  const Icon = useMemo(() => getRootCauseIcon(group.rootCause), [group.rootCause]);
  const visibleAlerts = useMemo(
    () => (group.isExpanded ? group.alerts : group.alerts.slice(0, maxCollapsedAlerts)),
    [group.isExpanded, group.alerts, maxCollapsedAlerts]
  );
  const hiddenCount = group.alerts.length - visibleAlerts.length;

  return (
    <div
      className={cn(
        'rounded-lg border transition-all duration-300',
        group.severity === 'critical' ? 'animate-pulse-subtle' : '',
        styles.bg
      )}
      data-testid={`alert-group-${group.id}`}
    >
      {/* Group Header */}
      <div
        className="flex items-center gap-3 p-3 cursor-pointer hover:bg-white/5 transition-colors"
        onClick={() => onToggleExpand(group.id)}
        data-testid={`alert-group-header-${group.id}`}
      >
        <div className={cn('p-1.5 rounded-lg bg-white/10', styles.icon)}>
          <Icon className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-fluid-sm font-semibold text-white truncate">{group.title}</h3>
            <span className={cn('px-1.5 py-0.5 rounded text-[10px] font-bold', styles.badge)}>
              {group.alertCount}
            </span>
            {group.correlationScore > 0.7 && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-comqute-cyan/20 text-comqute-cyan">
                Strong Correlation
              </span>
            )}
          </div>
          <p className="text-fluid-xs text-gray-400 truncate mt-0.5">{group.description}</p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] text-gray-500">{formatTimeAgo(group.updatedAt)}</span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDismissGroup(group.id);
            }}
            className="p-1 rounded hover:bg-white/10 transition-colors"
            title="Dismiss group"
            data-testid={`dismiss-group-${group.id}-btn`}
          >
            <svg
              className="w-4 h-4 text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
          <ChevronIcon isExpanded={group.isExpanded} className="w-4 h-4 text-gray-400" />
        </div>
      </div>

      {/* Expanded Content */}
      {group.isExpanded && (
        <div className="px-3 pb-3 space-y-2">
          {/* Alert Items */}
          {visibleAlerts.map((alert) => (
            <AlertItem
              key={alert.id}
              alert={alert}
              onDismiss={onDismissAlert}
              onSelect={onSelectAlert}
              isSelected={selectedAlertId === alert.id}
            />
          ))}

          {/* Show more indicator when collapsed */}
          {!group.isExpanded && hiddenCount > 0 && (
            <div className="text-center py-1">
              <span className="text-[10px] text-gray-500">+{hiddenCount} more alerts</span>
            </div>
          )}

          {/* Correlation Graph */}
          {graph && graph.isReady && <CorrelationGraphView graph={graph} />}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Alert Groups List Component
// ============================================================================

interface AlertGroupsListProps {
  groups: AlertGroupType[];
  selectedGroupId?: string | null;
  selectedAlertId?: string | null;
  correlationGraph?: CorrelationGraph | null;
  onSelectGroup: (groupId: string | null) => void;
  onToggleExpand: (groupId: string) => void;
  onDismissGroup: (groupId: string) => void;
  onDismissAlert: (alertId: string) => void;
  onSelectAlert: (alertId: string) => void;
  onDismissAllGroups: () => void;
  maxCollapsedAlerts?: number;
}

export function AlertGroupsList({
  groups,
  selectedGroupId,
  selectedAlertId,
  correlationGraph,
  onSelectGroup,
  onToggleExpand,
  onDismissGroup,
  onDismissAlert,
  onSelectAlert,
  onDismissAllGroups,
  maxCollapsedAlerts = 3,
}: AlertGroupsListProps) {
  const activeGroups = groups.filter((g) => !g.isDismissed);
  const criticalCount = activeGroups.filter((g) => g.severity === 'critical').length;

  if (activeGroups.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <svg
          className="w-12 h-12 text-gray-600 mb-density-xs"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        <p className="text-fluid-sm text-gray-500">No active alerts</p>
        <p className="text-fluid-xs text-gray-600 mt-1">All systems running smoothly</p>
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="alert-groups-list">
      {/* Summary Header */}
      <div className="flex items-center justify-between mb-density-sm">
        <div className="flex items-center gap-2">
          <span className="text-fluid-xs font-medium text-gray-400">
            {activeGroups.length} group{activeGroups.length !== 1 ? 's' : ''}
          </span>
          {criticalCount > 0 && (
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-500/20 text-red-300">
              {criticalCount} critical
            </span>
          )}
        </div>
        <button
          onClick={onDismissAllGroups}
          className="text-[10px] text-gray-500 hover:text-gray-300 transition-colors"
          data-testid="dismiss-all-groups-btn"
        >
          Dismiss all
        </button>
      </div>

      {/* Groups */}
      {activeGroups.map((group) => (
        <AlertGroup
          key={group.id}
          group={group}
          graph={selectedGroupId === group.id ? correlationGraph : null}
          selectedAlertId={selectedAlertId}
          onToggleExpand={(id) => {
            onToggleExpand(id);
            onSelectGroup(group.isExpanded ? null : id);
          }}
          onDismissGroup={onDismissGroup}
          onDismissAlert={onDismissAlert}
          onSelectAlert={onSelectAlert}
          maxCollapsedAlerts={maxCollapsedAlerts}
        />
      ))}
    </div>
  );
}

export default AlertGroup;
