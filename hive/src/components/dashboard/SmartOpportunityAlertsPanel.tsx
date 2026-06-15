/**
 * SmartOpportunityAlertsPanel Component
 *
 * Enhanced OpportunityAlertsPanel with Datadog-style smart alert grouping.
 * Correlates related alerts, groups by root cause, and shows correlation graphs.
 */

import { useEffect, useCallback, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import {
  useOpportunityStore,
  formatRate,
  getPriorityColor,
  getPriorityBgColor,
} from '@/stores';
import type { OpportunityAlert, OpportunityPriority } from '@/types/opportunity';
import {
  useSmartAlertStore,
  useActiveGroups,
  useGroupingStats,
  useCriticalGroupsCount,
} from '@/stores/smart-alert-store';
import { AlertGroupsList } from './AlertGroup';
import { RelatedIssues } from './RelatedIssues';
import { cn } from '@/lib/cn';

// ============================================================================
// Grouping Stats Display
// ============================================================================

function GroupingStatsBar() {
  const stats = useGroupingStats();
  const criticalCount = useCriticalGroupsCount();

  if (!stats || stats.totalAlerts === 0) return null;

  return (
    <div
      className="flex items-center justify-between px-3 py-2 bg-comqute-darker/50 rounded-lg mb-3 border border-comqute-border"
      data-testid="grouping-stats-bar"
    >
      <div className="flex items-center gap-3 text-[10px]">
        <div className="flex items-center gap-1">
          <span className="text-gray-500">Alerts:</span>
          <span className="font-medium text-white">{stats.totalAlerts}</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-gray-500">Groups:</span>
          <span className="font-medium text-white">{stats.groupCount}</span>
        </div>
        {stats.reductionPercent > 0 && (
          <div className="flex items-center gap-1">
            <span className="text-gray-500">Reduced:</span>
            <span className="font-medium text-emerald-400">{stats.reductionPercent}%</span>
          </div>
        )}
      </div>
      {criticalCount > 0 && (
        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-500/20 text-red-300 animate-pulse">
          {criticalCount} CRITICAL
        </span>
      )}
    </div>
  );
}

// ============================================================================
// Smart Grouping Toggle
// ============================================================================

interface SmartGroupingToggleProps {
  enabled: boolean;
  onToggle: () => void;
}

function SmartGroupingToggle({ enabled, onToggle }: SmartGroupingToggleProps) {
  return (
    <button
      onClick={onToggle}
      className={cn(
        'flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-medium transition-colors',
        enabled
          ? 'bg-comqute-cyan/20 text-comqute-cyan'
          : 'bg-gray-700/50 text-gray-400 hover:bg-gray-700'
      )}
      title={enabled ? 'Smart grouping enabled' : 'Smart grouping disabled'}
      data-testid="smart-grouping-toggle"
    >
      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
        />
      </svg>
      <span>{enabled ? 'Smart' : 'List'}</span>
    </button>
  );
}

// ============================================================================
// Market Summary Component
// ============================================================================

function MarketSummary() {
  const { marketIntelligence, fetchMarketIntelligence } = useOpportunityStore();

  useEffect(() => {
    fetchMarketIntelligence();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!marketIntelligence) return null;

  return (
    <div
      className="bg-gradient-to-r from-comqute-cyan/10 to-comqute-fuchsia/10 rounded-lg p-3 mb-3 border border-comqute-border"
      data-testid="market-summary"
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-gray-400 uppercase tracking-wide">Market Overview</span>
        <span
          className={cn(
            'text-xs font-medium',
            marketIntelligence.networkDemandLevel === 'surge'
              ? 'text-red-400'
              : marketIntelligence.networkDemandLevel === 'high'
                ? 'text-orange-400'
                : marketIntelligence.networkDemandLevel === 'medium'
                  ? 'text-yellow-400'
                  : 'text-green-400'
          )}
        >
          {marketIntelligence.networkDemandLevel.toUpperCase()} DEMAND
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="text-[10px] text-gray-500">Your Rate</div>
          <div className="text-fluid-lg font-bold text-white">
            {formatRate(marketIntelligence.userCurrentRateCents)}
          </div>
          {marketIntelligence.rateVsAverage > 1 && (
            <div className="text-[10px] text-emerald-400">
              +{((marketIntelligence.rateVsAverage - 1) * 100).toFixed(0)}% vs avg
            </div>
          )}
        </div>
        <div>
          <div className="text-[10px] text-gray-500">Total Opportunities</div>
          <div className="text-fluid-lg font-bold text-comqute-fuchsia">
            {formatRate(marketIntelligence.totalPotentialEarningsCents)}
          </div>
          <div className="text-[10px] text-gray-500">
            {marketIntelligence.activeOpportunityCount} active
          </div>
        </div>
      </div>

      {marketIntelligence.topModelName && (
        <div className="mt-2 pt-2 border-t border-comqute-border">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-gray-500">Hot Model</span>
            <span className="text-xs text-comqute-cyan font-medium">
              {marketIntelligence.topModelName}
              {marketIntelligence.topModelMultiplier && (
                <span className="text-emerald-400 ml-1">
                  {marketIntelligence.topModelMultiplier}x
                </span>
              )}
            </span>
          </div>
        </div>
      )}

      {marketIntelligence.hoursUntilPeak !== null && (
        <div className="mt-2 pt-2 border-t border-comqute-border">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-gray-500">Next Peak</span>
            <span className="text-xs text-yellow-400 font-medium">
              in {marketIntelligence.hoursUntilPeak}h
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Flat List Alert Item (List / non-grouped view)
// ============================================================================

function getTimeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);

  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function FlatPriorityBadge({ priority }: { priority: OpportunityPriority }) {
  const labels: Record<OpportunityPriority, string> = {
    urgent: 'URGENT',
    high: 'HIGH',
    medium: 'MED',
    low: 'LOW',
  };

  return (
    <span
      className={cn(
        'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase',
        getPriorityBgColor(priority),
        getPriorityColor(priority)
      )}
      data-testid={`priority-badge-${priority}`}
    >
      {labels[priority]}
    </span>
  );
}

interface FlatAlertItemProps {
  alert: OpportunityAlert;
  onDismiss: (id: string) => void;
  onAction: (id: string) => void;
}

function FlatAlertItem({ alert, onDismiss, onAction }: FlatAlertItemProps) {
  const timeAgo = getTimeAgo(alert.detectedAt);

  return (
    <div
      className={cn(
        'p-3 rounded-lg border transition-all duration-200 hover:scale-[1.01]',
        getPriorityBgColor(alert.priority)
      )}
      data-testid={`opportunity-alert-${alert.id}`}
    >
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <FlatPriorityBadge priority={alert.priority} />
            <span className="text-[10px] text-gray-500">{timeAgo}</span>
          </div>
          <h4 className="text-fluid-sm font-medium text-white truncate">{alert.title}</h4>
          <p className="text-xs text-gray-400 mt-0.5 line-clamp-2">{alert.message}</p>

          {/* Potential earnings */}
          {alert.potentialEarningsCents && (
            <div className="flex items-center gap-1 mt-2">
              <span className="text-[10px] text-gray-500">Potential:</span>
              <span className="text-fluid-sm font-semibold text-comqute-cyan">
                {formatRate(alert.potentialEarningsCents)}
              </span>
              {alert.rateMultiplier && alert.rateMultiplier > 1 && (
                <span className="text-[10px] text-emerald-400">
                  ({((alert.rateMultiplier - 1) * 100).toFixed(0)}% bonus)
                </span>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-2 mt-2">
            {alert.actionLabel && (
              <button
                onClick={() => onAction(alert.id)}
                className="px-2 py-1 text-xs font-medium bg-comqute-cyan/20 text-comqute-cyan rounded hover:bg-comqute-cyan/30 transition-colors"
                data-testid={`alert-action-${alert.id}`}
              >
                {alert.actionLabel}
              </button>
            )}
            <button
              onClick={() => onDismiss(alert.id)}
              className="px-2 py-1 text-xs text-gray-500 hover:text-gray-300 transition-colors"
              data-testid={`alert-dismiss-${alert.id}`}
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Main Panel Component
// ============================================================================

interface SmartOpportunityAlertsPanelProps {
  prominence?: CardProminence;
}

export function SmartOpportunityAlertsPanel({ prominence }: SmartOpportunityAlertsPanelProps) {
  // Use useShallow to prevent infinite re-renders from array selectors
  const {
    isLoading,
    fetchOpportunityAlerts,
    alerts,
    dismissAlert: dismissOpportunityAlert,
    actOnAlert,
  } = useOpportunityStore(
    useShallow((state) => ({
      isLoading: state.isLoading,
      fetchOpportunityAlerts: state.fetchOpportunityAlerts,
      alerts: state.alerts,
      dismissAlert: state.dismissAlert,
      actOnAlert: state.actOnAlert,
    }))
  );

  // Memoize derived values to prevent infinite loops
  const activeAlerts = useMemo(
    () => alerts.filter((a) => !a.isDismissed && !a.isActedOn),
    [alerts]
  );

  const totalPotential = useMemo(
    () =>
      alerts
        .filter((a) => !a.isDismissed && !a.isActedOn)
        .reduce((sum, a) => sum + (a.potentialEarningsCents || 0), 0),
    [alerts]
  );

  // Smart alert store
  const {
    alertGroups,
    config,
    selectedGroupId,
    selectedAlertId,
    correlationGraph,
    relatedIssues,
    addOpportunityAlerts,
    selectGroup,
    toggleGroupExpanded,
    dismissGroup,
    dismissAlert,
    selectAlert,
    dismissAllGroups,
    updateConfig,
  } = useSmartAlertStore();

  const activeGroups = useActiveGroups();

  // Sync opportunity alerts to smart alert store
  useEffect(() => {
    if (activeAlerts.length > 0) {
      addOpportunityAlerts(activeAlerts);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAlerts]);

  // Fetch alerts on mount and interval
  useEffect(() => {
    fetchOpportunityAlerts();

    const interval = setInterval(() => {
      fetchOpportunityAlerts();
    }, 60000);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle toggle smart grouping
  const handleToggleSmartGrouping = useCallback(() => {
    updateConfig({ enabled: !config.enabled });
  }, [config.enabled, updateConfig]);

  // Handle dismiss group
  const handleDismissGroup = useCallback(
    (groupId: string) => {
      dismissGroup(groupId);
    },
    [dismissGroup]
  );

  // Handle dismiss alert
  const handleDismissAlert = useCallback(
    (alertId: string) => {
      dismissAlert(alertId);
    },
    [dismissAlert]
  );

  // Handle select alert for related issues
  const handleSelectAlert = useCallback(
    (alertId: string) => {
      selectAlert(alertId);
    },
    [selectAlert]
  );

  // Handle close related issues panel
  const handleCloseRelatedIssues = useCallback(() => {
    selectAlert(null);
  }, [selectAlert]);

  // Flat-list (List mode) handlers — operate on the real opportunity store data
  const handleFlatDismiss = useCallback(
    async (alertId: string) => {
      try {
        await dismissOpportunityAlert(alertId);
      } catch {
        // Error logged in store
      }
    },
    [dismissOpportunityAlert]
  );

  const handleFlatAction = useCallback(
    async (alertId: string) => {
      try {
        await actOnAlert(alertId);
      } catch {
        // Error logged in store
      }
    },
    [actOnAlert]
  );

  return (
    <Card
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="smart-opportunity-alerts-panel"
      role="region"
      aria-label="Smart grouped earning opportunities and alerts"
      aria-roledescription="smart-opportunity-alerts"
      aria-live="polite"
    >
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg
              className="w-5 h-5 text-comqute-cyan"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
              />
            </svg>
            <span>Opportunities</span>
            {isLoading && <Spinner size="sm" />}
          </div>
          <div className="flex items-center gap-2">
            <SmartGroupingToggle enabled={config.enabled} onToggle={handleToggleSmartGrouping} />
            {activeGroups.length > 0 && (
              <span className="bg-comqute-fuchsia/20 text-comqute-fuchsia text-xs font-medium px-2 py-0.5 rounded-full">
                {config.enabled ? activeGroups.length : activeAlerts.length}
              </span>
            )}
          </div>
        </CardTitle>
      </CardHeader>

      <CardContent className="flex-1 overflow-hidden flex flex-col">
        {/* Market Summary */}
        <MarketSummary />

        {/* Total Potential Banner */}
        {totalPotential > 0 && (
          <div
            className="bg-gradient-to-r from-emerald-900/30 to-emerald-800/20 rounded-lg p-2 mb-3 border border-emerald-500/30"
            data-testid="total-potential-banner"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs text-emerald-300">Total Potential Earnings</span>
              <span className="text-fluid-lg font-bold text-emerald-400">
                {formatRate(totalPotential)}
              </span>
            </div>
          </div>
        )}

        {/* Grouping Stats (when smart grouping enabled) */}
        {config.enabled && <GroupingStatsBar />}

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {activeGroups.length === 0 && activeAlerts.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-8">
              <svg
                className="w-12 h-12 text-gray-600 mb-2"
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
              <p className="text-sm text-gray-500">No active opportunities</p>
              <p className="text-xs text-gray-600 mt-1">
                We&apos;ll alert you when earning chances appear
              </p>
            </div>
          ) : config.enabled ? (
            /* Smart Grouped View */
            <AlertGroupsList
              groups={alertGroups}
              selectedGroupId={selectedGroupId}
              selectedAlertId={selectedAlertId}
              correlationGraph={correlationGraph}
              onSelectGroup={selectGroup}
              onToggleExpand={toggleGroupExpanded}
              onDismissGroup={handleDismissGroup}
              onDismissAlert={handleDismissAlert}
              onSelectAlert={handleSelectAlert}
              onDismissAllGroups={dismissAllGroups}
              maxCollapsedAlerts={config.maxCollapsedAlerts}
            />
          ) : (
            /* Flat List View — renders the real opportunity alerts with their
               earnings + action/dismiss buttons (the "List" toggle state) */
            activeAlerts.map((alert) => (
              <FlatAlertItem
                key={alert.id}
                alert={alert}
                onDismiss={handleFlatDismiss}
                onAction={handleFlatAction}
              />
            ))
          )}
        </div>

        {/* Related Issues Panel (Slide-over) */}
        {relatedIssues && (
          <div className="mt-3 pt-3 border-t border-comqute-border">
            <RelatedIssues
              data={relatedIssues}
              onSelectAlert={handleSelectAlert}
              onClose={handleCloseRelatedIssues}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default SmartOpportunityAlertsPanel;
