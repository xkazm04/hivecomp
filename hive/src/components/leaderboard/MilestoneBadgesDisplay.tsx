/**
 * MilestoneBadgesDisplay - Display milestone achievement badges
 *
 * Shows earned and in-progress milestone badges with progress indicators.
 */
import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from '@/components/ui/Spinner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Tooltip } from '@/components/ui/Tooltip';
import { useLeaderboardStore, useMilestoneBadges, useUnlockedMilestoneBadges } from '@/stores';
import {
  MILESTONE_TIER_COLORS,
  type MilestoneBadge,
  type MilestoneBadgeType,
  type MilestoneTier,
} from '@/types/leaderboard';
import { MilestoneBadgeIcon } from './MilestoneBadgeIcon';

interface MilestoneBadgesDisplayProps {
  className?: string;
  showAll?: boolean;
  maxItems?: number;
}

type FilterType = 'all' | MilestoneBadgeType;

export function MilestoneBadgesDisplay({
  className,
  showAll = false,
  maxItems,
}: MilestoneBadgesDisplayProps) {
  const allBadges = useMilestoneBadges();
  const unlockedBadges = useUnlockedMilestoneBadges();
  const { fetchMilestoneBadges } = useLeaderboardStore();
  const [filter, setFilter] = useState<FilterType>('all');
  const [showLocked, setShowLocked] = useState(showAll);
  const [isLoading, setIsLoading] = useState(false);

  // Fetch on mount
  useEffect(() => {
    setIsLoading(true);
    fetchMilestoneBadges().finally(() => setIsLoading(false));
  }, [fetchMilestoneBadges]);

  // Filter badges
  const displayBadges = allBadges
    .filter((badge) => {
      if (!showLocked && !badge.unlocked) return false;
      if (filter !== 'all' && badge.type !== filter) return false;
      return true;
    })
    .sort((a, b) => {
      // Unlocked first, then by tier
      if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
      const tierOrder: MilestoneTier[] = ['diamond', 'platinum', 'gold', 'silver', 'bronze'];
      return tierOrder.indexOf(a.tier) - tierOrder.indexOf(b.tier);
    });

  const finalBadges = maxItems ? displayBadges.slice(0, maxItems) : displayBadges;

  const filterOptions: { id: FilterType; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'images_processed', label: 'Images' },
    { id: 'uptime_streak', label: 'Uptime' },
    { id: 'total_hours', label: 'Hours' },
    { id: 'jobs_completed', label: 'Jobs' },
    { id: 'consecutive_days', label: 'Streaks' },
    { id: 'top_contributor', label: 'Rankings' },
  ];

  return (
    <Card className={cn('flex flex-col', className)} data-testid="milestone-badges">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <CardTitle className="flex items-center gap-2">
            <BadgeIcon className="w-5 h-5 text-comqute-fuchsia" />
            <span>Milestone Badges</span>
            {isLoading && <Spinner size="sm" />}
            <span className="text-sm font-normal text-gray-500">
              ({unlockedBadges.length} / {allBadges.length})
            </span>
          </CardTitle>

          {/* Show Locked Toggle */}
          <button
            onClick={() => setShowLocked(!showLocked)}
            className={cn(
              'px-2 py-1 text-xs rounded-md transition-colors',
              showLocked
                ? 'bg-comqute-cyan/20 text-comqute-cyan'
                : 'text-gray-400 hover:text-gray-300 hover:bg-comqute-surface'
            )}
            data-testid="badges-show-locked-toggle"
          >
            {showLocked ? 'Hide Locked' : 'Show Locked'}
          </button>
        </div>

        {/* Filter */}
        <div className="flex flex-wrap gap-1 mt-2">
          {filterOptions.map((option) => (
            <button
              key={option.id}
              onClick={() => setFilter(option.id)}
              className={cn(
                'px-2 py-1 text-xs font-medium rounded-md transition-colors',
                filter === option.id
                  ? 'bg-comqute-fuchsia/20 text-comqute-fuchsia'
                  : 'text-gray-400 hover:text-gray-300 hover:bg-comqute-surface'
              )}
              data-testid={`badges-filter-${option.id}`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col min-h-0">
        {/* Loading State */}
        {isLoading && allBadges.length === 0 && (
          <div className="flex items-center justify-center py-8">
            <Spinner size="lg" />
          </div>
        )}

        {/* Empty State */}
        {!isLoading && displayBadges.length === 0 && (
          <div className="flex flex-col items-center justify-center py-8 text-gray-400">
            <BadgeIcon className="w-12 h-12 mb-3 text-gray-600" />
            <span className="text-sm">No badges to display</span>
            {!showLocked && (
              <button
                onClick={() => setShowLocked(true)}
                className="text-xs text-comqute-fuchsia mt-2 hover:underline"
              >
                Show locked badges
              </button>
            )}
          </div>
        )}

        {/* Badge Grid */}
        {finalBadges.length > 0 && (
          <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {finalBadges.map((badge) => (
              <MilestoneBadgeCard key={badge.id} badge={badge} />
            ))}
          </div>
        )}

        {/* View More Link */}
        {maxItems && displayBadges.length > maxItems && (
          <div className="pt-3 text-center">
            <button
              className="text-xs text-comqute-fuchsia hover:underline"
              data-testid="badges-view-all-btn"
            >
              View all {displayBadges.length} badges
            </button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Badge Card Component
// ============================================================================

interface MilestoneBadgeCardProps {
  badge: MilestoneBadge;
}

function MilestoneBadgeCard({ badge }: MilestoneBadgeCardProps) {
  const tierColors = MILESTONE_TIER_COLORS[badge.tier];

  return (
    <Tooltip
      content={
        <div className="text-xs max-w-[200px]">
          <div className="font-semibold mb-1">{badge.name}</div>
          <div className="text-gray-400 mb-2">{badge.description}</div>
          {badge.unlocked ? (
            <div className="text-green-400">Unlocked {formatDate(badge.unlockedAt!)}</div>
          ) : (
            <div>
              <div className="flex justify-between text-gray-400">
                <span>Progress</span>
                <span>{badge.progress.toFixed(1)}%</span>
              </div>
              <div className="flex justify-between text-gray-400">
                <span>{badge.currentValue.toLocaleString()}</span>
                <span>/ {badge.requirement.toLocaleString()}</span>
              </div>
            </div>
          )}
        </div>
      }
    >
      <div
        className={cn(
          'relative flex flex-col items-center p-3 rounded-lg border transition-all',
          badge.unlocked
            ? cn(tierColors.bg, tierColors.border, tierColors.glow)
            : 'bg-comqute-surface/30 border-comqute-border/30'
        )}
        data-testid={`badge-${badge.id}`}
      >
        {/* Badge Icon */}
        <div
          className={cn(
            'w-12 h-12 rounded-full flex items-center justify-center mb-2',
            badge.unlocked
              ? cn(tierColors.bg, 'border', tierColors.border)
              : 'bg-gray-800/50 border border-gray-700/50'
          )}
        >
          <MilestoneBadgeIcon
            icon={badge.icon}
            className={cn('w-6 h-6', badge.unlocked ? tierColors.text : 'text-gray-600')}
          />
        </div>

        {/* Badge Name */}
        <span
          className={cn(
            'text-xs font-medium text-center truncate w-full',
            badge.unlocked ? tierColors.text : 'text-gray-500'
          )}
        >
          {badge.name}
        </span>

        {/* Tier Label */}
        <span className="text-[10px] text-gray-500 capitalize">{badge.tier}</span>

        {/* Progress Ring for Locked Badges */}
        {!badge.unlocked && badge.progress > 0 && (
          <div className="mt-2 w-full">
            <ProgressBar
              value={badge.progress}
              max={100}
              size="xs"
              color="gray"
              showLabel={false}
            />
          </div>
        )}

        {/* Unlocked Checkmark */}
        {badge.unlocked && (
          <div className="absolute top-1 right-1">
            <CheckIcon className={cn('w-4 h-4', tierColors.text)} />
          </div>
        )}
      </div>
    </Tooltip>
  );
}

// ============================================================================
// Utility Functions
// ============================================================================

function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

// ============================================================================
// Icons
// ============================================================================

function BadgeIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M12 15l-2 5l9-9l-5 2l2-5l-9 9l5-2z" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}
