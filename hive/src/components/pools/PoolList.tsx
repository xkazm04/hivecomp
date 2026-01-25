import { useEffect, useMemo } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { PoolCard } from './PoolCard';
import { usePoolStore } from '@/stores';

export interface PoolListProps {
  onSelectPool: (poolId: string) => void;
  onCreatePool: () => void;
  className?: string;
}

const POOL_TAGS = [
  'sdxl',
  'flux',
  'fast',
  'reliable',
  'premium',
  'budget',
  'enterprise',
  'beginner-friendly',
];

const SORT_OPTIONS = [
  { value: 'reputation', label: 'Top Rated' },
  { value: 'members', label: 'Most Members' },
  { value: 'jobs', label: 'Most Jobs' },
] as const;

/**
 * Pool browsing/discovery list component
 */
export function PoolList({ onSelectPool, onCreatePool, className }: PoolListProps) {
  const {
    poolListings,
    isLoadingListings,
    listingsError,
    searchQuery,
    selectedTags,
    sortBy,
    myPools,
    fetchPoolListings,
    setSearchQuery,
    setSelectedTags,
    setSortBy,
    fetchMyPools,
  } = usePoolStore();

  // Load pools on mount
  useEffect(() => {
    fetchPoolListings();
    fetchMyPools();
  }, [fetchPoolListings, fetchMyPools]);

  // Create a set of joined pool IDs for quick lookup
  const joinedPoolIds = useMemo(() => new Set(myPools.map((m) => m.pool.id)), [myPools]);

  const handleTagToggle = (tag: string) => {
    if (selectedTags.includes(tag)) {
      setSelectedTags(selectedTags.filter((t) => t !== tag));
    } else {
      setSelectedTags([...selectedTags, tag]);
    }
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setSelectedTags([]);
  };

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-white">Browse Pools</h2>
          <p className="text-sm text-gray-400">Join a pool to collaborate and share earnings</p>
        </div>
        <Button onClick={onCreatePool} data-testid="create-pool-btn">
          <PlusIcon className="w-4 h-4 mr-2" />
          Create Pool
        </Button>
      </div>

      {/* Search and Filters */}
      <Card variant="default" className="p-4">
        <div className="flex flex-col gap-4">
          {/* Search Input */}
          <div className="relative">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search pools by name or description..."
              className={cn(
                'w-full pl-10 pr-4 py-2 bg-hive-darker border border-hive-border rounded-lg',
                'text-white placeholder:text-gray-500',
                'focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500/50',
                'transition-colors'
              )}
              data-testid="pool-search-input"
            />
          </div>

          {/* Sort and Tags Row */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Sort Dropdown */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'members' | 'reputation' | 'jobs')}
              className={cn(
                'px-3 py-1.5 bg-hive-darker border border-hive-border rounded-lg',
                'text-white text-sm',
                'focus:outline-none focus:ring-2 focus:ring-cyan-500/50',
                'cursor-pointer'
              )}
              data-testid="pool-sort-select"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <div className="h-4 w-px bg-hive-border" />

            {/* Tag Filters */}
            <div className="flex flex-wrap gap-2">
              {POOL_TAGS.map((tag) => (
                <button
                  key={tag}
                  onClick={() => handleTagToggle(tag)}
                  className={cn(
                    'px-2.5 py-1 text-xs rounded-full transition-colors',
                    selectedTags.includes(tag)
                      ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/50'
                      : 'bg-hive-surface text-gray-400 border border-hive-border hover:border-gray-500'
                  )}
                  data-testid={`pool-tag-${tag}`}
                >
                  {tag}
                </button>
              ))}
            </div>

            {/* Clear Filters */}
            {(searchQuery || selectedTags.length > 0) && (
              <button
                onClick={handleClearFilters}
                className="text-xs text-gray-400 hover:text-white transition-colors"
                data-testid="clear-filters-btn"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Loading State */}
      {isLoadingListings && (
        <div className="flex items-center justify-center py-12">
          <Spinner size="lg" />
        </div>
      )}

      {/* Error State */}
      {listingsError && (
        <Card variant="default" className="p-6 text-center">
          <div className="text-red-400 mb-2">Failed to load pools</div>
          <p className="text-sm text-gray-400 mb-4">{listingsError}</p>
          <Button variant="secondary" onClick={() => fetchPoolListings()}>
            Retry
          </Button>
        </Card>
      )}

      {/* Empty State */}
      {!isLoadingListings && !listingsError && poolListings.length === 0 && (
        <Card variant="default" className="p-8 text-center">
          <EmptyPoolsIcon className="w-16 h-16 text-gray-500 mx-auto mb-4" />
          <h3 className="text-white font-medium mb-2">No pools found</h3>
          <p className="text-sm text-gray-400 mb-4">
            {searchQuery || selectedTags.length > 0
              ? 'Try adjusting your search or filters'
              : 'Be the first to create a pool!'}
          </p>
          {searchQuery || selectedTags.length > 0 ? (
            <Button variant="secondary" onClick={handleClearFilters}>
              Clear Filters
            </Button>
          ) : (
            <Button onClick={onCreatePool}>Create Pool</Button>
          )}
        </Card>
      )}

      {/* Pool Grid */}
      {!isLoadingListings && poolListings.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="pool-grid">
          {poolListings.map((pool) => (
            <PoolCard
              key={pool.id}
              pool={pool}
              onClick={() => onSelectPool(pool.id)}
              isJoined={joinedPoolIds.has(pool.id)}
            />
          ))}
        </div>
      )}

      {/* Results Count */}
      {!isLoadingListings && poolListings.length > 0 && (
        <p className="text-sm text-gray-400 text-center">
          Showing {poolListings.length} pool{poolListings.length !== 1 ? 's' : ''}
        </p>
      )}
    </div>
  );
}

// =============================================================================
// Icons
// =============================================================================

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <circle cx="7" cy="7" r="5" strokeWidth="1.5" />
      <path d="M11 11l3 3" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path d="M8 3v10M3 8h10" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function EmptyPoolsIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <circle cx="32" cy="24" r="12" strokeWidth="2" />
      <path d="M12 56c0-12 10-18 20-18s20 6 20 18" strokeWidth="2" strokeLinecap="round" />
      <circle cx="48" cy="28" r="8" strokeWidth="1.5" strokeDasharray="3 3" />
      <circle cx="16" cy="28" r="8" strokeWidth="1.5" strokeDasharray="3 3" />
    </svg>
  );
}
