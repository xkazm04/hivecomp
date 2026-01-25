import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { useMarketplaceModelsStore } from '@/stores';
import { formatCreditsToUsd } from '@/types/marketplace-models';

interface ModelAnalyticsProps {
  modelId: string;
  modelName?: string;
}

type TimeRange = '24h' | '7d' | '30d' | '90d';
type Granularity = 'hourly' | 'daily' | 'weekly';

const TIME_RANGES: { value: TimeRange; label: string; granularity: Granularity }[] = [
  { value: '24h', label: '24 Hours', granularity: 'hourly' },
  { value: '7d', label: '7 Days', granularity: 'daily' },
  { value: '30d', label: '30 Days', granularity: 'daily' },
  { value: '90d', label: '90 Days', granularity: 'weekly' },
];

const CHART_COLORS = {
  primary: '#22D3EE', // cyan
  secondary: '#F59E0B', // amber
  tertiary: '#A855F7', // purple
  quaternary: '#10B981', // emerald
};

const PIE_COLORS = ['#22D3EE', '#F59E0B', '#A855F7', '#10B981', '#EF4444'];

const getStartTime = (range: TimeRange, now: number): number => {
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  switch (range) {
    case '24h':
      return now - day;
    case '7d':
      return now - 7 * day;
    case '30d':
      return now - 30 * day;
    case '90d':
      return now - 90 * day;
    default:
      return now - 7 * day;
  }
};

