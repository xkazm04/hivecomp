/**
 * CompactStatRow - Dense metric display for narrow columns
 *
 * Displays a label-value pair in a compact row format,
 * ideal for sidebars and narrow panel layouts.
 */
import { cn } from '@/lib/cn';

export type StatRowColor = 'default' | 'cyan' | 'yellow' | 'green' | 'red' | 'purple';

interface CompactStatRowProps {
  /** Metric label */
  label: string;
  /** Primary value */
  value: string | number;
  /** Optional secondary value (e.g., percentage, change) */
  subValue?: string;
  /** Color accent for the value */
  color?: StatRowColor;
  /** Show bottom border */
  bordered?: boolean;
  /** Additional CSS classes */
  className?: string;
}

const colorClasses: Record<StatRowColor, string> = {
  default: 'text-white',
  cyan: 'text-cyan-400',
  yellow: 'text-yellow-400',
  green: 'text-green-400',
  red: 'text-red-400',
  purple: 'text-purple-400',
};

/**
 * Compact stat row for dense metric displays.
 *
 * @example
 * ```tsx
 * <CompactStatRow label="Total Jobs" value={128} />
 * <CompactStatRow label="Earnings" value="$45.23" subValue="+12%" color="green" />
 * <CompactStatRow label="Error Rate" value="0.5%" color="red" />
 * ```
 */
export function CompactStatRow({
  label,
  value,
  subValue,
  color = 'default',
  bordered = false,
  className,
}: CompactStatRowProps) {
  return (
    <div
      className={cn(
        'flex items-center justify-between py-1.5',
        bordered && 'border-b border-comqute-border/50',
        className
      )}
    >
      <span className="text-[11px] text-gray-500 truncate mr-2">{label}</span>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <span className={cn('text-fluid-sm font-mono font-medium', colorClasses[color])}>
          {value}
        </span>
        {subValue && <span className="text-[10px] text-gray-500 font-mono">{subValue}</span>}
      </div>
    </div>
  );
}

/**
 * Group of compact stat rows with consistent styling.
 *
 * @example
 * ```tsx
 * <CompactStatGroup>
 *   <CompactStatRow label="GPU Load" value="78%" />
 *   <CompactStatRow label="VRAM" value="6.2 GB" />
 * </CompactStatGroup>
 * ```
 */
export function CompactStatGroup({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn('space-y-0.5', className)}>{children}</div>;
}

export default CompactStatRow;
