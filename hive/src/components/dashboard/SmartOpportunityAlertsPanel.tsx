/**
 * SmartOpportunityAlertsPanel Component
 *
 * Enhanced OpportunityAlertsPanel with Datadog-style smart alert grouping.
 * Correlates related alerts, groups by root cause, and shows correlation graphs.
 */

import { useEffect, useCallback, useState, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { useOpportunityStore, formatRate } from '@/stores';
import {
  useSmartAlertStore,
  useActiveGroups,
  useGroupingStats,
  useSelectedGroup,
  useSelectedAlert,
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
// Main Panel Component
// ============================================================================

interface SmartOpportunityAlertsPanelProps {
  prominence?: CardProminence;
}

export function SmartOpportunityAlertsPanel({ prominence }: SmartOpportunityAlertsPanelProps) {
  // Use useShallow to prevent infinite re-renders from array selectors
  const { isLoading, fetchOpportunityAlerts, alerts } = useOpportunityStore(
    useShallow((state) => ({
      isLoading: state.isLoading,
      fetchOpportunityAlerts: state.fetchOpportunityAlerts,
      alerts: state.alerts,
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
            /* Legacy List View - Fallback to original behavior */
            <div className="text-center py-4 text-xs text-gray-500">
              Smart grouping is disabled. Enable it for intelligent alert correlation.
            </div>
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
