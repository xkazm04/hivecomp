import { useMemo } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { MorphingNumber } from '@/components/ui/MorphingNumber';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useEarningsStore, useWorkerStore, useGpuStore, useSettingsStore } from '@/stores';
import { formatCurrency, formatRelativeTime, formatHourlyRate } from '@/lib/format';
import { Spinner } from '@/components/ui/Spinner';
import { SkeletonEarningsPanel } from '@/components/ui/Skeleton';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { EmptyState } from '@/components/ui/EmptyState';
import { createLogger } from '@/lib/logger';
import type { ProfitabilityInsights } from '@/types/earnings';

const logger = createLogger('EarningsPanel');

/** Minimum active time (in seconds) to show reliable hourly rate estimates */
const MIN_ACTIVE_TIME_FOR_ESTIMATE_SECONDS = 300; // 5 minutes

/**
 * Calculate profitability insights from earnings and power data.
 */
function calculateProfitabilityInsights(
  earningsCents: number,
  activeTimeSeconds: number,
  powerDrawWatts: number | null,
  electricityRateCentsPerKwh: number
): ProfitabilityInsights {
  const hasEnoughData = activeTimeSeconds >= MIN_ACTIVE_TIME_FOR_ESTIMATE_SECONDS;

  if (!hasEnoughData || activeTimeSeconds === 0) {
    return {
      hourlyRateCents: null,
      electricityCostPerHourCents: null,
      netHourlyRateCents: null,
      activeTimeSeconds,
      earningsCents,
      hasEnoughData: false,
    };
  }

  // Calculate hourly rate from actual earnings and active time
  const hoursActive = activeTimeSeconds / 3600;
  const hourlyRateCents = Math.round(earningsCents / hoursActive);

  // Calculate electricity cost per hour if power data available
  let electricityCostPerHourCents: number | null = null;
  if (powerDrawWatts !== null && powerDrawWatts > 0) {
    // Convert watts to kW, multiply by rate per kWh
    const kW = powerDrawWatts / 1000;
    electricityCostPerHourCents = Math.round(kW * electricityRateCentsPerKwh);
  }

  // Calculate net hourly rate
  const netHourlyRateCents =
    electricityCostPerHourCents !== null ? hourlyRateCents - electricityCostPerHourCents : null;

  return {
    hourlyRateCents,
    electricityCostPerHourCents,
    netHourlyRateCents,
    activeTimeSeconds,
    earningsCents,
    hasEnoughData: true,
  };
}

/** Status banner component for earnings fetch status */
function EarningsStatusBanner({
  fetchStatus,
  errorMessage,
  lastFetchedAt,
  onRetry,
}: {
  fetchStatus: string;
  errorMessage: string | null;
  lastFetchedAt: number | null;
  onRetry?: () => void;
}) {
  if (fetchStatus === 'success') {
    return null;
  }

  if (fetchStatus === 'no_earnings_yet') {
    return (
      <div
        className="mb-3 p-2 rounded-lg bg-hive-surface/50 border border-hive-border"
        data-testid="earnings-no-data-banner"
      >
        <div className="flex items-center gap-density-xs">
          <span className="text-blue-400 text-sm">
            No earnings yet - complete jobs to start earning!
          </span>
        </div>
      </div>
    );
  }

  if (fetchStatus === 'stale') {
    return (
      <div
        className="mb-3 p-2 rounded-lg bg-yellow-900/20 border border-yellow-700/50"
        data-testid="earnings-stale-banner"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-density-xs">
            <span className="text-yellow-400 text-xs font-medium">STALE</span>
            <span className="text-yellow-200/70 text-xs">
              {lastFetchedAt
                ? `Last updated ${formatRelativeTime(lastFetchedAt)}`
                : 'Showing cached data'}
            </span>
          </div>
          {onRetry && (
            <button
              onClick={onRetry}
              className="text-yellow-400 text-xs hover:text-yellow-300 underline transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 focus-visible:ring-offset-1 focus-visible:ring-offset-comqute-darker rounded active:scale-95"
              data-testid="earnings-retry-btn"
            >
              Retry
            </button>
          )}
        </div>
        {errorMessage && (
          <p className="text-yellow-200/60 text-xs mt-1 truncate" title={errorMessage}>
            {errorMessage}
          </p>
        )}
      </div>
    );
  }

  if (fetchStatus === 'error') {
    return (
      <div
        className="mb-3 p-2 rounded-lg bg-red-900/20 border border-red-700/50"
        data-testid="earnings-error-banner"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-density-xs">
            <span className="text-red-400 text-xs font-medium">ERROR</span>
            <span className="text-red-200/70 text-xs">Unable to fetch earnings</span>
          </div>
          {onRetry && (
            <button
              onClick={onRetry}
              className="text-red-400 text-xs hover:text-red-300 underline transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-1 focus-visible:ring-offset-comqute-darker rounded active:scale-95"
              data-testid="earnings-retry-btn"
            >
              Retry
            </button>
          )}
        </div>
        {errorMessage && (
          <p className="text-red-200/60 text-xs mt-1 truncate" title={errorMessage}>
            {errorMessage}
          </p>
        )}
      </div>
    );
  }

  return null;
}

