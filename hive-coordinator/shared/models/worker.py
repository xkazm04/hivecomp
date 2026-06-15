"""
GPU worker node model.
"""

import uuid
from datetime import datetime
from typing import List, Optional

from sqlalchemy import Boolean, DateTime, Integer, String
from sqlalchemy.dialects.postgresql import ARRAY, UUID
from sqlalchemy.orm import Mapped, mapped_column

from shared.models.base import Base, TimestampMixin


class Worker(Base, TimestampMixin):
    """GPU worker node model."""

    __tablename__ = "workers"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    node_id: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        nullable=False,
        index=True,
    )
    auth_token_hash: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    # Hardware info
    gpu_name: Mapped[str] = mapped_column(
        String(255),
        nullable=True,
    )
    gpu_vram_mb: Mapped[int] = mapped_column(
        Integer,
        nullable=True,
    )
    gpu_vendor: Mapped[str] = mapped_column(
        String(50),
        nullable=True,
    )

    # Capabilities
    supported_models: Mapped[List[str]] = mapped_column(
        ARRAY(String),
        default=[],
        nullable=False,
    )
    max_resolution: Mapped[int] = mapped_column(
        Integer,
        default=1024,
    )

    # Status (DB source of truth, Redis for real-time)
    is_online: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )
    is_available: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )
    # Graceful drain: when True the matcher skips this worker so it can finish
    # its in-flight job without being re-assigned, then transition to offline.
    is_draining: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )
    last_heartbeat: Mapped[Optional[datetime]] = mapped_column(
        DateTime,
        nullable=True,
    )
    current_job_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        nullable=True,
    )

    # Location
    region: Mapped[str] = mapped_column(
        String(50),
        nullable=True,
    )

    # Reputation (0-1000 scale)
    reputation_score: Mapped[int] = mapped_column(
        Integer,
        default=500,
        nullable=False,
    )
    total_jobs_completed: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    total_jobs_failed: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    avg_generation_time_ms: Mapped[int] = mapped_column(
        Integer,
        nullable=True,
    )

    # Billing
    credits_earned: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    credits_pending: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    credits_withdrawn: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )

    # Cloud worker type
    worker_type: Mapped[str] = mapped_column(
        String(20),
        default="gpu",
        nullable=False,
    )
    supports_encryption: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )

    # Settings
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )
    accepts_nsfw: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )
    marketplace_enabled: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )
    price_per_image: Mapped[int] = mapped_column(
        Integer,
        default=10,
        nullable=False,
    )

    def __repr__(self) -> str:
        return f"<Worker {self.node_id}>"
