use serde::{Deserialize, Serialize};
use specta::Type;

/// Pool membership role
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum PoolRole {
    /// Pool owner with full administrative rights
    Owner,
    /// Administrator with management rights (can invite, remove members)
    Admin,
    /// Regular member contributing compute
    Member,
}

impl Default for PoolRole {
    fn default() -> Self {
        PoolRole::Member
    }
}

/// Pool status
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum PoolStatus {
    /// Pool is active and accepting work
    Active,
    /// Pool is paused (not accepting new work)
    Paused,
    /// Pool is closed for new members
    Closed,
    /// Pool is archived (read-only)
    Archived,
}

impl Default for PoolStatus {
    fn default() -> Self {
        PoolStatus::Active
    }
}

/// Pool visibility setting
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum PoolVisibility {
    /// Anyone can see and join the pool
    Public,
    /// Pool is visible but requires invitation/approval
    Private,
    /// Pool is hidden from public listings
    Hidden,
}

impl Default for PoolVisibility {
    fn default() -> Self {
        PoolVisibility::Public
    }
}

/// Earnings distribution model
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase", tag = "type")]
pub enum EarningsDistribution {
    /// Proportional to compute time contributed
    ComputeTime,
    /// Proportional to jobs completed
    JobCount,
    /// Weighted by multiple factors
    Weighted {
        compute_weight: f64,
        uptime_weight: f64,
        reputation_weight: f64,
    },
    /// Custom formula (admin defined)
    Custom {
        formula: String,
    },
}

impl Default for EarningsDistribution {
    fn default() -> Self {
        EarningsDistribution::Weighted {
            compute_weight: 0.6,
            uptime_weight: 0.25,
            reputation_weight: 0.15,
        }
    }
}

/// Pool configuration
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PoolConfig {
    /// Minimum reputation score to join
    pub min_reputation_to_join: f64,
    /// Maximum members allowed. Coordinator treats 0 as unlimited, but the
    /// Rust default and create path use 100 to match the coordinator's
    /// `PoolConfig` Pydantic default and avoid a `>= max_members` lockout.
    pub max_members: u32,
    /// Earnings distribution model
    pub earnings_distribution: EarningsDistribution,
    /// Pool fee percentage (taken before distribution)
    pub pool_fee_percent: f64,
    /// Minimum payout threshold in credits
    pub min_payout_credits: f64,
    /// Whether members need approval to join
    pub require_approval: bool,
    /// Allowed GPU types (empty = all allowed)
    pub allowed_gpu_types: Vec<String>,
    /// Minimum VRAM requirement in GB
    pub min_vram_gb: u32,
    /// Required models to host
    pub required_models: Vec<String>,
}

impl Default for PoolConfig {
    fn default() -> Self {
        Self {
            min_reputation_to_join: 0.0,
            max_members: 100,
            earnings_distribution: EarningsDistribution::default(),
            pool_fee_percent: 5.0,
            min_payout_credits: 10.0,
            require_approval: false,
            allowed_gpu_types: Vec::new(),
            min_vram_gb: 0,
            required_models: Vec::new(),
        }
    }
}

/// Worker pool definition
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct Pool {
    /// Unique pool identifier
    pub id: String,
    /// Pool name (must be unique)
    pub name: String,
    /// Pool description
    pub description: String,
    /// Pool branding/avatar URL
    pub avatar_url: Option<String>,
    /// Pool status
    pub status: PoolStatus,
    /// Pool visibility
    pub visibility: PoolVisibility,
    /// Pool configuration
    pub config: PoolConfig,
    /// Pool owner's worker ID
    pub owner_id: String,
    /// Creation timestamp (Unix ms)
    pub created_at: i64,
    /// Last update timestamp (Unix ms)
    pub updated_at: i64,
    /// Total jobs completed by pool
    pub total_jobs: u64,
    /// Total credits earned by pool
    pub total_credits: f64,
    /// Pool reputation score (0-100)
    pub reputation_score: f64,
    /// Number of active members
    pub member_count: u32,
    /// Number of online members
    pub online_member_count: u32,
    /// Tags for categorization
    pub tags: Vec<String>,
    /// Whether the pool is verified/trusted
    pub is_verified: bool,
}

impl Pool {
    /// Create a new pool with default configuration
    pub fn new(id: String, name: String, description: String, owner_id: String) -> Self {
        let now = chrono::Utc::now().timestamp_millis();
        Self {
            id,
            name,
            description,
            avatar_url: None,
            status: PoolStatus::Active,
            visibility: PoolVisibility::Public,
            config: PoolConfig::default(),
            owner_id,
            created_at: now,
            updated_at: now,
            total_jobs: 0,
            total_credits: 0.0,
            reputation_score: 50.0, // Start with neutral reputation
            member_count: 1, // Owner is first member
            online_member_count: 1,
            tags: Vec::new(),
            is_verified: false,
        }
    }
}