/** Profitability insights section showing hourly rate and costs */
function ProfitabilityInsightsSection({
  insights,
  onConfigureClick,
}: {
  insights: ProfitabilityInsights;
  onConfigureClick: () => void;
}) {
  if (!insights.hasEnoughData) {
    return (
      <div
        className="mt-3 p-2 rounded bg-hive-surface/30 border border-hive-border/50"
        data-testid="profitability-not-enough-data"
      >
        <p className="text-[10px] text-gray-500 text-center">Keep working to see hourly rate</p>
      </div>
    );
  }

  const { hourlyRateCents, electricityCostPerHourCents, netHourlyRateCents } = insights;

  // Only show net rate message if we have both values
  const showNetRate = netHourlyRateCents !== null && electricityCostPerHourCents !== null;
  const isNetPositive = netHourlyRateCents !== null && netHourlyRateCents > 0;

  return (
    <div
      className="mt-3 p-2 rounded bg-gradient-to-br from-emerald-900/20 to-teal-900/20 border border-emerald-700/30"
      data-testid="profitability-insights-section"
    >
      {/* Hourly Rate Header */}
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] text-emerald-300/80 uppercase tracking-wide">Rate</span>
        <span
          className="text-fluid-sm font-bold font-mono text-emerald-400"
          data-testid="hourly-rate-value"
        >
          {hourlyRateCents !== null ? formatHourlyRate(hourlyRateCents) : '--'}
        </span>
      </div>

      {/* Electricity Cost (if available) */}
      {electricityCostPerHourCents !== null && (
        <div className="flex items-center justify-between mb-1 text-[10px]">
          <span className="text-gray-500">Power cost</span>
          <span className="text-orange-400 font-mono" data-testid="electricity-cost-value">
            -{formatHourlyRate(electricityCostPerHourCents)}
          </span>
        </div>
      )}

      {/* Net Earnings Message */}
      {showNetRate && (
        <div
          className={`mt-1.5 pt-1.5 border-t border-emerald-700/30 ${isNetPositive ? 'text-emerald-300' : 'text-orange-300'}`}
          data-testid="net-earnings-message"
        >
          <p className="text-[10px]">
            {isNetPositive ? (
              <>
                Net:{' '}
                <span className="font-semibold text-emerald-400 font-mono">
                  {formatHourlyRate(netHourlyRateCents)}
                </span>{' '}
                after power
              </>
            ) : (
              <>
                Net:{' '}
                <span className="font-semibold text-orange-400 font-mono">
                  {formatHourlyRate(netHourlyRateCents)}
                </span>
              </>
            )}
          </p>
        </div>
      )}

      {/* Configure Electricity Rate Link */}
      <button
        onClick={onConfigureClick}
        className="mt-1.5 text-[9px] text-gray-600 hover:text-gray-400 underline transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400 rounded"
        data-testid="configure-electricity-rate-btn"
      >
        {electricityCostPerHourCents !== null ? 'Adjust rate' : 'Add electricity rate'}
      </button>
    </div>
  );
}

interface EarningsPanelProps {
  prominence?: CardProminence;
}

