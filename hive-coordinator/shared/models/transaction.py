"""
Billing transaction model.
"""

import enum
import uuid
from typing import Optional

from sqlalchemy import Enum, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from shared.models.base import Base, TimestampMixin


class TransactionType(str, enum.Enum):
    """Transaction type enum."""

    CREDIT_PURCHASE = "credit_purchase"
    JOB_PAYMENT = "job_payment"
    JOB_EARNING = "job_earning"
    WORKER_PAYOUT = "worker_payout"
    REFUND = "refund"
    ADJUSTMENT = "adjustment"


class Transaction(Base, TimestampMixin):
    """Billing transaction model."""

    __tablename__ = "transactions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )

    transaction_type: Mapped[TransactionType] = mapped_column(
        Enum(TransactionType),
        nullable=False,
    )

    # Can be either developer or worker
    developer_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("developers.id"),
        nullable=True,
        index=True,
    )
    worker_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("workers.id"),
        nullable=True,
        index=True,
    )

    # Related job
    job_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("jobs.id"),
        nullable=True,
        index=True,
    )

    # Amount
    amount: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )
    balance_after: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    # Description
    description: Mapped[str] = mapped_column(
        Text,
        nullable=True,
    )

    # External reference (e.g., Stripe payment ID)
    external_ref: Mapped[str] = mapped_column(
        String(255),
        nullable=True,
    )

    def __repr__(self) -> str:
        return f"<Transaction {self.id} {self.transaction_type.value} {self.amount}>"
