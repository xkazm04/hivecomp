import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { ToastContainer } from '@/components/ui/Toast';
import { useToast } from '@/hooks/useToast';
import {
  usePoolStore,
  isSelectedPoolAdmin,
  isSelectedPoolOwner,
  getSelectedPoolRole,
  isMemberOf,
} from '@/stores';
import {
  formatComputeTime,
  formatCredits,
  getPoolRoleLabel,
  getPoolStatusLabel,
  calculatePoolSuccessRate,
} from '@/types/pool';
import type { PoolMember, PoolActivity, PoolRole, StatsPeriod } from '@/types/pool';
import type { ToastItem } from '@/components/ui/Toast';

export interface PoolDetailProps {
  poolId: string;
  onBack: () => void;
  className?: string;
}

type DetailTab = 'overview' | 'members' | 'activity' | 'earnings' | 'settings';

/** Signature of the `addToast` callback returned by `useToast`. */
type AddToast = (toast: Omit<ToastItem, 'id'>) => string;

/** Extract a human-readable message from a thrown error, with a fallback. */
function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}

/**
 * Pool detail view with management dashboard
 */
export function PoolDetail({ poolId, onBack, className }: PoolDetailProps) {
  const {
    selectedPool,
    selectedPoolMembers,
    selectedPoolStats,
    selectedPoolActivity,
    selectedPoolEarnings,
    isLoadingPool,
    poolError,
    pendingJoinRequests,
    selectPool,
    clearSelectedPool,
    fetchPoolStats,
    fetchPoolEarnings,
    fetchJoinRequests,
    joinPool,
    leavePool,
  } = usePoolStore();

  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>('week');
  const [isJoining, setIsJoining] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  // Set once a join request has been submitted but is awaiting admin approval,
  // so the button reflects the pending state instead of silently reverting.
  const [joinPending, setJoinPending] = useState(false);

  const { toasts, addToast, removeToast } = useToast();

  const isAdmin = usePoolStore(isSelectedPoolAdmin);
  const isOwner = usePoolStore(isSelectedPoolOwner);
  const userRole = usePoolStore(getSelectedPoolRole);
  const isMember = usePoolStore((s) => isMemberOf(s, poolId));

  // Load pool data
  useEffect(() => {
    selectPool(poolId);
    return () => clearSelectedPool();
  }, [poolId, selectPool, clearSelectedPool]);

  // Fetch additional data for admins
  useEffect(() => {
    if (isAdmin && selectedPool) {
      fetchJoinRequests(selectedPool.id);
    }
  }, [isAdmin, selectedPool, fetchJoinRequests]);

  // Fetch earnings when tab changes
  useEffect(() => {
    if (activeTab === 'earnings' && selectedPool) {
      fetchPoolEarnings(selectedPool.id);
    }
  }, [activeTab, selectedPool, fetchPoolEarnings]);

  // Update stats when period changes
  useEffect(() => {
    if (selectedPool) {
      fetchPoolStats(selectedPool.id, statsPeriod);
    }
  }, [statsPeriod, selectedPool, fetchPoolStats]);

  const handleJoin = async () => {
    setIsJoining(true);
    try {
      const request = await joinPool(poolId);
      if (request.status === 'pending') {
        // Approval-gated pool: no membership was created. Surface the pending
        // state so the user knows their request is awaiting admin review.
        setJoinPending(true);
        addToast({
          variant: 'info',
          message: 'Request submitted — pending approval.',
        });
      } else {
        // Auto-accepted: membership exists, refresh pool data to reflect it.
        addToast({ variant: 'success', message: 'Joined pool.' });
        selectPool(poolId);
      }
    } catch (err) {
      addToast({ variant: 'error', message: getErrorMessage(err, 'Failed to join pool') });
    } finally {
      setIsJoining(false);
    }
  };

  const handleLeave = async () => {
    if (!window.confirm('Are you sure you want to leave this pool?')) return;
    setIsLeaving(true);
    try {
      await leavePool(poolId);
      addToast({ variant: 'success', message: 'Left pool.' });
      onBack();
    } catch (err) {
      addToast({ variant: 'error', message: getErrorMessage(err, 'Failed to leave pool') });
    } finally {
      setIsLeaving(false);
    }
  };

  if (isLoadingPool) {
    return (
      <div className={cn('flex items-center justify-center py-20', className)}>
        <Spinner size="lg" />
      </div>
    );
  }

  if (poolError || !selectedPool) {
    return (
      <Card variant="default" className={cn('p-6 text-center', className)}>
        <div className="text-red-400 mb-2">Failed to load pool</div>
        <p className="text-sm text-gray-400 mb-4">{poolError || 'Pool not found'}</p>
        <Button variant="secondary" onClick={onBack}>
          Go Back
        </Button>
      </Card>
    );
  }

  const tabs: { id: DetailTab; label: string; adminOnly?: boolean }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'members', label: `Members (${selectedPool.member_count})` },
    { id: 'activity', label: 'Activity' },
    { id: 'earnings', label: 'Earnings' },
    { id: 'settings', label: 'Settings', adminOnly: true },
  ];

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-start gap-4">
          <button
            onClick={onBack}
            className="p-2 text-gray-400 hover:text-white transition-colors mt-1"
            data-testid="back-btn"
          >
            <BackIcon className="w-5 h-5" />
          </button>
          <div className="w-16 h-16 rounded-xl bg-gradient-to-br from-cyan-500/20 to-purple-500/20 flex items-center justify-center border border-hive-border">
            <PoolIcon className="w-8 h-8 text-cyan-400" />
          </div>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <h1 className="text-2xl font-bold text-white" data-testid="pool-name">
                {selectedPool.name}
              </h1>
              {selectedPool.is_verified && <VerifiedIcon className="w-5 h-5 text-blue-400" />}
              {userRole && (
                <span
                  className={cn(
                    'px-2 py-0.5 text-xs font-medium rounded',
                    userRole === 'owner'
                      ? 'bg-amber-500/20 text-amber-400'
                      : userRole === 'admin'
                        ? 'bg-purple-500/20 text-purple-400'
                        : 'bg-gray-500/20 text-gray-400'
                  )}
                >
                  {getPoolRoleLabel(userRole)}
                </span>
              )}
            </div>
            <p className="text-gray-400 max-w-xl">{selectedPool.description}</p>
            <div className="flex items-center gap-3 mt-2">
              <span className="text-sm text-gray-500">
                {selectedPool.member_count} members • {selectedPool.online_member_count} online
              </span>
              <span
                className={cn(
                  'px-2 py-0.5 text-xs rounded',
                  selectedPool.status === 'active'
                    ? 'bg-green-500/20 text-green-400'
                    : 'bg-gray-500/20 text-gray-400'
                )}
              >
                {getPoolStatusLabel(selectedPool.status)}
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          {!isMember ? (
            joinPending ? (
              <span
                className="px-3 py-2 text-sm font-medium rounded-lg bg-amber-500/20 text-amber-400"
                data-testid="join-pending-badge"
              >
                Request pending approval
              </span>
            ) : (
              <Button onClick={handleJoin} isLoading={isJoining} data-testid="join-pool-btn">
                {selectedPool.config.require_approval ? 'Request to Join' : 'Join Pool'}
              </Button>
            )
          ) : (
            <>
              {!isOwner && (
                <Button
                  variant="danger"
                  onClick={handleLeave}
                  isLoading={isLeaving}
                  data-testid="leave-pool-btn"
                >
                  Leave Pool
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Tags */}
      {selectedPool.tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selectedPool.tags.map((tag) => (
            <span
              key={tag}
              className="px-2.5 py-1 text-sm bg-hive-surface border border-hive-border rounded-full text-gray-300"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Admin Alert: Pending Join Requests */}
      {isAdmin && pendingJoinRequests.length > 0 && (
        <Card
          variant="default"
          className="p-3 bg-amber-500/10 border-amber-500/30"
          data-testid="pending-requests-alert"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertIcon className="w-5 h-5 text-amber-400" />
              <span className="text-amber-400 font-medium">
                {pendingJoinRequests.length} pending join request
                {pendingJoinRequests.length !== 1 ? 's' : ''}
              </span>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setActiveTab('members')}>
              Review
            </Button>
          </div>
        </Card>
      )}

      {/* Stats Summary */}
      <div className="grid grid-cols-4 gap-4">
        <StatCard
          label="Total Jobs"
          value={selectedPool.total_jobs.toLocaleString()}
          testId="stat-total-jobs"
        />
        <StatCard
          label="Total Credits"
          value={formatCredits(selectedPool.total_credits)}
          testId="stat-total-credits"
        />
        <StatCard
          label="Reputation"
          value={selectedPool.reputation_score.toFixed(1)}
          icon={<StarIcon className="w-4 h-4 text-yellow-400" />}
          testId="stat-reputation"
        />
        <StatCard
          label="Pool Fee"
          value={`${selectedPool.config.pool_fee_percent}%`}
          testId="stat-fee"
        />
      </div>

      {/* Tabs */}
      <div className="border-b border-hive-border">
        <div className="flex gap-1">
          {tabs
            .filter((tab) => !tab.adminOnly || isAdmin)
            .map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px',
                  activeTab === tab.id
                    ? 'text-cyan-400 border-cyan-400'
                    : 'text-gray-400 border-transparent hover:text-white'
                )}
                data-testid={`tab-${tab.id}`}
              >
                {tab.label}
              </button>
            ))}
        </div>
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === 'overview' && (
          <OverviewTab stats={selectedPoolStats} period={statsPeriod} setPeriod={setStatsPeriod} />
        )}
        {activeTab === 'members' && (
          <MembersTab
            members={selectedPoolMembers}
            isLoading={isLoadingPool}
            isAdmin={isAdmin}
            pendingRequests={isAdmin ? pendingJoinRequests : []}
            poolId={poolId}
            onToast={addToast}
          />
        )}
        {activeTab === 'activity' && <ActivityTab activity={selectedPoolActivity} />}
        {activeTab === 'earnings' && (
          <EarningsTab earnings={selectedPoolEarnings} isMember={isMember} />
        )}
        {activeTab === 'settings' && isAdmin && (
          <SettingsTab pool={selectedPool} isOwner={isOwner} onToast={addToast} />
        )}
      </div>

      <ToastContainer toasts={toasts} onDismiss={removeToast} position="bottom-right" />
    </div>
  );
}

