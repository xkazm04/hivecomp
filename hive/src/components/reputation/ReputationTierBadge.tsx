import { cn } from '@/lib/cn';
import type { WorkerReputationTier } from '@/types/reputation';
import { getTierConfig } from '@/types/reputation';

interface ReputationTierBadgeProps {
  tier: WorkerReputationTier;
  score?: number;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  animated?: boolean;
}

/** Get tier-specific styling */
function getTierStyle(tier: WorkerReputationTier) {
  switch (tier) {
    case 'newcomer':
      return {
        bg: 'bg-gray-600/20',
        border: 'border-gray-500/50',
        text: 'text-gray-400',
        glow: '',
        gradient: 'from-gray-600 to-gray-500',
      };
    case 'trusted':
      return {
        bg: 'bg-cyan-500/20',
        border: 'border-cyan-400/50',
        text: 'text-cyan-400',
        glow: 'shadow-cyan-500/20',
        gradient: 'from-cyan-500 to-cyan-400',
      };
    case 'verified':
      return {
        bg: 'bg-emerald-500/20',
        border: 'border-emerald-400/50',
        text: 'text-emerald-400',
        glow: 'shadow-emerald-500/20',
        gradient: 'from-emerald-500 to-emerald-400',
      };
    case 'expert':
      return {
        bg: 'bg-purple-500/20',
        border: 'border-purple-400/50',
        text: 'text-purple-400',
        glow: 'shadow-purple-500/20',
        gradient: 'from-purple-500 to-purple-400',
      };
    case 'elite':
      return {
        bg: 'bg-amber-500/20',
        border: 'border-amber-400/50',
        text: 'text-amber-400',
        glow: 'shadow-amber-500/30',
        gradient: 'from-amber-500 to-yellow-400',
      };
  }
}

/** Get tier icon */
function getTierIcon(tier: WorkerReputationTier, className: string) {
  switch (tier) {
    case 'newcomer':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M12 8v8" />
          <path d="M8 12h8" />
        </svg>
      );
    case 'trusted':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case 'verified':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case 'expert':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      );
    case 'elite':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M6 3h12l4 6-10 13L2 9Z" />
          <path d="M11 3 8 9l4 13 4-13-3-6" />
          <path d="M2 9h20" />
        </svg>
      );
  }
}

export function ReputationTierBadge({
  tier,
  score,
  size = 'md',
  showLabel = true,
  animated = true,
}: ReputationTierBadgeProps) {
  const config = getTierConfig(tier);
  const style = getTierStyle(tier);

  const sizeClasses = {
    sm: {
      container: 'px-2 py-0.5 gap-1',
      icon: 'w-3 h-3',
      text: 'text-xs',
    },
    md: {
      container: 'px-3 py-1.5 gap-1.5',
      icon: 'w-4 h-4',
      text: 'text-sm',
    },
    lg: {
      container: 'px-4 py-2 gap-2',
      icon: 'w-5 h-5',
      text: 'text-base',
    },
  };

  const sizes = sizeClasses[size];

  return (
    <div
      className={cn(
        'inline-flex items-center rounded-full border',
        sizes.container,
        style.bg,
        style.border,
        animated && tier !== 'newcomer' && 'shadow-lg',
        animated && tier !== 'newcomer' && style.glow,
        animated && tier === 'elite' && 'animate-pulse-glow'
      )}
      data-testid={`reputation-tier-badge-${tier}`}
    >
      {/* Icon */}
      {getTierIcon(tier, cn(sizes.icon, style.text))}

      {/* Label */}
      {showLabel && (
        <span className={cn('font-semibold', sizes.text, style.text)}>{config.name}</span>
      )}

      {/* Score */}
      {score !== undefined && (
        <span className={cn('font-mono', sizes.text, 'text-gray-400 ml-1')}>({score})</span>
      )}
    </div>
  );
}