/// Pool member information
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PoolMember {
    /// Member's worker ID
    pub worker_id: String,
    /// Pool ID
    pub pool_id: String,
    /// Member's display name
    pub display_name: String,
    /// Member's role in the pool
    pub role: PoolRole,
    /// When the member joined
    pub joined_at: i64,
    /// Last activity timestamp
    pub last_active_at: i64,
    /// Whether the member is currently online
    pub is_online: bool,
    /// Member's contribution stats
    pub contribution: MemberContribution,
    /// Member's GPU info
    pub gpu_info: Option<MemberGpuInfo>,
    /// Member's reputation score (0-100)
    pub reputation_score: f64,
}

/// Member's GPU information
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct MemberGpuInfo {
    /// GPU model name
    pub model: String,
    /// GPU vendor
    pub vendor: String,
    /// VRAM in GB
    pub vram_gb: u32,
    /// Whether GPU is currently active
    pub is_active: bool,
}

/// Member contribution statistics
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct MemberContribution {
    /// Total compute time contributed (seconds)
    pub total_compute_seconds: u64,
    /// Total jobs completed
    pub total_jobs: u64,
    /// Successful job count
    pub successful_jobs: u64,
    /// Failed job count
    pub failed_jobs: u64,
    /// Total credits earned
    pub total_credits_earned: f64,
    /// Credits pending distribution
    pub pending_credits: f64,
    /// Uptime percentage (0-100)
    pub uptime_percent: f64,
    /// Average response time in ms
    pub avg_response_ms: u32,
    /// Jobs completed today
    pub jobs_today: u32,
    /// Compute time today (seconds)
    pub compute_today_seconds: u32,
}

impl Default for MemberContribution {
    fn default() -> Self {
        Self {
            total_compute_seconds: 0,
            total_jobs: 0,
            successful_jobs: 0,
            failed_jobs: 0,
            total_credits_earned: 0.0,
            pending_credits: 0.0,
            uptime_percent: 0.0,
            avg_response_ms: 0,
            jobs_today: 0,
            compute_today_seconds: 0,
        }
    }
}

/// Pool invitation
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PoolInvitation {
    /// Invitation ID
    pub id: String,
    /// Pool ID
    pub pool_id: String,
    /// Invited worker ID (or email)
    pub invitee: String,
    /// Inviter's worker ID
    pub inviter_id: String,
    /// Role to assign on acceptance
    pub role: PoolRole,
    /// Invitation message
    pub message: Option<String>,
    /// Creation timestamp
    pub created_at: i64,
    /// Expiration timestamp
    pub expires_at: i64,
    /// Whether the invitation was used
    pub is_used: bool,
}

/// Pool join request
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PoolJoinRequest {
    /// Request ID
    pub id: String,
    /// Pool ID
    pub pool_id: String,
    /// Requesting worker ID
    pub worker_id: String,
    /// Worker's display name
    pub worker_display_name: String,
    /// Application message
    pub message: Option<String>,
    /// Worker's GPU info
    pub gpu_info: Option<MemberGpuInfo>,
    /// Worker's reputation score
    pub reputation_score: f64,
    /// Creation timestamp
    pub created_at: i64,
    /// Request status
    pub status: JoinRequestStatus,
    /// Response message (if any)
    pub response_message: Option<String>,
}

/// Join request status
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum JoinRequestStatus {
    /// Pending review
    Pending,
    /// Approved and member added
    Approved,
    /// Rejected by admin
    Rejected,
    /// Cancelled by requester
    Cancelled,
    /// Expired
    Expired,
}

/// Pool earnings distribution record
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct EarningsDistributionRecord {
    /// Distribution ID
    pub id: String,
    /// Pool ID
    pub pool_id: String,
    /// Distribution timestamp
    pub distributed_at: i64,
    /// Total credits distributed
    pub total_credits: f64,
    /// Pool fee taken
    pub pool_fee: f64,
    /// Individual member payouts
    pub member_payouts: Vec<MemberPayout>,
    /// Period start timestamp
    pub period_start: i64,
    /// Period end timestamp
    pub period_end: i64,
}

/// Individual member payout in a distribution
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct MemberPayout {
    /// Member's worker ID
    pub worker_id: String,
    /// Credits earned in this distribution
    pub credits: f64,
    /// Contribution percentage (0-100)
    pub contribution_percent: f64,
    /// Breakdown by factor
    pub breakdown: PayoutBreakdown,
}

/// Payout breakdown by contribution factor
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PayoutBreakdown {
    /// Credits from compute time
    pub compute_credits: f64,
    /// Credits from uptime
    pub uptime_credits: f64,
    /// Credits from reputation
    pub reputation_credits: f64,
    /// Credits from other factors
    pub other_credits: f64,
}

