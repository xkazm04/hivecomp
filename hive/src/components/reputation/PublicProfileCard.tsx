import { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { AchievementBadge } from './AchievementBadge';
import { ReputationTierBadge } from './ReputationTierBadge';
import { FeedbackList } from './FeedbackCard';
import { FeaturedAchievementSlots, FEATURED_DRAG_MIME } from './FeaturedAchievementSlots';
import { useReputationStore } from '@/stores';
import { getTierConfig } from '@/types/reputation';
import { cn } from '@/lib/cn';
import { formatRelativeTime } from '@/lib/format';
import { createLogger } from '@/lib/logger';

const logger = createLogger('PublicProfileCard');

interface PublicProfileCardProps {
  onClose?: () => void;
  /** When true (default), the viewer can rearrange pins. Set false for read-only previews. */
  editable?: boolean;
}

export function PublicProfileCard({ onClose, editable = true }: PublicProfileCardProps) {
  const [copied, setCopied] = useState(false);
  const {
    publicProfile,
    profileShareUrl,
    isLoading,
    fetchPublicProfile,
    fetchProfileShareUrl,
    setFeaturedAchievements,
  } = useReputationStore();

  // Fetch profile data on mount
  useEffect(() => {
    const loadProfile = async () => {
      try {
        await Promise.all([fetchPublicProfile(), fetchProfileShareUrl()]);
      } catch (err) {
        logger.error('Failed to load public profile:', err);
      }
    };
    loadProfile();
  }, [fetchPublicProfile, fetchProfileShareUrl]);

  const handleCopyUrl = async () => {
    if (profileShareUrl) {
      try {
        await navigator.clipboard.writeText(profileShareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch (err) {
        logger.error('Failed to copy URL:', err);
      }
    }
  };

  if (isLoading && !publicProfile) {
    return (
      <Card className="w-full max-w-md" data-testid="public-profile-card-loading">
        <CardContent className="flex items-center justify-center py-12">
          <Spinner size="lg" />
        </CardContent>
      </Card>
    );
  }

  if (!publicProfile) {
    return (
      <Card className="w-full max-w-md" data-testid="public-profile-card-error">
        <CardContent className="text-center py-8">
          <p className="text-gray-400">Unable to load profile</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            onClick={() => fetchPublicProfile()}
            data-testid="public-profile-retry-btn"
          >
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const tierConfig = getTierConfig(publicProfile.stats.tier);
  const unlockedAchievements = publicProfile.achievements.filter((a) => a.unlocked);
  const featuredIds = publicProfile.featuredAchievementIds ?? [];
  const featuredIdSet = new Set(featuredIds);

  const handleFeaturedChange = async (ids: string[]) => {
    try {
      await setFeaturedAchievements(ids);
    } catch (err) {
      logger.error('Failed to save featured achievements:', err);
    }
  };

  // Drag start handler for badges in the secondary grid — same MIME as slots
  // so they can be dropped directly into a featured slot to pin.
  const handleBadgeDragStart = (id: string) => (e: React.DragEvent<HTMLDivElement>) => {
    e.dataTransfer.setData(FEATURED_DRAG_MIME, id);
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <Card className="w-full max-w-md overflow-hidden" data-testid="public-profile-card">
      {/* Header with gradient */}
      <div
        className="relative h-24 bg-gradient-to-r from-comqute-cyan/30 to-comqute-fuchsia/30"
        style={{ backgroundColor: tierConfig.color + '20' }}
      >
        {/* Online indicator */}
        <div className="absolute top-3 right-3 flex items-center gap-1.5 px-2 py-1 rounded-full bg-black/30 backdrop-blur-sm">
          <div
            className={cn(
              'w-2 h-2 rounded-full',
              publicProfile.isOnline ? 'bg-green-400 animate-pulse' : 'bg-gray-500'
            )}
          />
          <span className="text-xs text-white">
            {publicProfile.isOnline ? 'Online' : 'Offline'}
          </span>
        </div>

        {/* Close button - min 44x44px touch target for WCAG 2.1 AAA */}
        {onClose && (
          <button
            onClick={onClose}
            className="absolute top-2 left-2 min-w-11 min-h-11 p-2.5 rounded-full bg-black/30 backdrop-blur-sm hover:bg-black/50 transition-colors flex items-center justify-center"
            aria-label="Close profile"
            data-testid="public-profile-close-btn"
          >
            <svg
              className="w-4 h-4 text-white"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        )}

        {/* Avatar placeholder */}
        <div className="absolute -bottom-8 left-4">
          <div
            className={cn(
              'w-16 h-16 rounded-full flex items-center justify-center text-2xl font-bold',
              'border-4 border-comqute-darker',
              'bg-gradient-to-br from-comqute-surface to-comqute-darker'
            )}
            style={{ borderColor: tierConfig.color + '50' }}
          >
            {publicProfile.displayName?.[0]?.toUpperCase() || 'W'}
          </div>
        </div>
      </div>

      <CardContent className="pt-12">
        {/* Name and tier */}
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-white">
              {publicProfile.displayName || `Worker ${publicProfile.workerId.slice(0, 8)}`}
            </h3>
            <div className="flex items-center gap-2 mt-1">
              <ReputationTierBadge tier={publicProfile.stats.tier} size="sm" />
              <span className="text-xs text-gray-500">Score: {publicProfile.stats.score}</span>
            </div>
          </div>
        </div>

        {/* Featured achievements (pin row) */}
        {unlockedAchievements.length > 0 && (
          <div className="mb-4">
            <FeaturedAchievementSlots
              unlockedAchievements={unlockedAchievements}
              featuredIds={featuredIds}
              editable={editable}
              onChange={handleFeaturedChange}
            />
          </div>
        )}

        {/* Stats row */}
        <div className="grid grid-cols-4 gap-2 mb-4 p-3 rounded-lg bg-comqute-surface/50 border border-comqute-border">
          <div className="text-center">
            <div className="text-lg font-bold text-white">
              {publicProfile.stats.totalJobs.toLocaleString()}
            </div>
            <div className="text-xs text-gray-500">Jobs</div>
          </div>
          <div className="text-center">
            <div className="text-lg font-bold text-green-400">
              {publicProfile.stats.successRate.toFixed(1)}%
            </div>
            <div className="text-xs text-gray-500">Success</div>
          </div>
          <div className="text-center">
            <div className="text-lg font-bold text-yellow-400">
              {publicProfile.stats.averageRating.toFixed(1)}
            </div>
            <div className="text-xs text-gray-500">Rating</div>
          </div>
          <div className="text-center">
            <div className="text-lg font-bold text-cyan-400">
              {publicProfile.stats.uptimePercent.toFixed(0)}%
            </div>
            <div className="text-xs text-gray-500">Uptime</div>
          </div>
        </div>

        {/* GPU and specializations */}
        <div className="space-y-2 mb-4">
          {publicProfile.gpuModel && (
            <div className="flex items-center gap-2 text-sm">
              <svg
                className="w-4 h-4 text-gray-500"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="2" y="6" width="20" height="12" rx="2" />
                <path d="M6 12h4" />
                <path d="M14 12h4" />
              </svg>
              <span className="text-gray-300">{publicProfile.gpuModel}</span>
            </div>
          )}
          {publicProfile.specializationModels.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {publicProfile.specializationModels.map((model) => (
                <span
                  key={model}
                  className="px-2 py-0.5 text-xs rounded-full bg-comqute-surface border border-comqute-border text-gray-300"
                >
                  {model}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Achievements */}
        {unlockedAchievements.length > 0 && (
          <div className="mb-4">
            <div className="text-xs font-medium text-gray-400 mb-2">
              All Achievements ({unlockedAchievements.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {unlockedAchievements.slice(0, 8).map((achievement) => (
                <AchievementBadge
                  key={achievement.id}
                  achievement={achievement}
                  size="sm"
                  isPinned={featuredIdSet.has(achievement.id)}
                  draggable={editable}
                  onDragStart={handleBadgeDragStart(achievement.id)}
                />
              ))}
              {unlockedAchievements.length > 8 && (
                <div className="w-10 h-10 rounded-full bg-comqute-surface border border-comqute-border flex items-center justify-center text-xs text-gray-400">
                  +{unlockedAchievements.length - 8}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Recent feedback preview */}
        {publicProfile.recentFeedback.length > 0 && (
          <div className="mb-4">
            <div className="text-xs font-medium text-gray-400 mb-2">Recent Feedback</div>
            <FeedbackList feedback={publicProfile.recentFeedback} maxItems={3} compact />
          </div>
        )}

        {/* Member since */}
        <div className="text-xs text-gray-500 text-center mb-4">
          Member since {new Date(publicProfile.stats.memberSince).toLocaleDateString()}
          {publicProfile.lastActiveAt && (
            <> • Last active {formatRelativeTime(publicProfile.lastActiveAt)}</>
          )}
        </div>

        {/* Share URL */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-gray-400">Share Profile</div>
          <div className="flex gap-2">
            <input
              type="text"
              value={profileShareUrl || 'Loading...'}
              readOnly
              className="flex-1 px-3 py-2 text-xs bg-comqute-surface border border-comqute-border rounded-lg text-gray-300 truncate"
              data-testid="public-profile-share-url-input"
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={handleCopyUrl}
              disabled={!profileShareUrl}
              data-testid="public-profile-copy-btn"
            >
              {copied ? (
                <svg
                  className="w-4 h-4 text-green-400"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg
                  className="w-4 h-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
              )}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
