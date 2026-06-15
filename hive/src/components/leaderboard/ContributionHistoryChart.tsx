/**
 * ContributionHistoryChart - Personal contribution history visualization
 *
 * Shows daily contribution chart with stats summary and streak information.
 */
import { useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from '@/components/ui/Spinner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useLeaderboardStore, useContributionHistory } from '@/stores';
import type { ContributionHistoryEntry } from '@/types/leaderboard';

interface ContributionHistoryChartProps {
  className?: string;
  days?: number;
}

type HistoryMetric = 'images' | 'jobs' | 'earnings' | 'hours';

export function ContributionHistoryChart({ className, days = 30 }: ContributionHistoryChartProps) {
  const history = useContributionHistory();
  const { historyFetchStatus, errorMessage, fetchContributionHistory } = useLeaderboardStore();
  const [selectedMetric, setSelectedMetric] = useState<HistoryMetric>('images');

  // Fetch on mount
  useEffect(() => {
    fetchContributionHistory(days);
  }, [fetchContributionHistory, days]);

  const isLoading = historyFetchStatus === 'loading';

  // Calculate chart data based on selected metric
  const chartData = useMemo(() => {
    if (!history?.dailyHistory.length) return [];

    return history.dailyHistory.map((entry) => ({
      date: entry.date,
      value: getMetricValue(entry, selectedMetric),
      label: formatDate(entry.date),
    }));
  }, [history, selectedMetric]);

  const maxValue = useMemo(() => {
    if (!chartData.length) return 0;
    return Math.max(...chartData.map((d) => d.value), 1);
  }, [chartData]);

  const metrics: { id: HistoryMetric; label: string; color: string }[] = [
    { id: 'images', label: 'Images', color: 'cyan' },
    { id: 'jobs', label: 'Jobs', color: 'fuchsia' },
    { id: 'earnings', label: 'Earnings', color: 'green' },
    { id: 'hours', label: 'Hours', color: 'yellow' },
  ];

  return (
    <Card className={cn('flex flex-col', className)} data-testid="contribution-history">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <ChartIcon className="w-5 h-5 text-comqute-cyan" />
            <span>Your Contribution History</span>
            {isLoading && <Spinner size="sm" />}
          </CardTitle>
        </div>

        {/* Metric Selector */}
        <div className="flex gap-1 mt-2">
          {metrics.map((metric) => (
            <button
              key={metric.id}
              onClick={() => setSelectedMetric(metric.id)}
              className={cn(
                'px-2.5 py-1 text-xs font-medium rounded-md transition-colors',
                selectedMetric === metric.id
                  ? 'font-semibold'
                  : 'text-gray-400 hover:text-gray-300 hover:bg-comqute-surface'
              )}
              style={{
                backgroundColor:
                  selectedMetric === metric.id ? getMetricColor(metric.id) + '33' : undefined,
                color: selectedMetric === metric.id ? getMetricColor(metric.id) : undefined,
              }}
              data-testid={`history-metric-${metric.id}`}
            >
              {metric.label}
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col min-h-0">
        {/* Error State */}
        {historyFetchStatus === 'error' && errorMessage && (
          <div className="mb-3 p-3 rounded-lg bg-red-900/20 border border-red-700/50">
            <span className="text-red-400 text-sm">{errorMessage}</span>
          </div>
        )}

        {/* Stats Summary */}
        {history && (
          <div className="grid grid-cols-4 gap-3 mb-4">
            <StatCard
              label="Total Images"
              value={history.totalImagesAllTime.toLocaleString()}
              icon={<ImageIcon className="w-4 h-4" />}
              color="cyan"
            />
            <StatCard
              label="Total Jobs"
              value={history.totalJobsAllTime.toLocaleString()}
              icon={<JobIcon className="w-4 h-4" />}
              color="fuchsia"
            />
            <StatCard
              label="Compute Hours"
              value={Math.floor(history.totalComputeHoursAllTime).toLocaleString()}
              icon={<ClockIcon className="w-4 h-4" />}
              color="yellow"
            />
            <StatCard
              label="Best Day"
              value={history.bestDayImages.toLocaleString()}
              subLabel={formatDate(history.bestDayDate)}
              icon={<TrophyIcon className="w-4 h-4" />}
              color="green"
            />
          </div>
        )}

        {/* Streaks */}
        {history && (
          <div className="flex gap-4 mb-4">
            <StreakCard
              label="Current Streak"
              value={history.currentUptimeStreak}
              unit="days"
              active
            />
            <StreakCard label="Longest Streak" value={history.longestUptimeStreak} unit="days" />
          </div>
        )}

        {/* Bar Chart */}
        {chartData.length > 0 && (
          <div className="flex-1 min-h-[150px]">
            <div className="h-full flex items-end gap-0.5">
              {chartData.map((data, i) => {
                const height = (data.value / maxValue) * 100;
                return (
                  <div
                    key={i}
                    className="relative flex-1 h-full flex flex-col justify-end items-center group"
                    data-testid={`history-bar-${i}`}
                  >
                    {/* Tooltip */}
                    <div className="hidden group-hover:block absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 rounded bg-comqute-dark border border-comqute-border text-xs whitespace-nowrap z-10 pointer-events-none">
                      <div className="font-medium">{data.label}</div>
                      <div style={{ color: getMetricColor(selectedMetric) }}>
                        {formatMetricValue(data.value, selectedMetric)}
                      </div>
                    </div>
                    {/* Bar */}
                    <div
                      className="w-full rounded-t transition-all duration-200 group-hover:opacity-80"
                      title={`${data.label}: ${formatMetricValue(data.value, selectedMetric)}`}
                      style={{
                        height: `${Math.max(height, 2)}%`,
                        backgroundColor: getMetricColor(selectedMetric),
                        opacity: height > 0 ? 0.6 : 0.1,
                      }}
                    />
                  </div>
                );
              })}
            </div>

            {/* X-axis labels (every 7 days) — one slot per bar so labels stay aligned */}
            <div className="flex gap-0.5 mt-2">
              {chartData.map((data, i) => {
                const isLast = i === chartData.length - 1;
                const showLabel = i % 7 === 0 || isLast;
                const align = i === 0 ? 'text-left' : isLast ? 'text-right' : 'text-center';
                return (
                  <span
                    key={i}
                    className={cn(
                      'flex-1 text-xs text-gray-500 whitespace-nowrap overflow-visible',
                      align
                    )}
                  >
                    {showLabel ? data.label : ''}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Loading State */}
        {isLoading && !history && (
          <div className="flex items-center justify-center py-12">
            <Spinner size="lg" />
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !history && (
          <div className="flex flex-col items-center justify-center py-12 text-gray-400">
            <ChartIcon className="w-12 h-12 mb-3 text-gray-600" />
            <span className="text-sm">No contribution history yet</span>
            <span className="text-xs mt-1">Start contributing to track your progress!</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Helper Components
// ============================================================================

interface StatCardProps {
  label: string;
  value: string;
  subLabel?: string;
  icon: React.ReactNode;
  color: 'cyan' | 'fuchsia' | 'yellow' | 'green';
}

function StatCard({ label, value, subLabel, icon, color }: StatCardProps) {
  const colorClasses = {
    cyan: 'text-cyan-400',
    fuchsia: 'text-fuchsia-400',
    yellow: 'text-yellow-400',
    green: 'text-green-400',
  };

  return (
    <div className="p-3 rounded-lg bg-comqute-surface/50 border border-comqute-border">
      <div className="flex items-center gap-2 mb-1">
        <div className={colorClasses[color]}>{icon}</div>
        <span className="text-xs text-gray-500">{label}</span>
      </div>
      <div className={cn('text-lg font-bold', colorClasses[color])}>{value}</div>
      {subLabel && <div className="text-xs text-gray-500">{subLabel}</div>}
    </div>
  );
}

interface StreakCardProps {
  label: string;
  value: number;
  unit: string;
  active?: boolean;
}

function StreakCard({ label, value, unit, active }: StreakCardProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 px-4 py-2 rounded-lg border',
        active
          ? 'bg-orange-500/10 border-orange-500/30'
          : 'bg-comqute-surface/50 border-comqute-border'
      )}
    >
      <FlameIcon className={cn('w-6 h-6', active ? 'text-orange-400' : 'text-gray-500')} />
      <div>
        <div className={cn('text-lg font-bold', active ? 'text-orange-400' : 'text-gray-300')}>
          {value} {unit}
        </div>
        <div className="text-xs text-gray-500">{label}</div>
      </div>
    </div>
  );
}

// ============================================================================
// Utility Functions
// ============================================================================

function getMetricValue(entry: ContributionHistoryEntry, metric: HistoryMetric): number {
  switch (metric) {
    case 'images':
      return entry.imagesProcessed;
    case 'jobs':
      return entry.jobsCompleted;
    case 'earnings':
      return entry.earnings;
    case 'hours':
      return entry.computeHours;
  }
}

function getMetricColor(metric: HistoryMetric): string {
  switch (metric) {
    case 'images':
      return '#22d3ee'; // cyan
    case 'jobs':
      return '#e879f9'; // fuchsia
    case 'earnings':
      return '#10b981'; // green
    case 'hours':
      return '#facc15'; // yellow
  }
}

function formatMetricValue(value: number, metric: HistoryMetric): string {
  switch (metric) {
    case 'images':
      return `${value.toLocaleString()} images`;
    case 'jobs':
      return `${value.toLocaleString()} jobs`;
    case 'earnings':
      return `$${value.toFixed(2)}`;
    case 'hours':
      return `${value.toFixed(1)}h`;
  }
}

function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ============================================================================
// Icons
// ============================================================================

function ChartIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <line x1="12" y1="20" x2="12" y2="10" />
      <line x1="18" y1="20" x2="18" y2="4" />
      <line x1="6" y1="20" x2="6" y2="16" />
    </svg>
  );
}

function ImageIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <polyline points="21 15 16 10 5 21" />
    </svg>
  );
}

function JobIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  );
}

function ClockIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function TrophyIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

function FlameIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </svg>
  );
}
