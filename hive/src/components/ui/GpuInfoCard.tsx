import type { ReactNode } from 'react';
import { Card } from '@/components/ui/Card';
import { formatBytes } from '@/lib/format';
import type { GpuDevice } from '@/types/gpu';

export interface GpuInfoCardProps {
  gpu: GpuDevice;
  /** Optional badge to show next to the name (e.g., "Manual", "Default") */
  badge?: ReactNode;
  /** Optional warning/note block below the card info */
  warning?: ReactNode;
  /** Extra info line after VRAM (e.g., "4 compatible models") */
  extraInfo?: string;
  /** Card variant: 'detailed' shows full VRAM bytes + driver, 'compact' shows rounded GB */
  variant?: 'detailed' | 'compact';
  className?: string;
  'data-testid'?: string;
}

function GpuSvgIcon({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const classes = size === 'sm' ? 'w-5 h-5' : 'w-6 h-6';
  return (
    <svg viewBox="0 0 24 24" className={`${classes} text-comqute-fuchsia`}>
      <rect
        x="4"
        y="4"
        width="16"
        height="16"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <line x1="12" y1="4" x2="12" y2="20" stroke="currentColor" strokeWidth="1" opacity="0.5" />
      <line x1="4" y1="12" x2="20" y2="12" stroke="currentColor" strokeWidth="1" opacity="0.5" />
    </svg>
  );
}

export function GpuInfoCard({
  gpu,
  badge,
  warning,
  extraInfo,
  variant = 'detailed',
  className,
  'data-testid': testId,
}: GpuInfoCardProps) {
  const isCompact = variant === 'compact';
  const iconContainerSize = isCompact ? 'w-10 h-10' : 'w-12 h-12';

  const vramText =
    variant === 'detailed'
      ? `${formatBytes(gpu.vramTotalMb * 1024 * 1024)} VRAM`
      : `${Math.round(gpu.vramTotalMb / 1024)} GB VRAM`;

  const showDriver =
    variant === 'detailed' &&
    gpu.driverVersion &&
    gpu.driverVersion !== 'Manual Entry' &&
    gpu.driverVersion !== 'Unknown';

  return (
    <Card className={`${isCompact ? 'p-3' : 'text-left p-4'} ${className ?? ''}`} data-testid={testId}>
      <div className="flex items-center gap-3">
        <div
          className={`${iconContainerSize} rounded-${isCompact ? 'lg' : 'xl'} bg-comqute-fuchsia/10 flex items-center justify-center`}
        >
          <GpuSvgIcon size={isCompact ? 'sm' : 'md'} />
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h3
              className={`${isCompact ? 'text-sm' : 'text-lg'} font-${isCompact ? 'medium' : 'semibold'} text-white`}
            >
              {gpu.name}
            </h3>
            {badge}
          </div>
          <p className={`text-comqute-muted ${isCompact ? 'text-xs' : 'text-sm'}`}>
            {vramText}
            {showDriver && ` \u2022 Driver ${gpu.driverVersion}`}
            {extraInfo && ` \u2022 ${extraInfo}`}
          </p>
        </div>
      </div>
      {warning && <div className="mt-4">{warning}</div>}
    </Card>
  );
}
