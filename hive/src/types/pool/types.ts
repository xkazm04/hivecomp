/**
 * Pool Domain - Core Type Definitions
 *
 * These types mirror the Rust backend pool models for type-safe frontend/backend communication.
 * For helper functions, see ./helpers.ts
 * For display formatters, see ./formatters.ts
 * For constants, see ./constants.ts
 */

/** Pool membership role */
export type PoolRole = 'owner' | 'admin' | 'member';

/** Pool status */
export type PoolStatus = 'active' | 'paused' | 'closed' | 'archived';

/** Pool visibility setting */
export type PoolVisibility = 'public' | 'private' | 'hidden';

/** Earnings distribution model */
export type EarningsDistribution =
  | { type: 'computetime' }
  | { type: 'jobcount' }
  | {
      type: 'weighted';
      compute_weight: number;
      uptime_weight: number;
      reputation_weight: number;
    }
  | { type: 'custom'; formula: string };

/** Pool configuration */
export interface PoolConfig {
  /** Minimum reputation score to join */
  min_reputation_to_join: number;
  /** Maximum members allowed (0 = unlimited) */
  max_members: number;
  /** Earnings distribution model */
  earnings_distribution: EarningsDistribution;
  /** Pool fee percentage (taken before distribution) */
  pool_fee_percent: number;
  /** Minimum payout threshold in credits */
  min_payout_credits: number;
  /** Whether members need approval to join */
  require_approval: boolean;
  /** Allowed GPU types (empty = all allowed) */
  allowed_gpu_types: string[];
  /** Minimum VRAM requirement in GB */
  min_vram_gb: number;
  /** Required models to host */
  required_models: string[];
}

/** Worker pool definition */
export interface Pool {
  /** Unique pool identifier */
  id: string;
  /** Pool name (must be unique) */
  name: string;
  /** Pool description */
  description: string;
  /** Pool branding/avatar URL */
  avatar_url: string | null;
  /** Pool status */
  status: PoolStatus;
  /** Pool visibility */
  visibility: PoolVisibility;
  /** Pool configuration */
  config: PoolConfig;
  /** Pool owner's worker ID */
  owner_id: string;
  /** Creation timestamp (Unix ms) */
  created_at: number;
  /** Last update timestamp (Unix ms) */
  updated_at: number;
  /** Total jobs completed by pool */
  total_jobs: number;
  /** Total credits earned by pool */
  total_credits: number;
  /** Pool reputation score (0-100) */
  reputation_score: number;
  /** Number of active members */
  member_count: number;
  /** Number of online members */
  online_member_count: number;
  /** Tags for categorization */
  tags: string[];
  /** Whether the pool is verified/trusted */
  is_verified: boolean;
}

/** Member's GPU information */
export interface MemberGpuInfo {
  /** GPU model name */
  model: string;
  /** GPU vendor */
  vendor: string;
  /** VRAM in GB */
  vram_gb: number;
  /** Whether GPU is currently active */
  is_active: boolean;
}

/** Member contribution statistics */
export interface MemberContribution {
  /** Total compute time contributed (seconds) */
  total_compute_seconds: number;
  /** Total jobs completed */
  total_jobs: number;
  /** Successful job count */
  successful_jobs: number;
  /** Failed job count */
  failed_jobs: number;
  /** Total credits earned */
  total_credits_earned: number;
  /** Credits pending distribution */
  pending_credits: number;
  /** Uptime percentage (0-100) */
  uptime_percent: number;
  /** Average response time in ms */
  avg_response_ms: number;
  /** Jobs completed today */
  jobs_today: number;
  /** Compute time today (seconds) */
  compute_today_seconds: number;
}

/** Pool member information */
export interface PoolMember {
  /** Member's worker ID */
  worker_id: string;
  /** Pool ID */
  pool_id: string;
  /** Member's display name */
  display_name: string;
  /** Member's role in the pool */
  role: PoolRole;
  /** When the member joined */
  joined_at: number;
  /** Last activity timestamp */
  last_active_at: number;
  /** Whether the member is currently online */
  is_online: boolean;
  /** Member's contribution stats */
  contribution: MemberContribution;
  /** Member's GPU info */
  gpu_info: MemberGpuInfo | null;
  /** Member's reputation score (0-100) */
  reputation_score: number;
}

/** Pool invitation */
export interface PoolInvitation {
  /** Invitation ID */
  id: string;
  /** Pool ID */
  pool_id: string;
  /** Invited worker ID (or email) */
  invitee: string;
  /** Inviter's worker ID */
  inviter_id: string;
  /** Role to assign on acceptance */
  role: PoolRole;
  /** Invitation message */
  message: string | null;
  /** Creation timestamp */
  created_at: number;
  /** Expiration timestamp */
  expires_at: number;
  /** Whether the invitation was used */
  is_used: boolean;
}

/** Join request status */
export type JoinRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';

