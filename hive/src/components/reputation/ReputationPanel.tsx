import { useEffect, useState } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { AchievementBadge } from './AchievementBadge';
import { ReputationTierBadge } from './ReputationTierBadge';
import { FeedbackList } from './FeedbackCard';
import {
  useReputationStore,
  useReputationStats,
  useAchievements,
  useRecentFeedback,
} from '@/stores';
import { getTierConfig, type AchievementCategory } from '@/types/reputation';
import { cn } from '@/lib/cn';
import { createLogger } from '@/lib/logger';

const logger = createLogger('ReputationPanel');

type TabType = 'overview' | 'achievements' | 'feedback';

interface ReputationPanelProps {
  prominence?: CardProminence;
}

export function ReputationPanel({ prominence }: ReputationPanelProps) {
  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [selectedCategory, setSelectedCategory] = useState<AchievementCategory | 'all'>('all');

  const stats = useReputationStats();
  const achievements = useAchievements();
  const recentFeedback = useRecentFeedback();
  const { fetchReputation, isLoading, fetchStatus, errorMessage } = useReputationStore();

  // Fetch reputation data on mount
  useEffect(() => {
    fetchReputation().catch((err) => logger.error('Failed to fetch reputation:', err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Filter achievements by category
  const filteredAchievements =
    selectedCategory === 'all'
      ? achievements
      : achievements.filter((a) => a.category === selectedCategory);

  const unlockedCount = achievements.filter((a) => a.unlocked).length;
  const totalPoints = achievements.filter((a) => a.unlocked).reduce((sum, a) => sum + a.points, 0);

  const tierConfig = stats ? getTierConfig(stats.tier) : null;

  const tabs: { id: TabType; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'achievements', label: 'Achievements' },
    { id: 'feedback', label: 'Feedback' },
  ];

  const categories: { id: AchievementCategory | 'all'; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'jobs', label: 'Jobs' },
    { id: 'uptime', label: 'Uptime' },
    { id: 'speed', label: 'Speed' },
    { id: 'quality', label: 'Quality' },
    { id: 'special', label: 'Special' },
  ];

  return (
    <Card
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="reputation-panel"
      role="region"
      aria-label="Worker reputation and achievements"
      aria-roledescription="reputation-tracker"
    >
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <span>Reputation</span>
            {isLoading && <Spinner size="sm" />}
          </CardTitle>
          {stats && <ReputationTierBadge tier={stats.tier} score={stats.score} size="sm" />}
        </div>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col min-h-0">
        {/* Status banner for errors */}
        {fetchStatus === 'error' && errorMessage && (
          <div
            className="mb-3 p-2 rounded-lg bg-red-900/20 border border-red-700/50"
            data-testid="reputation-error-banner"
          >
            <span className="text-red-400 text-xs">{errorMessage}</span>
          </div>
        )}

        {/* Tab navigation */}
        <div className="flex gap-1 mb-3 border-b border-comqute-border pb-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
                activeTab === tab.id
                  ? 'bg-comqute-cyan/20 text-comqute-cyan'
                  : 'text-gray-400 hover:text-gray-300 hover:bg-comqute-surface'
              )}
              data-testid={`reputation-tab-${tab.id}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-auto min-h-0">
          {/* Overview Tab */}
          {activeTab === 'overview' && stats && (
            <div className="space-y-4">
              {/* Tier Progress */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-400">Tier Progress</span>
                  <span className="text-gray-300 font-mono">
                    {stats.score} / {stats.nextTierScore}
                  </span>
                </div>
                <ProgressBar
                  value={stats.tierProgress}
                  max={100}
                  color="cyan"
                  size="md"
                  showLabel={false}
                />
                {tierConfig && (
                  <div className="text-xs text-gray-500">
                    {stats.tier === 'elite' ? (
                      'Maximum tier reached!'
                    ) : (
                      <>{stats.nextTierScore - stats.score} points to next tier</>
                    )}
                  </div>
                )}
              </div>

              {/* Key Stats Grid */}
              <div className="grid grid-cols-2 gap-3">
                <StatBox
                  label="Success Rate"
                  value={`${stats.successRate.toFixed(1)}%`}
                  subValue={`${stats.successfulJobs.toLocaleString()} jobs`}
                  color="green"
                />
                <StatBox
                  label="Average Rating"
                  value={stats.averageRating.toFixed(1)}
                  subValue={`${stats.totalRatings} ratings`}
                  color="yellow"
                />
                <StatBox
                  label="Uptime"
                  value={`${stats.uptimePercent.toFixed(1)}%`}
                  subValue="reliability"
                  color="cyan"
                />
                <StatBox
                  label="Achievement Points"
                  value={totalPoints.toLocaleString()}
                  subValue={`${unlockedCount} unlocked`}
                  color="purple"
                />
              </div>

              {/* Current Streak */}
              {stats.currentStreak > 0 && (
                <div className="flex items-center gap-2 p-2 rounded-lg bg-orange-500/10 border border-orange-500/30">
                  <svg
                    className="w-5 h-5 text-orange-400"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
                  </svg>
                  <span className="text-orange-400 font-semibold">
                    {stats.currentStreak} day streak!
                  </span>
                </div>
              )}

              {/* Tier Perks */}
              {tierConfig && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-gray-400">Current Tier Perks</div>
                  <div className="space-y-1">
                    {tierConfig.perks.map((perk, i) => (
                      <div key={i} className="flex items-center gap-2 text-xs text-gray-300">
                        <svg
                          className="w-3.5 h-3.5 text-green-400"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        {perk}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Achievements Tab */}
          {activeTab === 'achievements' && (
            <div className="space-y-3">
              {/* Category filter */}
              <div className="flex flex-wrap gap-1">
                {categories.map((cat) => (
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
              {isLoading && achievements.length === 0 ? (
                <div
                  className="flex items-center justify-center py-8"
                  data-testid="achievements-loading"
                >
                  <Spinner size="lg" />
                </div>
              ) : filteredAchievements.length === 0 ? (
                <div
                  className="text-center py-8 text-gray-500 text-sm"
                  data-testid="achievements-empty"
                >
                  {achievements.length === 0
                    ? 'Earn your first badge by completing jobs.'
                    : 'No achievements in this category yet.'}
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-3">
                  {filteredAchievements.map((achievement) => (
                    <AchievementBadge
                      key={achievement.id}
                      achievement={achievement}
                      size="lg"
                      showProgress
                    />
                  ))}
                </div>
              )}

              {/* Stats summary */}
              {achievements.length > 0 && (
                <div className="text-center text-xs text-gray-500 pt-2 border-t border-comqute-border mt-3">
                  {unlockedCount} of {achievements.length} achievements unlocked • {totalPoints}{' '}
                  points
                </div>
              )}
            </div>
          )}

          {/* Feedback Tab */}
          {activeTab === 'feedback' && (
            <div className="space-y-3">
              {/* Average rating summary */}
              {stats && stats.totalRatings > 0 && (
                <div className="flex items-center gap-3 p-3 rounded-lg bg-comqute-surface/50 border border-comqute-border">
                  <div className="text-3xl font-bold text-yellow-400">
                    {stats.averageRating.toFixed(1)}
                  </div>
                  <div>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <svg
                          key={star}
                          className={cn(
                            'w-4 h-4',
                            star <= Math.round(stats.averageRating)
                              ? 'text-yellow-400 fill-yellow-400'
                              : 'text-gray-600'
                          )}
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                        </svg>
                      ))}
                    </div>
                    <div className="text-xs text-gray-400 mt-0.5">
                      from {stats.totalRatings} ratings
                    </div>
                  </div>
                </div>
              )}

              {/* Feedback list */}
              <FeedbackList feedback={recentFeedback} maxItems={10} />
            </div>
          )}

          {/* Loading state */}
          {isLoading && !stats && (
            <div className="flex items-center justify-center py-8">
              <Spinner size="lg" />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/** Stat box component */
function StatBox({
  label,
  value,
  subValue,
  color,
}: {
  label: string;
  value: string;
  subValue: string;
  color: 'green' | 'yellow' | 'cyan' | 'purple';
}) {
  const colorClasses = {
    green: 'text-green-400',
    yellow: 'text-yellow-400',
    cyan: 'text-cyan-400',
    purple: 'text-purple-400',
  };

  return (
    <div className="p-2 rounded-lg bg-comqute-surface/50 border border-comqute-border">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className={cn('text-lg font-bold', colorClasses[color])}>{value}</div>
      <div className="text-xs text-gray-500">{subValue}</div>
    </div>
  );
}
