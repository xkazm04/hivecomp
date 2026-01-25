import { useEffect, useState, useMemo } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Area,
  ComposedChart,
  ReferenceLine,
} from 'recharts';
import {
  useSpotBiddingStore,
  getMarketConditionColor,
  getMarketConditionLabel,
  formatJobType,
} from '@/stores/spot-bidding-store';
import { formatCurrency, formatRelativeTime } from '@/lib/format';
import type { JobType, SpotHistoryPeriod, SpotRateHistoryPoint } from '@/types/spot-bidding';

const JOB_TYPES: JobType[] = [
  'image_generation',
  'txt2img',
  'img2img',
  'image_upscaling',
  'image_inpainting',
  'controlnet',
  'lora_training',
];

const PERIODS: { value: SpotHistoryPeriod; label: string }[] = [
  { value: '1h', label: '1H' },
  { value: '6h', label: '6H' },
  { value: '24h', label: '24H' },
  { value: '7d', label: '7D' },
  { value: '30d', label: '30D' },
];

interface ChartDataPoint {
  timestamp: number;
  time: string;
  avg: number;
  min: number;
  max: number;
  p25: number;
  p75: number;
  jobs: number;
  workers: number;
}

function formatTimestamp(timestamp: number, period: SpotHistoryPeriod): string {
  const date = new Date(timestamp);

  switch (period) {
    case '1h':
    case '6h':
      return date.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    case '24h':
      return date.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    case '7d':
      return date.toLocaleDateString('en-US', { weekday: 'short', hour: '2-digit', hour12: false });
    case '30d':
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    default:
      return date.toLocaleTimeString();
  }
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ChartDataPoint }>;
  label?: string;
}

function CustomTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;

  const data = payload[0].payload;

  return (
    <div
      className="bg-hive-surface/95 backdrop-blur-sm border border-hive-border rounded-lg p-3 shadow-lg"
      data-testid="chart-tooltip"
    >
      <div className="text-fluid-xs text-gray-400 mb-2">{data.time}</div>
      <div className="space-y-1 text-fluid-sm">
        <div className="flex justify-between gap-4">
          <span className="text-gray-400">Average:</span>
          <span className="text-hive-yellow font-medium">{formatCurrency(data.avg)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-gray-400">Range:</span>
          <span className="text-white">
            {formatCurrency(data.min)} - {formatCurrency(data.max)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-gray-400">P25-P75:</span>
          <span className="text-cyan-400">
            {formatCurrency(data.p25)} - {formatCurrency(data.p75)}
          </span>
        </div>
        <div className="border-t border-hive-border pt-1 mt-1">
          <div className="flex justify-between gap-4">
            <span className="text-gray-400">Jobs:</span>
            <span className="text-white">{data.jobs}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-gray-400">Workers:</span>
            <span className="text-white">{data.workers}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface TrendIndicatorProps {
  trendPercent: number;
}

function TrendIndicator({ trendPercent }: TrendIndicatorProps) {
  const isPositive = trendPercent > 0;
  const isSignificant = Math.abs(trendPercent) > 5;

  return (
    <div
      className={`flex items-center gap-1 text-fluid-sm ${
        isPositive
          ? isSignificant
            ? 'text-green-400'
            : 'text-green-400/70'
          : isSignificant
            ? 'text-red-400'
            : 'text-red-400/70'
      }`}
      data-testid="trend-indicator"
    >
      <svg
        className={`w-4 h-4 ${isPositive ? '' : 'rotate-180'}`}
        fill="currentColor"
        viewBox="0 0 20 20"
      >
        <path
          fillRule="evenodd"
          d="M5.293 9.707a1 1 0 010-1.414l4-4a1 1 0 011.414 0l4 4a1 1 0 01-1.414 1.414L11 7.414V15a1 1 0 11-2 0V7.414L6.707 9.707a1 1 0 01-1.414 0z"
          clipRule="evenodd"
        />
      </svg>
      <span>{Math.abs(trendPercent).toFixed(1)}%</span>
    </div>
  );
}

interface SpotHistoryChartProps {
  prominence?: CardProminence;
}

export function SpotHistoryChart({ prominence }: SpotHistoryChartProps) {
  const { rateHistory, marketStats, activeBid, isLoadingHistory, fetchRateHistory } =
    useSpotBiddingStore();

  const [selectedJobType, setSelectedJobType] = useState<JobType>('image_generation');
  const [selectedPeriod, setSelectedPeriod] = useState<SpotHistoryPeriod>('24h');

  // Fetch history when selection changes
  useEffect(() => {
    fetchRateHistory(selectedJobType, selectedPeriod);
  }, [selectedJobType, selectedPeriod, fetchRateHistory]);

  // Find the current history data
  const currentHistory = useMemo(() => {
    return rateHistory.find((h) => h.jobType === selectedJobType && h.period === selectedPeriod);
  }, [rateHistory, selectedJobType, selectedPeriod]);

  // Transform data for chart
  const chartData: ChartDataPoint[] = useMemo(() => {
    if (!currentHistory) return [];

    return currentHistory.dataPoints.map((point: SpotRateHistoryPoint) => ({
      timestamp: point.timestamp,
      time: formatTimestamp(point.timestamp, selectedPeriod),
      avg: point.avgRateCents,
      min: point.minRateCents,
      max: point.maxRateCents,
      p25: point.p25RateCents,
      p75: point.p75RateCents,
      jobs: point.jobCount,
      workers: point.activeWorkers,
    }));
  }, [currentHistory, selectedPeriod]);

  // Calculate Y axis domain
  const [yMin, yMax] = useMemo(() => {
    if (chartData.length === 0) return [0, 200];
    const allValues = chartData.flatMap((d) => [d.min, d.max]);
    const min = Math.max(0, Math.min(...allValues) - 10);
    const max = Math.max(...allValues) + 10;
    return [min, max];
  }, [chartData]);

  return (
    <Card
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="spot-history-chart"
      role="region"
      aria-label="Spot rate history chart"
      aria-roledescription="rate-history-chart"
    >
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg
              className="w-5 h-5 text-cyan-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z"
              />
            </svg>
            <span>Spot History</span>
            <InfoTooltip
              content="Historical spot rates for different job types. Use this to understand rate trends and optimize your bidding strategy."
              data-testid="spot-history-tooltip"
            />
            {isLoadingHistory && <Spinner size="sm" />}
          </div>
          {currentHistory && <TrendIndicator trendPercent={currentHistory.trendPercent} />}
        </CardTitle>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col gap-3 min-h-0">
        {/* Filters */}
        <div className="flex flex-wrap gap-2 items-center justify-between">
          {/* Job Type Selector */}
          <select
            value={selectedJobType}
            onChange={(e) => setSelectedJobType(e.target.value as JobType)}
            className="bg-hive-surface border border-hive-border rounded-md px-2 py-1 text-fluid-sm text-white focus:outline-none focus:ring-1 focus:ring-cyan-500"
            data-testid="job-type-selector"
          >
            {JOB_TYPES.map((jobType) => (
              <option key={jobType} value={jobType}>
                {formatJobType(jobType)}
              </option>
            ))}
          </select>

          {/* Period Selector */}
          <div className="flex gap-1">
            {PERIODS.map(({ value, label }) => (
              <button
                key={value}
                onClick={() => setSelectedPeriod(value)}
                className={`
                  px-2 py-1 text-fluid-xs font-medium rounded transition-colors
                  ${
                    selectedPeriod === value
                      ? 'bg-cyan-900/40 text-cyan-300 border border-cyan-500/50'
                      : 'bg-hive-surface text-gray-400 hover:text-white border border-transparent'
                  }
                `}
                data-testid={`period-${value}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Current Stats */}
        {currentHistory && (
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 bg-hive-surface/50 rounded-lg">
              <div className="text-[10px] text-gray-500 uppercase">Current Avg</div>
              <div className="text-lg font-bold text-hive-yellow" data-testid="current-avg-rate">
                {formatCurrency(currentHistory.currentAvgRateCents)}
              </div>
            </div>
            <div className="p-2 bg-hive-surface/50 rounded-lg">
              <div className="text-[10px] text-gray-500 uppercase">Market</div>
              <div
                className={`text-fluid-sm font-medium ${getMarketConditionColor(currentHistory.marketCondition)}`}
              >
                {getMarketConditionLabel(currentHistory.marketCondition)}
              </div>
            </div>
            <div className="p-2 bg-hive-surface/50 rounded-lg">
              <div className="text-[10px] text-gray-500 uppercase">Trend</div>
              <TrendIndicator trendPercent={currentHistory.trendPercent} />
            </div>
          </div>
        )}

        {/* Chart */}
        <div className="flex-1 min-h-[180px]" data-testid="rate-history-chart-container">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 5, right: 5, left: 0, bottom: 5 }}>
                <defs>
                  <linearGradient id="rateGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="time"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: '#6B7280' }}
                  interval="preserveStartEnd"
                />
                <YAxis
                  domain={[yMin, yMax]}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: '#6B7280' }}
                  tickFormatter={(value) => `$${(value / 100).toFixed(0)}`}
                  width={35}
                />
                <Tooltip content={<CustomTooltip />} />

                {/* P25-P75 range area */}
                <Area
                  type="monotone"
                  dataKey="p75"
                  stroke="none"
                  fill="url(#rateGradient)"
                  fillOpacity={0.3}
                />

                {/* Min-Max range lines */}
                <Line
                  type="monotone"
                  dataKey="max"
                  stroke="#374151"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="min"
                  stroke="#374151"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  dot={false}
                />

                {/* Average line */}
                <Line
                  type="monotone"
                  dataKey="avg"
                  stroke="#22d3ee"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, fill: '#22d3ee' }}
                />

                {/* Active bid reference line */}
                {activeBid && (
                  <ReferenceLine
                    y={activeBid.minRateCents}
                    stroke="#FFC107"
                    strokeDasharray="5 5"
                    label={{
                      value: 'Your Min',
                      position: 'right',
                      fill: '#FFC107',
                      fontSize: 10,
                    }}
                  />
                )}

                {/* Clearing price reference line */}
                {marketStats && (
                  <ReferenceLine
                    y={marketStats.clearingPriceCents}
                    stroke="#10B981"
                    strokeDasharray="3 3"
                    label={{
                      value: 'Clearing',
                      position: 'right',
                      fill: '#10B981',
                      fontSize: 10,
                    }}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          ) : isLoadingHistory ? (
            <div className="flex items-center justify-center h-full">
              <Spinner size="lg" />
            </div>
          ) : (
            <div className="flex items-center justify-center h-full text-fluid-sm text-gray-500">
              No history data available
            </div>
          )}
        </div>

        {/* Legend */}
        <div className="flex items-center justify-center gap-4 text-[10px] text-gray-500 pt-2 border-t border-hive-border">
          <div className="flex items-center gap-1">
            <div className="w-3 h-0.5 bg-cyan-400" />
            <span>Average</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-3 h-0.5 bg-gray-600 border-dashed border-t" />
            <span>Min/Max</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-3 h-2 bg-cyan-400/20 rounded-sm" />
            <span>P25-P75</span>
          </div>
          {activeBid && (
            <div className="flex items-center gap-1">
              <div className="w-3 h-0.5 bg-yellow-400 border-dashed border-t" />
              <span>Your Bid</span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
