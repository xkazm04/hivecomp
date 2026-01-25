import { useEffect } from 'react';
import { cn } from '@/lib/cn';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { usePoolStore } from '@/stores';
import { formatComputeTime, formatCredits, getPoolRoleLabel } from '@/types/pool';
import type { MyPoolMembership, PoolRole } from '@/types/pool';

export interface MyPoolsProps {
  onSelectPool: (poolId: string) => void;
  className?: string;
}

/**
 * Display user's pool memberships
 */
export function MyPools({ onSelectPool, className }: MyPoolsProps) {
  const { myPools, isLoadingMyPools, myPoolsError, fetchMyPools } = usePoolStore();

  useEffect(() => {
    fetchMyPools();
  }, [fetchMyPools]);

  // Calculate totals
  const totalPending = myPools.reduce((sum, m) => sum + m.pending_earnings, 0);
  const totalCredits = myPools.reduce((sum, m) => sum + m.contribution.total_credits_earned, 0);

  if (isLoadingMyPools) {
    return (
      <div className={cn('flex items-center justify-center py-12', className)}>
        <Spinner size="lg" />
      </div>
    );
  }

  if (myPoolsError) {
    return (
      <Card variant="default" className={cn('p-6 text-center', className)}>
        <div className="text-red-400 mb-2">Failed to load your pools</div>
        <p className="text-sm text-gray-400">{myPoolsError}</p>
      </Card>
    );
  }

  if (myPools.length === 0) {
    return (
      <Card variant="default" className={cn('p-8 text-center', className)}>
        <NoPoolsIcon className="w-16 h-16 text-gray-500 mx-auto mb-4" />
        <h3 className="text-white font-medium mb-2">Not in any pools yet</h3>
        <p className="text-sm text-gray-400">
          Browse pools to find one that fits your setup, or create your own!
        </p>
      </Card>
    );
  }

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {/* Summary Card */}
      <Card variant="elevated" className="p-4">
        <div className="grid grid-cols-3 gap-4">
          <div className="text-center">
            <div className="text-2xl font-bold text-white">{myPools.length}</div>
            <div className="text-sm text-gray-400">Pools Joined</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-cyan-400">{formatCredits(totalPending)}</div>
            <div className="text-sm text-gray-400">Pending Credits</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-green-400">{formatCredits(totalCredits)}</div>
            <div className="text-sm text-gray-400">Total Earned</div>
          </div>
        </div>
      </Card>

      {/* Pool Membership Cards */}
      <div className="flex flex-col gap-3">
        {myPools.map((membership) => (
          <MembershipCard
            key={membership.pool.id}
            membership={membership}
            onClick={() => onSelectPool(membership.pool.id)}
          />
        ))}
      </div>
    </div>
  );
}

// =============================================================================
// Membership Card Component
// =============================================================================

interface MembershipCardProps {
  membership: MyPoolMembership;
  onClick: () => void;
}

function MembershipCard({ membership, onClick }: MembershipCardProps) {
  const { pool, role, contribution, pending_earnings } = membership;
  const successRate =
    contribution.total_jobs > 0
      ? Math.round((contribution.successful_jobs / contribution.total_jobs) * 100)
      : 0;

  return (
    <Card variant="default" interactive onClick={onClick} data-testid={`my-pool-card-${pool.id}`}>
      <div className="flex items-start gap-4">
        {/* Pool Icon */}
        <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-cyan-500/20 to-purple-500/20 flex items-center justify-center border border-hive-border shrink-0">
          <PoolIcon className="w-6 h-6 text-cyan-400" />
        </div>

        {/* Pool Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-white font-semibold truncate">{pool.name}</h3>
            <RoleBadge role={role} />
            {pool.is_verified && <VerifiedIcon className="w-4 h-4 text-blue-400 shrink-0" />}
          </div>

          {/* Quick Stats */}
          <div className="flex items-center gap-4 text-sm">
            <span className="text-gray-400">
              <span className="text-white font-medium">{contribution.jobs_today}</span> jobs today
            </span>
            <span className="text-gray-400">
              <span className="text-white font-medium">
                {formatComputeTime(contribution.compute_today_seconds)}
              </span>{' '}
              compute
            </span>
            <span className="text-gray-400">
              <span className="text-green-400 font-medium">{formatCredits(pending_earnings)}</span>{' '}
              pending
            </span>
          </div>
        </div>

        {/* Right Side Stats */}
        <div className="text-right shrink-0">
          <div className="text-white font-semibold">{contribution.uptime_percent.toFixed(0)}%</div>
          <div className="text-xs text-gray-400">Uptime</div>
        </div>
      </div>

      {/* Progress Bar for Contribution */}
      <div className="mt-3 pt-3 border-t border-hive-border">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-gray-400">Your contribution</span>
          <span className="text-gray-400">
            {contribution.total_jobs.toLocaleString()} jobs •{' '}
            {formatComputeTime(contribution.total_compute_seconds)} • {successRate}% success
          </span>
        </div>
        <div className="h-1.5 bg-hive-darker rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-cyan-500 to-cyan-400 rounded-full transition-all duration-300"
            style={{ width: `${Math.min(contribution.uptime_percent, 100)}%` }}
          />
        </div>
      </div>
    </Card>
  );
}

// =============================================================================
// Role Badge Component
// =============================================================================

interface RoleBadgeProps {
  role: PoolRole;
}

function RoleBadge({ role }: RoleBadgeProps) {
  const styles = {
    owner: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    admin: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
    member: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
  };

  return (
    <span
      className={cn('px-1.5 py-0.5 text-xs font-medium rounded border', styles[role])}
      data-testid={`role-badge-${role}`}
    >
      {getPoolRoleLabel(role)}
    </span>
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

function NoPoolsIcon({ className }: { className?: string }) {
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
      <path d="M24 32l16 16M40 32L24 48" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
    </svg>
  );
}
