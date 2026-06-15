import { useEffect } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import {
  usePricingStore,
  formatRate,
  formatMultiplier,
  getDemandColor,
  getTierBadgeStyle,
} from '@/stores';
import { Spinner } from '@/components/ui/Spinner';
import { SkeletonPanel } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

function SurgeBadge({ isActive, multiplier }: { isActive: boolean; multiplier: number }) {
  if (!isActive) return null;

  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-900/40 border border-red-500/50 text-red-300 text-fluid-xs font-medium animate-pulse"
      data-testid="surge-badge"
    >
      <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
        <path d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z" />
      </svg>
      SURGE {formatMultiplier(multiplier)}
    </span>
  );
}

function ReputationTierBadge({ tier, score }: { tier: string; score: number }) {
  const tierLabel = tier.charAt(0).toUpperCase() + tier.slice(1);

  return (
    <div className="flex items-center gap-density-xs" data-testid="reputation-tier-badge">
      <span
        className={`px-2 py-0.5 rounded-full border text-fluid-xs font-medium ${getTierBadgeStyle(tier)}`}
      >
        {tierLabel}
      </span>
      <span className="text-gray-400 text-fluid-sm">{score.toFixed(1)} / 5.0</span>
    </div>
  );
}

function PricingFactorRow({
  label,
  multiplier,
  highlight = false,
}: {
  label: string;
  multiplier: number;
  highlight?: boolean;
}) {
  const formatted = formatMultiplier(multiplier);
  if (!formatted) return null;

  return (
    <div className="flex justify-between items-center text-fluid-sm">
      <span className="text-gray-400">{label}</span>
      <span className={highlight ? 'text-hive-yellow font-medium' : 'text-white'}>{formatted}</span>
    </div>
  );
}

