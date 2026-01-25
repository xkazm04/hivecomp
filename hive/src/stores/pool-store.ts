import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@/lib/tauri';
import type {
  Pool,
  PoolListing,
  PoolMember,
  MyPoolMembership,
  PoolActivity,
  PoolStats,
  PoolInvitation,
  PoolJoinRequest,
  EarningsDistributionRecord,
  CreatePoolRequest,
  UpdatePoolRequest,
  PoolRole,
  StatsPeriod,
  MemberContribution,
} from '@/types/pool';
import { isDefined } from '@/lib/type-guards';

// =============================================================================
// Pool Store Interface
// =============================================================================

interface PoolState {
  // Browse/Discovery state
  poolListings: PoolListing[];
  isLoadingListings: boolean;
  listingsError: string | null;
  searchQuery: string;
  selectedTags: string[];
  sortBy: 'members' | 'reputation' | 'jobs';

  // My Pools state
  myPools: MyPoolMembership[];
  isLoadingMyPools: boolean;
  myPoolsError: string | null;

  // Selected Pool state (for detail view)
  selectedPool: Pool | null;
  selectedPoolMembers: PoolMember[];
  selectedPoolStats: PoolStats | null;
  selectedPoolActivity: PoolActivity[];
  selectedPoolEarnings: EarningsDistributionRecord[];
  isLoadingPool: boolean;
  poolError: string | null;

  // Join Requests (admin view)
  pendingJoinRequests: PoolJoinRequest[];
  isLoadingJoinRequests: boolean;

  // Invitations
  myInvitations: PoolInvitation[];
  isLoadingInvitations: boolean;

  // Actions - Browse
  fetchPoolListings: (search?: string, tags?: string[], sortBy?: string) => Promise<void>;
  setSearchQuery: (query: string) => void;
  setSelectedTags: (tags: string[]) => void;
  setSortBy: (sort: 'members' | 'reputation' | 'jobs') => void;

  // Actions - My Pools
  fetchMyPools: () => Promise<void>;

  // Actions - Pool Detail
  selectPool: (poolId: string) => Promise<void>;
  clearSelectedPool: () => void;
  fetchPoolMembers: (poolId: string) => Promise<void>;
  fetchPoolStats: (poolId: string, period?: StatsPeriod) => Promise<void>;
  fetchPoolActivity: (poolId: string, limit?: number) => Promise<void>;
  fetchPoolEarnings: (poolId: string, limit?: number) => Promise<void>;

  // Actions - Pool CRUD
  createPool: (request: CreatePoolRequest) => Promise<Pool>;
  updatePool: (request: UpdatePoolRequest) => Promise<Pool>;
  deletePool: (poolId: string) => Promise<boolean>;

  // Actions - Membership
  joinPool: (poolId: string, message?: string) => Promise<PoolJoinRequest>;
  leavePool: (poolId: string) => Promise<boolean>;
  removeMember: (poolId: string, workerId: string, reason?: string) => Promise<boolean>;
  updateMemberRole: (poolId: string, workerId: string, newRole: PoolRole) => Promise<PoolMember>;

  // Actions - Invitations
  fetchMyInvitations: () => Promise<void>;
  sendInvitation: (
    poolId: string,
    invitee: string,
    role?: PoolRole,
    message?: string
  ) => Promise<PoolInvitation>;
  acceptInvitation: (invitationId: string) => Promise<PoolMember>;
  declineInvitation: (invitationId: string) => Promise<boolean>;

  // Actions - Join Requests (Admin)
  fetchJoinRequests: (poolId: string) => Promise<void>;
  approveJoinRequest: (requestId: string, role?: PoolRole) => Promise<PoolMember>;
  rejectJoinRequest: (requestId: string, reason?: string) => Promise<boolean>;

  // Actions - Member earnings
  getMemberEarnings: (poolId: string, workerId?: string) => Promise<MemberContribution>;
}

