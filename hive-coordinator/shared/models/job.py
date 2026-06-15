"""
Generation job model.
"""

import enum
import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, Enum, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from shared.models.base import Base, TimestampMixin


class JobStatus(str, enum.Enum):
    """Job status enum."""

    PENDING = "pending"
    ASSIGNED = "assigned"
    ACCEPTED = "accepted"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


class Job(Base, TimestampMixin):
    """Generation job model."""

    __tablename__ = "jobs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )

    # Relationships
    developer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("developers.id"),
        nullable=False,
        index=True,
    )
    worker_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("workers.id"),
        nullable=True,
        index=True,
    )
    character_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("characters.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    character_weight: Mapped[Optional[float]] = mapped_column(
        Float,
        default=0.8,
        nullable=True,
    )

    # Job specification
    model: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        index=True,
    )
    width: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )
    height: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )
    steps: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )
    cfg_scale: Mapped[float] = mapped_column(
        Float,
        default=7.5,
    )
    sampler: Mapped[str] = mapped_column(
        String(50),
        default="euler",
    )

    # Privacy (we don't see the actual prompt)
    prompt_hash: Mapped[str] = mapped_column(
        String(64),
        nullable=True,
    )
    is_nsfw: Mapped[bool] = mapped_column(
        default=False,
    )

    # Encryption mode: "e2e" or "transport_only"
    encryption_mode: Mapped[str] = mapped_column(
        String(20),
        default="e2e",
        nullable=False,
    )

    # Developer's encryption public key (nullable for transport_only jobs)
    developer_pubkey: Mapped[Optional[str]] = mapped_column(
        String(255),
        nullable=True,
    )

    # Developer endpoints for direct connection
    callback_url: Mapped[str] = mapped_column(
        String(500),
        nullable=True,
    )
    payload_url: Mapped[str] = mapped_column(
        String(500),
        nullable=True,
    )

    # Status tracking
    status: Mapped[JobStatus] = mapped_column(
        Enum(JobStatus),
        default=JobStatus.PENDING,
        nullable=False,
        index=True,
    )
    retry_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )

    # Timing
    assigned_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime,
        nullable=True,
    )
    accepted_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime,
        nullable=True,
    )
    started_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime,
        nullable=True,
    )
    completed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime,
        nullable=True,
    )
    generation_time_ms: Mapped[int] = mapped_column(
        Integer,
        nullable=True,
    )

    # Billing
    estimated_credits: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )
    actual_credits: Mapped[int] = mapped_column(
        Integer,
        nullable=True,
    )

    # Result metadata
    result_hash: Mapped[str] = mapped_column(
        String(80),  # "sha256:" prefix + 64 hex chars
        nullable=True,
    )
    error_message: Mapped[str] = mapped_column(
        Text,
        nullable=True,
    )

    # WebRTC delivery tracking
    delivery_method: Mapped[str] = mapped_column(
        String(20),
        default="coordinator",  # "webrtc" or "coordinator"
    )

    # Dual confirmation for billing integrity
    worker_confirmed: Mapped[bool] = mapped_column(
        default=False,
    )
    worker_result_hash: Mapped[str] = mapped_column(
        String(80),
        nullable=True,
    )
    developer_confirmed: Mapped[bool] = mapped_column(
        default=False,
    )
    developer_result_hash: Mapped[str] = mapped_column(
        String(80),
        nullable=True,
    )

    def __repr__(self) -> str:
        return f"<Job {self.id} [{self.status.value}]>"
