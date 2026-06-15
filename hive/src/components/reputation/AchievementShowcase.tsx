import { useState } from 'react';
import { cn } from '@/lib/cn';
import { AchievementBadge } from './AchievementBadge';
import { useAchievements } from '@/stores';
import type { AchievementCategory } from '@/types/reputation';

interface AchievementShowcaseProps {
  /** Optional additional styling */
  className?: string;
}

const CATEGORIES: { id: AchievementCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'jobs', label: 'Jobs' },
  { id: 'uptime', label: 'Uptime' },
  { id: 'speed', label: 'Speed' },
  { id: 'quality', label: 'Quality' },
  { id: 'special', label: 'Special' },
];

/**
 * Achievement showcase - renders the real achievement badge grid sourced
 * from the reputation store (24-definition system), with category filtering,
 * progress rings, rarity chips, and an unlocked/points summary.
 *
 * Unlocked achievements are sorted ahead of locked ones so earned badges lead.
 */
export function AchievementShowcase({ className }: AchievementShowcaseProps) {
  const achievements = useAchievements();
  const [selectedCategory, setSelectedCategory] = useState<AchievementCategory | 'all'>('all');

  const filteredAchievements = (
    selectedCategory === 'all'
      ? achievements
      : achievements.filter((a) => a.category === selectedCategory)
  )
    .slice()
    .sort((a, b) => {
      // Unlocked first, then by descending progress for locked ones.
      if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
      if (!a.unlocked) return b.progress - a.progress;
      return 0;
    });

  const unlockedCount = achievements.filter((a) => a.unlocked).length;
  const totalPoints = achievements
    .filter((a) => a.unlocked)
    .reduce((sum, a) => sum + a.points, 0);

  return (
    <div
      className={cn('space-y-3', className)}
      data-testid="achievement-showcase"
      role="region"
      aria-label="Earned achievements"
    >
      {achievements.length === 0 ? (
        <div
          className="flex flex-col items-center justify-center py-8 text-center"
          data-testid="achievement-showcase-empty"
        >
          <svg
            className="w-10 h-10 text-gray-600 mb-2"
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
          <p className="text-xs text-gray-500">No achievements yet</p>
          <p className="text-[10px] text-gray-600 mt-0.5">
            Complete jobs to start earning badges.
          </p>
        </div>
      ) : (
        <>
          {/* Category filter */}
          <div className="flex flex-wrap gap-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={cn(
                  'px-2 py-1 text-xs rounded-md transition-colors',
                  selectedCategory === cat.id
                    ? 'bg-comqute-fuchsia/20 text-comqute-fuchsia'
                    : 'text-gray-400 hover:text-gray-300 hover:bg-comqute-surface'
                )}
                data-testid={`achievement-filter-${cat.id}`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Achievement grid */}
          {filteredAchievements.length === 0 ? (
            <div
              className="py-6 text-center text-xs text-gray-500"
              data-testid="achievement-showcase-empty-category"
            >
              No achievements in this category yet.
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-3">
              {filteredAchievements.map((achievement) => (
                <AchievementBadge
                  key={achievement.id}
                  achievement={achievement}
                  size="lg"
                  showProgress
                  showRarity
                />
              ))}
            </div>
          )}

          {/* Stats summary */}
          <div className="text-center text-xs text-gray-500 pt-2 border-t border-comqute-border/50 mt-3">
            {unlockedCount} of {achievements.length} unlocked • {totalPoints} points
          </div>
        </>
      )}
    </div>
  );
}
