/**
 * StatusDot - Glowing status indicator
 *
 * Small dot with glow effect for status indication.
 * Uses CSS utility classes for consistent styling.
 */
import { cn } from '@/lib/cn';

export type StatusDotVariant = 'cyan' | 'amber' | 'green' | 'red' | 'purple' | 'gray';

interface StatusDotProps {
  /** Color variant */
  variant?: StatusDotVariant;
  /** Size preset */
  size?: 'sm' | 'md' | 'lg';
  /** Animate with pulse effect */
  pulse?: boolean;
  /** Additional CSS classes */
  className?: string;
  /** Accessible label */
  label?: string;
}

const sizeClasses = {
  sm: 'w-1 h-1',
  md: 'w-1.5 h-1.5',
  lg: 'w-2 h-2',
};

const variantClasses: Record<StatusDotVariant, string> = {
  cyan: 'status-glow-cyan',
  amber: 'status-glow-amber',
  green: 'status-glow-green',
  red: 'status-glow-red',
  purple: 'status-glow-purple',
  gray: 'bg-gray-500',
};

/**
 * Status indicator dot with optional glow and pulse animation.
 *
 * @example
 * ```tsx
 * <StatusDot variant="cyan" />
 * <StatusDot variant="green" pulse />
 * <StatusDot variant="red" size="lg" label="Error status" />
 * ```
 */
export function StatusDot({
  variant = 'cyan',
  size = 'md',
  pulse = false,
  className,
  label,
}: StatusDotProps) {
  return (
    <span
      className={cn(
        'inline-block rounded-full flex-shrink-0',
        sizeClasses[size],
        variantClasses[variant],
        pulse && 'animate-pulse',
        className
      )}
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={!label}
    />
  );
}

export default StatusDot;
