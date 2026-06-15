"""
Pool endpoints for worker collaboration.
"""

from datetime import datetime, timedelta
from typing import Optional, List
from uuid import UUID

from fastapi import APIRouter, Query, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select, func, and_, or_

from shared.models import (
    Pool,
    PoolMember,
    PoolJoinRequest,
    PoolInvitation,
    Worker,
    PoolStatus,
    PoolVisibility,
    PoolRole,
    JoinRequestStatus,
)
from shared.constants import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE

from services.api.dependencies import DbSession, CurrentWorker

router = APIRouter()


# =============================================================================
# Request/Response Models
# =============================================================================

class PoolConfig(BaseModel):
    """Pool configuration."""
    min_reputation: int = Field(default=0, ge=0, le=1000)
    fee_percent: float = Field(default=5.0, ge=0, le=50)
    distribution_method: str = Field(default="contribution")  # equal, contribution, reputation
    auto_accept_members: bool = Field(default=False)
    max_members: int = Field(default=100, ge=1, le=1000)


class PoolCreate(BaseModel):
    """Request to create a new pool."""
    name: str = Field(..., min_length=3, max_length=100)
    description: str = Field(default="", max_length=1000)
    visibility: PoolVisibility = Field(default=PoolVisibility.PUBLIC)
    tags: List[str] = Field(default=[])
    config: PoolConfig = Field(default_factory=PoolConfig)


class PoolUpdate(BaseModel):
    """Request to update a pool."""
    name: Optional[str] = Field(None, min_length=3, max_length=100)
    description: Optional[str] = Field(None, max_length=1000)
    visibility: Optional[PoolVisibility] = None
    status: Optional[PoolStatus] = None
    tags: Optional[List[str]] = None
    config: Optional[PoolConfig] = None


class PoolMemberResponse(BaseModel):
    """Response for pool member."""
    id: UUID
    worker_id: UUID
    role: PoolRole
    display_name: str
    joined_at: datetime
    total_jobs: int
    successful_jobs: int
    total_credits_earned: int
    worker_name: Optional[str] = None
    worker_is_online: bool = False

    class Config:
        from_attributes = True


class PoolResponse(BaseModel):
    """Response for pool details."""
    id: UUID
    name: str
    description: str
    avatar_url: Optional[str]
    status: PoolStatus
    visibility: PoolVisibility
    owner_id: Optional[UUID]
    is_verified: bool
    tags: List[str]
    config: dict
    total_jobs: int
    total_credits: int
    reputation_score: int
    member_count: int
    created_at: datetime
    updated_at: datetime
    is_member: bool = False
    member_role: Optional[PoolRole] = None

    class Config:
        from_attributes = True


class PoolListResponse(BaseModel):
    """Response for pool list."""
    pools: List[PoolResponse]
    total: int
    limit: int
    offset: int


class JoinRequestCreate(BaseModel):
    """Request to join a pool."""
    message: Optional[str] = Field(None, max_length=500)


class JoinRequestResponse(BaseModel):
    """Response for join request."""
    id: UUID
    pool_id: UUID
    worker_id: UUID
    message: Optional[str]
    status: JoinRequestStatus
    response_message: Optional[str]
    created_at: datetime
    responded_at: Optional[datetime]

    class Config:
        from_attributes = True


class MyPoolsResponse(BaseModel):
    """Response for worker's pools."""
    owned: List[PoolResponse]
    member_of: List[PoolResponse]
    pending_requests: List[JoinRequestResponse]


# =============================================================================
# Pool CRUD Endpoints
# =============================================================================

@router.get("", response_model=PoolListResponse)
async def list_pools(
    db: DbSession,
    status: Optional[PoolStatus] = None,
    visibility: Optional[PoolVisibility] = None,
    search: Optional[str] = None,
    tag: Optional[str] = None,
    limit: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
):
    """
    List all public pools.

    Pools can be filtered by status, visibility, search term, and tags.
    """
    query = select(Pool).where(
        or_(
            Pool.visibility == PoolVisibility.PUBLIC,
            Pool.visibility == PoolVisibility.PRIVATE,
        )
    )

    if status:
        query = query.where(Pool.status == status)
    else:
        query = query.where(Pool.status == PoolStatus.ACTIVE)

    if visibility:
        query = query.where(Pool.visibility == visibility)

    if search:
        query = query.where(
            or_(
                Pool.name.ilike(f"%{search}%"),
                Pool.description.ilike(f"%{search}%"),
            )
        )

    if tag:
        query = query.where(Pool.tags.contains([tag]))

    # Get total count
    count_query = select(func.count()).select_from(query.subquery())
    count_result = await db.execute(count_query)
    total = count_result.scalar() or 0

    # Order and paginate
    query = query.order_by(Pool.member_count.desc(), Pool.reputation_score.desc())
    query = query.offset(offset).limit(limit)

    result = await db.execute(query)
    pools = result.scalars().all()

    return PoolListResponse(
        pools=[PoolResponse.model_validate(p) for p in pools],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=PoolResponse)
