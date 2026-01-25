"""
Payment events for audit trail.

Uses the PaymentEvent model for event sourcing,
providing a complete audit trail of all payment operations.
"""

import logging
from datetime import datetime
from typing import Optional
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from shared.models import PaymentEvent, PaymentEventType

logger = logging.getLogger(__name__)


class PaymentEventLogger:
    """
    Logs payment events for audit trail.

    All payment operations should be logged here for:
    - Compliance and auditing
    - Debugging payment issues
    - Event sourcing reconstruction
    """

    @staticmethod
    async def log_job_completed(
        db: AsyncSession,
        job_id: UUID,
        developer_id: UUID,
        worker_id: UUID,
        developer_amount: int,
        worker_amount: int,
        platform_fee: int,
    ) -> PaymentEvent:
        """Log a successful job completion payment."""
        event = PaymentEvent(
            event_type=PaymentEventType.JOB_COMPLETED,
            job_id=job_id,
            developer_id=developer_id,
            worker_id=worker_id,
            developer_amount=-developer_amount,  # Negative for debit
            worker_amount=worker_amount,
            platform_fee=platform_fee,
            description=f"Job {job_id} completed: {developer_amount} credits",
        )
        db.add(event)
        return event

    @staticmethod
    async def log_job_failed(
        db: AsyncSession,
        job_id: UUID,
        developer_id: UUID,
        worker_id: Optional[UUID],
        refund_amount: int,
        reason: str,
    ) -> PaymentEvent:
        """Log a job failure with refund."""
        event = PaymentEvent(
            event_type=PaymentEventType.JOB_FAILED,
            job_id=job_id,
            developer_id=developer_id,
            worker_id=worker_id,
            developer_amount=refund_amount,  # Positive for credit (refund)
            worker_amount=0,
            platform_fee=0,
            description=f"Job {job_id} failed: {reason}",
        )
        db.add(event)
        return event

    @staticmethod
    async def log_credit_purchase(
        db: AsyncSession,
        developer_id: UUID,
        amount: int,
        external_ref: Optional[str] = None,
    ) -> PaymentEvent:
        """Log a credit purchase."""
        event = PaymentEvent(
            event_type=PaymentEventType.CREDIT_PURCHASE,
            developer_id=developer_id,
            developer_amount=amount,  # Positive for credit
            worker_amount=0,
            platform_fee=0,
            external_ref=external_ref,
            description=f"Credit purchase: {amount} credits",
        )
        db.add(event)
        return event

    @staticmethod
    async def log_worker_payout(
        db: AsyncSession,
        worker_id: UUID,
        amount: int,
        external_ref: Optional[str] = None,
    ) -> PaymentEvent:
        """Log a worker payout/withdrawal."""
        event = PaymentEvent(
            event_type=PaymentEventType.WORKER_PAYOUT,
            worker_id=worker_id,
            developer_amount=0,
            worker_amount=-amount,  # Negative for withdrawal
            platform_fee=0,
            external_ref=external_ref,
            description=f"Worker payout: {amount} credits",
        )
        db.add(event)
        return event

    @staticmethod
    async def log_refund(
        db: AsyncSession,
        job_id: UUID,
        developer_id: UUID,
        amount: int,
        reason: str,
    ) -> PaymentEvent:
        """Log a manual refund."""
        event = PaymentEvent(
            event_type=PaymentEventType.REFUND,
            job_id=job_id,
            developer_id=developer_id,
            developer_amount=amount,  # Positive for credit
            worker_amount=0,
            platform_fee=0,
            description=f"Refund: {reason}",
        )
        db.add(event)
        return event

    @staticmethod
    async def log_dispute(
        db: AsyncSession,
        job_id: UUID,
        developer_id: UUID,
        worker_id: UUID,
        amount: int,
        resolution: str,
    ) -> PaymentEvent:
        """Log a dispute resolution."""
        event = PaymentEvent(
            event_type=PaymentEventType.DISPUTE,
            job_id=job_id,
            developer_id=developer_id,
            worker_id=worker_id,
            developer_amount=amount if amount > 0 else 0,
            worker_amount=-amount if amount > 0 else 0,
            platform_fee=0,
            description=f"Dispute resolved: {resolution}",
        )
        db.add(event)
        return event
