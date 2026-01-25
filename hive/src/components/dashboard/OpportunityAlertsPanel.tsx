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
import { useOpportunityStore, getPriorityColor, getPriorityBgColor, formatRate } from '@/stores';
import type { OpportunityAlert, OpportunityPriority } from '@/types/opportunity';

interface AlertItemProps {
  alert: OpportunityAlert;
  onDismiss: (id: string) => void;
  onAction: (id: string) => void;
}

function AlertIcon({ type }: { type: string }) {
  switch (type) {
    case 'demand_spike':
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
          />
        </svg>
      );
    case 'idle_earning':
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M13 10V3L4 14h7v7l9-11h-7z"
          />
        </svg>
      );
    case 'optimal_window':
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      );
    case 'gaming_pause_suggest':
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z"
          />
        </svg>
      );
    case 'model_enable':
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 9v3m0 0v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      );
    case 'surge_ending':
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          />
        </svg>
      );
    case 'tier_upgrade':
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z"
          />
        </svg>
      );
    case 'regional_premium':
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
          />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
          />
        </svg>
      );
    default:
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
      );
  }
}

function PriorityBadge({ priority }: { priority: OpportunityPriority }) {
  const labels: Record<OpportunityPriority, string> = {
    urgent: 'URGENT',
    high: 'HIGH',
    medium: 'MED',
    low: 'LOW',
  };

  return (
    <span
      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${getPriorityBgColor(priority)} ${getPriorityColor(priority)}`}
      data-testid={`priority-badge-${priority}`}
    >
      {labels[priority]}
    </span>
  );
}

function AlertItem({ alert, onDismiss, onAction }: AlertItemProps) {
  const timeAgo = getTimeAgo(alert.detectedAt);

  return (
    <div
      className={`p-3 rounded-lg border ${getPriorityBgColor(alert.priority)} transition-all duration-200 hover:scale-[1.01]`}
      data-testid={`opportunity-alert-${alert.id}`}
    >
      <div className="flex items-start gap-2">
        <div className={`mt-0.5 ${getPriorityColor(alert.priority)}`}>
          <AlertIcon type={alert.type} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <PriorityBadge priority={alert.priority} />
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

function getTimeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);

  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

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
          className={`text-xs font-medium ${
            marketIntelligence.networkDemandLevel === 'surge'
              ? 'text-red-400'
              : marketIntelligence.networkDemandLevel === 'high'
                ? 'text-orange-400'
                : marketIntelligence.networkDemandLevel === 'medium'
                  ? 'text-yellow-400'
                  : 'text-green-400'
          }`}
        >
          {marketIntelligence.networkDemandLevel.toUpperCase()} DEMAND
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="text-[10px] text-gray-500">Your Rate</div>
          <div className="text-lg font-bold text-white">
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
          <div className="text-lg font-bold text-comqute-fuchsia">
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

interface OpportunityAlertsPanelProps {
  prominence?: CardProminence;
}

export function OpportunityAlertsPanel({ prominence }: OpportunityAlertsPanelProps) {
  // Use useShallow to prevent infinite re-renders from array selectors
  const { isLoading, fetchOpportunityAlerts, dismissAlert, actOnAlert, clearAllAlerts, alerts } =
    useOpportunityStore(
      useShallow((state) => ({
        isLoading: state.isLoading,
        fetchOpportunityAlerts: state.fetchOpportunityAlerts,
        dismissAlert: state.dismissAlert,
        actOnAlert: state.actOnAlert,
        clearAllAlerts: state.clearAllAlerts,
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

  useEffect(() => {
    fetchOpportunityAlerts();

    // Refresh every 60 seconds
    const interval = setInterval(() => {
      fetchOpportunityAlerts();
    }, 60000);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDismiss = useCallback(
    async (alertId: string) => {
      try {
        await dismissAlert(alertId);
      } catch {
        // Error logged in store
      }
    },
    [dismissAlert]
  );

  const handleAction = useCallback(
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
      data-testid="opportunity-alerts-panel"
      role="region"
      aria-label="Earning opportunities and alerts"
      aria-roledescription="opportunity-alerts"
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
          {activeAlerts.length > 0 && (
            <span className="bg-comqute-fuchsia/20 text-comqute-fuchsia text-xs font-medium px-2 py-0.5 rounded-full">
              {activeAlerts.length}
            </span>
          )}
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
              <span className="text-lg font-bold text-emerald-400">
                {formatRate(totalPotential)}
              </span>
            </div>
          </div>
        )}

        {/* Alerts List */}
        <div className="flex-1 overflow-y-auto space-y-density-xs pr-1">
          {activeAlerts.length === 0 ? (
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
              <p className="text-fluid-sm text-gray-500">No active opportunities</p>
              <p className="text-xs text-gray-600 mt-1">
                We&apos;ll alert you when earning chances appear
              </p>
            </div>
          ) : (
            activeAlerts.map((alert) => (
              <AlertItem
                key={alert.id}
                alert={alert}
                onDismiss={handleDismiss}
                onAction={handleAction}
              />
            ))
          )}
        </div>

        {/* Clear All Button */}
        {activeAlerts.length > 2 && (
          <div className="pt-2 mt-2 border-t border-comqute-border">
            <button
              onClick={clearAllAlerts}
              className="w-full text-xs text-gray-500 hover:text-gray-300 py-1 transition-colors"
              data-testid="clear-all-alerts-btn"
            >
              Clear all alerts
            </button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