async def create_pool(
    data: PoolCreate,
    worker: CurrentWorker,
    db: DbSession,
):
    """
    Create a new pool.

    The creating worker becomes the owner and first member.
    """
    # Check if pool name is already taken
    existing = await db.execute(
        select(Pool).where(Pool.name == data.name)
    )
    if existing.scalar():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pool name already exists",
        )

    # Create the pool
    pool = Pool(
        name=data.name,
        description=data.description,
        visibility=data.visibility,
        owner_id=worker.id,
        tags=data.tags,
        config=data.config.model_dump(),
        member_count=1,
    )
    db.add(pool)
    await db.flush()

    # Add owner as first member
    member = PoolMember(
        pool_id=pool.id,
        worker_id=worker.id,
        role=PoolRole.OWNER,
        display_name=worker.gpu_name or "Owner",
    )
    db.add(member)

    await db.commit()
    await db.refresh(pool)

    response = PoolResponse.model_validate(pool)
    response.is_member = True
    response.member_role = PoolRole.OWNER
    return response


@router.get("/{pool_id}", response_model=PoolResponse)
async def get_pool(
    pool_id: UUID,
    worker: CurrentWorker,
    db: DbSession,
):
    """Get pool details."""
    pool = await db.get(Pool, pool_id)
    if not pool:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pool not found",
        )

    # Check if hidden
    if pool.visibility == PoolVisibility.HIDDEN:
        # Only members can see hidden pools
        membership = await db.execute(
            select(PoolMember).where(
                PoolMember.pool_id == pool_id,
                PoolMember.worker_id == worker.id,
            )
        )
        if not membership.scalar():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Pool not found",
            )

    # Check membership
    membership = await db.execute(
        select(PoolMember).where(
            PoolMember.pool_id == pool_id,
            PoolMember.worker_id == worker.id,
        )
    )
    member = membership.scalar()

    response = PoolResponse.model_validate(pool)
    response.is_member = member is not None
    response.member_role = member.role if member else None
    return response


@router.patch("/{pool_id}", response_model=PoolResponse)
async def update_pool(
    pool_id: UUID,
    data: PoolUpdate,
    worker: CurrentWorker,
    db: DbSession,
):
    """
    Update pool settings.

    Only pool owner or admin can update the pool.
    """
    pool = await db.get(Pool, pool_id)
    if not pool:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pool not found",
        )

    # Check permissions
    membership = await db.execute(
        select(PoolMember).where(
            PoolMember.pool_id == pool_id,
            PoolMember.worker_id == worker.id,
            PoolMember.role.in_([PoolRole.OWNER, PoolRole.ADMIN]),
        )
    )
    if not membership.scalar():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You don't have permission to update this pool",
        )

    # Update fields
    if data.name is not None:
        # Check if name is taken
        existing = await db.execute(
            select(Pool).where(Pool.name == data.name, Pool.id != pool_id)
        )
        if existing.scalar():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Pool name already exists",
            )
        pool.name = data.name

    if data.description is not None:
        pool.description = data.description
    if data.visibility is not None:
        pool.visibility = data.visibility
    if data.status is not None:
        pool.status = data.status
    if data.tags is not None:
        pool.tags = data.tags
    if data.config is not None:
        pool.config = data.config.model_dump()

    await db.commit()
    await db.refresh(pool)

    response = PoolResponse.model_validate(pool)
    response.is_member = True
    response.member_role = PoolRole.OWNER
    return response


@router.delete("/{pool_id}")
async def delete_pool(
    pool_id: UUID,
    worker: CurrentWorker,
    db: DbSession,
):
    """
    Delete a pool.

    Only the pool owner can delete the pool.
    """
    pool = await db.get(Pool, pool_id)
    if not pool:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pool not found",
        )

    if pool.owner_id != worker.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the pool owner can delete the pool",
        )

    await db.delete(pool)
    await db.commit()

    return {"message": "Pool deleted successfully"}


# =============================================================================
# Membership Endpoints
# =============================================================================

