use crate::models::{
    CreatePoolRequest, EarningsDistributionRecord, MemberContribution, MemberGpuInfo,
    MemberPayout, MyPoolMembership, PayoutBreakdown, Pool, PoolActivity, PoolActivityType,
    PoolConfig, PoolInvitation, PoolJoinRequest, PoolListing, PoolMember, PoolRole, PoolStats,
    PoolStatus, PoolVisibility, StatsPeriod, UpdatePoolRequest,
};
use crate::state::AppState;
use tauri::State;
use tracing::instrument;

// =============================================================================
// Pool CRUD Commands
// =============================================================================

/// Get all public pools for browsing
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_pool_listings(
    search: Option<String>,
    tags: Option<Vec<String>>,
    sort_by: Option<String>,
    limit: Option<u32>,
    offset: Option<u32>,
    _state: State<'_, AppState>,
) -> Result<Vec<PoolListing>, String> {
    // Mock implementation - in production, this would query the coordinator
    let pools = generate_mock_pool_listings();

    let mut filtered: Vec<PoolListing> = pools
        .into_iter()
        .filter(|p| {
            if let Some(ref s) = search {
                let s_lower = s.to_lowercase();
                p.name.to_lowercase().contains(&s_lower)
                    || p.description.to_lowercase().contains(&s_lower)
            } else {
                true
            }
        })
        .filter(|p| {
            if let Some(ref t) = tags {
                t.iter().any(|tag| p.tags.contains(tag))
            } else {
                true
            }
        })
        .collect();

    // Sort
    match sort_by.as_deref() {
        Some("members") => filtered.sort_by(|a, b| b.member_count.cmp(&a.member_count)),
        Some("reputation") => filtered
            .sort_by(|a, b| b.reputation_score.partial_cmp(&a.reputation_score).unwrap()),
        Some("jobs") => filtered.sort_by(|a, b| b.total_jobs.cmp(&a.total_jobs)),
        _ => filtered.sort_by(|a, b| b.reputation_score.partial_cmp(&a.reputation_score).unwrap()),
    }

    // Pagination
    let offset = offset.unwrap_or(0) as usize;
    let limit = limit.unwrap_or(20) as usize;
    let result: Vec<PoolListing> = filtered.into_iter().skip(offset).take(limit).collect();

    Ok(result)
}

/// Get detailed pool information
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_pool(pool_id: String, _state: State<'_, AppState>) -> Result<Pool, String> {
    // Mock implementation
    let now = chrono::Utc::now().timestamp_millis();
    Ok(Pool {
        id: pool_id.clone(),
        name: "GPU Miners United".to_string(),
        description: "A collaborative pool for GPU workers. We specialize in fast image generation with a mix of high-end and mid-range GPUs. All skill levels welcome!".to_string(),
        avatar_url: None,
        status: PoolStatus::Active,
        visibility: PoolVisibility::Public,
        config: PoolConfig::default(),
        owner_id: "owner-123".to_string(),
        created_at: now - 30 * 24 * 60 * 60 * 1000, // 30 days ago
        updated_at: now - 60 * 1000, // 1 minute ago
        total_jobs: 15420,
        total_credits: 4250.75,
        reputation_score: 87.5,
        member_count: 24,
        online_member_count: 12,
        tags: vec!["fast".to_string(), "reliable".to_string(), "sdxl".to_string()],
        is_verified: true,
    })
}

/// Create a new pool
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn create_pool(
    request: CreatePoolRequest,
    _state: State<'_, AppState>,
) -> Result<Pool, String> {
    // Validate name
    if request.name.trim().is_empty() {
        return Err("Pool name cannot be empty".to_string());
    }
    if request.name.len() > 50 {
        return Err("Pool name must be 50 characters or less".to_string());
    }

    // Create pool
    let pool_id = uuid::Uuid::new_v4().to_string();
    let owner_id = "current-worker-id".to_string(); // Would get from state

    let mut pool = Pool::new(pool_id, request.name, request.description, owner_id);
    pool.visibility = request.visibility;
    pool.tags = request.tags;

    if let Some(config) = request.config {
        pool.config = config;
    }

    Ok(pool)
}

