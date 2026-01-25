"""Pool models for worker collaboration."""

import uuid
from datetime import datetime
from enum import Enum
from typing import List, Optional, TYPE_CHECKING

from sqlalchemy import (
    Column,
    String,
    Integer,
    Boolean,
    DateTime,
    Text,
    ForeignKey,
    Enum as SAEnum,
)
from sqlalchemy.dialects.postgresql import UUID, ARRAY, JSON
from sqlalchemy.orm import relationship, Mapped, mapped_column

from shared.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from shared.models.worker import Worker


class PoolStatus(str, Enum):
    """Status of a pool."""
    ACTIVE = "active"
    PAUSED = "paused"
    CLOSED = "closed"
    ARCHIVED = "archived"


class PoolVisibility(str, Enum):
    """Visibility of a pool."""
    PUBLIC = "public"
    PRIVATE = "private"
    HIDDEN = "hidden"


class PoolRole(str, Enum):
    """Role of a member in a pool."""
    OWNER = "owner"
    ADMIN = "admin"
    MEMBER = "member"


class JoinRequestStatus(str, Enum):
    """Status of a join request."""
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


class Pool(Base, TimestampMixin):
    """A pool of workers for collaborative work."""

    __tablename__ = "pools"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    avatar_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

    status: Mapped[PoolStatus] = mapped_column(
        SAEnum(PoolStatus), nullable=False, default=PoolStatus.ACTIVE
    )
    visibility: Mapped[PoolVisibility] = mapped_column(
        SAEnum(PoolVisibility), nullable=False, default=PoolVisibility.PUBLIC
    )

    owner_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("workers.id", ondelete="SET NULL"),
        nullable=True, index=True
    )
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    tags: Mapped[List[str]] = mapped_column(ARRAY(String), nullable=False, default=[])
    config: Mapped[dict] = mapped_column(JSON, nullable=False, default={})

    # Stats
    total_jobs: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_credits: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    reputation_score: Mapped[int] = mapped_column(Integer, nullable=False, default=500)
    member_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    # Relationships
    owner: Mapped[Optional["Worker"]] = relationship("Worker", foreign_keys=[owner_id])
    members: Mapped[List["PoolMember"]] = relationship(
        "PoolMember", back_populates="pool", cascade="all, delete-orphan"
    )
    join_requests: Mapped[List["PoolJoinRequest"]] = relationship(
        "PoolJoinRequest", back_populates="pool", cascade="all, delete-orphan"
    )
    invitations: Mapped[List["PoolInvitation"]] = relationship(
        "PoolInvitation", back_populates="pool", cascade="all, delete-orphan"
    )


class PoolMember(Base, TimestampMixin):
    """A member of a pool."""

    __tablename__ = "pool_members"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    pool_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("pools.id", ondelete="CASCADE"),
        nullable=False, index=True
    )
    worker_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("workers.id", ondelete="CASCADE"),
        nullable=False, index=True
    )
    role: Mapped[PoolRole] = mapped_column(
        SAEnum(PoolRole), nullable=False, default=PoolRole.MEMBER
    )
    display_name: Mapped[str] = mapped_column(String(100), nullable=False, default="")

    joined_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.utcnow)
    last_active_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Stats
    total_compute_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_jobs: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    successful_jobs: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    failed_jobs: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_credits_earned: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    pending_credits: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    # Relationships
    pool: Mapped["Pool"] = relationship("Pool", back_populates="members")
    worker: Mapped["Worker"] = relationship("Worker")


class PoolJoinRequest(Base, TimestampMixin):
    """A request to join a pool."""

    __tablename__ = "pool_join_requests"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    pool_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("pools.id", ondelete="CASCADE"),
        nullable=False, index=True
    )
    worker_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("workers.id", ondelete="CASCADE"),
        nullable=False, index=True
    )
    message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[JoinRequestStatus] = mapped_column(
        SAEnum(JoinRequestStatus), nullable=False, default=JoinRequestStatus.PENDING
    )

    response_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    responded_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    responded_by: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), nullable=True)

    # Relationships
    pool: Mapped["Pool"] = relationship("Pool", back_populates="join_requests")
    worker: Mapped["Worker"] = relationship("Worker")


class PoolInvitation(Base, TimestampMixin):
    """An invitation to join a pool."""

    __tablename__ = "pool_invitations"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    pool_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("pools.id", ondelete="CASCADE"),
        nullable=False, index=True
    )
    invitee_worker_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("workers.id", ondelete="CASCADE"),
        nullable=True
    )
    invitee_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    inviter_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("workers.id", ondelete="SET NULL"),
        nullable=True
    )
    role: Mapped[PoolRole] = mapped_column(
        SAEnum(PoolRole), nullable=False, default=PoolRole.MEMBER
    )
    message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    is_used: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Relationships
    pool: Mapped["Pool"] = relationship("Pool", back_populates="invitations")
    invitee: Mapped[Optional["Worker"]] = relationship(
        "Worker", foreign_keys=[invitee_worker_id]
    )
    inviter: Mapped[Optional["Worker"]] = relationship(
        "Worker", foreign_keys=[inviter_id]
    )
