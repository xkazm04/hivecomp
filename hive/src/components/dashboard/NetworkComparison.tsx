import { useMemo } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { useBenchmarkStore } from '@/stores';
import { cn } from '@/lib/cn';

interface PercentileGaugeProps {
  percentile: number;
  size?: 'sm' | 'md' | 'lg';
}

function PercentileGauge({ percentile, size = 'md' }: PercentileGaugeProps) {
  const sizeClasses = {
    sm: { container: 'w-16 h-16', text: 'text-lg', label: 'text-[8px]' },
    md: { container: 'w-24 h-24', text: 'text-2xl', label: 'text-xs' },
    lg: { container: 'w-32 h-32', text: 'text-3xl', label: 'text-sm' },
  };

  const classes = sizeClasses[size];
  const rank = 100 - percentile;
  const circumference = 2 * Math.PI * 40;
  const strokeDashoffset = circumference - (percentile / 100) * circumference;

  // Color based on percentile
  const getColor = () => {
    if (percentile >= 75) return { stroke: 'stroke-status-earning', text: 'text-status-earning' };
    if (percentile >= 50) return { stroke: 'stroke-hive-yellow', text: 'text-hive-yellow' };
    if (percentile >= 25) return { stroke: 'stroke-status-paused', text: 'text-status-paused' };
    return { stroke: 'stroke-status-error', text: 'text-status-error' };
  };

  const colors = getColor();

  return (
    <div className={cn('relative', classes.container)} data-testid="percentile-gauge">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
        {/* Background circle */}
        <circle cx="50" cy="50" r="40" fill="none" strokeWidth="8" className="stroke-hive-dark" />
        {/* Progress circle */}
        <circle
          cx="50"
          cy="50"
          r="40"
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          className={cn('transition-all duration-1000 ease-out', colors.stroke)}
          style={{
            strokeDasharray: circumference,
            strokeDashoffset,
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={cn('font-bold tabular-nums', classes.text, colors.text)}>{rank}%</span>
        <span className={cn('text-comqute-muted uppercase tracking-wider', classes.label)}>
          Top
        </span>
      </div>
    </div>
  );
}

interface ScoreDistributionProps {
  distribution: Array<{
    min_score: number;
    max_score: number;
    count: number;
    is_user_bucket: boolean;
  }>;
}

function ScoreDistribution({ distribution }: ScoreDistributionProps) {
  const maxCount = Math.max(...distribution.map((b) => b.count));

  return (
    <div className="space-y-1" data-testid="score-distribution">
      <div className="flex items-end h-20 gap-0.5">
        {distribution.map((bucket, idx) => {
          const height = maxCount > 0 ? (bucket.count / maxCount) * 100 : 0;
          return (
            <div key={idx} className="flex-1 flex flex-col justify-end items-center group relative">
              <div
                className={cn(
                  'w-full rounded-t transition-all duration-300',
                  bucket.is_user_bucket
                    ? 'bg-hive-yellow'
                    : 'bg-cyan-500/30 group-hover:bg-cyan-500/50'
                )}
                style={{ height: `${Math.max(height, 4)}%` }}
              />
              {/* Tooltip */}
              <div className="absolute bottom-full mb-2 hidden group-hover:block z-10">
                <div className="bg-hive-darker border border-hive-border rounded px-2 py-1 text-xs whitespace-nowrap">
                  <p className="text-white">
                    {bucket.min_score.toLocaleString()} - {bucket.max_score.toLocaleString()}
                  </p>
                  <p className="text-comqute-muted">{bucket.count} GPUs</p>
                </div>
              </div>
              {/* User marker */}
              {bucket.is_user_bucket && (
                <div className="absolute -top-6 left-1/2 -translate-x-1/2">
                  <svg className="w-4 h-4 text-hive-yellow" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                  </svg>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-xs text-comqute-muted">
        <span>Lower</span>
        <span>Score Distribution</span>
        <span>Higher</span>
      </div>
    </div>
  );
}

interface NetworkComparisonProps {
  prominence?: CardProminence;
}

export function NetworkComparison({ prominence }: NetworkComparisonProps) {
  const { networkComparison, isLoadingComparison, currentResult } = useBenchmarkStore();

  // Calculate comparison metrics
  const comparisonMetrics = useMemo(() => {
    if (!networkComparison || !currentResult) return null;

    const vsAverage = currentResult.score - networkComparison.model_average_score;
    const vsAveragePercent =
      networkComparison.model_average_score > 0
        ? (vsAverage / networkComparison.model_average_score) * 100
        : 0;

    const vsTop10 = currentResult.score - networkComparison.top_10_percent_threshold;
    const toTop10Percent =
      networkComparison.top_10_percent_threshold > 0 && vsTop10 < 0
        ? (Math.abs(vsTop10) / networkComparison.top_10_percent_threshold) * 100
        : 0;

    return {
      vsAverage,
      vsAveragePercent,
      vsTop10,
      toTop10Percent,
      isAboveAverage: vsAverage >= 0,
      isTop10: vsTop10 >= 0,
    };
  }, [networkComparison, currentResult]);

  // Don't render if no benchmark has been run
  if (!currentResult) {
    return null;
  }

  return (
    <Card
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="network-comparison-panel"
      role="region"
      aria-label="Network performance comparison"
      aria-roledescription="network-comparison"
    >
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-fluid-base">
          <svg
            className="w-5 h-5 text-cyan-400"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
          Network Comparison
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col">
        {isLoadingComparison ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="animate-spin w-6 h-6 border-2 border-cyan-400 border-t-transparent rounded-full" />
          </div>
        ) : !networkComparison ? (
          <div className="flex-1 flex items-center justify-center text-center">
            <p className="text-comqute-muted text-sm">Network comparison data unavailable</p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-4">
            {/* Percentile Gauge and Stats */}
            <div className="flex items-center gap-4">
              <PercentileGauge percentile={networkComparison.your_percentile} size="md" />
              <div className="flex-1 space-y-2">
                {/* Your Score */}
                <div className="flex justify-between items-baseline">
                  <span className="text-xs text-comqute-muted uppercase tracking-wider">
                    Your Score
                  </span>
                  <span
                    className="text-lg font-bold text-white tabular-nums"
                    data-testid="your-score"
                  >
                    {networkComparison.your_score.toLocaleString()}
                  </span>
                </div>
                {/* Model Average */}
                <div className="flex justify-between items-baseline">
                  <span className="text-xs text-comqute-muted uppercase tracking-wider">
                    Model Avg
                  </span>
                  <span className="text-sm text-comqute-muted tabular-nums">
                    {networkComparison.model_average_score.toLocaleString()}
                  </span>
                </div>
                {/* Similar GPUs */}
                <div className="flex justify-between items-baseline">
                  <span className="text-xs text-comqute-muted uppercase tracking-wider">
                    Similar GPUs
                  </span>
                  <span className="text-sm text-cyan-400 tabular-nums">
                    {networkComparison.similar_gpus_count.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* Score Distribution */}
            {networkComparison.score_distribution.length > 0 && (
              <ScoreDistribution distribution={networkComparison.score_distribution} />
            )}

            {/* Comparison Cards */}
            {comparisonMetrics && (
              <div className="grid grid-cols-2 gap-2">
                {/* vs Average */}
                <div
                  className={cn(
                    'rounded-lg p-2 text-center',
                    comparisonMetrics.isAboveAverage
                      ? 'bg-status-earning/10 border border-status-earning/30'
                      : 'bg-status-error/10 border border-status-error/30'
                  )}
                  data-testid="vs-average-card"
                >
                  <p className="text-xs text-comqute-muted">vs Average</p>
                  <p
                    className={cn(
                      'text-lg font-bold tabular-nums',
                      comparisonMetrics.isAboveAverage ? 'text-status-earning' : 'text-status-error'
                    )}
                  >
                    {comparisonMetrics.isAboveAverage ? '+' : ''}
                    {comparisonMetrics.vsAveragePercent.toFixed(1)}%
                  </p>
                </div>

                {/* vs Top 10% */}
                <div
                  className={cn(
                    'rounded-lg p-2 text-center',
                    comparisonMetrics.isTop10
                      ? 'bg-hive-yellow/10 border border-hive-yellow/30'
                      : 'bg-hive-surface border border-hive-border'
                  )}
                  data-testid="vs-top10-card"
                >
                  <p className="text-xs text-comqute-muted">
                    {comparisonMetrics.isTop10 ? 'In Top 10%!' : 'To Top 10%'}
                  </p>
                  <p
                    className={cn(
                      'text-lg font-bold tabular-nums',
                      comparisonMetrics.isTop10 ? 'text-hive-yellow' : 'text-comqute-muted'
                    )}
                  >
                    {comparisonMetrics.isTop10 ? (
                      <svg className="w-6 h-6 mx-auto" viewBox="0 0 24 24" fill="currentColor">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                      </svg>
                    ) : (
                      `+${comparisonMetrics.toTop10Percent.toFixed(0)}%`
                    )}
                  </p>
                </div>
              </div>
            )}

            {/* Top 10% Threshold */}
            <div className="bg-hive-dark rounded-lg p-2">
              <div className="flex justify-between items-center text-xs">
                <span className="text-comqute-muted">Top 10% Threshold</span>
                <span className="text-white tabular-nums">
                  {networkComparison.top_10_percent_threshold.toLocaleString()}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 bg-hive-surface rounded-full overflow-hidden">
                <div
                  className={cn(
                    'h-full transition-all duration-500',
                    comparisonMetrics?.isTop10 ? 'bg-hive-yellow' : 'bg-cyan-500'
                  )}
                  style={{
                    width: `${Math.min(100, (networkComparison.your_score / networkComparison.top_10_percent_threshold) * 100)}%`,
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