export function EarningsPanel({ prominence }: EarningsPanelProps) {
  const {
    todayCents,
    thisWeekCents,
    allTimeCents,
    dailyHistory,
    fetchStatus,
    errorMessage,
    lastFetchedAt,
    isLoading,
  } = useEarningsStore();

  // Get worker stats for active time
  const activeTimeTodaySeconds = useWorkerStore((state) => state.activeTimeTodaySeconds);

  // Get GPU power draw for electricity cost estimation
  const gpuStats = useGpuStore((state) => state.stats);
  const powerDrawWatts = gpuStats?.powerDrawWatts ?? null;

  // Get electricity rate from settings
  const electricityRateCentsPerKwh = useSettingsStore((state) => state.electricity.rateCentsPerKwh);
  const openSettings = useSettingsStore((state) => state.openSettings);

  // Calculate profitability insights
  const profitabilityInsights = useMemo(
    () =>
      calculateProfitabilityInsights(
        todayCents,
        activeTimeTodaySeconds,
        powerDrawWatts,
        electricityRateCentsPerKwh
      ),
    [todayCents, activeTimeTodaySeconds, powerDrawWatts, electricityRateCentsPerKwh]
  );

  // Check if user has any real earnings
  const hasEarnings = allTimeCents > 0;
  const showEmptyState =
    fetchStatus === 'no_earnings_yet' || (!hasEarnings && fetchStatus === 'success');

  // Show initial loading state
  const showInitialLoading = isLoading && !lastFetchedAt;

  // Show dimmed values when stale or error
  const valueOpacity = fetchStatus === 'stale' || fetchStatus === 'error' ? 'opacity-60' : '';

  // Get fetchEarnings from earnings store
  const fetchEarnings = useEarningsStore((state) => state.fetchEarnings);

  // Prepare chart data from daily history or show empty placeholder
  const chartData =
    dailyHistory && dailyHistory.length > 0
      ? dailyHistory.map((d) => ({
          date: new Date(d.date).toLocaleDateString('en-US', { weekday: 'short' }),
          earnings: d.earningsCents,
        }))
      : [];

  // Retry handler that calls the Tauri backend
  const handleRetry = async () => {
    try {
      await fetchEarnings();
    } catch (error) {
      logger.error('Failed to retry earnings fetch:', error);
    }
  };

  // Open settings to general section for electricity rate configuration
  const handleConfigureElectricity = () => {
    openSettings('general');
  };

  return (
    <Card
      className="h-full"
      prominence={prominence}
      data-testid="earnings-panel"
      role="region"
      aria-label="Earnings tracker"
      aria-roledescription="earnings-tracker"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-density-xs">
          <span>Earnings</span>
          {isLoading && <Spinner size="sm" />}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {/* Initial loading skeleton */}
        {showInitialLoading ? (
          <SkeletonEarningsPanel />
        ) : (
          <>
            {/* Status banner for errors/stale data (only when not empty state) */}
            {!showEmptyState && (
              <EarningsStatusBanner
                fetchStatus={fetchStatus}
                errorMessage={errorMessage}
                lastFetchedAt={lastFetchedAt}
                onRetry={handleRetry}
              />
            )}

            {showEmptyState ? (
              <EmptyState
                variant="earnings"
                title="No earnings yet"
                description="Complete jobs to start earning. Your earnings will appear here once you process your first task."
              />
            ) : (
              <>
                {/* Earnings summary - compact layout */}
                <SectionHeader
                  label="Summary"
                  status={todayCents > 0 ? 'active' : 'idle'}
                  compact
                />
                <div className={`space-y-1.5 ${valueOpacity}`}>
                  <div className="flex justify-between items-center py-1">
                    <span className="text-[11px] text-gray-500 uppercase tracking-wide">Today</span>
                    <MorphingNumber
                      value={todayCents}
                      format={formatCurrency}
                      className="text-fluid-lg font-bold font-mono text-hive-yellow"
                      data-testid="earnings-today-value"
                    />
                  </div>
                  <div className="flex justify-between items-center py-1">
                    <span className="text-[11px] text-gray-500 uppercase tracking-wide">
                      This Week
                    </span>
                    <MorphingNumber
                      value={thisWeekCents}
                      format={formatCurrency}
                      className="text-fluid-sm font-semibold font-mono text-white"
                      data-testid="earnings-week-value"
                    />
                  </div>
                  <div className="flex justify-between items-center py-1">
                    <span className="text-[11px] text-gray-500 uppercase tracking-wide">
                      All Time
                    </span>
                    <MorphingNumber
                      value={allTimeCents}
                      format={formatCurrency}
                      className="text-fluid-sm font-semibold font-mono text-white"
                      data-testid="earnings-alltime-value"
                    />
                  </div>
                </div>

                {/* Mini chart - responsive height */}
                <SectionHeader label="7-Day Trend" className="mt-3" compact />
                {chartData.length > 0 ? (
                  <>
                    <div className={`h-16 ${valueOpacity}`}>
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={chartData}>
                          <defs>
                            <linearGradient id="earningsGradient" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.3} />
                              <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <XAxis
                            dataKey="date"
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 9, fill: '#6B7280' }}
                          />
                          <YAxis hide />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#1e1e3f',
                              border: '1px solid #2d2d5a',
                              borderRadius: '6px',
                              fontSize: '11px',
                            }}
                            labelStyle={{ color: '#9CA3AF' }}
                            formatter={(value: number) => [formatCurrency(value), 'Earnings']}
                          />
                          <Area
                            type="monotone"
                            dataKey="earnings"
                            stroke="#22d3ee"
                            strokeWidth={1.5}
                            fill="url(#earningsGradient)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </>
                ) : (
                  <div className="h-16 flex items-center justify-center border border-dashed border-comqute-border/50 rounded">
                    <p className="text-[10px] text-gray-600">Chart appears after first earnings</p>
                  </div>
                )}

                {/* Profitability Insights */}
                <ProfitabilityInsightsSection
                  insights={profitabilityInsights}
                  onConfigureClick={handleConfigureElectricity}
                />
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
