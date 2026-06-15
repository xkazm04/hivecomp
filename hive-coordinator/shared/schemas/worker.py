"""
Worker-related Pydantic schemas.
"""

from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel


class WorkerRegister(BaseModel):
    """Schema for worker registration."""

    node_id: str
    gpu_name: Optional[str] = None
    gpu_vram_mb: Optional[int] = None
    gpu_vendor: Optional[str] = None
    supported_models: List[str] = []
    max_resolution: int = 1024
    region: Optional[str] = None
    accepts_nsfw: bool = False
    worker_type: str = "gpu"
    supports_encryption: bool = True


class WorkerResponse(BaseModel):
    """Schema for worker profile response."""

    id: UUID
    node_id: str
    gpu_name: Optional[str]
    gpu_vram_mb: Optional[int]
    gpu_vendor: Optional[str]
    supported_models: List[str]
    max_resolution: int
    is_online: bool
    is_available: bool
    is_draining: bool = False
    reputation_score: int
    total_jobs_completed: int
    total_jobs_failed: int
    credits_earned: int
    is_active: bool
    marketplace_enabled: bool
    price_per_image: int
    worker_type: str
    supports_encryption: bool
    created_at: datetime

    class Config:
        from_attributes = True


class WorkerEarnings(BaseModel):
    """Schema for worker earnings response."""

    credits_earned: int
    credits_pending: int
    credits_available: int
    credits_withdrawn: int
    total_jobs: int
    avg_job_value: float


class WorkerStatusUpdate(BaseModel):
    """Schema for worker status update."""

    is_available: Optional[bool] = None
    supported_models: Optional[List[str]] = None
    accepts_nsfw: Optional[bool] = None
    marketplace_enabled: Optional[bool] = None
    price_per_image: Optional[int] = None


class WorkerJobSummary(BaseModel):
    """Schema for job summary in worker's history."""

    id: UUID
    model: str
    width: int
    height: int
    steps: int
    status: str
    estimated_credits: int
    actual_credits: Optional[int] = None
    created_at: datetime
    assigned_at: Optional[datetime] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    generation_time_ms: Optional[int] = None
    error_message: Optional[str] = None

    class Config:
        from_attributes = True


class WorkerJobHistoryResponse(BaseModel):
    """Schema for worker job history response."""

    jobs: List[WorkerJobSummary]
    total: int
    limit: int
    offset: int


class WorkerQueueResponse(BaseModel):
    """Schema for worker's current queue status."""

    active: List[WorkerJobSummary]
    pending: List[WorkerJobSummary]
    queue_size: int