/// Update pool settings
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn update_pool(
    request: UpdatePoolRequest,
    _state: State<'_, AppState>,
) -> Result<Pool, String> {
    // Mock: Get existing pool and update
    let mut pool = get_pool(request.pool_id, _state).await?;

    if let Some(name) = request.name {
        if name.trim().is_empty() {
            return Err("Pool name cannot be empty".to_string());
        }
        pool.name = name;
    }
    if let Some(description) = request.description {
        pool.description = description;
    }
    if let Some(status) = request.status {
        pool.status = status;
    }
    if let Some(visibility) = request.visibility {
        pool.visibility = visibility;
    }
    if let Some(config) = request.config {
        pool.config = config;
    }
    if let Some(tags) = request.tags {
        pool.tags = tags;
    }

    pool.updated_at = chrono::Utc::now().timestamp_millis();

    Ok(pool)
}

/// Delete/archive a pool
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn delete_pool(pool_id: String, _state: State<'_, AppState>) -> Result<bool, String> {
    // Mock: Would verify ownership and archive pool
    tracing::info!(pool_id = %pool_id, "Pool deleted/archived");
    Ok(true)
}

// =============================================================================
// Pool Membership Commands
// =============================================================================

/// Get user's pool memberships
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_my_pools(_state: State<'_, AppState>) -> Result<Vec<MyPoolMembership>, String> {
    // Mock implementation
    let now = chrono::Utc::now().timestamp_millis();

    Ok(vec![
        MyPoolMembership {
            pool: PoolListing {
                id: "pool-1".to_string(),
                name: "GPU Miners United".to_string(),
                description: "A collaborative pool for GPU workers".to_string(),
                avatar_url: None,
                member_count: 24,
                online_member_count: 12,
                reputation_score: 87.5,
                total_jobs: 15420,
                is_verified: true,
                tags: vec!["fast".to_string(), "sdxl".to_string()],
                pool_fee_percent: 5.0,
                require_approval: false,
                min_reputation_to_join: 0.0,
            },
            role: PoolRole::Member,
            joined_at: now - 15 * 24 * 60 * 60 * 1000,
            contribution: MemberContribution {
                total_compute_seconds: 86400,
                total_jobs: 342,
                successful_jobs: 338,
                failed_jobs: 4,
                total_credits_earned: 125.50,
                pending_credits: 12.75,
                uptime_percent: 85.5,
                avg_response_ms: 150,
                jobs_today: 12,
                compute_today_seconds: 3600,
            },
            pending_earnings: 12.75,
        },
        MyPoolMembership {
            pool: PoolListing {
                id: "pool-2".to_string(),
                name: "SDXL Specialists".to_string(),
                description: "High-end GPUs for SDXL workloads".to_string(),
                avatar_url: None,
                member_count: 8,
                online_member_count: 5,
                reputation_score: 92.0,
                total_jobs: 8750,
                is_verified: true,
                tags: vec!["sdxl".to_string(), "premium".to_string()],
                pool_fee_percent: 3.0,
                require_approval: true,
                min_reputation_to_join: 75.0,
            },
            role: PoolRole::Admin,
            joined_at: now - 45 * 24 * 60 * 60 * 1000,
            contribution: MemberContribution {
                total_compute_seconds: 259200,
                total_jobs: 1024,
                successful_jobs: 1020,
                failed_jobs: 4,
                total_credits_earned: 485.25,
                pending_credits: 45.00,
                uptime_percent: 92.0,
                avg_response_ms: 120,
                jobs_today: 28,
                compute_today_seconds: 7200,
            },
            pending_earnings: 45.00,
        },
    ])
}