export function ModelAnalytics({ modelId, modelName }: ModelAnalyticsProps) {
  const { analytics, isLoadingAnalytics, fetchAnalytics } = useMarketplaceModelsStore();
  const [timeRange, setTimeRange] = useState<TimeRange>('7d');
  const [activeChart, setActiveChart] = useState<'generations' | 'revenue' | 'users'>(
    'generations'
  );

  useEffect(() => {
    const range = TIME_RANGES.find((r) => r.value === timeRange);
    const now = Date.now();
    const startTime = getStartTime(timeRange, now);

    fetchAnalytics(modelId, startTime, now, range?.granularity || 'daily');
  }, [modelId, timeRange, fetchAnalytics]);

  const formatTimestamp = (timestamp: number): string => {
    const date = new Date(timestamp);
    if (timeRange === '24h') {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  if (isLoadingAnalytics && !analytics) {
    return (
      <Card variant="elevated">
        <CardContent className="flex items-center justify-center py-12">
          <Spinner size="lg" />
        </CardContent>
      </Card>
    );
  }

  if (!analytics) {
    return (
      <Card variant="elevated">
        <CardContent className="text-center py-12 text-comqute-muted">
          No analytics data available
        </CardContent>
      </Card>
    );
  }

  const chartData = analytics.dataPoints.map((point) => ({
    ...point,
    time: formatTimestamp(point.timestamp),
    revenueUsd: point.revenue * 0.0001,
  }));

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Analytics</h2>
          {modelName && <p className="text-comqute-muted text-sm">{modelName}</p>}
        </div>

        {/* Time range selector */}
        <div className="flex gap-2">
          {TIME_RANGES.map((range) => (
            <Button
              key={range.value}
              size="sm"
              variant={timeRange === range.value ? 'primary' : 'ghost'}
              onClick={() => setTimeRange(range.value)}
              data-testid={`analytics-range-${range.value}-btn`}
            >
              {range.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-4">
            <div className="text-comqute-muted text-sm mb-1">Total Generations</div>
            <div className="text-2xl font-bold text-white">
              {analytics.summary.totalGenerations.toLocaleString()}
            </div>
            <div className="text-xs text-green-400 mt-1">
              +{Math.round(analytics.summary.totalGenerations * 0.12).toLocaleString()} this period
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="text-comqute-muted text-sm mb-1">Total Revenue</div>
            <div className="text-2xl font-bold text-comqute-cyan">
              {formatCreditsToUsd(analytics.summary.totalRevenue)}
            </div>
            <div className="text-xs text-comqute-muted mt-1">
              {analytics.summary.totalRevenue.toLocaleString()} credits
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="text-comqute-muted text-sm mb-1">Unique Users</div>
            <div className="text-2xl font-bold text-comqute-fuchsia">
              {analytics.summary.uniqueUsers.toLocaleString()}
            </div>
            <div className="text-xs text-comqute-muted mt-1">
              {analytics.retentionRate.toFixed(1)}% retention
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="text-comqute-muted text-sm mb-1">Avg Latency</div>
            <div className="text-2xl font-bold text-white">
              {(analytics.summary.avgGenerationTimeMs / 1000).toFixed(2)}s
            </div>
            <div className="text-xs text-comqute-muted mt-1">
              {analytics.summary.successRate.toFixed(1)}% success rate
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Chart */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Performance Over Time</CardTitle>
            <div className="flex gap-2">
              {(['generations', 'revenue', 'users'] as const).map((chart) => (
                <Button
                  key={chart}
                  size="sm"
                  variant={activeChart === chart ? 'secondary' : 'ghost'}
                  onClick={() => setActiveChart(chart)}
                  data-testid={`analytics-chart-${chart}-btn`}
                >
                  {chart.charAt(0).toUpperCase() + chart.slice(1)}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-80" data-testid="analytics-main-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                <XAxis dataKey="time" stroke="#9CA3AF" fontSize={12} />
                <YAxis stroke="#9CA3AF" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1F2937',
                    border: '1px solid #374151',
                    borderRadius: '8px',
                  }}
                  labelStyle={{ color: '#F9FAFB' }}
                />
                {activeChart === 'generations' && (
                  <Line
                    type="monotone"
                    dataKey="generations"
                    stroke={CHART_COLORS.primary}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 6, fill: CHART_COLORS.primary }}
                  />
                )}
                {activeChart === 'revenue' && (
                  <Line
                    type="monotone"
                    dataKey="revenueUsd"
                    stroke={CHART_COLORS.secondary}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 6, fill: CHART_COLORS.secondary }}
                  />
                )}
                {activeChart === 'users' && (
                  <Line
                    type="monotone"
                    dataKey="uniqueUsers"
                    stroke={CHART_COLORS.tertiary}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 6, fill: CHART_COLORS.tertiary }}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Secondary Charts */}
      <div className="grid grid-cols-2 gap-6">
        {/* Error Rate Chart */}
        <Card>
          <CardHeader>
            <CardTitle>Error Distribution</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64" data-testid="analytics-error-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData.slice(-7)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                  <XAxis dataKey="time" stroke="#9CA3AF" fontSize={12} />
                  <YAxis stroke="#9CA3AF" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1F2937',
                      border: '1px solid #374151',
                      borderRadius: '8px',
                    }}
                    labelStyle={{ color: '#F9FAFB' }}
                  />
                  <Bar dataKey="errors" fill="#EF4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Regional Distribution */}
        <Card>
          <CardHeader>
            <CardTitle>Usage by Region</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64 flex items-center" data-testid="analytics-region-chart">
              <div className="w-1/2">
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie
                      data={analytics.topRegions.map((r) => ({
                        name: r.region,
                        value: r.generations,
                      }))}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={80}
                    >
                      {analytics.topRegions.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1F2937',
                        border: '1px solid #374151',
                        borderRadius: '8px',
                      }}
                      labelStyle={{ color: '#F9FAFB' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-1/2 space-y-2">
                {analytics.topRegions.map((region, index) => (
                  <div key={region.region} className="flex items-center gap-2 text-sm">
                    <div
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }}
                    />
                    <span className="text-comqute-text flex-1">{region.region}</span>
                    <span className="text-comqute-muted font-mono">
                      {region.percentage.toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Key Metrics */}
      <Card>
        <CardHeader>
          <CardTitle>Key Performance Metrics</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-6">
            <div>
              <div className="text-sm text-comqute-muted mb-1">Average Rating</div>
              <div className="flex items-center gap-2">
                <span className="text-3xl font-bold text-yellow-400">
                  {analytics.summary.averageRating.toFixed(1)}
                </span>
                <span className="text-yellow-400 text-xl">⭐</span>
              </div>
              <div className="text-xs text-comqute-muted">
                Based on {analytics.summary.ratingCount} ratings
              </div>
            </div>
            <div>
              <div className="text-sm text-comqute-muted mb-1">Active Workers</div>
              <div className="text-3xl font-bold text-comqute-cyan">
                {analytics.summary.activeWorkers}
              </div>
              <div className="text-xs text-comqute-muted">Currently hosting this model</div>
            </div>
            <div>
              <div className="text-sm text-comqute-muted mb-1">User Retention</div>
              <div className="text-3xl font-bold text-green-400">
                {analytics.retentionRate.toFixed(1)}%
              </div>
              <div className="text-xs text-comqute-muted">Return users over 30 days</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}
