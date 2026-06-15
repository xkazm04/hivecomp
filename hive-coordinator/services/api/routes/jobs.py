"""
Job creation and management endpoints.

Jobs are published to NATS for the matcher service to process.
"""

import logging
import math
from datetime import datetime
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

logger = logging.getLogger(__name__)

from shared.models import Character, Job, JobStatus
from shared.models.character import CharacterStatus
from shared.schemas import JobCreate, JobResponse, JobCompletion, JobPendingMessage
from shared.schemas.job import JobCreateResponse
from shared.constants import (
    MODEL_BASE_COSTS,
    REFERENCE_RESOLUTION,
    REFERENCE_STEPS,
    MIN_JOB_COST,
    SUPPORTED_MODELS,
    SUBJECT_JOB_PENDING,
    ENCRYPTION_E2E,
    ENCRYPTION_TRANSPORT_ONLY,
    VALID_ENCRYPTION_MODES,
    SERVERLESS_SUPPORTED_MODELS,
    SERVERLESS_COST_MARKUP_PERCENT,
)
from shared.ice_servers import get_ice_servers
from shared.config import get_settings

from services.api.dependencies import DbSession, CurrentDeveloper, Nats
from services.api.security import generate_signaling_token
from services.dispatcher.signaling import SignalingSession

router = APIRouter()
settings = get_settings()


def estimate_cost(job_data: JobCreate) -> int:
    """Estimate credit cost for a job."""
    base = MODEL_BASE_COSTS.get(job_data.model, 10)

    # Resolution multiplier
    pixels = job_data.width * job_data.height
    resolution_mult = pixels / REFERENCE_RESOLUTION

    # Steps multiplier
    steps_mult = job_data.steps / REFERENCE_STEPS

    return max(MIN_JOB_COST, int(base * resolution_mult * steps_mult))


@router.post("/", response_model=JobCreateResponse, status_code=status.HTTP_201_CREATED)
async def create_job(
    data: JobCreate,
    developer: CurrentDeveloper,
    db: DbSession,
    nats: Nats,
):
    """
    Create a new generation job.

    The job is published to NATS for the matcher service to assign to a worker.
    Credits are reserved from the developer's balance.

    Encryption modes:
    - "e2e": Full E2E encryption (default). Requires developer_pubkey.
      Returns signaling info for WebRTC direct connection.
    - "transport_only": No E2E encryption. Model must be in SERVERLESS_SUPPORTED_MODELS.
      Skips signaling session. Applies serverless cost markup.
    """
    # Validate encryption mode
    if data.encryption_mode not in VALID_ENCRYPTION_MODES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid encryption_mode: {data.encryption_mode}. Valid: {VALID_ENCRYPTION_MODES}",
        )

    # Validate model
    if data.model not in SUPPORTED_MODELS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported model: {data.model}. Supported: {SUPPORTED_MODELS}",
        )

    # Encryption-mode-specific validation
    if data.encryption_mode == ENCRYPTION_E2E:
        if not data.developer_pubkey:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="developer_pubkey is required for e2e encryption mode",
            )
    elif data.encryption_mode == ENCRYPTION_TRANSPORT_ONLY:
        if data.model not in SERVERLESS_SUPPORTED_MODELS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Model {data.model} not available for transport_only mode. "
                       f"Supported: {SERVERLESS_SUPPORTED_MODELS}",
            )

    # Validate character if provided
    character = None
    if data.character_id:
        result = await db.execute(
            select(Character)
            .where(Character.id == data.character_id)
            .where(Character.developer_id == developer.id)
        )
        character = result.scalar_one_or_none()

        if not character:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Character not found",
            )

        if character.status != CharacterStatus.READY.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Character not ready. Status: {character.status}",
            )

    # Estimate cost (with serverless markup for transport_only).
    # Use math.ceil() so the markup is never truncated to zero on cheap jobs —
    # e.g. cost=3 * 1.20 = 3.6 → int() yields 3 (markup lost), ceil() yields 4.
    estimated_cost = estimate_cost(data)
    if data.encryption_mode == ENCRYPTION_TRANSPORT_ONLY and SERVERLESS_COST_MARKUP_PERCENT > 0:
        marked_up = math.ceil(estimated_cost * (1 + SERVERLESS_COST_MARKUP_PERCENT / 100))
        # Guarantee at least 1 credit of markup so a non-zero markup percent
        # always produces a strictly higher cost than the underlying e2e price.
        estimated_cost = max(marked_up, estimated_cost + 1)

    # Check balance
    available = developer.credits_balance - developer.credits_reserved
    if available < estimated_cost:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"Insufficient credits. Required: {estimated_cost}, Available: {available}",
        )

    # Reserve credits
    developer.credits_reserved += estimated_cost

    # Create job
    job = Job(
        developer_id=developer.id,
        model=data.model,
        width=data.width,
        height=data.height,
        steps=data.steps,
        cfg_scale=data.cfg_scale,
        sampler=data.sampler,
        prompt_hash=data.prompt_hash,
        is_nsfw=data.is_nsfw,
        encryption_mode=data.encryption_mode,
        developer_pubkey=data.developer_pubkey,
        callback_url=data.callback_url,
        payload_url=data.payload_url,
        estimated_credits=estimated_cost,
        status=JobStatus.PENDING,
        character_id=data.character_id,
        character_weight=data.character_weight if data.character_id else None,
    )
    db.add(job)
    await db.flush()

    # Increment character generation count if using a character
    if character:
        character.generation_count += 1

    # Set up signaling for E2E jobs only
    signaling_ws_url = None
    signaling_token = None
    ice_servers = None

    if data.encryption_mode == ENCRYPTION_E2E:
        try:
            signaling_session = await SignalingSession.create(
                job_id=job.id,
                developer_id=developer.id,
            )
        except Exception as e:
            logger.error(f"Failed to create signaling session for job {job.id}: {e}")
            developer.credits_reserved -= estimated_cost
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Signaling service unavailable: {e}",
            )

        signaling_token = generate_signaling_token(str(job.id))
        dispatcher_host = settings.dispatcher_url or "ws://localhost:8001"
        signaling_ws_url = f"{dispatcher_host}/v1/signaling/{job.id}?token={signaling_token}"
        ice_servers = get_ice_servers()

    # Publish to NATS for matcher
    subject = SUBJECT_JOB_PENDING.format(model=data.model)
    message = JobPendingMessage(
        job_id=str(job.id),
        developer_id=str(developer.id),
        model=data.model,
        width=data.width,
        height=data.height,
        steps=data.steps,
        cfg_scale=data.cfg_scale,
        sampler=data.sampler,
        is_nsfw=data.is_nsfw,
        developer_pubkey=data.developer_pubkey,
        payload_url=data.payload_url,
        callback_url=data.callback_url,
        estimated_credits=estimated_cost,
        encryption_mode=data.encryption_mode,
        created_at=datetime.utcnow(),
    )

    try:
        await nats.publish(subject, message)
    except Exception as e:
        logger.error(f"Failed to publish job {job.id} to NATS: {e}")
        developer.credits_reserved -= estimated_cost
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Job queue service unavailable: {e}",
        )

    return JobCreateResponse(
        id=job.id,
        status=job.status,
        estimated_credits=estimated_cost,
        encryption_mode=data.encryption_mode,
        signaling_ws_url=signaling_ws_url,
        signaling_token=signaling_token,
        ice_servers=ice_servers,
    )


