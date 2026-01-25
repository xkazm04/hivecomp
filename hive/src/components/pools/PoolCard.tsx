import { cn } from '@/lib/cn';
import { Card } from '@/components/ui/Card';
import type { PoolListing } from '@/types/pool';

export interface PoolCardProps {
  pool: PoolListing;
  onClick?: () => void;
  isJoined?: boolean;
  className?: string;
}

/**
 * Pool card for displaying pool listing in browse view
 */
export function PoolCard({ pool, onClick, isJoined, className }: PoolCardProps) {
  const successRate = pool.total_jobs > 0 ? 99 : 0; // Mock for now

  return (
    <Card
      variant="default"
      interactive={!!onClick}
      onClick={onClick}
      className={cn('relative', className)}
      data-testid={`pool-card-${pool.id}`}
    >
      {/* Verified Badge */}
      {pool.is_verified && (
        <div
          className="absolute top-3 right-3 flex items-center gap-1 px-2 py-0.5 bg-blue-500/20 rounded-full"
          data-testid="pool-verified-badge"
        >
          <VerifiedIcon className="w-3 h-3 text-blue-400" />
          <span className="text-xs text-blue-400 font-medium">Verified</span>
        </div>
      )}

      {/* Pool Header */}
      <div className="flex items-start gap-3 mb-3">
        <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-cyan-500/20 to-purple-500/20 flex items-center justify-center border border-hive-border">
          <PoolIcon className="w-6 h-6 text-cyan-400" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-white font-semibold truncate" data-testid="pool-name">
            {pool.name}
          </h3>
          <p className="text-gray-400 text-sm line-clamp-2" data-testid="pool-description">
            {pool.description}
          </p>
        </div>
      </div>

      {/* Tags */}
      {pool.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3" data-testid="pool-tags">
          {pool.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="px-2 py-0.5 text-xs bg-hive-border rounded-full text-gray-300"
            >
              {tag}
            </span>
          ))}
          {pool.tags.length > 3 && (
            <span className="px-2 py-0.5 text-xs text-gray-500">+{pool.tags.length - 3}</span>
          )}
        </div>
      )}

      {/* Stats Row */}
      <div className="grid grid-cols-3 gap-3 py-3 border-t border-hive-border">
        <StatItem
          label="Members"
          value={pool.member_count.toString()}
          subValue={`${pool.online_member_count} online`}
          testId="pool-members"
        />
        <StatItem
          label="Reputation"
          value={`${pool.reputation_score.toFixed(1)}`}
          icon={<StarIcon className="w-3 h-3 text-yellow-400" />}
          testId="pool-reputation"
        />
        <StatItem
          label="Jobs"
          value={formatJobCount(pool.total_jobs)}
          subValue={`${successRate}% success`}
          testId="pool-jobs"
        />
      </div>

      {/* Footer Info */}
      <div className="flex items-center justify-between pt-3 border-t border-hive-border">
        <div className="flex items-center gap-3">
          <span className="text-xs text-gray-400">
            <span className="text-gray-300">{pool.pool_fee_percent}%</span> fee
          </span>
          {pool.require_approval && (
            <span className="flex items-center gap-1 text-xs text-amber-400">
              <LockIcon className="w-3 h-3" />
              Approval required
            </span>
          )}
          {pool.min_reputation_to_join > 0 && (
            <span className="text-xs text-gray-400">
              Min rep: <span className="text-gray-300">{pool.min_reputation_to_join}</span>
            </span>
          )}
        </div>
        {isJoined && (
          <span className="px-2 py-0.5 text-xs bg-green-500/20 text-green-400 rounded-full">
            Joined
          </span>
        )}
      </div>
    </Card>
  );
}

// =============================================================================
// Helper Components
// =============================================================================

interface StatItemProps {
  label: string;
  value: string;
  subValue?: string;
  icon?: React.ReactNode;
  testId?: string;
}

function StatItem({ label, value, subValue, icon, testId }: StatItemProps) {
  return (
    <div className="text-center" data-testid={testId}>
      <div className="flex items-center justify-center gap-1">
        {icon}
        <span className="text-white font-semibold">{value}</span>
      </div>
      <div className="text-xs text-gray-400">{label}</div>
      {subValue && <div className="text-xs text-gray-500">{subValue}</div>}
    </div>
  );
}

// =============================================================================
// Icons
// =============================================================================

function PoolIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2" />
      <path
        d="M4 20c0-4 4-6 8-6s8 2 8 6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="18" cy="10" r="3" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="6" cy="10" r="3" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function VerifiedIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M8 0a8 8 0 110 16A8 8 0 018 0zm3.78 5.22a.75.75 0 00-1.06 0L7 8.94 5.28 7.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.06 0l4.25-4.25a.75.75 0 000-1.06z"
      />
    </svg>
  );
}

function StarIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 1.5l1.8 3.65 4.03.58-2.92 2.84.69 4.02L8 10.5l-3.6 1.89.69-4.02-2.92-2.84 4.03-.58L8 1.5z" />
    </svg>
  );
}

function LockIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <rect x="3" y="7" width="10" height="7" rx="1" strokeWidth="1.5" />
      <path d="M5 7V5a3 3 0 116 0v2" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

// =============================================================================
// Helpers
// =============================================================================

function formatJobCount(count: number): string {
  if (count >= 1000000) {
    return `${(count / 1000000).toFixed(1)}M`;
  }
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1)}K`;
  }
  return count.toString();
}
