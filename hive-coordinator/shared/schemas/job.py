"""
Job-related Pydantic schemas.
"""

from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field

from shared.constants import EncryptionMode, SamplerName, SupportedModel
from shared.models.job import JobStatus


class JobCreate(BaseModel):
    """Schema for job creation."""

    # model, sampler, and encryption_mode are constrained to closed Literal
    # sets so untrusted client values cannot inject into the downstream NATS
    # subject "jobs.pending.{model}" (constants.py::SUBJECT_JOB_PENDING).
    # Free-form strings here previously allowed dot-injection that could
    # silently lose jobs or match unintended consumer wildcards.
    model: SupportedModel
    width: int = Field(ge=256, le=2048)
    height: int = Field(ge=256, le=2048)
    steps: int = Field(ge=1, le=100)
    cfg_scale: float = Field(default=7.5, ge=1.0, le=30.0)
    sampler: SamplerName = "euler"
    prompt_hash: Optional[str] = None
    is_nsfw: bool = False
    developer_pubkey: Optional[str] = None
    callback_url: Optional[str] = None
    payload_url: Optional[str] = None
    encryption_mode: EncryptionMode = "e2e"

    # Character consistency
    character_id: Optional[UUID] = Field(
        None,
        description="Character ID for consistent identity generation",
    )
    character_weight: float = Field(
        0.8,
        ge=0.5,
        le=1.0,
        description="Character consistency strength (0.5-1.0)",
    )


class JobResponse(BaseModel):
    """Schema for job response."""

    id: UUID
    developer_id: UUID
    worker_id: Optional[UUID]
    model: str
    width: int
    height: int
    steps: int
    cfg_scale: float
    sampler: str
    status: JobStatus
    estimated_credits: int
    actual_credits: Optional[int]
    retry_count: int
    encryption_mode: str
    created_at: datetime
    assigned_at: Optional[datetime]
    completed_at: Optional[datetime]
    generation_time_ms: Optional[int]
    error_message: Optional[str]

    class Config:
        from_attributes = True


class JobCreateResponse(BaseModel):
    """Response for job creation, includes signaling info for WebRTC."""

    id: UUID
    status: JobStatus
    estimated_credits: int
    encryption_mode: str

    # WebRTC signaling info (omitted for transport_only jobs)
    signaling_ws_url: Optional[str] = None
    signaling_token: Optional[str] = None
    ice_servers: Optional[list[dict]] = None

    class Config:
        from_attributes = True


class JobCompletion(BaseModel):
    """Schema for job completion report."""

    success: bool
    result_hash: Optional[str] = None
    generation_time_ms: Optional[int] = None
    error_message: Optional[str] = None
    delivery_method: str = "webrtc"  # "webrtc" or "coordinator"


class JobAssignment(BaseModel):
    """Schema for job assignment sent to worker."""

    job_id: str
    model: str
    width: int
    height: int
    steps: int
    cfg_scale: float
    sampler: str
    developer_pubkey: str
    payload_url: str
    result_url: str
    timeout_seconds: int = 300