/// Pool statistics summary
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PoolStats {
    /// Pool ID
    pub pool_id: String,
    /// Time period for stats
    pub period: StatsPeriod,
    /// Total jobs in period
    pub total_jobs: u64,
    /// Successful jobs in period
    pub successful_jobs: u64,
    /// Failed jobs in period
    pub failed_jobs: u64,
    /// Total credits earned in period
    pub total_credits: f64,
    /// Average job completion time (ms)
    pub avg_job_time_ms: u64,
    /// Total compute time (seconds)
    pub total_compute_seconds: u64,
    /// Average member count
    pub avg_member_count: f64,
    /// Average online members
    pub avg_online_members: f64,
    /// Jobs by model type
    pub jobs_by_model: Vec<ModelJobCount>,
}

/// Time period for statistics
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum StatsPeriod {
    Today,
    Week,
    Month,
    AllTime,
}

/// Job count by model
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ModelJobCount {
    /// Model ID
    pub model_id: String,
    /// Model name
    pub model_name: String,
    /// Number of jobs
    pub job_count: u64,
    /// Credits earned
    pub credits: f64,
}

/// Pool listing for browse/search
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PoolListing {
    /// Pool ID
    pub id: String,
    /// Pool name
    pub name: String,
    /// Pool description (truncated)
    pub description: String,
    /// Avatar URL
    pub avatar_url: Option<String>,
    /// Member count
    pub member_count: u32,
    /// Online member count
    pub online_member_count: u32,
    /// Pool reputation score
    pub reputation_score: f64,
    /// Total jobs completed
    pub total_jobs: u64,
    /// Whether pool is verified
    pub is_verified: bool,
    /// Pool tags
    pub tags: Vec<String>,
    /// Pool fee percentage
    pub pool_fee_percent: f64,
    /// Whether approval is required
    pub require_approval: bool,
    /// Minimum reputation to join
    pub min_reputation_to_join: f64,
}

impl From<&Pool> for PoolListing {
    fn from(pool: &Pool) -> Self {
        Self {
            id: pool.id.clone(),
            name: pool.name.clone(),
            description: if pool.description.len() > 200 {
                format!("{}...", &pool.description[..197])
            } else {
                pool.description.clone()
            },
            avatar_url: pool.avatar_url.clone(),
            member_count: pool.member_count,
            online_member_count: pool.online_member_count,
            reputation_score: pool.reputation_score,
            total_jobs: pool.total_jobs,
            is_verified: pool.is_verified,
            tags: pool.tags.clone(),
            pool_fee_percent: pool.config.pool_fee_percent,
            require_approval: pool.config.require_approval,
            min_reputation_to_join: pool.config.min_reputation_to_join,
        }
    }
}

/// User's pool membership summary
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct MyPoolMembership {
    /// Pool basic info
    pub pool: PoolListing,
    /// User's role in the pool
    pub role: PoolRole,
    /// When user joined
    pub joined_at: i64,
    /// User's contribution stats
    pub contribution: MemberContribution,
    /// Pending earnings
    pub pending_earnings: f64,
}

/// Pool activity event
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct PoolActivity {
    /// Activity ID
    pub id: String,
    /// Pool ID
    pub pool_id: String,
    /// Activity type
    pub activity_type: PoolActivityType,
    /// Actor (worker ID or system)
    pub actor_id: Option<String>,
    /// Actor display name
    pub actor_name: Option<String>,
    /// Activity description
    pub description: String,
    /// Activity timestamp
    pub timestamp: i64,
    /// Additional metadata
    pub metadata: Option<String>,
}

/// Types of pool activity
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum PoolActivityType {
    /// Member joined the pool
    MemberJoined,
    /// Member left the pool
    MemberLeft,
    /// Member was removed
    MemberRemoved,
    /// Member role changed
    RoleChanged,
    /// Pool settings updated
    SettingsUpdated,
    /// Earnings distributed
    EarningsDistributed,
    /// Large job completed
    MilestoneReached,
    /// Pool status changed
    StatusChanged,
    /// Member started working
    MemberStartedWork,
    /// Member completed job
    JobCompleted,
}

/// Create pool request
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct CreatePoolRequest {
    /// Pool name
    pub name: String,
    /// Pool description
    pub description: String,
    /// Pool visibility
    pub visibility: PoolVisibility,
    /// Initial configuration
    pub config: Option<PoolConfig>,
    /// Tags
    pub tags: Vec<String>,
}

/// Update pool request
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct UpdatePoolRequest {
    /// Pool ID
    pub pool_id: String,
    /// New name (optional)
    pub name: Option<String>,
    /// New description (optional)
    pub description: Option<String>,
    /// New status (optional)
    pub status: Option<PoolStatus>,
    /// New visibility (optional)
    pub visibility: Option<PoolVisibility>,
    /// Updated configuration (optional)
    pub config: Option<PoolConfig>,
    /// Updated tags (optional)
    pub tags: Option<Vec<String>>,
}
