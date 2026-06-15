"""
Worker registration and profile management endpoints.
"""

import logging
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select, or_

from shared.models import Worker, Job
from shared.models.job import JobStatus
from shared.schemas import (
    WorkerRegister,
    WorkerResponse,
    WorkerEarnings,
    WorkerStatusUpdate,
    WorkerJobSummary,
    WorkerJobHistoryResponse,
    WorkerQueueResponse,
)

from services.api.dependencies import DbSession, CurrentWorker
from services.api.security import generate_worker_token

logger = logging.getLogger(__name__)

router = APIRouter()


# =============================================================================
# Schemas for available jobs
# =============================================================================

class AvailableJob(BaseModel):
    """Job visible to workers in the queue."""
    id: str
    model: str
    width: int
    height: int
    steps: int
    cfg_scale: float
    sampler: str
    is_nsfw: bool
    estimated_credits: int
    created_at: str
    character_id: Optional[str] = None

    class Config:
        from_attributes = True


class AvailableJobsResponse(BaseModel):
    """Response for available jobs endpoint."""
    jobs: list[AvailableJob]
    total: int


class ModelQueueInfo(BaseModel):
    """Queue information for a specific model."""
    model: str
    pending_jobs: int
    avg_credits: float
    estimated_wait_seconds: int


class QueueStatsResponse(BaseModel):
    """Queue statistics visible to workers."""
    total_pending: int
    total_processing: int
    models: list[ModelQueueInfo]
    workers_online: int
    workers_available: int


@router.post("/register", response_model=dict, status_code=status.HTTP_201_CREATED)
async def register_worker(
    data: WorkerRegister,
    db: DbSession,
):
    """
    Register a new worker node.

    Returns the authentication token which should be stored securely.
    The token cannot be retrieved again after this response.
    """
    # Check if node_id already exists
    result = await db.execute(
        select(Worker).where(Worker.node_id == data.node_id)
    )
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Node ID already registered",
        )

    # Generate auth token
    token, token_hash = generate_worker_token()

    # Create worker
    worker = Worker(
        node_id=data.node_id,
        auth_token_hash=token_hash,
        gpu_name=data.gpu_name,
        gpu_vram_mb=data.gpu_vram_mb,
        gpu_vendor=data.gpu_vendor,
        supported_models=data.supported_models,
        max_resolution=data.max_resolution,
        region=data.region,
        accepts_nsfw=data.accepts_nsfw,
        worker_type=data.worker_type,
        supports_encryption=data.supports_encryption,
    )
    db.add(worker)
    await db.flush()

    return {
        "id": str(worker.id),
        "node_id": worker.node_id,
        "token": token,
        "message": "Store your token securely. It cannot be retrieved again.",
    }


@router.get("/me", response_model=WorkerResponse)
async def get_worker_profile(
    worker: CurrentWorker,
):
    """Get the current worker's profile."""
    return worker


@router.patch("/me", response_model=WorkerResponse)
async def update_worker_profile(
    data: WorkerStatusUpdate,
    worker: CurrentWorker,
    db: DbSession,
):
    """Update the current worker's profile."""
    if data.is_available is not None:
        worker.is_available = data.is_available
    if data.supported_models is not None:
        worker.supported_models = data.supported_models
    if data.accepts_nsfw is not None:
        worker.accepts_nsfw = data.accepts_nsfw
    if data.marketplace_enabled is not None:
        worker.marketplace_enabled = data.marketplace_enabled
    if data.price_per_image is not None:
        worker.price_per_image = data.price_per_image

    await db.flush()
    return worker


@router.get("/me/earnings", response_model=WorkerEarnings)
async def get_worker_earnings(
    worker: CurrentWorker,
):
    """Get the current worker's earnings details."""
    total_jobs = worker.total_jobs_completed
    avg_job_value = (
        worker.credits_earned / total_jobs if total_jobs > 0 else 0
    )

    return WorkerEarnings(
        credits_earned=worker.credits_earned,
        credits_pending=worker.credits_pending,
        credits_available=worker.credits_earned - worker.credits_pending - worker.credits_withdrawn,
        credits_withdrawn=worker.credits_withdrawn,
        total_jobs=total_jobs,
        avg_job_value=avg_job_value,
    )