/// Get pool members
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_pool_members(
    pool_id: String,
    _state: State<'_, AppState>,
) -> Result<Vec<PoolMember>, String> {
    // Mock implementation
    let now = chrono::Utc::now().timestamp_millis();

    Ok(vec![
        PoolMember {
            worker_id: "worker-owner".to_string(),
            pool_id: pool_id.clone(),
            display_name: "PoolFounder".to_string(),
            role: PoolRole::Owner,
            joined_at: now - 30 * 24 * 60 * 60 * 1000,
            last_active_at: now - 60 * 1000,
            is_online: true,
            contribution: MemberContribution {
                total_compute_seconds: 432000,
                total_jobs: 2150,
                successful_jobs: 2140,
                failed_jobs: 10,
                total_credits_earned: 875.50,
                pending_credits: 65.25,
                uptime_percent: 95.0,
                avg_response_ms: 100,
                jobs_today: 45,
                compute_today_seconds: 10800,
            },
            gpu_info: Some(MemberGpuInfo {
                model: "RTX 4090".to_string(),
                vendor: "NVIDIA".to_string(),
                vram_gb: 24,
                is_active: true,
            }),
            reputation_score: 94.5,
        },
        PoolMember {
            worker_id: "worker-admin".to_string(),
            pool_id: pool_id.clone(),
            display_name: "AdminHelper".to_string(),
            role: PoolRole::Admin,
            joined_at: now - 25 * 24 * 60 * 60 * 1000,
            last_active_at: now - 5 * 60 * 1000,
            is_online: true,
            contribution: MemberContribution {
                total_compute_seconds: 345600,
                total_jobs: 1720,
                successful_jobs: 1710,
                failed_jobs: 10,
                total_credits_earned: 650.00,
                pending_credits: 48.50,
                uptime_percent: 88.0,
                avg_response_ms: 130,
                jobs_today: 32,
                compute_today_seconds: 8400,
            },
            gpu_info: Some(MemberGpuInfo {
                model: "RTX 4080".to_string(),
                vendor: "NVIDIA".to_string(),
                vram_gb: 16,
                is_active: true,
            }),
            reputation_score: 89.0,
        },
        PoolMember {
            worker_id: "worker-member1".to_string(),
            pool_id: pool_id.clone(),
            display_name: "GPUWarrior".to_string(),
            role: PoolRole::Member,
            joined_at: now - 20 * 24 * 60 * 60 * 1000,
            last_active_at: now - 30 * 60 * 1000,
            is_online: true,
            contribution: MemberContribution {
                total_compute_seconds: 172800,
                total_jobs: 860,
                successful_jobs: 855,
                failed_jobs: 5,
                total_credits_earned: 325.75,
                pending_credits: 28.00,
                uptime_percent: 75.0,
                avg_response_ms: 180,
                jobs_today: 18,
                compute_today_seconds: 4500,
            },
            gpu_info: Some(MemberGpuInfo {
                model: "RTX 3080".to_string(),
                vendor: "NVIDIA".to_string(),
                vram_gb: 10,
                is_active: true,
            }),
            reputation_score: 82.5,
        },
        PoolMember {
            worker_id: "worker-member2".to_string(),
            pool_id,
            display_name: "CryptoGamer".to_string(),
            role: PoolRole::Member,
            joined_at: now - 10 * 24 * 60 * 60 * 1000,
            last_active_at: now - 2 * 60 * 60 * 1000,
            is_online: false,
            contribution: MemberContribution {
                total_compute_seconds: 86400,
                total_jobs: 430,
                successful_jobs: 425,
                failed_jobs: 5,
                total_credits_earned: 165.50,
                pending_credits: 15.25,
                uptime_percent: 60.0,
                avg_response_ms: 200,
                jobs_today: 0,
                compute_today_seconds: 0,
            },
            gpu_info: Some(MemberGpuInfo {
                model: "RTX 3070".to_string(),
                vendor: "NVIDIA".to_string(),
                vram_gb: 8,
                is_active: false,
            }),
            reputation_score: 78.0,
        },
    ])
}