@router.get("/{pool_id}/members", response_model=List[PoolMemberResponse])
async def list_pool_members(
    pool_id: UUID,
    db: DbSession,
    limit: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
):
    """List members of a pool."""
    pool = await db.get(Pool, pool_id)
    if not pool:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pool not found",
        )

    query = (
        select(PoolMember, Worker)
        .join(Worker, PoolMember.worker_id == Worker.id)
        .where(PoolMember.pool_id == pool_id)
        .order_by(PoolMember.role, PoolMember.total_credits_earned.desc())
        .offset(offset)
        .limit(limit)
    )

    result = await db.execute(query)
    rows = result.all()

    members = []
    for member, worker_model in rows:
        response = PoolMemberResponse.model_validate(member)
        response.worker_name = worker_model.gpu_name
        response.worker_is_online = worker_model.is_online
        members.append(response)

    return members


@router.post("/{pool_id}/join", response_model=JoinRequestResponse)
async def join_pool(
    pool_id: UUID,
    data: JoinRequestCreate,
    worker: CurrentWorker,
    db: DbSession,
):
    """
    Request to join a pool.

    If the pool has auto_accept_members enabled, the worker is added immediately.
    Otherwise, a join request is created for the pool admins to review.
    """
    pool = await db.get(Pool, pool_id)
    if not pool:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pool not found",
        )

    if pool.status != PoolStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pool is not accepting new members",
        )

    # Check if already a member
    existing_member = await db.execute(
        select(PoolMember).where(
            PoolMember.pool_id == pool_id,
            PoolMember.worker_id == worker.id,
        )
    )
    if existing_member.scalar():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You are already a member of this pool",
        )

    # Check if there's a pending request
    existing_request = await db.execute(
        select(PoolJoinRequest).where(
            PoolJoinRequest.pool_id == pool_id,
            PoolJoinRequest.worker_id == worker.id,
            PoolJoinRequest.status == JoinRequestStatus.PENDING,
        )
    )
    if existing_request.scalar():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You already have a pending join request",
        )

    # Check reputation requirement
    config = pool.config or {}
    min_reputation = config.get("min_reputation", 0)
    if worker.reputation_score < min_reputation:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Minimum reputation {min_reputation} required to join this pool",
        )

    # Check member limit. max_members == 0 is treated as "unlimited" to be
    # defensive against legacy/Rust-default configs that stored a 0 sentinel
    # (which would otherwise lock every applicant out with "at maximum
    # capacity").
    max_members = config.get("max_members", 100)
    if max_members and pool.member_count >= max_members:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pool is at maximum capacity",
        )

    # Create join request
    join_request = PoolJoinRequest(
        pool_id=pool_id,
        worker_id=worker.id,
        message=data.message,
    )

    # Auto-accept if enabled
    if config.get("auto_accept_members", False):
        join_request.status = JoinRequestStatus.APPROVED
        join_request.responded_at = datetime.utcnow()

        # Add as member
        member = PoolMember(
            pool_id=pool_id,
            worker_id=worker.id,
            role=PoolRole.MEMBER,
            display_name=worker.gpu_name or "Member",
        )
        db.add(member)

        # Update member count
        pool.member_count += 1

    db.add(join_request)
    await db.commit()
    await db.refresh(join_request)

    return JoinRequestResponse.model_validate(join_request)


@router.delete("/{pool_id}/leave")
async def leave_pool(
    pool_id: UUID,
    worker: CurrentWorker,
    db: DbSession,
):
    """Leave a pool."""
    pool = await db.get(Pool, pool_id)
    if not pool:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pool not found",
        )

    membership = await db.execute(
        select(PoolMember).where(
            PoolMember.pool_id == pool_id,
            PoolMember.worker_id == worker.id,
        )
    )
    member = membership.scalar()

    if not member:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You are not a member of this pool",
        )

    if member.role == PoolRole.OWNER:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pool owner cannot leave. Transfer ownership first or delete the pool.",
        )

    await db.delete(member)
    pool.member_count = max(0, pool.member_count - 1)
    await db.commit()

    return {"message": "Successfully left pool"}


# =============================================================================
# Join Request Management
# =============================================================================

@router.get("/{pool_id}/requests", response_model=List[JoinRequestResponse])
async def list_join_requests(
    pool_id: UUID,
    worker: CurrentWorker,
    db: DbSession,
    status_filter: Optional[JoinRequestStatus] = None,
):
    """
    List join requests for a pool.

    Only pool owner or admin can view requests.
    """
    pool = await db.get(Pool, pool_id)
    if not pool:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pool not found",
        )

    # Check permissions
    membership = await db.execute(
        select(PoolMember).where(
            PoolMember.pool_id == pool_id,
            PoolMember.worker_id == worker.id,
            PoolMember.role.in_([PoolRole.OWNER, PoolRole.ADMIN]),
        )
    )
    if not membership.scalar():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You don't have permission to view join requests",
        )

    query = select(PoolJoinRequest).where(PoolJoinRequest.pool_id == pool_id)
    if status_filter:
        query = query.where(PoolJoinRequest.status == status_filter)
    else:
        query = query.where(PoolJoinRequest.status == JoinRequestStatus.PENDING)

    query = query.order_by(PoolJoinRequest.created_at.desc())

    result = await db.execute(query)
    requests = result.scalars().all()

    return [JoinRequestResponse.model_validate(r) for r in requests]