// =============================================================================
// Pool Store Implementation
// =============================================================================

export const usePoolStore = create<PoolState>()(
  persist(
    (set, get) => ({
      // Initial state - Browse
      poolListings: [],
      isLoadingListings: false,
      listingsError: null,
      searchQuery: '',
      selectedTags: [],
      sortBy: 'reputation',

      // Initial state - My Pools
      myPools: [],
      isLoadingMyPools: false,
      myPoolsError: null,

      // Initial state - Selected Pool
      selectedPool: null,
      selectedPoolMembers: [],
      selectedPoolStats: null,
      selectedPoolActivity: [],
      selectedPoolEarnings: [],
      isLoadingPool: false,
      poolError: null,

      // Initial state - Join Requests
      pendingJoinRequests: [],
      isLoadingJoinRequests: false,

      // Initial state - Invitations
      myInvitations: [],
      isLoadingInvitations: false,

      // =======================================================================
      // Browse Actions
      // =======================================================================

      fetchPoolListings: async (search, tags, sortBy) => {
        set({ isLoadingListings: true, listingsError: null });
        try {
          const listings = await invoke<PoolListing[]>('get_pool_listings', {
            search: search ?? get().searchQuery,
            tags: tags ?? get().selectedTags,
            sortBy: sortBy ?? get().sortBy,
            limit: 50,
            offset: 0,
          });
          set({ poolListings: listings, isLoadingListings: false });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          set({ listingsError: message, isLoadingListings: false });
        }
      },

      setSearchQuery: (query) => {
        set({ searchQuery: query });
        // Debounce would be nice but keeping simple for now
        get().fetchPoolListings(query);
      },

      setSelectedTags: (tags) => {
        set({ selectedTags: tags });
        get().fetchPoolListings(undefined, tags);
      },

      setSortBy: (sort) => {
        set({ sortBy: sort });
        get().fetchPoolListings(undefined, undefined, sort);
      },

      // =======================================================================
      // My Pools Actions
      // =======================================================================

      fetchMyPools: async () => {
        set({ isLoadingMyPools: true, myPoolsError: null });
        try {
          const myPools = await invoke<MyPoolMembership[]>('get_my_pools');
          set({ myPools, isLoadingMyPools: false });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          set({ myPoolsError: message, isLoadingMyPools: false });
        }
      },

      // =======================================================================
      // Pool Detail Actions
      // =======================================================================

      selectPool: async (poolId) => {
        set({ isLoadingPool: true, poolError: null });
        try {
          const pool = await invoke<Pool>('get_pool', { poolId });
          set({ selectedPool: pool, isLoadingPool: false });

          // Fetch additional data in parallel
          const state = get();
          await Promise.all([
            state.fetchPoolMembers(poolId),
            state.fetchPoolStats(poolId),
            state.fetchPoolActivity(poolId),
          ]);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          set({ poolError: message, isLoadingPool: false });
        }
      },

      clearSelectedPool: () => {
        set({
          selectedPool: null,
          selectedPoolMembers: [],
          selectedPoolStats: null,
          selectedPoolActivity: [],
          selectedPoolEarnings: [],
          poolError: null,
        });
      },

      fetchPoolMembers: async (poolId) => {
        try {
          const members = await invoke<PoolMember[]>('get_pool_members', { poolId });
          set({ selectedPoolMembers: members });
        } catch (error) {
          console.error('Failed to fetch pool members:', error);
        }
      },

      fetchPoolStats: async (poolId, period) => {
        try {
          const stats = await invoke<PoolStats>('get_pool_stats', {
            poolId,
            period: period ?? 'week',
          });
          set({ selectedPoolStats: stats });
        } catch (error) {
          console.error('Failed to fetch pool stats:', error);
        }
      },

      fetchPoolActivity: async (poolId, limit) => {
        try {
          const activity = await invoke<PoolActivity[]>('get_pool_activity', {
            poolId,
            limit: limit ?? 20,
          });
          set({ selectedPoolActivity: activity });
        } catch (error) {
          console.error('Failed to fetch pool activity:', error);
        }
      },

      fetchPoolEarnings: async (poolId, limit) => {
        try {
          const earnings = await invoke<EarningsDistributionRecord[]>('get_pool_earnings_history', {
            poolId,
            limit: limit ?? 10,
          });
          set({ selectedPoolEarnings: earnings });
        } catch (error) {
          console.error('Failed to fetch pool earnings:', error);
        }
      },

      // =======================================================================
      // Pool CRUD Actions
      // =======================================================================

      createPool: async (request) => {
        const pool = await invoke<Pool>('create_pool', { request });
        // Refresh my pools list
        get().fetchMyPools();
        return pool;
      },

      updatePool: async (request) => {
        const pool = await invoke<Pool>('update_pool', { request });
        // Update selected pool if it matches
        if (get().selectedPool?.id === pool.id) {
          set({ selectedPool: pool });
        }
        // Refresh my pools list
        get().fetchMyPools();
        return pool;
      },

      deletePool: async (poolId) => {
        const result = await invoke<boolean>('delete_pool', { poolId });
        if (result) {
          // Clear selected pool if it was deleted
          if (get().selectedPool?.id === poolId) {
            get().clearSelectedPool();
          }
          // Refresh my pools list
          get().fetchMyPools();
        }
        return result;
      },

      // =======================================================================
      // Membership Actions
      // =======================================================================

      joinPool: async (poolId, message) => {
        const request = await invoke<PoolJoinRequest>('join_pool', {
          poolId,
          message,
        });
        return request;
      },

      leavePool: async (poolId) => {
        const result = await invoke<boolean>('leave_pool', { poolId });
        if (result) {
          // Refresh my pools list
          get().fetchMyPools();
          // Clear selected pool if we left it
          if (get().selectedPool?.id === poolId) {
            get().clearSelectedPool();
          }
        }
        return result;
      },

      removeMember: async (poolId, workerId, reason) => {
        const result = await invoke<boolean>('remove_pool_member', {
          poolId,
          workerId,
          reason,
        });
        if (result) {
          // Refresh members list
          get().fetchPoolMembers(poolId);
        }
        return result;
      },

      updateMemberRole: async (poolId, workerId, newRole) => {
        const member = await invoke<PoolMember>('update_member_role', {
          poolId,
          workerId,
          newRole,
        });
        // Refresh members list
        get().fetchPoolMembers(poolId);
        return member;
      },

      // =======================================================================
      // Invitation Actions
      // =======================================================================

      fetchMyInvitations: async () => {
        set({ isLoadingInvitations: true });
        try {
          const invitations = await invoke<PoolInvitation[]>('get_my_pool_invitations');
          set({ myInvitations: invitations, isLoadingInvitations: false });
        } catch (error) {
          console.error('Failed to fetch invitations:', error);
          set({ isLoadingInvitations: false });
        }
      },

      sendInvitation: async (poolId, invitee, role, message) => {
        const invitation = await invoke<PoolInvitation>('send_pool_invitation', {
          poolId,
          invitee,
          role,
          message,
        });
        return invitation;
      },

      acceptInvitation: async (invitationId) => {
        const member = await invoke<PoolMember>('accept_pool_invitation', {
          invitationId,
        });
        // Refresh invitations and my pools
        get().fetchMyInvitations();
        get().fetchMyPools();
        return member;
      },

      declineInvitation: async (invitationId) => {
        const result = await invoke<boolean>('decline_pool_invitation', {
          invitationId,
        });
        if (result) {
          // Refresh invitations
          get().fetchMyInvitations();
        }
        return result;
      },

      // =======================================================================
      // Join Request Actions (Admin)
      // =======================================================================

      fetchJoinRequests: async (poolId) => {
        set({ isLoadingJoinRequests: true });
        try {
          const requests = await invoke<PoolJoinRequest[]>('get_pool_join_requests', {
            poolId,
          });
          set({ pendingJoinRequests: requests, isLoadingJoinRequests: false });
        } catch (error) {
          console.error('Failed to fetch join requests:', error);
          set({ isLoadingJoinRequests: false });
        }
      },

      approveJoinRequest: async (requestId, role) => {
        const member = await invoke<PoolMember>('approve_join_request', {
          requestId,
          role,
        });
        // Refresh join requests and members
        const selectedPool = get().selectedPool;
        if (selectedPool) {
          get().fetchJoinRequests(selectedPool.id);
          get().fetchPoolMembers(selectedPool.id);
        }
        return member;
      },

      rejectJoinRequest: async (requestId, reason) => {
        const result = await invoke<boolean>('reject_join_request', {
          requestId,
          reason,
        });
        // Refresh join requests
        const selectedPool = get().selectedPool;
        if (selectedPool && result) {
          get().fetchJoinRequests(selectedPool.id);
        }
        return result;
      },

      // =======================================================================
      // Member Earnings
      // =======================================================================

      getMemberEarnings: async (poolId, workerId) => {
        const contribution = await invoke<MemberContribution>('get_member_pool_earnings', {
          poolId,
          workerId,
        });
        return contribution;
      },
    }),
    {
      name: 'gpu-hive-pools',
      partialize: (state) => ({
        // Only persist view preferences
        sortBy: state.sortBy,
        selectedTags: state.selectedTags,
      }),
    }
  )
);