/// Join a pool
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn join_pool(
    pool_id: String,
    message: Option<String>,
    _state: State<'_, AppState>,
) -> Result<PoolJoinRequest, String> {
    // Mock: Create join request
    let now = chrono::Utc::now().timestamp_millis();

    Ok(PoolJoinRequest {
        id: uuid::Uuid::new_v4().to_string(),
        pool_id,
        worker_id: "current-worker".to_string(),
        worker_display_name: "NewMember".to_string(),
        message,
        gpu_info: Some(MemberGpuInfo {
            model: "RTX 3080".to_string(),
            vendor: "NVIDIA".to_string(),
            vram_gb: 10,
            is_active: true,
        }),
        reputation_score: 75.0,
        created_at: now,
        status: crate::models::JoinRequestStatus::Pending,
        response_message: None,
    })
}

/// Leave a pool
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn leave_pool(pool_id: String, _state: State<'_, AppState>) -> Result<bool, String> {
    tracing::info!(pool_id = %pool_id, "Left pool");
    Ok(true)
}

/// Remove a member from pool (admin action)
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn remove_pool_member(
    pool_id: String,
    worker_id: String,
    reason: Option<String>,
    _state: State<'_, AppState>,
) -> Result<bool, String> {
    tracing::info!(pool_id = %pool_id, worker_id = %worker_id, reason = ?reason, "Removed member from pool");
    Ok(true)
}

/// Update member role
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn update_member_role(
    pool_id: String,
    worker_id: String,
    new_role: PoolRole,
    _state: State<'_, AppState>,
) -> Result<PoolMember, String> {
    let now = chrono::Utc::now().timestamp_millis();

    Ok(PoolMember {
        worker_id,
        pool_id,
        display_name: "UpdatedMember".to_string(),
        role: new_role,
        joined_at: now - 10 * 24 * 60 * 60 * 1000,
        last_active_at: now,
        is_online: true,
        contribution: MemberContribution::default(),
        gpu_info: None,
        reputation_score: 80.0,
    })
}

// =============================================================================
// Pool Invitation Commands
// =============================================================================

/// Send pool invitation
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn send_pool_invitation(
    pool_id: String,
    invitee: String,
    role: Option<PoolRole>,
    message: Option<String>,
    _state: State<'_, AppState>,
) -> Result<PoolInvitation, String> {
    let now = chrono::Utc::now().timestamp_millis();

    Ok(PoolInvitation {
        id: uuid::Uuid::new_v4().to_string(),
        pool_id,
        invitee,
        inviter_id: "current-worker".to_string(),
        role: role.unwrap_or(PoolRole::Member),
        message,
        created_at: now,
        expires_at: now + 7 * 24 * 60 * 60 * 1000, // 7 days
        is_used: false,
    })
}

/// Get pending invitations for user
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_my_pool_invitations(
    _state: State<'_, AppState>,
) -> Result<Vec<PoolInvitation>, String> {
    // Mock: Return empty for now
    Ok(vec![])
}

/// Accept pool invitation
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn accept_pool_invitation(
    invitation_id: String,
    _state: State<'_, AppState>,
) -> Result<PoolMember, String> {
    let now = chrono::Utc::now().timestamp_millis();

    Ok(PoolMember {
        worker_id: "current-worker".to_string(),
        pool_id: "pool-from-invitation".to_string(),
        display_name: "NewMember".to_string(),
        role: PoolRole::Member,
        joined_at: now,
        last_active_at: now,
        is_online: true,
        contribution: MemberContribution::default(),
        gpu_info: None,
        reputation_score: 75.0,
    })
}

/// Decline pool invitation
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn decline_pool_invitation(
    invitation_id: String,
    _state: State<'_, AppState>,
) -> Result<bool, String> {
    tracing::info!(invitation_id = %invitation_id, "Declined pool invitation");
    Ok(true)
}

