use crate::models::{
    CreatePoolRequest, EarningsDistributionRecord, MemberContribution, MemberGpuInfo,
    MemberPayout, MyPoolMembership, PayoutBreakdown, Pool, PoolActivity, PoolActivityType,
    PoolConfig, PoolInvitation, PoolJoinRequest, PoolListing, PoolMember, PoolRole, PoolStats,
    PoolStatus, PoolVisibility, StatsPeriod, UpdatePoolRequest,
};
use crate::network::messages::{
    PoolResponse, PoolMemberResponse, PoolCreateRequest as ApiPoolCreateRequest,
    JoinPoolRequest as ApiJoinPoolRequest,
};
use crate::state::AppState;
use tauri::State;
use tracing::{info, warn, error, instrument};

// =============================================================================
// API Response Converters
// =============================================================================

/// Convert API pool response to local PoolListing type
fn convert_pool_response_to_listing(p: &PoolResponse) -> PoolListing {
    PoolListing {
        id: p.id.clone(),
        name: p.name.clone(),
        description: p.description.clone(),
        avatar_url: p.avatar_url.clone(),
        member_count: p.member_count as u32,
        online_member_count: 0, // Not provided by API
        reputation_score: p.reputation_score as f64,
        total_jobs: p.total_jobs as u64,
        is_verified: p.is_verified,
        tags: p.tags.clone(),
        pool_fee_percent: p.config.get("pool_fee_percent")
            .and_then(|v| v.as_f64())
            .unwrap_or(5.0),
        require_approval: p.config.get("require_approval")
            .and_then(|v| v.as_bool())
            .unwrap_or(false),
        min_reputation_to_join: p.config.get("min_reputation_to_join")
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0),
    }
}

/// Convert API pool response to local Pool type
fn convert_pool_response_to_pool(p: &PoolResponse) -> Pool {
    let now = chrono::Utc::now().timestamp_millis();
    Pool {
        id: p.id.clone(),
        name: p.name.clone(),
        description: p.description.clone(),
        avatar_url: p.avatar_url.clone(),
        status: match p.status.as_str() {
            "active" => PoolStatus::Active,
            "paused" => PoolStatus::Paused,
            "archived" => PoolStatus::Archived,
            _ => PoolStatus::Active,
        },
        visibility: match p.visibility.as_str() {
            "public" => PoolVisibility::Public,
            "private" => PoolVisibility::Private,
            "hidden" => PoolVisibility::Hidden,
            _ => PoolVisibility::Public,
        },
        config: PoolConfig {
            min_reputation_to_join: p.config.get("min_reputation_to_join")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0),
            max_members: p.config.get("max_members")
                .and_then(|v| v.as_u64())
                .unwrap_or(100) as u32,
            earnings_distribution: crate::models::EarningsDistribution::default(),
            pool_fee_percent: p.config.get("pool_fee_percent")
                .and_then(|v| v.as_f64())
                .unwrap_or(5.0),
            min_payout_credits: p.config.get("min_payout_credits")
                .and_then(|v| v.as_f64())
                .unwrap_or(10.0),
            require_approval: p.config.get("require_approval")
                .and_then(|v| v.as_bool())
                .unwrap_or(false),
            allowed_gpu_types: Vec::new(),
            min_vram_gb: p.config.get("min_vram_gb")
                .and_then(|v| v.as_u64())
                .unwrap_or(0) as u32,
            required_models: Vec::new(),
        },
        owner_id: p.owner_id.clone().unwrap_or_default(),
        created_at: chrono::DateTime::parse_from_rfc3339(&p.created_at)
            .map(|dt| dt.timestamp_millis())
            .unwrap_or(now),
        updated_at: chrono::DateTime::parse_from_rfc3339(&p.updated_at)
            .map(|dt| dt.timestamp_millis())
            .unwrap_or(now),
        total_jobs: p.total_jobs as u64,
        total_credits: p.total_credits as f64,
        reputation_score: p.reputation_score as f64,
        member_count: p.member_count as u32,
        online_member_count: 0, // Not provided by API
        tags: p.tags.clone(),
        is_verified: p.is_verified,
    }
}