@router.get("/{job_id}", response_model=JobResponse)
async def get_job(
    job_id: UUID,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """Get job details by ID."""
    result = await db.execute(
        select(Job).where(
            Job.id == job_id,
            Job.developer_id == developer.id,
        )
    )
    job = result.scalar_one_or_none()

    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found",
        )

    return job


@router.get("/", response_model=list[JobResponse])
async def list_jobs(
    developer: CurrentDeveloper,
    db: DbSession,
    status_filter: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
):
    """List jobs for the current developer."""
    query = select(Job).where(Job.developer_id == developer.id)

    if status_filter:
        try:
            job_status = JobStatus(status_filter)
            query = query.where(Job.status == job_status)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid status: {status_filter}",
            )

    query = query.order_by(Job.created_at.desc()).offset(offset).limit(limit)

    result = await db.execute(query)
    return list(result.scalars().all())


@router.post("/{job_id}/cancel", response_model=JobResponse)
async def cancel_job(
    job_id: UUID,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """
    Cancel a pending or assigned job.

    Reserved credits are released back to the developer.
    """
    result = await db.execute(
        select(Job).where(
            Job.id == job_id,
            Job.developer_id == developer.id,
        )
    )
    job = result.scalar_one_or_none()

    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found",
        )

    if job.status not in [JobStatus.PENDING, JobStatus.ASSIGNED]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cancel job in status: {job.status.value}",
        )

    # Release reserved credits
    developer.credits_reserved -= job.estimated_credits

    # Update job status
    job.status = JobStatus.CANCELLED

    await db.flush()
    return job


@router.post("/{job_id}/complete")
async def report_completion(
    job_id: UUID,
    data: JobCompletion,
    developer: CurrentDeveloper,
    db: DbSession,
    nats: Nats,
):
    """
    Developer reports receiving the job result.

    This is part of the dual-confirmation flow. Payment is finalized
    when both developer and worker report completion.
    """
    from shared.schemas.messages import JobCompletionMessage
    from shared.constants import SUBJECT_JOB_COMPLETION

    result = await db.execute(
        select(Job).where(
            Job.id == job_id,
            Job.developer_id == developer.id,
        )
    )
    job = result.scalar_one_or_none()

    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found",
        )

    if job.status != JobStatus.PROCESSING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Job not in processing status: {job.status.value}",
        )

    # Publish completion event for payment processor
    message = JobCompletionMessage(
        job_id=str(job.id),
        worker_id=str(job.worker_id),
        developer_id=str(developer.id),
        success=data.success,
        result_hash=data.result_hash,
        generation_time_ms=data.generation_time_ms,
        error_message=data.error_message,
        completed_at=datetime.utcnow(),
        reporter="developer",
    )
    await nats.publish(SUBJECT_JOB_COMPLETION, message)

    return {
        "status": "completion_reported",
        "job_id": str(job_id),
    }


@router.get("/{job_id}/estimate")
async def estimate_job_cost(
    job_id: UUID,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """Get cost estimate for a job."""
    result = await db.execute(
        select(Job).where(
            Job.id == job_id,
            Job.developer_id == developer.id,
        )
    )
    job = result.scalar_one_or_none()

    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found",
        )

    return {
        "job_id": str(job_id),
        "estimated_credits": job.estimated_credits,
    }