@router.get("/me/jobs", response_model=WorkerJobHistoryResponse)
async def get_worker_job_history(
    worker: CurrentWorker,
    db: DbSession,
    status_filter: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
):
    """
    Get job history for the current worker.

    Returns all jobs that were assigned to this worker, with optional
    status filtering. Results are ordered by creation time (newest first).
    """
    from sqlalchemy import func

    # Build base query for worker's jobs
    query = select(Job).where(Job.worker_id == worker.id)

    # Filter by status if provided
    if status_filter:
        try:
            job_status = JobStatus(status_filter)
            query = query.where(Job.status == job_status)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid status: {status_filter}",
            )

    # Get total count
    count_query = select(func.count()).select_from(query.subquery())
    count_result = await db.execute(count_query)
    total = count_result.scalar() or 0

    # Order by creation time (newest first) and apply pagination
    query = query.order_by(Job.created_at.desc()).offset(offset).limit(limit)

    result = await db.execute(query)
    jobs = result.scalars().all()

    # Convert to response format
    job_summaries = [
        WorkerJobSummary(
            id=job.id,
            model=job.model,
            width=job.width,
            height=job.height,
            steps=job.steps,
            status=job.status.value,
            estimated_credits=job.estimated_credits,
            actual_credits=job.actual_credits,
            created_at=job.created_at,
            assigned_at=job.assigned_at,
            started_at=job.started_at,
            completed_at=job.completed_at,
            generation_time_ms=job.generation_time_ms,
            error_message=job.error_message,
        )
        for job in jobs
    ]

    logger.info(f"Worker {worker.id} fetched job history: {len(job_summaries)} jobs (total: {total})")

    return WorkerJobHistoryResponse(
        jobs=job_summaries,
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/me/queue", response_model=WorkerQueueResponse)
async def get_worker_queue(
    worker: CurrentWorker,
    db: DbSession,
):
    """
    Get the current worker's queue status.

    Returns:
    - active: Jobs currently being processed by this worker
    - pending: Jobs assigned to this worker but not yet started
    - queue_size: Total number of jobs in the worker's queue
    """
    # Get active jobs (processing)
    active_query = select(Job).where(
        Job.worker_id == worker.id,
        Job.status == JobStatus.PROCESSING,
    ).order_by(Job.started_at.desc())

    active_result = await db.execute(active_query)
    active_jobs = active_result.scalars().all()

    # Get pending jobs (assigned or accepted but not started)
    pending_query = select(Job).where(
        Job.worker_id == worker.id,
        Job.status.in_([JobStatus.ASSIGNED, JobStatus.ACCEPTED]),
    ).order_by(Job.assigned_at.asc())

    pending_result = await db.execute(pending_query)
    pending_jobs = pending_result.scalars().all()

    # Convert to response format
    active_summaries = [
        WorkerJobSummary(
            id=job.id,
            model=job.model,
            width=job.width,
            height=job.height,
            steps=job.steps,
            status=job.status.value,
            estimated_credits=job.estimated_credits,
            actual_credits=job.actual_credits,
            created_at=job.created_at,
            assigned_at=job.assigned_at,
            started_at=job.started_at,
            completed_at=job.completed_at,
            generation_time_ms=job.generation_time_ms,
            error_message=job.error_message,
        )
        for job in active_jobs
    ]

    pending_summaries = [
        WorkerJobSummary(
            id=job.id,
            model=job.model,
            width=job.width,
            height=job.height,
            steps=job.steps,
            status=job.status.value,
            estimated_credits=job.estimated_credits,
            actual_credits=job.actual_credits,
            created_at=job.created_at,
            assigned_at=job.assigned_at,
            started_at=job.started_at,
            completed_at=job.completed_at,
            generation_time_ms=job.generation_time_ms,
            error_message=job.error_message,
        )
        for job in pending_jobs
    ]

    queue_size = len(active_summaries) + len(pending_summaries)

    logger.info(f"Worker {worker.id} queue: {len(active_summaries)} active, {len(pending_summaries)} pending")

    return WorkerQueueResponse(
        active=active_summaries,
        pending=pending_summaries,
        queue_size=queue_size,
    )


@router.get("/jobs/available", response_model=AvailableJobsResponse)
async def get_available_jobs(
    worker: CurrentWorker,
    db: DbSession,
    limit: int = 50,
    offset: int = 0,
):
    """
    Get jobs available for this worker to accept.

    Returns pending jobs that match the worker's:
    - Supported models
    - NSFW preference
    - Max resolution capability
    """
    # Build base query for pending jobs
    query = select(Job).where(Job.status == JobStatus.PENDING)

    # Filter by supported models
    if worker.supported_models:
        model_conditions = [Job.model == m for m in worker.supported_models]
        query = query.where(or_(*model_conditions))

    # Filter out NSFW if worker doesn't accept
    if not worker.accepts_nsfw:
        query = query.where(Job.is_nsfw == False)

    # Filter by max resolution if set
    if worker.max_resolution:
        query = query.where(Job.width <= worker.max_resolution)
        query = query.where(Job.height <= worker.max_resolution)

    # Order by creation time (oldest first = fairness)
    query = query.order_by(Job.created_at.asc())

    # Get total count
    from sqlalchemy import func
    count_query = select(func.count()).select_from(query.subquery())
    count_result = await db.execute(count_query)
    total = count_result.scalar() or 0

    # Apply pagination
    query = query.offset(offset).limit(limit)

    result = await db.execute(query)
    jobs = result.scalars().all()

    # Convert to response format
    available_jobs = [
        AvailableJob(
            id=str(job.id),
            model=job.model,
            width=job.width,
            height=job.height,
            steps=job.steps,
            cfg_scale=job.cfg_scale,
            sampler=job.sampler,
            is_nsfw=job.is_nsfw,
            estimated_credits=job.estimated_credits,
            created_at=job.created_at.isoformat(),
            character_id=str(job.character_id) if job.character_id else None,
        )
        for job in jobs
    ]

    logger.info(f"Worker {worker.id} fetched {len(available_jobs)} available jobs (total: {total})")

    return AvailableJobsResponse(
        jobs=available_jobs,
        total=total,
    )


@router.get("/queue/stats", response_model=QueueStatsResponse)
async def get_queue_stats(
    worker: CurrentWorker,
    db: DbSession,
):
    """
    Get queue statistics visible to this worker.

    Returns counts of pending/processing jobs per model,
    filtered to only models this worker supports.
    """
    from sqlalchemy import func

    # Get pending jobs count per model
    pending_query = (
        select(
            Job.model,
            func.count(Job.id).label("count"),
            func.avg(Job.estimated_credits).label("avg_credits"),
        )
        .where(Job.status == JobStatus.PENDING)
        .group_by(Job.model)
    )

    # Filter by worker's supported models if set
    if worker.supported_models:
        pending_query = pending_query.where(Job.model.in_(worker.supported_models))

    # Filter NSFW if worker doesn't accept
    if not worker.accepts_nsfw:
        pending_query = pending_query.where(Job.is_nsfw == False)

    pending_result = await db.execute(pending_query)
    pending_rows = pending_result.all()

    # Get total pending and processing
    total_pending = sum(row.count for row in pending_rows)

    processing_result = await db.execute(
        select(func.count()).where(Job.status == JobStatus.PROCESSING)
    )
    total_processing = processing_result.scalar() or 0

    # Get worker counts
    online_result = await db.execute(
        select(func.count()).where(Worker.is_online == True)
    )
    workers_online = online_result.scalar() or 0

    available_result = await db.execute(
        select(func.count()).where(
            Worker.is_online == True,
            Worker.is_available == True,
        )
    )
    workers_available = available_result.scalar() or 0

    # Build model queue info
    models = [
        ModelQueueInfo(
            model=row.model,
            pending_jobs=row.count,
            avg_credits=float(row.avg_credits or 0),
            # Rough estimate: 30 sec per job per available worker
            estimated_wait_seconds=int((row.count / max(1, workers_available)) * 30),
        )
        for row in pending_rows
    ]

    return QueueStatsResponse(
        total_pending=total_pending,
        total_processing=total_processing,
        models=models,
        workers_online=workers_online,
        workers_available=workers_available,
    )


@router.post("/jobs/{job_id}/accept")
async def accept_job(
    job_id: str,
    worker: CurrentWorker,
    db: DbSession,
):
    """
    Accept a job from the queue.

    Worker claims a pending job. If successful:
    - Job is assigned to this worker
    - Job status changes to ASSIGNED
    - Worker will receive the job assignment details via WebSocket

    Returns 400 if job is not available (already assigned or doesn't exist).
    """
    from uuid import UUID

    try:
        job_uuid = UUID(job_id)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid job ID format",
        )

    # Get the job
    result = await db.execute(
        select(Job).where(Job.id == job_uuid)
    )
    job = result.scalar_one_or_none()

    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found",
        )

    if job.status != JobStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Job is not available. Current status: {job.status.value}",
        )

    # Check if worker can handle this job
    if worker.supported_models and job.model not in worker.supported_models:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Worker does not support model: {job.model}",
        )

    if not worker.accepts_nsfw and job.is_nsfw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Worker does not accept NSFW jobs",
        )

    if worker.max_resolution:
        if job.width > worker.max_resolution or job.height > worker.max_resolution:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Job resolution exceeds worker's max: {worker.max_resolution}",
            )

    # Assign the job to this worker
    job.status = JobStatus.ASSIGNED
    job.worker_id = worker.id
    job.assigned_at = datetime.utcnow()

    await db.flush()

    logger.info(f"Job {job_id} accepted by worker {worker.id}")

    return {
        "status": "accepted",
        "job_id": str(job.id),
        "message": "Job assigned. You will receive job details via WebSocket.",
    }