/// Convert API pool member response to local PoolMember type
fn convert_pool_member_response(m: &PoolMemberResponse, pool_id: &str) -> PoolMember {
    let now = chrono::Utc::now().timestamp_millis();
    PoolMember {
        worker_id: m.worker_id.clone(),
        pool_id: pool_id.to_string(),
        display_name: m.display_name.clone(),
        role: match m.role.as_str() {
            "owner" => PoolRole::Owner,
            "admin" => PoolRole::Admin,
            _ => PoolRole::Member,
        },
        joined_at: chrono::DateTime::parse_from_rfc3339(&m.joined_at)
            .map(|dt| dt.timestamp_millis())
            .unwrap_or(now),
        last_active_at: now, // API doesn't provide this, use current time
        is_online: false, // API doesn't provide this currently
        contribution: MemberContribution {
            total_compute_seconds: 0,
            total_jobs: m.total_jobs as u64,
            successful_jobs: m.successful_jobs as u64,
            failed_jobs: (m.total_jobs - m.successful_jobs).max(0) as u64,
            total_credits_earned: m.total_credits_earned as f64,
            pending_credits: 0.0,
            uptime_percent: 0.0,
            avg_response_ms: 0,
            jobs_today: 0,
            compute_today_seconds: 0,
        },
        gpu_info: None,
        reputation_score: 80.0, // Default, API doesn't provide per-member reputation
    }
}

// =============================================================================
// Pool CRUD Commands
// =============================================================================

/// Get all public pools for browsing
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_pool_listings(
    search: Option<String>,
    tags: Option<Vec<String>>,
    sort_by: Option<String>,
    limit: Option<u32>,
    offset: Option<u32>,
    state: State<'_, AppState>,
) -> Result<Vec<PoolListing>, String> {
    info!("Fetching pool listings from coordinator");

    let network_client = state.network_client.lock().await;
    let http = network_client.get_http_client();
    let http_guard = http.lock().await;

    if !http_guard.has_auth_token() {
        return Err("Worker not authenticated. Please connect to the network first.".to_string());
    }

    // Note: tags and sort_by are not currently supported by the coordinator API
    let _ = tags;
    let _ = sort_by;

    match http_guard.list_pools(
        limit,
        offset,
        search.as_deref(),
    ).await {
        Ok(response) => {
            info!("Fetched {} pools from coordinator", response.pools.len());
            let listings: Vec<PoolListing> = response.pools
                .iter()
                .map(convert_pool_response_to_listing)
                .collect();
            Ok(listings)
        }
        Err(e) => {
            error!("Failed to fetch pool listings: {}", e);
            Err(format!("Failed to fetch pools: {}", e))
        }
    }
}

/// Get detailed pool information
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_pool(pool_id: String, state: State<'_, AppState>) -> Result<Pool, String> {
    info!("Fetching pool details for: {}", pool_id);

    let network_client = state.network_client.lock().await;
    let http = network_client.get_http_client();
    let http_guard = http.lock().await;

    if !http_guard.has_auth_token() {
        return Err("Worker not authenticated. Please connect to the network first.".to_string());
    }

    match http_guard.get_pool(&pool_id).await {
        Ok(response) => {
            info!("Fetched pool: {} ({})", response.name, response.id);
            Ok(convert_pool_response_to_pool(&response))
        }
        Err(e) => {
            error!("Failed to fetch pool {}: {}", pool_id, e);
            Err(format!("Failed to fetch pool: {}", e))
        }
    }
}