// =============================================================================
// Type-Safe Selectors
// =============================================================================

/**
 * Check if user is a member of any pool
 */
export function hasPoolMemberships(state: PoolState): boolean {
  return state.myPools.length > 0;
}

/**
 * Get total pending earnings across all pools
 */
export function getTotalPendingEarnings(state: PoolState): number {
  return state.myPools.reduce((sum, membership) => sum + membership.pending_earnings, 0);
}

/**
 * Get pools where user has admin privileges
 */
export function getAdminPools(state: PoolState): MyPoolMembership[] {
  return state.myPools.filter((m) => m.role === 'owner' || m.role === 'admin');
}

/**
 * Check if user is admin of selected pool
 */
export function isSelectedPoolAdmin(state: PoolState): boolean {
  const selectedPool = state.selectedPool;
  if (!isDefined(selectedPool)) return false;

  const membership = state.myPools.find((m) => m.pool.id === selectedPool.id);
  if (!isDefined(membership)) return false;

  return membership.role === 'owner' || membership.role === 'admin';
}

/**
 * Check if user is owner of selected pool
 */
export function isSelectedPoolOwner(state: PoolState): boolean {
  const selectedPool = state.selectedPool;
  if (!isDefined(selectedPool)) return false;

  const membership = state.myPools.find((m) => m.pool.id === selectedPool.id);
  if (!isDefined(membership)) return false;

  return membership.role === 'owner';
}

/**
 * Get user's role in selected pool
 */
export function getSelectedPoolRole(state: PoolState): PoolRole | null {
  const selectedPool = state.selectedPool;
  if (!isDefined(selectedPool)) return null;

  const membership = state.myPools.find((m) => m.pool.id === selectedPool.id);
  return membership?.role ?? null;
}

/**
 * Check if user is already a member of a specific pool
 */
export function isMemberOf(state: PoolState, poolId: string): boolean {
  return state.myPools.some((m) => m.pool.id === poolId);
}

/**
 * Get online members count for selected pool
 */
export function getOnlineMemberCount(state: PoolState): number {
  return state.selectedPoolMembers.filter((m) => m.is_online).length;
}

/**
 * Get total jobs for selected pool members
 */
export function getTotalMemberJobs(state: PoolState): number {
  return state.selectedPoolMembers.reduce((sum, m) => sum + m.contribution.total_jobs, 0);
}