// =============================================================================
// Tab Components
// =============================================================================

interface OverviewTabProps {
  stats: import('@/types/pool').PoolStats | null;
  period: StatsPeriod;
  setPeriod: (p: StatsPeriod) => void;
}

function OverviewTab({ stats, period, setPeriod }: OverviewTabProps) {
  const periods: { value: StatsPeriod; label: string }[] = [
    { value: 'today', label: 'Today' },
    { value: 'week', label: 'This Week' },
    { value: 'month', label: 'This Month' },
    { value: 'alltime', label: 'All Time' },
  ];

  return (
    <div className="space-y-4">
      {/* Period Selector */}
      <div className="flex gap-2">
        {periods.map((p) => (
          <button
            key={p.value}
            onClick={() => setPeriod(p.value)}
            className={cn(
              'px-3 py-1.5 text-sm rounded-lg transition-colors',
              period === p.value
                ? 'bg-cyan-500/20 text-cyan-400'
                : 'bg-hive-surface text-gray-400 hover:text-white'
            )}
            data-testid={`period-${p.value}`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {stats ? (
        <>
          {/* Performance Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card variant="default" className="p-4">
              <div className="text-2xl font-bold text-white">
                {stats.total_jobs.toLocaleString()}
              </div>
              <div className="text-sm text-gray-400">Jobs Completed</div>
            </Card>
            <Card variant="default" className="p-4">
              <div className="text-2xl font-bold text-green-400">
                {formatCredits(stats.total_credits)}
              </div>
              <div className="text-sm text-gray-400">Credits Earned</div>
            </Card>
            <Card variant="default" className="p-4">
              <div className="text-2xl font-bold text-white">
                {calculatePoolSuccessRate(stats.successful_jobs, stats.failed_jobs)}%
              </div>
              <div className="text-sm text-gray-400">Success Rate</div>
            </Card>
            <Card variant="default" className="p-4">
              <div className="text-2xl font-bold text-white">
                {(stats.avg_job_time_ms / 1000).toFixed(1)}s
              </div>
              <div className="text-sm text-gray-400">Avg Job Time</div>
            </Card>
          </div>

          {/* Jobs by Model */}
          {stats.jobs_by_model.length > 0 && (
            <Card variant="default" className="p-4">
              <h3 className="text-white font-semibold mb-4">Jobs by Model</h3>
              <div className="space-y-3">
                {stats.jobs_by_model.map((model) => {
                  const percent = (model.job_count / stats.total_jobs) * 100;
                  return (
                    <div key={model.model_id}>
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span className="text-gray-300">{model.model_name}</span>
                        <span className="text-gray-400">
                          {model.job_count.toLocaleString()} jobs • {formatCredits(model.credits)}{' '}
                          credits
                        </span>
                      </div>
                      <div className="h-2 bg-hive-darker rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-cyan-500 to-cyan-400"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </>
      ) : (
        <div className="flex items-center justify-center py-12">
          <Spinner />
        </div>
      )}
    </div>
  );
}

interface MembersTabProps {
  members: PoolMember[];
  isLoading: boolean;
  isAdmin: boolean;
  pendingRequests: import('@/types/pool').PoolJoinRequest[];
  poolId: string;
  onToast: AddToast;
}

function MembersTab({
  members,
  isLoading,
  isAdmin,
  pendingRequests,
  poolId,
  onToast,
}: MembersTabProps) {
  const { approveJoinRequest, rejectJoinRequest, removeMember, updateMemberRole } = usePoolStore();
  // Tracks the request/worker id whose mutation is in flight, so we can disable
  // that row's controls and prevent double-firing.
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleApprove = async (requestId: string) => {
    setBusyId(requestId);
    try {
      await approveJoinRequest(requestId);
      onToast({ variant: 'success', message: 'Request approved.' });
    } catch (err) {
      onToast({ variant: 'error', message: getErrorMessage(err, 'Failed to approve request') });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (requestId: string) => {
    setBusyId(requestId);
    try {
      await rejectJoinRequest(requestId);
      onToast({ variant: 'success', message: 'Request rejected.' });
    } catch (err) {
      onToast({ variant: 'error', message: getErrorMessage(err, 'Failed to reject request') });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveMember = async (workerId: string) => {
    if (!window.confirm('Are you sure you want to remove this member?')) return;
    setBusyId(workerId);
    try {
      await removeMember(poolId, workerId);
      onToast({ variant: 'success', message: 'Member removed.' });
    } catch (err) {
      onToast({ variant: 'error', message: getErrorMessage(err, 'Failed to remove member') });
    } finally {
      setBusyId(null);
    }
  };

  const handleChangeRole = async (workerId: string, newRole: PoolRole) => {
    setBusyId(workerId);
    try {
      await updateMemberRole(poolId, workerId, newRole);
      onToast({ variant: 'success', message: 'Role updated.' });
    } catch (err) {
      onToast({ variant: 'error', message: getErrorMessage(err, 'Failed to update role') });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Pending Requests (Admin only) */}
      {isAdmin && pendingRequests.length > 0 && (
        <Card variant="default" className="p-4">
          <h3 className="text-white font-semibold mb-4">
            Pending Join Requests ({pendingRequests.length})
          </h3>
          <div className="space-y-3">
            {pendingRequests.map((request) => (
              <div
                key={request.id}
                className="flex items-center justify-between p-3 bg-hive-darker rounded-lg"
                data-testid={`join-request-${request.id}`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-white font-medium">{request.worker_display_name}</span>
                    <span className="text-xs text-gray-400">
                      Rep: {request.reputation_score.toFixed(0)}
                    </span>
                  </div>
                  {request.gpu_info && (
                    <span className="text-sm text-gray-400">
                      {request.gpu_info.model} ({request.gpu_info.vram_gb}GB)
                    </span>
                  )}
                  {request.message && (
                    <p className="text-sm text-gray-500 mt-1">"{request.message}"</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleReject(request.id)}
                    isLoading={busyId === request.id}
                    disabled={busyId !== null && busyId !== request.id}
                    data-testid={`reject-${request.id}-btn`}
                  >
                    Reject
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleApprove(request.id)}
                    isLoading={busyId === request.id}
                    disabled={busyId !== null && busyId !== request.id}
                    data-testid={`approve-${request.id}-btn`}
                  >
                    Approve
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Members List */}
      <Card variant="default" className="overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-hive-border">
              <th className="text-left p-4 text-sm font-medium text-gray-400">Member</th>
              <th className="text-left p-4 text-sm font-medium text-gray-400">Role</th>
              <th className="text-right p-4 text-sm font-medium text-gray-400">Jobs</th>
              <th className="text-right p-4 text-sm font-medium text-gray-400">Compute</th>
              <th className="text-right p-4 text-sm font-medium text-gray-400">Uptime</th>
              <th className="text-right p-4 text-sm font-medium text-gray-400">Credits</th>
              {isAdmin && (
                <th className="text-right p-4 text-sm font-medium text-gray-400">Actions</th>
              )}
            </tr>
          </thead>
          <tbody>
            {isLoading && members.length === 0 ? (
              <tr data-testid="members-loading">
                <td colSpan={isAdmin ? 7 : 6} className="p-8">
                  <div className="flex items-center justify-center">
                    <Spinner />
                  </div>
                </td>
              </tr>
            ) : members.length === 0 ? (
              <tr data-testid="members-empty">
                <td
                  colSpan={isAdmin ? 7 : 6}
                  className="p-8 text-center text-gray-400"
                >
                  No members yet
                </td>
              </tr>
            ) : (
              members.map((member) => (
              <tr
                key={member.worker_id}
                className="border-b border-hive-border last:border-0"
                data-testid={`member-row-${member.worker_id}`}
              >
                <td className="p-4">
                  <div className="flex items-center gap-3">
                    <div
                      className={cn(
                        'w-2 h-2 rounded-full',
                        member.is_online ? 'bg-green-400' : 'bg-gray-500'
                      )}
                    />
                    <div>
                      <div className="text-white font-medium">{member.display_name}</div>
                      {member.gpu_info && (
                        <div className="text-xs text-gray-500">{member.gpu_info.model}</div>
                      )}
                    </div>
                  </div>
                </td>
                <td className="p-4">
                  <span
                    className={cn(
                      'px-2 py-0.5 text-xs rounded',
                      member.role === 'owner'
                        ? 'bg-amber-500/20 text-amber-400'
                        : member.role === 'admin'
                          ? 'bg-purple-500/20 text-purple-400'
                          : 'bg-gray-500/20 text-gray-400'
                    )}
                  >
                    {getPoolRoleLabel(member.role)}
                  </span>
                </td>
                <td className="p-4 text-right text-white">
                  {member.contribution.total_jobs.toLocaleString()}
                </td>
                <td className="p-4 text-right text-white">
                  {formatComputeTime(member.contribution.total_compute_seconds)}
                </td>
                <td className="p-4 text-right text-white">
                  {member.contribution.uptime_percent.toFixed(0)}%
                </td>
                <td className="p-4 text-right text-green-400">
                  {formatCredits(member.contribution.total_credits_earned)}
                </td>
                {isAdmin && (
                  <td className="p-4 text-right">
                    {member.role !== 'owner' && (
                      <div className="flex items-center justify-end gap-2">
                        <select
                          value={member.role}
                          onChange={(e) =>
                            handleChangeRole(member.worker_id, e.target.value as PoolRole)
                          }
                          disabled={busyId !== null}
                          className="px-2 py-1 text-xs bg-hive-darker border border-hive-border rounded text-white disabled:opacity-50"
                          data-testid={`role-select-${member.worker_id}`}
                        >
                          <option value="member">Member</option>
                          <option value="admin">Admin</option>
                        </select>
                        <button
                          onClick={() => handleRemoveMember(member.worker_id)}
                          disabled={busyId !== null}
                          className="p-1 text-red-400 hover:text-red-300 disabled:opacity-50 disabled:cursor-not-allowed"
                          data-testid={`remove-${member.worker_id}-btn`}
                        >
                          <RemoveIcon className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </td>
                )}
              </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

interface ActivityTabProps {
  activity: PoolActivity[];
}

function ActivityTab({ activity }: ActivityTabProps) {
  return (
    <Card variant="default" className="divide-y divide-hive-border">
      {activity.length === 0 ? (
        <div className="p-8 text-center text-gray-400">No recent activity</div>
      ) : (
        activity.map((item) => (
          <div key={item.id} className="p-4 flex items-start gap-3">
            <ActivityIcon type={item.activity_type} />
            <div className="flex-1">
              <p className="text-white">
                {item.actor_name && <span className="font-medium">{item.actor_name}</span>}{' '}
                {item.description}
              </p>
              <p className="text-xs text-gray-500 mt-1">{formatRelativeTime(item.timestamp)}</p>
            </div>
          </div>
        ))
      )}
    </Card>
  );
}

interface EarningsTabProps {
  earnings: import('@/types/pool').EarningsDistributionRecord[];
  isMember: boolean;
}

function EarningsTab({ earnings, isMember }: EarningsTabProps) {
  if (!isMember) {
    return (
      <Card variant="default" className="p-8 text-center">
        <LockIcon className="w-12 h-12 text-gray-500 mx-auto mb-4" />
        <h3 className="text-white font-medium mb-2">Members Only</h3>
        <p className="text-sm text-gray-400">
          Join this pool to view earnings distribution history
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {earnings.length === 0 ? (
        <Card variant="default" className="p-8 text-center text-gray-400">
          No earnings distributions yet
        </Card>
      ) : (
        earnings.map((record) => (
          <Card key={record.id} variant="default" className="p-4">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-white font-semibold">
                  Distribution: {formatCredits(record.total_credits)} credits
                </h3>
                <p className="text-sm text-gray-400">
                  {new Date(record.distributed_at).toLocaleDateString()} •{' '}
                  {record.member_payouts.length} members
                </p>
              </div>
              <div className="text-right">
                <div className="text-sm text-gray-400">Pool Fee</div>
                <div className="text-amber-400">{formatCredits(record.pool_fee)}</div>
              </div>
            </div>
            <div className="space-y-2">
              {record.member_payouts.slice(0, 5).map((payout) => (
                <div
                  key={payout.worker_id}
                  className="flex items-center justify-between py-2 border-t border-hive-border"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-gray-300">{payout.worker_id}</span>
                    <span className="text-xs text-gray-500">
                      ({payout.contribution_percent.toFixed(1)}%)
                    </span>
                  </div>
                  <span className="text-green-400">+{formatCredits(payout.credits)}</span>
                </div>
              ))}
            </div>
          </Card>
        ))
      )}
    </div>
  );
}

interface SettingsTabProps {
  pool: import('@/types/pool').Pool;
  isOwner: boolean;
  onToast: AddToast;
}

function SettingsTab({ pool, isOwner, onToast }: SettingsTabProps) {
  const { deletePool } = usePoolStore();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    if (
      !window.confirm('Are you sure you want to delete this pool? This action cannot be undone.')
    ) {
      return;
    }
    setIsDeleting(true);
    try {
      await deletePool(pool.id);
      onToast({ variant: 'success', message: 'Pool deleted.' });
    } catch (err) {
      onToast({ variant: 'error', message: getErrorMessage(err, 'Failed to delete pool') });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card variant="default" className="p-4">
        <h3 className="text-white font-semibold mb-4">Pool Configuration</h3>
        <div className="space-y-3 text-sm">
          <div className="flex justify-between">
            <span className="text-gray-400">Pool Fee</span>
            <span className="text-white">{pool.config.pool_fee_percent}%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">Require Approval</span>
            <span className="text-white">{pool.config.require_approval ? 'Yes' : 'No'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">Min Reputation</span>
            <span className="text-white">{pool.config.min_reputation_to_join}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">Max Members</span>
            <span className="text-white">
              {pool.config.max_members === 0 ? 'Unlimited' : pool.config.max_members}
            </span>
          </div>
        </div>
      </Card>

      {isOwner && (
        <Card variant="default" className="p-4 border-red-500/30">
          <h3 className="text-red-400 font-semibold mb-2">Danger Zone</h3>
          <p className="text-sm text-gray-400 mb-4">
            Deleting a pool is permanent and cannot be undone.
          </p>
          <Button
            variant="danger"
            onClick={handleDelete}
            isLoading={isDeleting}
            data-testid="delete-pool-btn"
          >
            Delete Pool
          </Button>
        </Card>
      )}
    </div>
  );
}

// =============================================================================
// Helper Components
// =============================================================================

interface StatCardProps {
  label: string;
  value: string;
  icon?: React.ReactNode;
  testId?: string;
}

function StatCard({ label, value, icon, testId }: StatCardProps) {
  return (
    <Card variant="default" className="p-4" data-testid={testId}>
      <div className="flex items-center gap-2 mb-1">
        {icon}
        <span className="text-2xl font-bold text-white">{value}</span>
      </div>
      <div className="text-sm text-gray-400">{label}</div>
    </Card>
  );
}

function ActivityIcon({ type }: { type: import('@/types/pool').PoolActivityType }) {
  const iconClass = 'w-8 h-8 p-1.5 rounded-full';
  const icons: Record<string, { bg: string; icon: React.ReactNode }> = {
    member_joined: {
      bg: 'bg-green-500/20',
      icon: <UserPlusIcon className="w-full h-full text-green-400" />,
    },
    member_left: {
      bg: 'bg-gray-500/20',
      icon: <UserMinusIcon className="w-full h-full text-gray-400" />,
    },
    job_completed: {
      bg: 'bg-cyan-500/20',
      icon: <CheckIcon className="w-full h-full text-cyan-400" />,
    },
    earnings_distributed: {
      bg: 'bg-green-500/20',
      icon: <DollarIcon className="w-full h-full text-green-400" />,
    },
    milestone_reached: {
      bg: 'bg-amber-500/20',
      icon: <TrophyIcon className="w-full h-full text-amber-400" />,
    },
  };

  const config = icons[type] || {
    bg: 'bg-gray-500/20',
    icon: <ActivityCircleIcon className="w-full h-full text-gray-400" />,
  };

  return <div className={cn(iconClass, config.bg)}>{config.icon}</div>;
}

// =============================================================================
// Icons
// =============================================================================

function BackIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor">
      <path d="M10 4l-4 4 4 4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PoolIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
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
    <svg className={className} viewBox="0 0 16 16" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M8 0a8 8 0 110 16A8 8 0 018 0zm3.78 5.22a.75.75 0 00-1.06 0L7 8.94 5.28 7.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.06 0l4.25-4.25a.75.75 0 000-1.06z"
      />
    </svg>
  );
}

function StarIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="currentColor">
      <path d="M8 1.5l1.8 3.65 4.03.58-2.92 2.84.69 4.02L8 10.5l-3.6 1.89.69-4.02-2.92-2.84 4.03-.58L8 1.5z" />
    </svg>
  );
}

function AlertIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="currentColor">
      <path
        d="M8 1.5L1 14h14L8 1.5zM8 5v4M8 11v1"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function RemoveIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor">
      <path d="M4 4l8 8M12 4l-8 8" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function LockIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor">
      <rect x="5" y="11" width="14" height="10" rx="2" strokeWidth="2" />
      <path d="M8 11V7a4 4 0 118 0v4" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function UserPlusIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor">
      <circle cx="6" cy="5" r="3" strokeWidth="1.5" />
      <path d="M2 14c0-2.5 2-4 4-4s4 1.5 4 4" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M12 6v4M10 8h4" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function UserMinusIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor">
      <circle cx="6" cy="5" r="3" strokeWidth="1.5" />
      <path d="M2 14c0-2.5 2-4 4-4s4 1.5 4 4" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M10 8h4" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor">
      <path d="M3 8l4 4 6-7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DollarIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor">
      <path
        d="M8 2v12M5 5.5C5 4 6.5 3 8 3s3 1 3 2.5S9.5 8 8 8 5 9 5 10.5 6.5 13 8 13s3-1 3-2.5"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TrophyIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor">
      <path d="M4 2h8v4c0 2.2-1.8 4-4 4s-4-1.8-4-4V2z" strokeWidth="1.5" />
      <path
        d="M4 4H2c0 2 1 3 2 3M12 4h2c0 2-1 3-2 3M6 14h4M8 10v4"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ActivityCircleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor">
      <circle cx="8" cy="8" r="6" strokeWidth="1.5" />
      <circle cx="8" cy="8" r="2" fill="currentColor" />
    </svg>
  );
}

// =============================================================================
// Helpers
// =============================================================================

function formatRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diff = now - timestamp;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}
