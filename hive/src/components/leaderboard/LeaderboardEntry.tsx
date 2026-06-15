/**
 * LeaderboardEntry - Individual row in the leaderboard table
 *
 * Displays contributor rank, name, contribution value, badges, and rank change.
 */
import { cn } from '@/lib/cn';
import { Tooltip } from '@/components/ui/Tooltip';
import type {
  LeaderboardEntry as LeaderboardEntryType,
  LeaderboardCategory,
} from '@/types/leaderboard';
import { getRankChange, formatContributionValue, MILESTONE_TIER_COLORS } from '@/types/leaderboard';
import { MilestoneBadgeIcon } from './MilestoneBadgeIcon';

export interface LeaderboardEntryProps {
  entry: LeaderboardEntryType;
  /** Active leaderboard category, used to pick which metric the primary value shows. */
  category?: LeaderboardCategory;
  showTeam?: boolean;
  showGpu?: boolean;
  showRating?: boolean;
  compact?: boolean;
}

export function LeaderboardEntry({
  entry,
  category = 'contributions',
  showTeam = true,
  showGpu = false,
  showRating = false,
  compact = false,
}: LeaderboardEntryProps) {
  const rankChange = getRankChange(entry.rank, entry.previousRank);

  // Show the metric that matches the active category. For "contributions" we keep
  // the backend-formatted display string (e.g. "12,345 images"); other categories
  // derive from the corresponding entry field via the shared formatter.
  const primaryValue =
    category === 'earnings'
      ? formatContributionValue(entry.totalEarnings, 'earnings')
      : category === 'jobs'
        ? formatContributionValue(entry.jobsCompleted, 'jobs')
        : category === 'uptime'
          ? formatContributionValue(entry.uptimePercent, 'uptime')
          : entry.contributionDisplay;

  // Rank styling based on position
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

  // Current user highlight
  const rowStyles = entry.isCurrentUser
    ? 'bg-comqute-cyan/10 border-comqute-cyan/30 hover:bg-comqute-cyan/15'
    : 'bg-comqute-surface/50 border-comqute-border/50 hover:bg-comqute-surface';

  return (
    <div
      className={cn(
        'flex items-center gap-3 px-3 py-2 rounded-lg border transition-colors',
        rowStyles,
        compact ? 'py-1.5' : 'py-2'
      )}
      data-testid={`leaderboard-entry-${entry.workerId}`}
    >
      {/* Rank Badge */}
      <div
        className={cn(
          'flex items-center justify-center rounded-lg border font-bold',
          getRankStyles(),
          compact ? 'w-8 h-8 text-sm' : 'w-10 h-10 text-base'
        )}
        data-testid={`leaderboard-rank-${entry.rank}`}
      >
        {entry.rank <= 3 ? <RankMedal rank={entry.rank} /> : <span>#{entry.rank}</span>}
      </div>

      {/* Rank Change Indicator */}
      <div className="w-6 flex items-center justify-center">
        <RankChangeIndicator change={rankChange} />
      </div>

      {/* User Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'font-medium truncate',
              entry.isCurrentUser ? 'text-comqute-cyan' : 'text-white'
            )}
          >
            {entry.isAnonymous ? 'Anonymous' : entry.displayName}
          </span>
          {entry.isCurrentUser && (
            <span className="text-xs px-1.5 py-0.5 rounded bg-comqute-cyan/20 text-comqute-cyan">
              You
            </span>
          )}
          {entry.countryCode && !compact && (
            <span className="text-sm" title={entry.countryCode}>
              {getCountryFlag(entry.countryCode)}
            </span>
          )}
        </div>
        {!compact && (
          <div className="flex items-center gap-2 text-xs text-gray-500 mt-0.5">
            {showTeam && entry.teamName && (
              <span className="flex items-center gap-1">
                <TeamIcon className="w-3 h-3" />
                {entry.teamName}
              </span>
            )}
            {showGpu && entry.gpuModel && (
              <span className="flex items-center gap-1">
                <GpuIcon className="w-3 h-3" />
                {entry.gpuModel}
              </span>
            )}
            {showRating && (
              <span className="flex items-center gap-1">
                <StarIcon className="w-3 h-3 text-yellow-400" />
                {entry.averageRating.toFixed(1)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Milestone Badges */}
      {!compact && entry.badges.length > 0 && (
        <div className="flex items-center gap-1">
          {entry.badges.slice(0, 3).map((badge) => (
            <Tooltip key={badge.id} content={badge.name}>
              <div
                className={cn(
                  'w-6 h-6 rounded-full flex items-center justify-center border',
                  MILESTONE_TIER_COLORS[badge.tier].bg,
                  MILESTONE_TIER_COLORS[badge.tier].border
                )}
              >
                <MilestoneBadgeIcon
                  icon={badge.icon}
                  className={cn('w-3 h-3', MILESTONE_TIER_COLORS[badge.tier].text)}
                />
              </div>
            </Tooltip>
          ))}
          {entry.badges.length > 3 && (
            <span className="text-xs text-gray-500">+{entry.badges.length - 3}</span>
          )}
        </div>
      )}

      {/* Primary Value (reflects active category) */}
      <div className="text-right min-w-[100px]">
        <div className="font-mono font-semibold text-white">{primaryValue}</div>
        {!compact && category !== 'uptime' && (
          <div className="text-xs text-gray-500">{entry.uptimePercent.toFixed(1)}% uptime</div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Helper Components
// ============================================================================

function RankMedal({ rank }: { rank: number }) {
  if (rank === 1) {
    return <GoldMedalIcon className="w-5 h-5" />;
  }
  if (rank === 2) {
    return <SilverMedalIcon className="w-5 h-5" />;
  }
  if (rank === 3) {
    return <BronzeMedalIcon className="w-5 h-5" />;
  }
  return null;
}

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

// Neutral globe used when a row has a non-conforming country code. A corrupted
// or malicious value (length != 2, non-letters, surrogate pair) pushes
// codepoints outside the regional-indicator range and makes String.fromCodePoint
// throw RangeError, which would crash the entire leaderboard render.
const NEUTRAL_COUNTRY_GLYPH = '\u{1F310}'; // 🌐

function getCountryFlag(countryCode: string): string {
  if (!/^[A-Za-z]{2}$/.test(countryCode)) return NEUTRAL_COUNTRY_GLYPH;
  const codePoints = countryCode
    .toUpperCase()
    .split('')
    .map((char) => 127397 + char.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

// ============================================================================
// Icons
// ============================================================================

function GoldMedalIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <circle cx="12" cy="12" r="10" className="text-yellow-400" fill="currentColor" />
      <text x="12" y="16" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#854d0e">
        1
      </text>
    </svg>
  );
}

function SilverMedalIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <circle cx="12" cy="12" r="10" className="text-gray-300" fill="currentColor" />
      <text x="12" y="16" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#374151">
        2
      </text>
    </svg>
  );
}

function BronzeMedalIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <circle cx="12" cy="12" r="10" className="text-amber-600" fill="currentColor" />
      <text x="12" y="16" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#451a03">
        3
      </text>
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

function GpuIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <rect x="8" y="8" width="8" height="8" rx="1" />
      <line x1="4" y1="12" x2="2" y2="12" />
      <line x1="22" y1="12" x2="20" y2="12" />
      <line x1="12" y1="4" x2="12" y2="2" />
      <line x1="12" y1="22" x2="12" y2="20" />
    </svg>
  );
}

function StarIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}