function PredictionChart({
  predictions,
}: {
  predictions: { timestamp: number; predictedRateCents: number }[];
}) {
  const chartData = predictions.slice(0, 12).map((p, i) => ({
    hour: `+${i + 1}h`,
    rate: p.predictedRateCents,
  }));

  return (
    <div className="h-20 mt-2" data-testid="prediction-chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData}>
          <XAxis
            dataKey="hour"
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 9, fill: '#6B7280' }}
          />
          <YAxis hide domain={['dataMin - 1', 'dataMax + 1']} />
          <Tooltip
            contentStyle={{
              backgroundColor: '#1e1e3f',
              border: '1px solid #2d2d5a',
              borderRadius: '8px',
              fontSize: '12px',
            }}
            labelStyle={{ color: '#9CA3AF' }}
            formatter={(value: number) => [formatRate(value), 'Rate']}
          />
          <Line type="monotone" dataKey="rate" stroke="#FFC107" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function AlertItem({
  alert,
  onMarkRead,
}: {
  alert: { id: string; message: string; priority: string; isRead: boolean };
  onMarkRead: (id: string) => void;
}) {
  const priorityColors: Record<string, string> = {
    high: 'border-l-red-500 bg-red-900/10',
    medium: 'border-l-yellow-500 bg-yellow-900/10',
    low: 'border-l-blue-500 bg-blue-900/10',
  };

  return (
    <div
      className={`border-l-2 pl-2 py-1 ${priorityColors[alert.priority] || priorityColors.low} ${
        alert.isRead ? 'opacity-50' : ''
      }`}
      data-testid={`pricing-alert-${alert.id}`}
    >
      <p className="text-fluid-xs text-white">{alert.message}</p>
      {!alert.isRead && (
        <button
          onClick={() => onMarkRead(alert.id)}
          className="text-fluid-xs text-gray-500 hover:text-gray-300 mt-0.5"
          data-testid={`mark-alert-read-${alert.id}`}
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

/** Error banner for pricing fetch failures, with a retry action. */
function PricingErrorBanner({
  errorMessage,
  onRetry,
}: {
  errorMessage: string;
  onRetry: () => void;
}) {
  return (
    <div
      className="mb-3 p-2 rounded-lg bg-red-900/20 border border-red-700/50"
      data-testid="pricing-error-banner"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-density-xs">
          <span className="text-red-400 text-fluid-xs font-medium">ERROR</span>
          <span className="text-red-200/70 text-fluid-xs">Unable to fetch pricing</span>
        </div>
        <button
          onClick={onRetry}
          className="text-red-400 text-fluid-xs hover:text-red-300 underline transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-1 focus-visible:ring-offset-comqute-darker rounded active:scale-95"
          data-testid="pricing-retry-btn"
        >
          Retry
        </button>
      </div>
      {errorMessage && (
        <p className="text-red-200/60 text-fluid-xs mt-1 truncate" title={errorMessage}>
          {errorMessage}
        </p>
      )}
    </div>
  );
}

interface PricingPanelProps {
  prominence?: CardProminence;
}

export function PricingPanel({ prominence }: PricingPanelProps) {
  const {
    workerPricing,
    networkStats,
    predictions,
    alerts,
    earningsProjection,
    isLoading,
    error,
    lastUpdatedAt,
    fetchWorkerPricing,
    fetchNetworkStats,
    fetchPredictions,
    fetchAlerts,
    fetchEarningsProjection,
    markAlertRead,
  } = usePricingStore();

  useEffect(() => {
    // Fetch pricing data on mount
    fetchWorkerPricing();
    fetchNetworkStats();
    fetchPredictions(12);
    fetchAlerts();
    fetchEarningsProjection(24);

    // Set up refresh interval (every 30 seconds)
    const interval = setInterval(() => {
      fetchWorkerPricing();
      fetchNetworkStats();
      fetchAlerts();
    }, 30000);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unreadAlerts = alerts.filter((a) => !a.isRead);

  // Initial loading: fetching with no data ever resolved yet.
  const showInitialLoading = isLoading && lastUpdatedAt === null;
  // Surface a fetch failure when there is no cached pricing to fall back on.
  const showError = error !== null && !workerPricing;
  // Loaded successfully but the backend returned nothing to show.
  const showEmptyState =
    !showInitialLoading &&
    !showError &&
    !workerPricing &&
    !networkStats &&
    !earningsProjection &&
    predictions.length === 0 &&
    unreadAlerts.length === 0;

  const handleRetry = () => {
    fetchWorkerPricing();
    fetchNetworkStats();
    fetchPredictions(12);
    fetchAlerts();
    fetchEarningsProjection(24);
  };

  return (
    <Card
      className="h-full"
      prominence={prominence}
      data-testid="pricing-panel"
      role="region"
      aria-label="Dynamic pricing information"
      aria-roledescription="pricing-tracker"
    >
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-density-xs">
            <span>Dynamic Pricing</span>
            {isLoading && <Spinner size="sm" />}
          </div>
          {workerPricing?.surge.isActive && (
            <SurgeBadge
              isActive={workerPricing.surge.isActive}
              multiplier={workerPricing.surge.multiplier}
            />
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {showInitialLoading ? (
          <SkeletonPanel rows={4} showChart />
        ) : showError ? (
          <EmptyState
            variant="generic"
            title="Couldn't load pricing"
            description={error ?? 'Something went wrong while fetching pricing data.'}
            actionLabel="Retry"
            onAction={handleRetry}
          />
        ) : showEmptyState ? (
          <EmptyState
            variant="generic"
            title="No pricing data yet"
            description="Pricing information will appear here once the network reports activity."
            actionLabel="Refresh"
            onAction={handleRetry}
          />
        ) : (
          <>
            {/* Error banner shown when a refresh failed but cached pricing is still visible */}
            {error !== null && workerPricing && (
              <PricingErrorBanner errorMessage={error} onRetry={handleRetry} />
            )}

            {/* Current Rate */}
            <div className="mb-4">
              <div className="flex justify-between items-baseline mb-1">
                <span className="text-gray-400 text-fluid-sm">Current Rate</span>
                {networkStats && (
                  <span className={`text-fluid-xs ${getDemandColor(networkStats.demandLevel)}`}>
                    {networkStats.demandLevel.toUpperCase()} demand
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-density-xs">
                <span
                  className="text-3xl font-bold text-hive-yellow"
                  data-testid="current-rate-value"
                >
                  {workerPricing ? formatRate(workerPricing.currentRateCents) : '--'}
                </span>
                <span className="text-gray-500 text-fluid-sm">per image</span>
              </div>
              {workerPricing && workerPricing.currentRateCents !== workerPricing.baseRateCents && (
                <span className="text-fluid-xs text-gray-500">
                  Base: {formatRate(workerPricing.baseRateCents)}
                </span>
              )}
            </div>

            {/* Reputation Tier */}
            {workerPricing?.reputation && (
              <div className="mb-4 pb-3 border-b border-hive-border">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-gray-400 text-fluid-sm">Reputation</span>
                  <ReputationTierBadge
                    tier={workerPricing.reputation.tier}
                    score={workerPricing.reputation.score}
                  />
                </div>
                {workerPricing.reputation.jobsToNextTier && (
                  <div className="text-fluid-xs text-gray-500">
                    {workerPricing.reputation.jobsToNextTier} jobs to next tier (
                    {formatMultiplier(
                      workerPricing.reputation.tier === 'standard'
                        ? 1.1
                        : workerPricing.reputation.tier === 'trusted'
                          ? 1.25
                          : 1.5
                    )}{' '}
                    bonus)
                  </div>
                )}
              </div>
            )}

            {/* Pricing Factors */}
            {workerPricing?.factors && (
              <div className="mb-4 pb-3 border-b border-hive-border space-y-1">
                <span className="text-gray-400 text-fluid-xs uppercase tracking-wide">
                  Active Multipliers
                </span>
                <PricingFactorRow
                  label="Demand"
                  multiplier={workerPricing.factors.demandMultiplier}
                />
                <PricingFactorRow
                  label="Reputation"
                  multiplier={workerPricing.factors.reputationMultiplier}
                  highlight
                />
                <PricingFactorRow label="Time" multiplier={workerPricing.factors.timeMultiplier} />
                <PricingFactorRow
                  label="Model"
                  multiplier={workerPricing.factors.modelMultiplier}
                />
              </div>
            )}

            {/* Price Predictions */}
            {predictions.length > 0 && (
              <div className="mb-4 pb-3 border-b border-hive-border">
                <span className="text-gray-400 text-fluid-xs uppercase tracking-wide">
                  12-Hour Forecast
                </span>
                <PredictionChart predictions={predictions} />
              </div>
            )}

            {/* Earnings Projection */}
            {earningsProjection && (
              <div className="mb-4 pb-3 border-b border-hive-border">
                <div className="flex justify-between items-center">
                  <span className="text-gray-400 text-fluid-sm">24h Projection</span>
                  <span
                    className="text-lg font-semibold text-white"
                    data-testid="earnings-projection-value"
                  >
                    {formatRate(earningsProjection.projectedEarningsCents)}
                  </span>
                </div>
                <div className="flex justify-between text-fluid-xs text-gray-500 mt-1">
                  <span>~{earningsProjection.expectedJobCount} jobs</span>
                  <span>
                    Range: {formatRate(earningsProjection.lowEstimateCents)} -{' '}
                    {formatRate(earningsProjection.highEstimateCents)}
                  </span>
                </div>
              </div>
            )}

            {/* Network Stats */}
            {networkStats && (
              <div className="mb-4 pb-3 border-b border-hive-border">
                <span className="text-gray-400 text-fluid-xs uppercase tracking-wide mb-2 block">
                  Network
                </span>
                <div className="grid grid-cols-2 gap-density-xs text-fluid-sm">
                  <div>
                    <span className="text-gray-500">Queue</span>
                    <span className="text-white ml-2" data-testid="queue-length-value">
                      {networkStats.totalQueueLength}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-500">Workers</span>
                    <span className="text-white ml-2" data-testid="active-workers-value">
                      {networkStats.activeWorkers}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-500">Avg Rate</span>
                    <span className="text-white ml-2">{formatRate(networkStats.avgRateCents)}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">Premium</span>
                    <span className="text-white ml-2">{networkStats.premiumWorkers}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Pricing Alerts */}
            {unreadAlerts.length > 0 && (
              <div>
                <span className="text-gray-400 text-fluid-xs uppercase tracking-wide mb-2 block">
                  Alerts ({unreadAlerts.length})
                </span>
                <div className="space-y-2">
                  {unreadAlerts.slice(0, 3).map((alert) => (
                    <AlertItem key={alert.id} alert={alert} onMarkRead={markAlertRead} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
