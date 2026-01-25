/**
 * SectionHeader - Decorative section divider with label
 *
 * OnionLayout-inspired section header with:
 * - Decorative horizontal divider lines
 * - Ultra-small uppercase tracking label
 * - Optional status indicator dot with glow
 */
import { cn } from '@/lib/cn';

export type SectionStatus = 'active' | 'idle' | 'warning' | 'error' | 'processing';

interface SectionHeaderProps {
  /** Section label text */
  label: string;
  /** Optional status indicator */
  status?: SectionStatus;
  /** Additional CSS classes */
  className?: string;
  /** Align label: left shows divider only on right, center shows dividers on both sides */
  align?: 'left' | 'center';
  /** Use compact padding */
  compact?: boolean;
}

const statusClasses: Record<SectionStatus, string> = {
  active: 'status-glow-cyan',
  idle: 'bg-gray-500',
  warning: 'status-glow-amber',
  error: 'status-glow-red',
  processing: 'status-glow-purple',
};

/**
 * Decorative section header with optional status indicator.
 *
 * @example
 * ```tsx
 * <SectionHeader label="Active Jobs" status="active" />
 * <SectionHeader label="Queue Stats" align="left" />
 * ```
 */
export function SectionHeader({
  label,
  status,
  className,
  align = 'center',
  compact = false,
}: SectionHeaderProps) {
  return (
    <div className={cn('flex items-center gap-2', compact ? 'py-1' : 'py-2', className)}>
      {/* Left divider (only for center alignment) */}
      {align === 'center' && <div className="h-px bg-comqute-border flex-1" />}

      {/* Label with optional status dot */}
      <div className="flex items-center gap-1.5">
        {status && (
          <div
            className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', statusClasses[status])}
            aria-hidden="true"
          />
        )}
        <span className="section-label whitespace-nowrap">{label}</span>
      </div>

      {/* Right divider */}
      <div className="h-px bg-comqute-border flex-1" />
    </div>
  );
}

export default SectionHeader;
