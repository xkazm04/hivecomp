/**
 * LeaderboardTable - Main leaderboard table with period/category filters
 *
 * Displays paginated contributor rankings with time period and category filters.
 */
import { useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { LeaderboardEntry } from './LeaderboardEntry';
import { useLeaderboardStore, useLeaderboardEntries, useCurrentUserRank } from '@/stores';
import {
  LEADERBOARD_PERIOD_LABELS,
  LEADERBOARD_CATEGORY_LABELS,
  type LeaderboardPeriod,
  type LeaderboardCategory,
} from '@/types/leaderboard';

interface LeaderboardTableProps {
  className?: string;
  showFilters?: boolean;
  showUserHighlight?: boolean;
  maxItems?: number;
}

export function LeaderboardTable({
  className,
  showFilters = true,
  showUserHighlight = true,
  maxItems,
}: LeaderboardTableProps) {
  const entries = useLeaderboardEntries();
  const currentUserRank = useCurrentUserRank();
  const {
    currentPeriod,
    currentCategory,
    currentPage,
    pageSize,
    leaderboardData,
    fetchStatus,
    errorMessage,
    isLoading,
    setPeriod,
    setCategory,
    setPage,
    fetchLeaderboard,
  } = useLeaderboardStore();

  const [showUserCard, setShowUserCard] = useState(false);

  // Search filter (debounced). Lives as local view state — it's page-scoped and
  // never alters the underlying ranking, so it doesn't belong in the store.
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Fetch on mount
  useEffect(() => {
    fetchLeaderboard();
  }, [fetchLeaderboard]);

  // Debounce the raw input into the applied query so typing doesn't re-filter
  // (and re-render every row) on every keystroke.
  useEffect(() => {
    const handle = setTimeout(() => setSearchQuery(searchInput.trim()), 200);
    return () => clearTimeout(handle);
  }, [searchInput]);

  // Check if current user is visible
  useEffect(() => {
    if (currentUserRank && entries.length > 0) {
      const isVisible = entries.some((e) => e.isCurrentUser);
      setShowUserCard(!isVisible);
    } else {
      setShowUserCard(false);
    }
  }, [currentUserRank, entries]);

  const baseEntries = maxItems ? entries.slice(0, maxItems) : entries;

  // Filter by contributor name/handle (and team) while preserving each row's
  // true rank — the rank lives on the entry and is never reindexed.
  const displayEntries = useMemo(() => {
    if (!searchQuery) return baseEntries;
    const q = searchQuery.toLowerCase();
    return baseEntries.filter((entry) => {
      const name = entry.isAnonymous ? 'anonymous' : entry.displayName.toLowerCase();
      const team = entry.teamName?.toLowerCase() ?? '';
      return name.includes(q) || team.includes(q);
    });
  }, [baseEntries, searchQuery]);

  const hasSearch = searchQuery.length > 0;
  const noSearchMatches = hasSearch && displayEntries.length === 0 && entries.length > 0;

  const totalPages =
    leaderboardData && pageSize > 0 ? Math.max(1, Math.ceil(leaderboardData.totalEntries / pageSize)) : 1;

  const periods: LeaderboardPeriod[] = ['week', 'month', 'all-time'];
  const categories: LeaderboardCategory[] = ['contributions', 'earnings', 'jobs', 'uptime'];

  return (
    <Card className={cn('flex flex-col', className)} data-testid="leaderboard-table">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <CardTitle className="flex items-center gap-2">
            <TrophyIcon className="w-5 h-5 text-yellow-400" />
            <span>Contributor Leaderboard</span>
            {isLoading && <Spinner size="sm" />}
          </CardTitle>

          {showFilters && (
            <div className="flex items-center gap-2">
              {/* Period Filter */}
              <div className="flex gap-1 bg-comqute-surface/50 rounded-lg p-1">
                {periods.map((period) => (
                  <button
                    key={period}
                    onClick={() => setPeriod(period)}
                    className={cn(
                      'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
                      currentPeriod === period
                        ? 'bg-comqute-cyan/20 text-comqute-cyan'
                        : 'text-gray-400 hover:text-gray-300 hover:bg-comqute-surface'
                    )}
                    data-testid={`leaderboard-period-${period}`}
                  >
                    {LEADERBOARD_PERIOD_LABELS[period]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {showFilters && (
          <div className="flex items-center justify-between flex-wrap gap-2 mt-2">
            <div className="flex gap-1">
              {categories.map((category) => (
                <button
                  key={category}
                  onClick={() => setCategory(category)}
                  className={cn(
                    'px-2.5 py-1 text-xs font-medium rounded-md transition-colors',
                    currentCategory === category
                      ? 'bg-comqute-fuchsia/20 text-comqute-fuchsia'
                      : 'text-gray-400 hover:text-gray-300 hover:bg-comqute-surface'
                  )}
                  data-testid={`leaderboard-category-${category}`}
                >
                  {LEADERBOARD_CATEGORY_LABELS[category]}
                </button>
              ))}
            </div>

            {/* Contributor Search (filters the current page) */}
            <div className="relative">
              <SearchIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search contributors..."
                className={cn(
                  'w-48 pl-8 pr-7 py-1 rounded-md text-xs',
                  'bg-comqute-surface border border-comqute-border',
                  'text-white placeholder-gray-500',
                  'focus:outline-none focus:ring-2 focus:ring-comqute-cyan/50'
                )}
                aria-label="Search contributors by name"
                data-testid="leaderboard-search-input"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                  aria-label="Clear search"
                  data-testid="leaderboard-search-clear"
                >
                  <ClearIcon className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </CardHeader>

      <CardContent className="flex-1 flex flex-col min-h-0">
        {/* Error State */}
        {fetchStatus === 'error' && errorMessage && (
          <div
            className="mb-3 p-3 rounded-lg bg-red-900/20 border border-red-700/50 flex items-center gap-3"
            data-testid="leaderboard-error"
          >
            <ErrorIcon className="w-5 h-5 text-red-400 flex-shrink-0" />
            <span className="text-red-400 text-sm flex-1">{errorMessage}</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fetchLeaderboard()}
              data-testid="leaderboard-retry-btn"
            >
              Retry
            </Button>
          </div>
        )}

        {/* Current User Quick Card (when not visible in list) */}
        {showUserHighlight && showUserCard && leaderboardData?.currentUserEntry && (
          <div
            className="mb-3 p-3 rounded-lg bg-comqute-cyan/10 border border-comqute-cyan/30"
            data-testid="leaderboard-user-highlight"
          >
            <div className="text-xs text-gray-400 mb-2">Your Ranking</div>
            <LeaderboardEntry
              entry={leaderboardData.currentUserEntry}
              category={currentCategory}
              compact
            />
            <button
              onClick={() => {
                const page = Math.max(
                  1,
                  Math.ceil(leaderboardData.currentUserEntry!.rank / (pageSize || 1))
                );
                setPage(page);
              }}
              className="mt-2 text-xs text-comqute-cyan hover:underline"
              data-testid="leaderboard-scroll-to-user-btn"
            >
              Jump to your position
            </button>
          </div>
        )}

        {/* Loading State */}
        {isLoading && entries.length === 0 && (
          <div className="flex items-center justify-center py-12">
            <Spinner size="lg" />
          </div>
        )}

        {/* Empty State */}
        {!isLoading && entries.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 text-gray-400">
            <LeaderboardIcon className="w-12 h-12 mb-3 text-gray-600" />
            <span className="text-sm">No contributors found</span>
            <span className="text-xs mt-1">Check back later!</span>
          </div>
        )}

        {/* No Search Matches State */}
        {noSearchMatches && (
          <div
            className="flex flex-col items-center justify-center py-12 text-gray-400"
            data-testid="leaderboard-search-empty"
          >
            <SearchIcon className="w-10 h-10 mb-3 text-gray-600" />
            <span className="text-sm">No contributors match “{searchQuery}”</span>
            <span className="text-xs mt-1">Search applies to this page — try clearing it or another page.</span>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => setSearchInput('')}
              data-testid="leaderboard-search-empty-clear"
            >
              Clear search
            </Button>
          </div>
        )}

        {/* Leaderboard Entries */}
        {entries.length > 0 && !noSearchMatches && (
          <div className="flex-1 overflow-auto min-h-0 space-y-2">
            {displayEntries.map((entry) => (
              <LeaderboardEntry
                key={entry.workerId}
                entry={entry}
                category={currentCategory}
                showTeam
                showRating
              />
            ))}
          </div>
        )}

        {/* Pagination */}
        {!maxItems && totalPages > 1 && (
          <div className="flex items-center justify-between pt-4 border-t border-comqute-border mt-4">
            <div className="text-xs text-gray-500">
              Page {currentPage} of {totalPages} • {leaderboardData?.totalEntries.toLocaleString()}{' '}
              contributors
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPage(Math.max(1, currentPage - 1))}
                disabled={currentPage === 1 || isLoading}
                data-testid="leaderboard-prev-btn"
              >
                <ChevronLeftIcon className="w-4 h-4" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                disabled={currentPage === totalPages || isLoading}
                data-testid="leaderboard-next-btn"
              >
                <ChevronRightIcon className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Icons
// ============================================================================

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

function ChevronLeftIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
}

function ChevronRightIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function ClearIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}
