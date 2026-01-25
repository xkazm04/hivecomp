/**
 * TeamLeaderboard - Team rankings display
 *
 * Shows teams ranked by total contribution with member counts and top contributors.
 */
import { useEffect } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Tooltip } from '@/components/ui/Tooltip';
import { useLeaderboardStore, useTeamLeaderboardEntries } from '@/stores';
import { getRankChange, LEADERBOARD_PERIOD_LABELS } from '@/types/leaderboard';
import type { TeamLeaderboardEntry, LeaderboardPeriod } from '@/types/leaderboard';

interface TeamLeaderboardProps {
  className?: string;
  maxItems?: number;
  showJoinActions?: boolean;
}

export function TeamLeaderboard({
  className,
  maxItems = 10,
  showJoinActions = true,
}: TeamLeaderboardProps) {
  const entries = useTeamLeaderboardEntries();
  const {
    currentPeriod,
    teamLeaderboardData,
    teamFetchStatus,
    currentUserTeam,
    errorMessage,
    fetchTeamLeaderboard,
    joinTeam,
    leaveTeam,
    settings,
  } = useLeaderboardStore();

  // Fetch on mount
  useEffect(() => {
    fetchTeamLeaderboard();
  }, [fetchTeamLeaderboard]);

  const displayEntries = entries.slice(0, maxItems);
  const isLoading = teamFetchStatus === 'loading';
  const periods: LeaderboardPeriod[] = ['week', 'month', 'all-time'];

  const handleJoinTeam = async (teamId: string) => {
    try {
      await joinTeam(teamId);
    } catch (error) {
      console.error('Failed to join team:', error);
    }
  };

  const handleLeaveTeam = async () => {
    try {
      await leaveTeam();
    } catch (error) {
      console.error('Failed to leave team:', error);
    }
  };

  return (
    <Card className={cn('flex flex-col', className)} data-testid="team-leaderboard">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <CardTitle className="flex items-center gap-2">
            <TeamIcon className="w-5 h-5 text-comqute-fuchsia" />
            <span>Team Rankings</span>
            {isLoading && <Spinner size="sm" />}
          </CardTitle>

          <div className="flex gap-1 bg-comqute-surface/50 rounded-lg p-1">
            {periods.map((period) => (
              <button
                key={period}
                onClick={() => fetchTeamLeaderboard(period)}
                className={cn(
                  'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
                  currentPeriod === period
                    ? 'bg-comqute-fuchsia/20 text-comqute-fuchsia'
                    : 'text-gray-400 hover:text-gray-300 hover:bg-comqute-surface'
                )}
                data-testid={`team-period-${period}`}
              >
                {LEADERBOARD_PERIOD_LABELS[period]}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col min-h-0">
        {/* Error State */}
        {teamFetchStatus === 'error' && errorMessage && (
          <div
            className="mb-3 p-3 rounded-lg bg-red-900/20 border border-red-700/50"
            data-testid="team-leaderboard-error"
          >
            <span className="text-red-400 text-sm">{errorMessage}</span>
          </div>
        )}

        {/* Current User's Team Highlight */}
        {currentUserTeam && (
          <div
            className="mb-3 p-3 rounded-lg bg-comqute-fuchsia/10 border border-comqute-fuchsia/30"
            data-testid="team-leaderboard-user-team"
          >
            <div className="text-xs text-gray-400 mb-2">Your Team</div>
            <TeamEntry
              entry={currentUserTeam}
              compact
              showJoinAction={false}
              onLeave={showJoinActions ? handleLeaveTeam : undefined}
            />
          </div>
        )}

        {/* Empty State */}
        {!isLoading && entries.length === 0 && (
          <div className="flex flex-col items-center justify-center py-8 text-gray-400">
            <TeamIcon className="w-12 h-12 mb-3 text-gray-600" />
            <span className="text-sm">No teams found</span>
            <span className="text-xs mt-1">Be the first to create a team!</span>
          </div>
        )}

        {/* Loading State */}
        {isLoading && entries.length === 0 && (
          <div className="flex items-center justify-center py-8">
            <Spinner size="lg" />
          </div>
        )}

        {/* Team Entries */}
        {entries.length > 0 && (
          <div className="flex-1 overflow-auto min-h-0 space-y-2">
            {displayEntries.map((entry) => (
              <TeamEntry
                key={entry.teamId}
                entry={entry}
                showJoinAction={showJoinActions && !settings.teamId}
                onJoin={() => handleJoinTeam(entry.teamId)}
              />
            ))}
          </div>
        )}

        {/* View All Link */}
        {entries.length > maxItems && (
          <div className="pt-3 text-center">
            <button
              className="text-xs text-comqute-fuchsia hover:underline"
              data-testid="team-leaderboard-view-all-btn"
            >
              View all {teamLeaderboardData?.totalTeams} teams
            </button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Team Entry Component
// ============================================================================

interface TeamEntryProps {
  entry: TeamLeaderboardEntry;
  compact?: boolean;
  showJoinAction?: boolean;
  onJoin?: () => void;
  onLeave?: () => void;
}

function TeamEntry({
  entry,
  compact = false,
  showJoinAction = false,
  onJoin,
  onLeave,
}: TeamEntryProps) {
  const rankChange = getRankChange(entry.rank, entry.previousRank);

  // Rank styling
  const getRankStyles = () => {
    if (entry.rank === 1) {
      return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/50';
    }
    if (entry.rank === 2) {
      return 'bg-gray-400/20 text-gray-300 border-gray-400/50';
    }
    if (entry.rank === 3) {
      return 'bg-amber-700/20 text-amber-500 border-amber-600/50';
    }
    return 'bg-comqute-surface text-gray-400 border-comqute-border';
  };

  const rowStyles = entry.isCurrentUserMember
    ? 'bg-comqute-fuchsia/10 border-comqute-fuchsia/30 hover:bg-comqute-fuchsia/15'
    : 'bg-comqute-surface/50 border-comqute-border/50 hover:bg-comqute-surface';

  return (
    <div
      className={cn(
        'flex items-center gap-3 px-3 py-2 rounded-lg border transition-colors',
        rowStyles,
        compact ? 'py-1.5' : 'py-2'
      )}
      data-testid={`team-entry-${entry.teamId}`}
    >
      {/* Rank */}
      <div
        className={cn(
          'flex items-center justify-center rounded-lg border font-bold',
          getRankStyles(),
          compact ? 'w-8 h-8 text-sm' : 'w-10 h-10 text-base'
        )}
      >
        #{entry.rank}
      </div>

      {/* Rank Change */}
      <div className="w-6 flex items-center justify-center">
        <RankChangeIndicator change={rankChange} />
      </div>

      {/* Team Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'font-medium truncate',
              entry.isCurrentUserMember ? 'text-comqute-fuchsia' : 'text-white'
            )}
          >
            {entry.teamName}
          </span>
          {entry.isCurrentUserMember && (
            <span className="text-xs px-1.5 py-0.5 rounded bg-comqute-fuchsia/20 text-comqute-fuchsia">
              Your Team
            </span>
          )}
        </div>
        {!compact && (
          <div className="flex items-center gap-3 text-xs text-gray-500 mt-0.5">
            <span className="flex items-center gap-1">
              <UsersIcon className="w-3 h-3" />
              {entry.memberCount} members
            </span>
            <span>~{Math.floor(entry.avgContributionPerMember).toLocaleString()} avg</span>
          </div>
        )}
      </div>

      {/* Top Contributors Preview */}
      {!compact && entry.topContributors.length > 0 && (
        <div className="hidden md:flex items-center gap-1">
          <Tooltip
            content={
              <div className="text-xs">
                <div className="font-medium mb-1">Top Contributors</div>
                {entry.topContributors.map((c, i) => (
                  <div key={c.workerId} className="flex justify-between gap-4">
                    <span>
                      {i + 1}. {c.displayName}
                    </span>
                    <span className="text-gray-400">{c.contributionValue.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            }
          >
            <div className="flex -space-x-2">
              {entry.topContributors.slice(0, 3).map((_, i) => (
                <div
                  key={i}
                  className={cn(
                    'w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium border-2 border-comqute-dark',
                    i === 0
                      ? 'bg-yellow-500/30 text-yellow-400'
                      : i === 1
                        ? 'bg-gray-400/30 text-gray-300'
                        : 'bg-amber-600/30 text-amber-500'
                  )}
                >
                  {i + 1}
                </div>
              ))}
            </div>
          </Tooltip>
        </div>
      )}

      {/* Contribution Value */}
      <div className="text-right min-w-[80px]">
        <div className="font-mono font-semibold text-white">
          {entry.totalContribution.toLocaleString()}
        </div>
        {!compact && <div className="text-xs text-gray-500">total</div>}
      </div>

      {/* Actions */}
      {showJoinAction && onJoin && (
        <Button
          variant="secondary"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onJoin();
          }}
          className="ml-2"
          data-testid={`team-join-btn-${entry.teamId}`}
        >
          Join
        </Button>
      )}
      {onLeave && entry.isCurrentUserMember && (
        <Button
          variant="secondary"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onLeave();
          }}
          className="ml-2 text-red-400 hover:text-red-300"
          data-testid="team-leave-btn"
        >
          Leave
        </Button>
      )}
    </div>
  );
}

// ============================================================================
// Helper Components
// ============================================================================

function RankChangeIndicator({
  change,
}: {
  change: { direction: 'up' | 'down' | 'same' | 'new'; amount: number };
}) {
  if (change.direction === 'new') {
    return <span className="text-xs text-comqute-fuchsia font-medium">NEW</span>;
  }
  if (change.direction === 'up') {
    return (
      <div className="flex items-center text-green-400">
        <ChevronUpIcon className="w-4 h-4" />
        <span className="text-xs font-medium">{change.amount}</span>
      </div>
    );
  }
  if (change.direction === 'down') {
    return (
      <div className="flex items-center text-red-400">
        <ChevronDownIcon className="w-4 h-4" />
        <span className="text-xs font-medium">{change.amount}</span>
      </div>
    );
  }
  return <span className="text-gray-600">-</span>;
}

// ============================================================================
// Icons
// ============================================================================

function TeamIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function UsersIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function ChevronUpIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <polyline points="18 15 12 9 6 15" />
    </svg>
  );
}

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}