@router.post("/me/drain")
async def start_drain(
    worker: CurrentWorker,
    db: DbSession,
):
    """
    Start graceful drain on this worker.

    The matcher will stop assigning new jobs to this worker; any in-flight
    job is allowed to finish. The worker should transition itself to offline
    (is_online=False) once the current job completes.

    Mirrors `kubectl drain` / Heroku dyno drain / AWS instance protection so
    operators can close their laptop or reboot without forfeiting in-flight
    work and damaging reputation.
    """
    worker.is_draining = True
    # Workers in drain must not appear as marketplace-available.
    worker.is_available = False
    await db.flush()
    logger.info(f"Worker {worker.id} entered drain mode")
    return {
        "is_draining": True,
        "is_available": worker.is_available,
        "current_job_id": str(worker.current_job_id) if worker.current_job_id else None,
    }


@router.post("/me/drain/cancel")
async def cancel_drain(
    worker: CurrentWorker,
    db: DbSession,
):
    """Cancel a drain in progress; the worker resumes accepting new jobs."""
    worker.is_draining = False
    worker.is_available = True
    await db.flush()
    logger.info(f"Worker {worker.id} cancelled drain mode")
    return {"is_draining": False, "is_available": True}


@router.post("/me/marketplace/enable")
async def enable_marketplace(
    worker: CurrentWorker,
    db: DbSession,
):
    """Enable marketplace visibility for this worker."""
    worker.marketplace_enabled = True
    await db.flush()
    return {"marketplace_enabled": True}