// =============================================================================
// Pool Join Request Commands (Admin)
// =============================================================================

/// Get pending join requests for pool
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_pool_join_requests(
    pool_id: String,
    _state: State<'_, AppState>,
) -> Result<Vec<PoolJoinRequest>, String> {
    let now = chrono::Utc::now().timestamp_millis();

    Ok(vec![PoolJoinRequest {
        id: "request-1".to_string(),
        pool_id,
        worker_id: "applicant-1".to_string(),
        worker_display_name: "EagerWorker".to_string(),
        message: Some("Would love to join your pool! I have a 4090 ready to contribute.".to_string()),
        gpu_info: Some(MemberGpuInfo {
            model: "RTX 4090".to_string(),
            vendor: "NVIDIA".to_string(),
            vram_gb: 24,
            is_active: true,
        }),
        reputation_score: 82.5,
        created_at: now - 60 * 60 * 1000, // 1 hour ago
        status: crate::models::JoinRequestStatus::Pending,
        response_message: None,
    }])
}

/// Approve join request
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn approve_join_request(
    _request_id: String,
    role: Option<PoolRole>,
    _state: State<'_, AppState>,
) -> Result<PoolMember, String> {
    let now = chrono::Utc::now().timestamp_millis();

    Ok(PoolMember {
        worker_id: "applicant-1".to_string(),
        pool_id: "pool-id".to_string(),
        display_name: "EagerWorker".to_string(),
        role: role.unwrap_or(PoolRole::Member),
        joined_at: now,
        last_active_at: now,
        is_online: true,
        contribution: MemberContribution::default(),
        gpu_info: Some(MemberGpuInfo {
            model: "RTX 4090".to_string(),
            vendor: "NVIDIA".to_string(),
            vram_gb: 24,
            is_active: true,
        }),
        reputation_score: 82.5,
    })
}

/// Reject join request
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn reject_join_request(
    request_id: String,
    reason: Option<String>,
    _state: State<'_, AppState>,
) -> Result<bool, String> {
    tracing::info!(request_id = %request_id, reason = ?reason, "Rejected join request");
    Ok(true)
}

// =============================================================================
// Pool Statistics Commands
// =============================================================================

/// Get pool statistics
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_pool_stats(
    pool_id: String,
    period: Option<StatsPeriod>,
    _state: State<'_, AppState>,
) -> Result<PoolStats, String> {
    let period = period.unwrap_or(StatsPeriod::Week);

    Ok(PoolStats {
        pool_id,
        period,
        total_jobs: 1542,
        successful_jobs: 1530,
        failed_jobs: 12,
        total_credits: 625.50,
        avg_job_time_ms: 4500,
        total_compute_seconds: 86400,
        avg_member_count: 22.5,
        avg_online_members: 12.3,
        jobs_by_model: vec![
            crate::models::ModelJobCount {
                model_id: "sdxl-base".to_string(),
                model_name: "Stable Diffusion XL".to_string(),
                job_count: 850,
                credits: 340.00,
            },
            crate::models::ModelJobCount {
                model_id: "sd-15".to_string(),
                model_name: "Stable Diffusion 1.5".to_string(),
                job_count: 550,
                credits: 165.00,
            },
            crate::models::ModelJobCount {
                model_id: "flux".to_string(),
                model_name: "FLUX.1".to_string(),
                job_count: 142,
                credits: 120.50,
            },
        ],
    })
}