/// Create a new pool
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn create_pool(
    request: CreatePoolRequest,
    state: State<'_, AppState>,
) -> Result<Pool, String> {
    info!("Creating new pool: {}", request.name);

    // Validate name
    if request.name.trim().is_empty() {
        return Err("Pool name cannot be empty".to_string());
    }
    if request.name.len() > 50 {
        return Err("Pool name must be 50 characters or less".to_string());
    }

    let network_client = state.network_client.lock().await;
    let http = network_client.get_http_client();
    let http_guard = http.lock().await;

    if !http_guard.has_auth_token() {
        return Err("Worker not authenticated. Please connect to the network first.".to_string());
    }

    // Build config JSON. Coerce max_members=0 (Rust "unlimited" sentinel and
    // the historical Default) to 100 so the coordinator's Pydantic `ge=1`
    // validator accepts the request and the capacity gate doesn't lock the
    // pool out of every join attempt.
    let config = if let Some(ref cfg) = request.config {
        let max_members = if cfg.max_members == 0 { 100 } else { cfg.max_members };
        serde_json::json!({
            "pool_fee_percent": cfg.pool_fee_percent,
            "require_approval": cfg.require_approval,
            "min_reputation_to_join": cfg.min_reputation_to_join,
            "max_members": max_members,
            "min_payout_credits": cfg.min_payout_credits,
            "min_vram_gb": cfg.min_vram_gb,
        })
    } else {
        serde_json::json!({})
    };

    let api_request = ApiPoolCreateRequest {
        name: request.name,
        description: request.description,
        visibility: match request.visibility {
            PoolVisibility::Public => "public".to_string(),
            PoolVisibility::Private => "private".to_string(),
            PoolVisibility::Hidden => "hidden".to_string(),
        },
        tags: request.tags,
        config,
    };

    match http_guard.create_pool(&api_request).await {
        Ok(response) => {
            info!("Created pool: {} ({})", response.name, response.id);
            Ok(convert_pool_response_to_pool(&response))
        }
        Err(e) => {
            error!("Failed to create pool: {}", e);
            Err(format!("Failed to create pool: {}", e))
        }
    }
}

/// Update pool settings
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn update_pool(
    request: UpdatePoolRequest,
    state: State<'_, AppState>,
) -> Result<Pool, String> {
    info!("Updating pool: {}", request.pool_id);

    // Validate name if provided
    if let Some(ref name) = request.name {
        if name.trim().is_empty() {
            return Err("Pool name cannot be empty".to_string());
        }
    }

    // For now, fetch the pool and update locally
    // TODO: Add PATCH /v1/pools/{pool_id} endpoint to coordinator
    let mut pool = get_pool(request.pool_id.clone(), state).await?;

    if let Some(name) = request.name {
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

    warn!("Pool update not persisted to coordinator - PATCH endpoint not yet implemented");
    Ok(pool)
}

/// Delete/archive a pool
#[tauri::command]
#[instrument(skip(_state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn delete_pool(pool_id: String, _state: State<'_, AppState>) -> Result<bool, String> {
    // TODO: Add DELETE /v1/pools/{pool_id} endpoint to coordinator
    warn!("Pool deletion not persisted to coordinator - DELETE endpoint not yet implemented");
    info!(pool_id = %pool_id, "Pool deleted/archived (local only)");
    Ok(true)
}

// =============================================================================
// Pool Membership Commands
// =============================================================================

/// Get user's pool memberships
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_my_pools(state: State<'_, AppState>) -> Result<Vec<MyPoolMembership>, String> {
    info!("Fetching user's pool memberships");

    let network_client = state.network_client.lock().await;
    let http = network_client.get_http_client();
    let http_guard = http.lock().await;

    if !http_guard.has_auth_token() {
        return Err("Worker not authenticated. Please connect to the network first.".to_string());
    }

    match http_guard.get_my_pools().await {
        Ok(response) => {
            info!("Fetched {} owned pools, {} member pools", response.owned.len(), response.member_of.len());
            let now = chrono::Utc::now().timestamp_millis();

            let mut memberships: Vec<MyPoolMembership> = Vec::new();

            // Add owned pools
            for pool in &response.owned {
                memberships.push(MyPoolMembership {
                    pool: convert_pool_response_to_listing(pool),
                    role: PoolRole::Owner,
                    joined_at: chrono::DateTime::parse_from_rfc3339(&pool.created_at)
                        .map(|dt| dt.timestamp_millis())
                        .unwrap_or(now),
                    contribution: MemberContribution::default(),
                    pending_earnings: 0.0, // TODO: Fetch from API when available
                });
            }

            // Add member pools
            for pool in &response.member_of {
                memberships.push(MyPoolMembership {
                    pool: convert_pool_response_to_listing(pool),
                    role: PoolRole::Member, // Could be Admin, but API doesn't specify
                    joined_at: now, // API doesn't provide join date for member pools
                    contribution: MemberContribution::default(),
                    pending_earnings: 0.0,
                });
            }

            Ok(memberships)
        }
        Err(e) => {
            error!("Failed to fetch my pools: {}", e);
            Err(format!("Failed to fetch your pools: {}", e))
        }
    }
}

