"""
Payment event model for audit trail (event sourcing).
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, Integer, String
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from shared.models.base import Base


class PaymentEventType(str, enum.Enum):
    """Payment event types for audit trail."""

    CREDITS_RESERVED = "credits_reserved"
    CREDITS_RELEASED = "credits_released"
    DEVELOPER_CHARGED = "developer_charged"
    WORKER_CREDITED = "worker_credited"
    REFUND_ISSUED = "refund_issued"
    WITHDRAWAL_REQUESTED = "withdrawal_requested"
    WITHDRAWAL_COMPLETED = "withdrawal_completed"
    ADJUSTMENT = "adjustment"
    JOB_COMPLETED = "job_completed"
    JOB_FAILED = "job_failed"
    CREDIT_PURCHASE = "credit_purchase"
    WORKER_PAYOUT = "worker_payout"
    REFUND = "refund"
    DISPUTE = "dispute"


class PaymentEvent(Base):
    """
    Immutable payment event log for audit trail.

    This table provides:
    - Complete audit history of all payment operations
    - Event sourcing capability to reconstruct state
    - Debugging and dispute resolution support
    - Financial compliance requirements
    """

    __tablename__ = "payment_events"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )

    # Event metadata
    event_type: Mapped[PaymentEventType] = mapped_column(
        Enum(PaymentEventType),
        nullable=False,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        nullable=False,
        index=True,
    )

    # Related entities
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        nullable=True,
        index=True,
    )
    developer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        nullable=True,
        index=True,
    )
    worker_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        nullable=True,
        index=True,
    )

    # Amount and balance tracking
    amount: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )
    balance_before: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )
    balance_after: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    # Service that created the event
    service_name: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
    )
    instance_id: Mapped[str] = mapped_column(
        String(100),
        nullable=True,
    )

    # Additional context
    event_metadata: Mapped[dict] = mapped_column(
        JSONB,
        default={},
        nullable=False,
    )

    def __repr__(self) -> str:
        return f"<PaymentEvent {self.event_type.value} amount={self.amount}>"
