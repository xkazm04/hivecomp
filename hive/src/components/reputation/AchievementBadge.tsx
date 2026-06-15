import { cn } from '@/lib/cn';
import type { Achievement, AchievementTier } from '@/types/reputation';

interface AchievementBadgeProps {
  achievement: Achievement;
  size?: 'sm' | 'md' | 'lg';
  showProgress?: boolean;
  /** Render a "Top X%" rarity chip below the badge. */
  showRarity?: boolean;
  /** Mark this badge as pinned to the public profile (adds a pin indicator + halo). */
  isPinned?: boolean;
  onClick?: () => void;
  /** Optional drag-and-drop handlers for pin-slot interactions. */
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: (e: React.DragEvent<HTMLDivElement>) => void;
}

/** Get tier-specific colors */
function getTierColors(tier: AchievementTier): {
  bg: string;
  border: string;
  text: string;
  glow: string;
} {
  switch (tier) {
    case 'bronze':
      return {
        bg: 'bg-amber-900/30',
        border: 'border-amber-600/50',
        text: 'text-amber-400',
        glow: 'shadow-amber-500/20',
      };
    case 'silver':
      return {
        bg: 'bg-gray-400/20',
        border: 'border-gray-400/50',
        text: 'text-gray-300',
        glow: 'shadow-gray-400/20',
      };
    case 'gold':
      return {
        bg: 'bg-yellow-500/20',
        border: 'border-yellow-500/50',
        text: 'text-yellow-400',
        glow: 'shadow-yellow-500/30',
      };
    case 'platinum':
      return {
        bg: 'bg-cyan-500/20',
        border: 'border-cyan-400/50',
        text: 'text-cyan-300',
        glow: 'shadow-cyan-500/30',
      };
    case 'diamond':
      return {
        bg: 'bg-fuchsia-500/20',
        border: 'border-fuchsia-400/50',
        text: 'text-fuchsia-300',
        glow: 'shadow-fuchsia-500/40',
      };
  }
}

/** Get icon component based on icon name */
function getIcon(iconName: string, className: string) {
  switch (iconName) {
    case 'trophy':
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
    case 'star':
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
    case 'clock':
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
    case 'shield':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      );
    case 'zap':
    case 'bolt':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
      );
    case 'check-circle':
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
    case 'award':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="8" r="7" />
          <polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88" />
        </svg>
      );
    case 'flame':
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
    case 'rocket':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
          <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
          <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
          <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
        </svg>
      );
    default:
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="10" />
        </svg>
      );
  }
}

export function AchievementBadge({
  achievement,
  size = 'md',
  showProgress = false,
  showRarity = false,
  isPinned = false,
  onClick,
  draggable = false,
  onDragStart,
  onDragEnd,
}: AchievementBadgeProps) {
  const tierColors = getTierColors(achievement.tier);
  const isUnlocked = achievement.unlocked;
  const rarity = achievement.rarityPercent;
  const isRare = achievement.isRare;

  const sizeClasses = {
    sm: 'w-10 h-10',
    md: 'w-14 h-14',
    lg: 'w-20 h-20',
  };

  const iconSizes = {
    sm: 'w-5 h-5',
    md: 'w-7 h-7',
    lg: 'w-10 h-10',
  };

  return (
    <div
      className={cn(
        'relative flex flex-col items-center gap-1 group',
        (onClick || draggable) && 'cursor-pointer'
      )}
      onClick={onClick}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      data-testid={`achievement-badge-${achievement.id}`}
    >
      {/* Pin indicator (top-right) */}
      {isPinned && (
        <div
          className="absolute -top-1 -right-1 z-10 w-4 h-4 rounded-full bg-comqute-darker border border-comqute-fuchsia/70 flex items-center justify-center shadow-md shadow-comqute-fuchsia/40"
          aria-label="Pinned to profile"
        >
          <svg
            className="w-2.5 h-2.5 text-comqute-fuchsia"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M12 2 8 6h2v6H6l-2 4h7v6h2v-6h7l-2-4h-4V6h2z" />
          </svg>
        </div>
      )}

      {/* Badge container */}
      <div
        className={cn(
          'relative rounded-full flex items-center justify-center border-2 transition-all duration-300',
          sizeClasses[size],
          isUnlocked
            ? cn(tierColors.bg, tierColors.border, `shadow-lg ${tierColors.glow}`)
            : 'bg-gray-800/50 border-gray-700/50 grayscale opacity-50',
          isPinned && 'ring-2 ring-comqute-fuchsia/40 ring-offset-2 ring-offset-comqute-darker'
        )}
      >
        {/* Icon */}
        {getIcon(
          achievement.icon,
          cn(iconSizes[size], isUnlocked ? tierColors.text : 'text-gray-500')
        )}

        {/* Progress ring for locked achievements */}
        {!isUnlocked && showProgress && achievement.progress > 0 && (
          <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 100 100">
            <circle
              cx="50"
              cy="50"
              r="46"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              className="text-gray-700"
            />
            <circle
              cx="50"
              cy="50"
              r="46"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              strokeDasharray={`${achievement.progress * 2.89} 289`}
              className={tierColors.text}
            />
          </svg>
        )}

        {/* Glow effect for unlocked */}
        {isUnlocked && (
          <div
            className={cn(
              'absolute inset-0 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300',
              tierColors.bg,
              'blur-md'
            )}
          />
        )}
      </div>

      {/* Name (for larger sizes) */}
      {size === 'lg' && (
        <span
          className={cn(
            'text-xs font-medium text-center mt-1 max-w-[80px] truncate',
            isUnlocked ? tierColors.text : 'text-gray-500'
          )}
        >
          {achievement.name}
        </span>
      )}

      {/* Rarity chip */}
      {showRarity && isUnlocked && rarity != null && (
        <span
          className={cn(
            'mt-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-mono uppercase tracking-wider whitespace-nowrap',
            isRare
              ? 'bg-comqute-fuchsia/15 text-comqute-fuchsia border border-comqute-fuchsia/40'
              : 'bg-comqute-surface/70 text-gray-400 border border-comqute-border'
          )}
          data-testid={`achievement-rarity-${achievement.id}`}
        >
          {isRare ? `Rare · ${rarity.toFixed(1)}%` : `Top ${Math.max(1, Math.round(rarity))}%`}
        </span>
      )}

      {/* Tooltip on hover */}
      <div
        className={cn(
          'absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-2 rounded-lg',
          'bg-comqute-darker border border-comqute-border shadow-xl',
          'opacity-0 invisible group-hover:opacity-100 group-hover:visible',
          'transition-all duration-200 z-50 whitespace-nowrap pointer-events-none'
        )}
      >
        <div className={cn('font-medium text-sm', tierColors.text)}>{achievement.name}</div>
        <div className="text-xs text-gray-400 mt-0.5">{achievement.description}</div>
        {!isUnlocked && (
          <div className="text-xs text-gray-500 mt-1">
            Progress: {Math.round(achievement.progress)}%
          </div>
        )}
        {isUnlocked && (
          <div className="text-xs text-green-400 mt-1">+{achievement.points} points</div>
        )}
        {isUnlocked && rarity != null && (
          <div
            className={cn(
              'text-xs mt-1',
              isRare ? 'text-comqute-fuchsia' : 'text-gray-400'
            )}
          >
            {isRare
              ? `Rare — held by only ${rarity.toFixed(1)}% of workers`
              : `Held by ${rarity.toFixed(1)}% of workers`}
          </div>
        )}
        {/* Arrow */}
        <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-px border-4 border-transparent border-t-comqute-border" />
      </div>
    </div>
  );
}