@router.post("/{pool_id}/requests/{request_id}/approve")
async def approve_join_request(
    pool_id: UUID,
    request_id: UUID,
    worker: CurrentWorker,
    db: DbSession,
):
    """Approve a join request."""
    pool = await db.get(Pool, pool_id)
    if not pool:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pool not found",
        )

    # Check permissions
    membership = await db.execute(
        select(PoolMember).where(
            PoolMember.pool_id == pool_id,
            PoolMember.worker_id == worker.id,
            PoolMember.role.in_([PoolRole.OWNER, PoolRole.ADMIN]),
        )
    )
    if not membership.scalar():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You don't have permission to approve requests",
        )

    # Get the request
    join_request = await db.get(PoolJoinRequest, request_id)
    if not join_request or join_request.pool_id != pool_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Join request not found",
        )

    if join_request.status != JoinRequestStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Request is no longer pending",
        )

    # Approve and add member
    join_request.status = JoinRequestStatus.APPROVED
    join_request.responded_at = datetime.utcnow()
    join_request.responded_by = worker.id

    # Get requester info
    requester = await db.get(Worker, join_request.worker_id)

    member = PoolMember(
        pool_id=pool_id,
        worker_id=join_request.worker_id,
        role=PoolRole.MEMBER,
        display_name=requester.gpu_name if requester else "Member",
    )
    db.add(member)

    pool.member_count += 1

    await db.commit()

    return {"message": "Join request approved"}


@router.post("/{pool_id}/requests/{request_id}/reject")
async def reject_join_request(
    pool_id: UUID,
    request_id: UUID,
    worker: CurrentWorker,
    db: DbSession,
    response_message: Optional[str] = None,
):
    """Reject a join request."""
    pool = await db.get(Pool, pool_id)
    if not pool:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pool not found",
        )

    # Check permissions
    membership = await db.execute(
        select(PoolMember).where(
            PoolMember.pool_id == pool_id,
            PoolMember.worker_id == worker.id,
            PoolMember.role.in_([PoolRole.OWNER, PoolRole.ADMIN]),
        )
    )
    if not membership.scalar():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You don't have permission to reject requests",
        )

    # Get the request
    join_request = await db.get(PoolJoinRequest, request_id)
    if not join_request or join_request.pool_id != pool_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Join request not found",
        )

    if join_request.status != JoinRequestStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Request is no longer pending",
        )

    join_request.status = JoinRequestStatus.REJECTED
    join_request.responded_at = datetime.utcnow()
    join_request.responded_by = worker.id
    join_request.response_message = response_message

    await db.commit()

    return {"message": "Join request rejected"}


# =============================================================================
# Worker's Pools
# =============================================================================

@router.get("/me/memberships", response_model=MyPoolsResponse)
async def get_my_pools(
    worker: CurrentWorker,
    db: DbSession,
):
    """
    Get pools the current worker is a member of.

    Returns owned pools, pools where the worker is a member, and pending join requests.
    """
    # Get owned pools
    owned_result = await db.execute(
        select(Pool).where(Pool.owner_id == worker.id)
    )
    owned_pools = owned_result.scalars().all()

    # Get pools where member (not owner)
    member_result = await db.execute(
        select(Pool)
        .join(PoolMember, PoolMember.pool_id == Pool.id)
        .where(
            PoolMember.worker_id == worker.id,
            Pool.owner_id != worker.id,
        )
    )
    member_pools = member_result.scalars().all()

    # Get pending requests
    requests_result = await db.execute(
        select(PoolJoinRequest).where(
            PoolJoinRequest.worker_id == worker.id,
            PoolJoinRequest.status == JoinRequestStatus.PENDING,
        )
    )
    pending_requests = requests_result.scalars().all()

    return MyPoolsResponse(
        owned=[PoolResponse.model_validate(p) for p in owned_pools],
        member_of=[PoolResponse.model_validate(p) for p in member_pools],
        pending_requests=[JoinRequestResponse.model_validate(r) for r in pending_requests],
    )