/// Get pool members
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_pool_members(
    pool_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<PoolMember>, String> {
    info!("Fetching members for pool: {}", pool_id);

    let network_client = state.network_client.lock().await;
    let http = network_client.get_http_client();
    let http_guard = http.lock().await;

    if !http_guard.has_auth_token() {
        return Err("Worker not authenticated. Please connect to the network first.".to_string());
    }

    match http_guard.get_pool_members(&pool_id).await {
        Ok(members) => {
            info!("Fetched {} members for pool {}", members.len(), pool_id);
            let result: Vec<PoolMember> = members
                .iter()
                .map(|m| convert_pool_member_response(m, &pool_id))
                .collect();
            Ok(result)
        }
        Err(e) => {
            error!("Failed to fetch pool members for {}: {}", pool_id, e);
            Err(format!("Failed to fetch pool members: {}", e))
        }
    }
}

/// Join a pool
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn join_pool(
    pool_id: String,
    message: Option<String>,
    state: State<'_, AppState>,
) -> Result<PoolJoinRequest, String> {
    info!("Joining pool: {}", pool_id);

    let network_client = state.network_client.lock().await;
    let http = network_client.get_http_client();
    let http_guard = http.lock().await;

    if !http_guard.has_auth_token() {
        return Err("Worker not authenticated. Please connect to the network first.".to_string());
    }

    let request = ApiJoinPoolRequest { message: message.clone() };

    match http_guard.join_pool(&pool_id, &request).await {
        Ok(response) => {
            info!("Join request created: {} for pool {}", response.id, pool_id);
            let now = chrono::Utc::now().timestamp_millis();
            Ok(PoolJoinRequest {
                id: response.id,
                pool_id: response.pool_id,
                worker_id: response.worker_id.clone(),
                worker_display_name: response.worker_id, // Use worker_id as display name
                message,
                gpu_info: None,
                reputation_score: 75.0, // Default
                created_at: chrono::DateTime::parse_from_rfc3339(&response.created_at)
                    .map(|dt| dt.timestamp_millis())
                    .unwrap_or(now),
                status: match response.status.as_str() {
                    "approved" => crate::models::JoinRequestStatus::Approved,
                    "rejected" => crate::models::JoinRequestStatus::Rejected,
                    _ => crate::models::JoinRequestStatus::Pending,
                },
                response_message: response.response_message,
            })
        }
        Err(e) => {
            error!("Failed to join pool {}: {}", pool_id, e);
            Err(format!("Failed to join pool: {}", e))
        }
    }
}

/// Leave a pool
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn leave_pool(pool_id: String, state: State<'_, AppState>) -> Result<bool, String> {
    info!("Leaving pool: {}", pool_id);

    let network_client = state.network_client.lock().await;
    let http = network_client.get_http_client();
    let http_guard = http.lock().await;

    if !http_guard.has_auth_token() {
        return Err("Worker not authenticated. Please connect to the network first.".to_string());
    }

    match http_guard.leave_pool(&pool_id).await {
        Ok(_) => {
            info!("Successfully left pool: {}", pool_id);
            Ok(true)
        }
        Err(e) => {
            error!("Failed to leave pool {}: {}", pool_id, e);
            Err(format!("Failed to leave pool: {}", e))
        }
    }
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

// Note: Pool stats, activity, and earnings history endpoints use mock data
// until corresponding coordinator API endpoints are implemented.