/// Get pool activity feed
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_pool_activity(
    pool_id: String,
    limit: Option<u32>,
    _state: State<'_, AppState>,
) -> Result<Vec<PoolActivity>, String> {
    let now = chrono::Utc::now().timestamp_millis();
    let limit = limit.unwrap_or(20) as usize;

    let activities = vec![
        PoolActivity {
            id: "act-1".to_string(),
            pool_id: pool_id.clone(),
            activity_type: PoolActivityType::JobCompleted,
            actor_id: Some("worker-1".to_string()),
            actor_name: Some("GPUWarrior".to_string()),
            description: "Completed SDXL job".to_string(),
            timestamp: now - 5 * 60 * 1000,
            metadata: Some(r#"{"model": "sdxl-base", "credits": 0.45}"#.to_string()),
        },
        PoolActivity {
            id: "act-2".to_string(),
            pool_id: pool_id.clone(),
            activity_type: PoolActivityType::MemberStartedWork,
            actor_id: Some("worker-2".to_string()),
            actor_name: Some("AdminHelper".to_string()),
            description: "Started working".to_string(),
            timestamp: now - 15 * 60 * 1000,
            metadata: None,
        },
        PoolActivity {
            id: "act-3".to_string(),
            pool_id: pool_id.clone(),
            activity_type: PoolActivityType::MemberJoined,
            actor_id: Some("worker-new".to_string()),
            actor_name: Some("NewRecruit".to_string()),
            description: "Joined the pool".to_string(),
            timestamp: now - 2 * 60 * 60 * 1000,
            metadata: None,
        },
        PoolActivity {
            id: "act-4".to_string(),
            pool_id: pool_id.clone(),
            activity_type: PoolActivityType::EarningsDistributed,
            actor_id: None,
            actor_name: Some("System".to_string()),
            description: "Weekly earnings distributed: 425.50 credits".to_string(),
            timestamp: now - 24 * 60 * 60 * 1000,
            metadata: Some(r#"{"total_credits": 425.50, "member_count": 22}"#.to_string()),
        },
        PoolActivity {
            id: "act-5".to_string(),
            pool_id,
            activity_type: PoolActivityType::MilestoneReached,
            actor_id: None,
            actor_name: Some("System".to_string()),
            description: "Pool reached 15,000 total jobs!".to_string(),
            timestamp: now - 3 * 24 * 60 * 60 * 1000,
            metadata: None,
        },
    ];

    Ok(activities.into_iter().take(limit).collect())
}

// =============================================================================
// Pool Earnings Commands
// =============================================================================

/// Get earnings distribution history
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_pool_earnings_history(
    pool_id: String,
    limit: Option<u32>,
    _state: State<'_, AppState>,
) -> Result<Vec<EarningsDistributionRecord>, String> {
    let now = chrono::Utc::now().timestamp_millis();
    let week_ms = 7 * 24 * 60 * 60 * 1000;

    Ok(vec![
        EarningsDistributionRecord {
            id: "dist-1".to_string(),
            pool_id: pool_id.clone(),
            distributed_at: now - week_ms,
            total_credits: 425.50,
            pool_fee: 21.27,
            member_payouts: vec![
                MemberPayout {
                    worker_id: "worker-owner".to_string(),
                    credits: 125.75,
                    contribution_percent: 31.1,
                    breakdown: PayoutBreakdown {
                        compute_credits: 85.00,
                        uptime_credits: 28.75,
                        reputation_credits: 12.00,
                        other_credits: 0.0,
                    },
                },
                MemberPayout {
                    worker_id: "worker-admin".to_string(),
                    credits: 98.50,
                    contribution_percent: 24.4,
                    breakdown: PayoutBreakdown {
                        compute_credits: 65.00,
                        uptime_credits: 22.50,
                        reputation_credits: 11.00,
                        other_credits: 0.0,
                    },
                },
            ],
            period_start: now - 2 * week_ms,
            period_end: now - week_ms,
        },
        EarningsDistributionRecord {
            id: "dist-2".to_string(),
            pool_id,
            distributed_at: now - 2 * week_ms,
            total_credits: 380.25,
            pool_fee: 19.01,
            member_payouts: vec![
                MemberPayout {
                    worker_id: "worker-owner".to_string(),
                    credits: 112.00,
                    contribution_percent: 31.0,
                    breakdown: PayoutBreakdown {
                        compute_credits: 75.00,
                        uptime_credits: 26.00,
                        reputation_credits: 11.00,
                        other_credits: 0.0,
                    },
                },
            ],
            period_start: now - 3 * week_ms,
            period_end: now - 2 * week_ms,
        },
    ])
}

/// Get member earnings for a pool
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_member_pool_earnings(
    pool_id: String,
    worker_id: Option<String>,
    _state: State<'_, AppState>,
) -> Result<MemberContribution, String> {
    Ok(MemberContribution {
        total_compute_seconds: 172800,
        total_jobs: 860,
        successful_jobs: 855,
        failed_jobs: 5,
        total_credits_earned: 325.75,
        pending_credits: 28.00,
        uptime_percent: 75.0,
        avg_response_ms: 180,
        jobs_today: 18,
        compute_today_seconds: 4500,
    })
}

// =============================================================================
// Helper Functions
// =============================================================================

/// Generate mock pool listings for development
fn generate_mock_pool_listings() -> Vec<PoolListing> {
    vec![
        PoolListing {
            id: "pool-1".to_string(),
            name: "GPU Miners United".to_string(),
            description: "A collaborative pool for GPU workers. We specialize in fast image generation with a mix of high-end and mid-range GPUs.".to_string(),
            avatar_url: None,
            member_count: 24,
            online_member_count: 12,
            reputation_score: 87.5,
            total_jobs: 15420,
            is_verified: true,
            tags: vec!["fast".to_string(), "reliable".to_string(), "sdxl".to_string()],
            pool_fee_percent: 5.0,
            require_approval: false,
            min_reputation_to_join: 0.0,
        },
        PoolListing {
            id: "pool-2".to_string(),
            name: "SDXL Specialists".to_string(),
            description: "High-end GPUs for SDXL workloads. Premium quality, fast turnaround. 4080+ GPUs only.".to_string(),
            avatar_url: None,
            member_count: 8,
            online_member_count: 5,
            reputation_score: 92.0,
            total_jobs: 8750,
            is_verified: true,
            tags: vec!["sdxl".to_string(), "premium".to_string(), "fast".to_string()],
            pool_fee_percent: 3.0,
            require_approval: true,
            min_reputation_to_join: 75.0,
        },
        PoolListing {
            id: "pool-3".to_string(),
            name: "Budget Friendly Compute".to_string(),
            description: "Affordable GPU pool for everyone. Low fees, welcoming community. Great for beginners!".to_string(),
            avatar_url: None,
            member_count: 45,
            online_member_count: 28,
            reputation_score: 78.5,
            total_jobs: 32100,
            is_verified: false,
            tags: vec!["budget".to_string(), "beginner-friendly".to_string()],
            pool_fee_percent: 2.0,
            require_approval: false,
            min_reputation_to_join: 0.0,
        },
        PoolListing {
            id: "pool-4".to_string(),
            name: "FLUX Masters".to_string(),
            description: "Dedicated to FLUX model generation. 24GB+ VRAM required. Enterprise contracts welcome.".to_string(),
            avatar_url: None,
            member_count: 6,
            online_member_count: 4,
            reputation_score: 95.0,
            total_jobs: 4200,
            is_verified: true,
            tags: vec!["flux".to_string(), "enterprise".to_string(), "premium".to_string()],
            pool_fee_percent: 4.0,
            require_approval: true,
            min_reputation_to_join: 85.0,
        },
        PoolListing {
            id: "pool-5".to_string(),
            name: "24/7 Reliable Workers".to_string(),
            description: "Always-on pool with guaranteed uptime. Perfect for consistent workloads and enterprise clients.".to_string(),
            avatar_url: None,
            member_count: 18,
            online_member_count: 16,
            reputation_score: 89.5,
            total_jobs: 22500,
            is_verified: true,
            tags: vec!["reliable".to_string(), "uptime".to_string(), "enterprise".to_string()],
            pool_fee_percent: 5.0,
            require_approval: true,
            min_reputation_to_join: 70.0,
        },
    ]
}