/** Pool join request */
export interface PoolJoinRequest {
  /** Request ID */
  id: string;
  /** Pool ID */
  pool_id: string;
  /** Requesting worker ID */
  worker_id: string;
  /** Worker's display name */
  worker_display_name: string;
  /** Application message */
  message: string | null;
  /** Worker's GPU info */
  gpu_info: MemberGpuInfo | null;
  /** Worker's reputation score */
  reputation_score: number;
  /** Creation timestamp */
  created_at: number;
  /** Request status */
  status: JoinRequestStatus;
  /** Response message (if any) */
  response_message: string | null;
}

/** Payout breakdown by contribution factor */
export interface PayoutBreakdown {
  /** Credits from compute time */
  compute_credits: number;
  /** Credits from uptime */
  uptime_credits: number;
  /** Credits from reputation */
  reputation_credits: number;
  /** Credits from other factors */
  other_credits: number;
}

/** Individual member payout in a distribution */
export interface MemberPayout {
  /** Member's worker ID */
  worker_id: string;
  /** Credits earned in this distribution */
  credits: number;
  /** Contribution percentage (0-100) */
  contribution_percent: number;
  /** Breakdown by factor */
  breakdown: PayoutBreakdown;
}

/** Pool earnings distribution record */
export interface EarningsDistributionRecord {
  /** Distribution ID */
  id: string;
  /** Pool ID */
  pool_id: string;
  /** Distribution timestamp */
  distributed_at: number;
  /** Total credits distributed */
  total_credits: number;
  /** Pool fee taken */
  pool_fee: number;
  /** Individual member payouts */
  member_payouts: MemberPayout[];
  /** Period start timestamp */
  period_start: number;
  /** Period end timestamp */
  period_end: number;
}

/** Time period for statistics */
export type StatsPeriod = 'today' | 'week' | 'month' | 'alltime';

/** Job count by model */
export interface ModelJobCount {
  /** Model ID */
  model_id: string;
  /** Model name */
  model_name: string;
  /** Number of jobs */
  job_count: number;
  /** Credits earned */
  credits: number;
}

/** Pool statistics summary */
export interface PoolStats {
  /** Pool ID */
  pool_id: string;
  /** Time period for stats */
  period: StatsPeriod;
  /** Total jobs in period */
  total_jobs: number;
  /** Successful jobs in period */
  successful_jobs: number;
  /** Failed jobs in period */
  failed_jobs: number;
  /** Total credits earned in period */
  total_credits: number;
  /** Average job completion time (ms) */
  avg_job_time_ms: number;
  /** Total compute time (seconds) */
  total_compute_seconds: number;
  /** Average member count */
  avg_member_count: number;
  /** Average online members */
  avg_online_members: number;
  /** Jobs by model type */
  jobs_by_model: ModelJobCount[];
}

/** Pool listing for browse/search */
export interface PoolListing {
  /** Pool ID */
  id: string;
  /** Pool name */
  name: string;
  /** Pool description (truncated) */
  description: string;
  /** Avatar URL */
  avatar_url: string | null;
  /** Member count */
  member_count: number;
  /** Online member count */
  online_member_count: number;
  /** Pool reputation score */
  reputation_score: number;
  /** Total jobs completed */
  total_jobs: number;
  /** Whether pool is verified */
  is_verified: boolean;
  /** Pool tags */
  tags: string[];
  /** Pool fee percentage */
  pool_fee_percent: number;
  /** Whether approval is required */
  require_approval: boolean;
  /** Minimum reputation to join */
  min_reputation_to_join: number;
}

/** User's pool membership summary */
export interface MyPoolMembership {
  /** Pool basic info */
  pool: PoolListing;
  /** User's role in the pool */
  role: PoolRole;
  /** When user joined */
  joined_at: number;
  /** User's contribution stats */
  contribution: MemberContribution;
  /** Pending earnings */
  pending_earnings: number;
}

/** Types of pool activity */
export type PoolActivityType =
  | 'member_joined'
  | 'member_left'
  | 'member_removed'
  | 'role_changed'
  | 'settings_updated'
  | 'earnings_distributed'
  | 'milestone_reached'
  | 'status_changed'
  | 'member_started_work'
  | 'job_completed';

/** Pool activity event */
export interface PoolActivity {
  /** Activity ID */
  id: string;
  /** Pool ID */
  pool_id: string;
  /** Activity type */
  activity_type: PoolActivityType;
  /** Actor (worker ID or system) */
  actor_id: string | null;
  /** Actor display name */
  actor_name: string | null;
  /** Activity description */
  description: string;
  /** Activity timestamp */
  timestamp: number;
  /** Additional metadata */
  metadata: string | null;
}

/** Create pool request */
export interface CreatePoolRequest {
  /** Pool name */
  name: string;
  /** Pool description */
  description: string;
  /** Pool visibility */
  visibility: PoolVisibility;
  /** Initial configuration */
  config?: PoolConfig;
  /** Tags */
  tags: string[];
}

/** Update pool request */
export interface UpdatePoolRequest {
  /** Pool ID */
  pool_id: string;
  /** New name (optional) */
  name?: string;
  /** New description (optional) */
  description?: string;
  /** New status (optional) */
  status?: PoolStatus;
  /** New visibility (optional) */
  visibility?: PoolVisibility;
  /** Updated configuration (optional) */
  config?: PoolConfig;
  /** Updated tags (optional) */
  tags?: string[];
}