@router.post("/me/marketplace/disable")
async def disable_marketplace(
    worker: CurrentWorker,
    db: DbSession,
):
    """Disable marketplace visibility for this worker."""
    worker.marketplace_enabled = False
    await db.flush()
    return {"marketplace_enabled": False}


@router.get("/stats")
async def get_network_stats(
    db: DbSession,
):
    """Get public network statistics."""
    from sqlalchemy import func

    # Count online workers
    online_result = await db.execute(
        select(func.count()).where(Worker.is_online == True)
    )
    online_count = online_result.scalar() or 0

    # Count total workers
    total_result = await db.execute(
        select(func.count()).where(Worker.is_active == True)
    )
    total_count = total_result.scalar() or 0

    # Count available workers
    available_result = await db.execute(
        select(func.count()).where(
            Worker.is_online == True,
            Worker.is_available == True,
        )
    )
    available_count = available_result.scalar() or 0

    # Count pending jobs
    pending_result = await db.execute(
        select(func.count()).where(Job.status == JobStatus.PENDING)
    )
    pending_count = pending_result.scalar() or 0

    # Count processing jobs
    processing_result = await db.execute(
        select(func.count()).where(Job.status == JobStatus.PROCESSING)
    )
    processing_count = processing_result.scalar() or 0

    return {
        "workers_online": online_count,
        "workers_total": total_count,
        "workers_available": available_count,
        "total_pending": pending_count,
        "total_processing": processing_count,
    }
