import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { ReputationTierBadge } from './ReputationTierBadge';
import { TierProgressCard } from './TierProgressCard';
import { AchievementShowcase } from './AchievementShowcase';
import { FeedbackList } from './FeedbackCard';
import { PublicProfileCard } from './PublicProfileCard';
import { LeaderboardPanel } from '@/components/leaderboard';
import {
  useReputationStore,
  useReputationStats,
  useAchievements,
  useRecentFeedback,
} from '@/stores';
import { getTierConfig } from '@/types/reputation';
import { createLogger } from '@/lib/logger';

const logger = createLogger('ReputationPage');

type TabType = 'overview' | 'achievements' | 'feedback' | 'leaderboard' | 'profile';

export interface ReputationPageProps {
  className?: string;
}

/**
 * Full-page reputation dashboard with tier progression, achievements, and public profile
 */
export function ReputationPage({ className }: ReputationPageProps) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [showShareModal, setShowShareModal] = useState(false);

  const stats = useReputationStats();
  const achievements = useAchievements();
  const recentFeedback = useRecentFeedback();
  const { fetchReputation, isLoading, fetchStatus, errorMessage } = useReputationStore();

  // Fetch reputation data on mount
  useEffect(() => {
    fetchReputation().catch((err) => logger.error('Failed to fetch reputation:', err));
  }, [fetchReputation]);

  const tierConfig = stats ? getTierConfig(stats.tier) : null;
  const unlockedCount = achievements.filter((a) => a.unlocked).length;
  const totalPoints = achievements.filter((a) => a.unlocked).reduce((sum, a) => sum + a.points, 0);

  const tabs: { id: TabType; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <OverviewIcon className="w-4 h-4" /> },
    { id: 'achievements', label: 'Achievements', icon: <TrophyIcon className="w-4 h-4" /> },
    { id: 'leaderboard', label: 'Leaderboard', icon: <LeaderboardIcon className="w-4 h-4" /> },
    { id: 'feedback', label: 'Feedback', icon: <FeedbackIcon className="w-4 h-4" /> },
    { id: 'profile', label: 'Public Profile', icon: <ProfileIcon className="w-4 h-4" /> },
  ];

  return (
    <div className={cn('min-h-screen bg-comqute-darker', className)} data-testid="reputation-page">
      {/* Header */}
      <header className="bg-comqute-dark border-b border-comqute-border px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            {/* Back button - min 44x44px */}
            <button
              onClick={() => navigate('/')}
              className="min-w-11 min-h-11 flex items-center justify-center rounded-lg hover:bg-comqute-surface transition-colors"
              aria-label="Back to dashboard"
              data-testid="reputation-back-btn"
            >
              <BackIcon className="w-5 h-5 text-gray-400" />
            </button>
            <div>
              <h1 className="text-2xl font-bold text-white">Reputation & Achievements</h1>
              <p className="text-sm text-gray-500">
                Track your progress and unlock higher-paying job tiers
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {stats && <ReputationTierBadge tier={stats.tier} score={stats.score} size="lg" />}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowShareModal(true)}
              data-testid="share-profile-btn"
            >
              <ShareIcon className="w-4 h-4 mr-2" />
              Share Profile
            </Button>
          </div>
        </div>

        {/* Tab navigation */}
        <div className="flex gap-2 mt-4">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors',
                activeTab === tab.id
                  ? 'bg-comqute-cyan/20 text-comqute-cyan border border-comqute-cyan/30'
                  : 'text-gray-400 hover:text-white hover:bg-comqute-surface border border-transparent'
              )}
              data-testid={`reputation-tab-${tab.id}`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main content */}
      <main className="p-6">
        {/* Error banner */}
        {fetchStatus === 'error' && errorMessage && (
          <div
            className="mb-6 p-4 rounded-lg bg-red-900/20 border border-red-700/50 flex items-center gap-3"
            data-testid="reputation-error-banner"
          >
            <ErrorIcon className="w-5 h-5 text-red-400 flex-shrink-0" />
            <span className="text-red-400">{errorMessage}</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fetchReputation()}
              className="ml-auto"
              data-testid="reputation-retry-btn"
            >
              Retry
            </Button>
          </div>
        )}

        {/* Loading state */}
        {isLoading && !stats && (
          <div className="flex items-center justify-center py-20">
            <Spinner size="lg" />
          </div>
        )}

        {/* Overview Tab */}
        {activeTab === 'overview' && stats && (
          <div className="grid grid-cols-12 gap-6">
            {/* Left column - Stats summary */}
            <div className="col-span-4 space-y-6">
              {/* Score card */}
              <div className="p-6 rounded-xl bg-gradient-to-br from-comqute-cyan/20 to-comqute-fuchsia/10 border border-comqute-border">
                <div className="text-center">
                  <div className="text-5xl font-bold text-white mb-2">{stats.score}</div>
                  <div className="text-gray-400">Reputation Score</div>
                  {tierConfig && (
                    <div
                      className="mt-3 inline-block px-3 py-1 rounded-full text-sm font-medium"
                      style={{ backgroundColor: tierConfig.color + '20', color: tierConfig.color }}
                    >
                      {tierConfig.name} Tier
                    </div>
                  )}
                </div>
              </div>

              {/* Quick stats */}
              <div className="grid grid-cols-2 gap-4">
                <QuickStatCard
                  label="Total Jobs"
                  value={stats.totalJobs.toLocaleString()}
                  subValue={`${stats.successRate.toFixed(1)}% success`}
                  color="cyan"
                />
                <QuickStatCard
                  label="Rating"
                  value={stats.averageRating.toFixed(1)}
                  subValue={`${stats.totalRatings} ratings`}
                  color="yellow"
                />
                <QuickStatCard
                  label="Uptime"
                  value={`${stats.uptimePercent.toFixed(1)}%`}
                  subValue="reliability"
                  color="green"
                />
                <QuickStatCard
                  label="Achievements"
                  value={unlockedCount.toString()}
                  subValue={`${totalPoints} pts`}
                  color="purple"
                />
              </div>

              {/* Current streak */}
              {stats.currentStreak > 0 && (
                <div className="p-4 rounded-xl bg-gradient-to-r from-orange-500/20 to-red-500/10 border border-orange-500/30">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-orange-500/20 flex items-center justify-center">
                      <FlameIcon className="w-6 h-6 text-orange-400" />
                    </div>
                    <div>
                      <div className="text-2xl font-bold text-orange-400">
                        {stats.currentStreak} Days
                      </div>
                      <div className="text-sm text-gray-400">Current Streak</div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right column - Tier progress */}
            <div className="col-span-8">
              <TierProgressCard stats={stats} />

              {/* Tier perks */}
              {tierConfig && (
                <div className="mt-6 p-4 rounded-xl bg-comqute-surface border border-comqute-border">
                  <h3 className="text-sm font-semibold text-gray-400 mb-3">Your Tier Perks</h3>
                  <div className="grid grid-cols-2 gap-3">
                    {tierConfig.perks.map((perk, i) => (
                      <div key={i} className="flex items-center gap-2 text-sm">
                        <CheckCircleIcon className="w-4 h-4 text-green-400 flex-shrink-0" />
                        <span className="text-gray-300">{perk}</span>
                      </div>
                    ))}
                    <div className="flex items-center gap-2 text-sm">
                      <CheckCircleIcon className="w-4 h-4 text-green-400 flex-shrink-0" />
                      <span className="text-gray-300">
                        {Math.round((tierConfig.jobMultiplier - 1) * 100)}% earnings bonus
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Achievements Tab */}
        {activeTab === 'achievements' && <AchievementShowcase />}

        {/* Leaderboard Tab */}
        {activeTab === 'leaderboard' && <LeaderboardPanel />}

        {/* Feedback Tab */}
        {activeTab === 'feedback' && stats && (
          <div className="grid grid-cols-12 gap-6">
            {/* Rating summary */}
            <div className="col-span-4">
              <div className="p-6 rounded-xl bg-comqute-surface border border-comqute-border">
                <div className="text-center mb-4">
                  <div className="text-5xl font-bold text-yellow-400 mb-2">
                    {stats.averageRating.toFixed(1)}
                  </div>
                  <div className="flex items-center justify-center gap-1 mb-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <StarIcon
                        key={star}
                        className={cn(
                          'w-6 h-6',
                          star <= Math.round(stats.averageRating)
                            ? 'text-yellow-400 fill-yellow-400'
                            : 'text-gray-600'
                        )}
                      />
                    ))}
                  </div>
                  <div className="text-gray-400">{stats.totalRatings} total ratings</div>
                </div>

                {/* Rating breakdown — derived from real feedback entries */}
                {recentFeedback.length > 0 ? (
                  <div className="space-y-2 mt-6">
                    {[5, 4, 3, 2, 1].map((rating) => {
                      const count = recentFeedback.filter((f) => f.rating === rating).length;
                      const percentage = Math.round((count / recentFeedback.length) * 100);
                      return (
                        <div key={rating} className="flex items-center gap-2 text-sm">
                          <span className="w-3 text-gray-400">{rating}</span>
                          <StarIcon className="w-4 h-4 text-yellow-400" />
                          <div className="flex-1 h-2 rounded-full bg-comqute-darker overflow-hidden">
                            <div
                              className="h-full bg-yellow-400 rounded-full"
                              style={{ width: `${percentage}%` }}
                            />
                          </div>
                          <span className="w-8 text-right text-gray-500">{percentage}%</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    className="text-center py-6 mt-6 text-gray-500 text-sm"
                    data-testid="rating-distribution-empty"
                  >
                    No feedback yet
                  </div>
                )}
              </div>
            </div>

            {/* Feedback list */}
            <div className="col-span-8">
              <div className="p-4 rounded-xl bg-comqute-surface border border-comqute-border">
                <h3 className="text-lg font-semibold text-white mb-4">Recent Feedback</h3>
                <FeedbackList feedback={recentFeedback} maxItems={20} />
              </div>
            </div>
          </div>
        )}

        {/* Profile Tab */}
        {activeTab === 'profile' && (
          <div className="max-w-md mx-auto">
            <PublicProfileCard onClose={() => setActiveTab('overview')} />
          </div>
        )}
      </main>

      {/* Share modal */}
      {showShareModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setShowShareModal(false)}
          data-testid="share-modal-backdrop"
        >
          <div onClick={(e) => e.stopPropagation()}>
            <PublicProfileCard onClose={() => setShowShareModal(false)} />
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// Quick Stat Card
// =============================================================================

interface QuickStatCardProps {
  label: string;
  value: string;
  subValue: string;
  color: 'cyan' | 'yellow' | 'green' | 'purple';
}

function QuickStatCard({ label, value, subValue, color }: QuickStatCardProps) {
  const colorClasses = {
    cyan: 'text-cyan-400',
    yellow: 'text-yellow-400',
    green: 'text-green-400',
    purple: 'text-purple-400',
  };

  return (
    <div className="p-4 rounded-xl bg-comqute-surface border border-comqute-border">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className={cn('text-2xl font-bold', colorClasses[color])}>{value}</div>
      <div className="text-xs text-gray-500">{subValue}</div>
    </div>
  );
}

// =============================================================================
// Icons
// =============================================================================

function BackIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  );
}

function ShareIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
    </svg>
  );
}

function OverviewIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="3" y="3" width="7" height="9" />
      <rect x="14" y="3" width="7" height="5" />
      <rect x="14" y="12" width="7" height="9" />
      <rect x="3" y="16" width="7" height="5" />
    </svg>
  );
}

function TrophyIcon({ className }: { className?: string }) {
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
}

function FeedbackIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function LeaderboardIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="4" y="5" width="4" height="14" rx="1" />
      <rect x="10" y="2" width="4" height="17" rx="1" />
      <rect x="16" y="8" width="4" height="11" rx="1" />
    </svg>
  );
}

function ProfileIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function FlameIcon({ className }: { className?: string }) {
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
}

function CheckCircleIcon({ className }: { className?: string }) {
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
}

function StarIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

function ErrorIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}
