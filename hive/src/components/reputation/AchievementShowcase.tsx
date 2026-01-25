import { cn } from '@/lib/cn';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Tooltip } from '@/components/ui/Tooltip';

interface PercentileStat {
  label: string;
  percentile: number;
  value: string;
  sublabel?: string;
}

interface AchievementShowcaseProps {
  /** Optional additional styling */
  className?: string;
}

/**
 * Percentile circle visualization for network rankings.
 * Shows where this device ranks compared to the total network.
 */
function PercentileCircle({
  percentile,
  label,
  value,
  sublabel,
  size = 64,
  showRank = true,
}: {
  percentile: number;
  label: string;
  value: string;
  sublabel?: string;
  size?: number;
  showRank?: boolean;
}) {
  const strokeWidth = 4;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percentile / 100) * circumference;

  // Color based on percentile (higher is better)
  const getColor = (p: number) => {
    if (p >= 90) return { stroke: 'stroke-emerald-400', text: 'text-emerald-400', glow: 'shadow-emerald-500/30' };
    if (p >= 75) return { stroke: 'stroke-cyan-400', text: 'text-cyan-400', glow: 'shadow-cyan-500/30' };
    if (p >= 50) return { stroke: 'stroke-yellow-400', text: 'text-yellow-400', glow: 'shadow-yellow-500/30' };
    if (p >= 25) return { stroke: 'stroke-orange-400', text: 'text-orange-400', glow: 'shadow-orange-500/30' };
    return { stroke: 'stroke-gray-500', text: 'text-gray-400', glow: '' };
  };

  const colors = getColor(percentile);

  const tooltipContent = (
    <div className="text-xs space-y-1">
      <div className="font-medium">{label}</div>
      <div className="text-gray-400">{value}</div>
      {showRank && (
        <div className={cn('font-semibold', colors.text)}>
          Top {Math.max(1, 100 - percentile)}% of network
        </div>
      )}
    </div>
  );

  return (
    <Tooltip content={tooltipContent} placement="top">
      <div className="flex flex-col items-center gap-1 cursor-help">
        {/* Circle */}
        <div
          className={cn('relative rounded-full', colors.glow && `shadow-lg ${colors.glow}`)}
          style={{ width: size, height: size }}
        >
          <svg className="transform -rotate-90" width={size} height={size}>
            {/* Background circle */}
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth={strokeWidth}
              className="text-gray-800"
            />
            {/* Progress circle */}
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              strokeWidth={strokeWidth}
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              className={cn('transition-all duration-700 ease-out', colors.stroke)}
            />
          </svg>
          {/* Center text */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className={cn('text-sm font-bold font-mono', colors.text)}>
              {percentile}
            </span>
            <span className="text-[8px] text-gray-500 uppercase">%ile</span>
          </div>
        </div>
        {/* Label */}
        <span className="text-[10px] text-gray-500 text-center leading-tight max-w-[60px] truncate">
          {label}
        </span>
        {sublabel && (
          <span className="text-[9px] text-gray-600 font-mono">{sublabel}</span>
        )}
      </div>
    </Tooltip>
  );
}

/**
 * Network percentile showcase - shows where this device ranks
 * compared to the total network in various metrics.
 *
 * Replaces the old achievement badge grid with compact percentile circles.
 */
export function AchievementShowcase({ className }: AchievementShowcaseProps) {
  // Mock percentile data - in production, these would come from the store
  const speedPercentile: PercentileStat = {
    label: 'Speed',
    percentile: 78,
    value: '2.3s avg inference',
    sublabel: '2.3s',
  };

  const dailyImages: PercentileStat = {
    label: 'Daily',
    percentile: 65,
    value: '847 images today',
    sublabel: '847',
  };

  const weeklyImages: PercentileStat = {
    label: 'Weekly',
    percentile: 72,
    value: '5.2k images this week',
    sublabel: '5.2k',
  };

  const monthlyImages: PercentileStat = {
    label: 'Monthly',
    percentile: 81,
    value: '21.4k images this month',
    sublabel: '21.4k',
  };

  // Per-model stats
  const modelStats: PercentileStat[] = [
    { label: 'Flux 2', percentile: 85, value: '8.2k images with Flux 2', sublabel: '8.2k' },
    { label: 'SD XL', percentile: 68, value: '6.1k images with Stable Diffusion', sublabel: '6.1k' },
    { label: 'Schnell', percentile: 92, value: '4.8k images with Flux Schnell', sublabel: '4.8k' },
  ];

  return (
    <div
      className={cn('space-y-3', className)}
      data-testid="achievement-showcase"
      role="region"
      aria-label="Network ranking percentiles"
    >
      {/* Speed Section */}
      <div>
        <SectionHeader label="Performance" status="active" compact align="left" />
        <div className="flex justify-center pt-2">
          <PercentileCircle
            percentile={speedPercentile.percentile}
            label={speedPercentile.label}
            value={speedPercentile.value}
            sublabel={speedPercentile.sublabel}
            size={56}
          />
        </div>
      </div>

      {/* Images Generated Section */}
      <div>
        <SectionHeader label="Images Generated" compact align="left" />
        <div className="flex justify-around pt-2">
          <PercentileCircle
            percentile={dailyImages.percentile}
            label={dailyImages.label}
            value={dailyImages.value}
            sublabel={dailyImages.sublabel}
            size={48}
          />
          <PercentileCircle
            percentile={weeklyImages.percentile}
            label={weeklyImages.label}
            value={weeklyImages.value}
            sublabel={weeklyImages.sublabel}
            size={48}
          />
          <PercentileCircle
            percentile={monthlyImages.percentile}
            label={monthlyImages.label}
            value={monthlyImages.value}
            sublabel={monthlyImages.sublabel}
            size={48}
          />
        </div>
      </div>

      {/* Per-Model Stats Section */}
      <div>
        <SectionHeader label="Top Models" compact align="left" />
        <div className="flex justify-around pt-2">
          {modelStats.map((stat) => (
            <PercentileCircle
              key={stat.label}
              percentile={stat.percentile}
              label={stat.label}
              value={stat.value}
              sublabel={stat.sublabel}
              size={48}
            />
          ))}
        </div>
      </div>

      {/* Summary footer */}
      <div className="text-center pt-2 border-t border-comqute-border/50">
        <span className="text-[10px] text-gray-600">
          Compared against 12,847 active workers
        </span>
      </div>
    </div>
  );
}
