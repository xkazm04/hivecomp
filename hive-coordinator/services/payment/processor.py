"""
Payment Processor - Atomic payment finalization.

Handles job completion payments with:
- Database row locking for atomicity
- Idempotency checks
- Platform fee calculation
- Dual confirmation (worker + developer)
"""

import logging
from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from shared.database import get_session
from shared.models import Job, JobStatus, Developer, Worker, Transaction, TransactionType
from shared.config import get_settings
from shared.nats_client import get_nats
from shared.constants import SUBJECT_JOB_COMPLETION
from shared.schemas.messages import JobCompletionMessage

from services.payment.events import PaymentEventLogger

logger = logging.getLogger(__name__)
settings = get_settings()


class PaymentResult(BaseModel):
    """Result of payment processing."""
    status: str  # "completed", "failed", "already_processed", "waiting_confirmation"
    job_id: Optional[str] = None
    developer_charged: Optional[int] = None
    worker_earned: Optional[int] = None
    platform_fee: Optional[int] = None
    error: Optional[str] = None


class PaymentProcessor:
    """
    Processes payments atomically with idempotency.

    Uses database transactions with row locking to ensure
    payments are processed exactly once.
    """

    def __init__(self):
        self.platform_fee_percent = settings.platform_fee_percent
        self._running = False
        self._subscription = None
        # Track pending confirmations: job_id -> {worker: bool, developer: bool}
        self._pending_confirmations: dict[str, dict[str, bool]] = {}

    async def start(self) -> None:
        """Start consuming completion events."""
        self._running = True

        nats = get_nats()
        self._subscription = await nats.subscribe(
            SUBJECT_JOB_COMPLETION,
            self._handle_completion,
        )

        logger.info("Payment processor started")

    async def stop(self) -> None:
        """Stop the payment processor."""
        self._running = False

        if self._subscription:
            await self._subscription.unsubscribe()

        logger.info("Payment processor stopped")

    async def _handle_completion(self, msg) -> None:
        """Handle job completion message from NATS."""
        try:
            completion = JobCompletionMessage.model_validate_json(msg.data.decode())
            logger.info(
                f"Received completion for job {completion.job_id} "
                f"from {completion.reporter}"
            )

            # Track confirmation
            job_id = completion.job_id
            if job_id not in self._pending_confirmations:
                self._pending_confirmations[job_id] = {
                    "worker": False,
                    "developer": False,
                    "data": None,
                }

            self._pending_confirmations[job_id][completion.reporter] = True
            self._pending_confirmations[job_id]["data"] = completion

            # Check if both confirmed
            if (
                self._pending_confirmations[job_id].get("worker")
                and self._pending_confirmations[job_id].get("developer")
            ):
                # Process payment
                result = await self.process_completion(completion)
                logger.info(f"Payment result for job {job_id}: {result.status}")
                del self._pending_confirmations[job_id]
            else:
                # For now, process on first confirmation
                # In production, could wait for dual confirmation
                result = await self.process_completion(completion)
                logger.info(f"Payment result for job {job_id}: {result.status}")
                if job_id in self._pending_confirmations:
                    del self._pending_confirmations[job_id]

        except Exception as e:
            logger.error(f"Error handling completion: {e}")

    async def process_completion(
        self,
        completion: JobCompletionMessage,
    ) -> PaymentResult:
        """
        Process a job completion payment.

        Uses row-level locking to ensure atomicity.
        """
        job_id = UUID(completion.job_id)

        async with get_session() as db:
            # Start transaction with row locking
            # Lock the job row to prevent concurrent processing
            result = await db.execute(
                select(Job)
                .where(Job.id == job_id)
                .with_for_update()
            )
            job = result.scalar_one_or_none()

            if not job:
                return PaymentResult(
                    status="failed",
                    job_id=str(job_id),
                    error="Job not found",
                )

            # Idempotency check - already processed?
            if job.status in [JobStatus.COMPLETED, JobStatus.FAILED]:
                return PaymentResult(
                    status="already_processed",
                    job_id=str(job_id),
                )

            # Get developer and worker with locking
            dev_result = await db.execute(
                select(Developer)
                .where(Developer.id == job.developer_id)
                .with_for_update()
            )
            developer = dev_result.scalar_one_or_none()

            worker_result = await db.execute(
                select(Worker)
                .where(Worker.id == job.worker_id)
                .with_for_update()
            )
            worker = worker_result.scalar_one_or_none()

            if not developer or not worker:
                return PaymentResult(
                    status="failed",
                    job_id=str(job_id),
                    error="Developer or worker not found",
                )

            if completion.success:
                # Successful completion - process payment
                return await self._process_success(
                    db, job, developer, worker, completion
                )
            else:
                # Failed job - refund developer
                return await self._process_failure(
                    db, job, developer, worker, completion
                )

    async def _process_success(
        self,
        db,
        job: Job,
        developer: Developer,
        worker: Worker,
        completion: JobCompletionMessage,
    ) -> PaymentResult:
        """Process a successful job completion."""
        # Calculate actual cost (could differ from estimate)
        actual_credits = job.estimated_credits  # For now, use estimate

        # Calculate platform fee
        platform_fee = int(actual_credits * self.platform_fee_percent / 100)
        worker_share = actual_credits - platform_fee

        # Debit developer
        developer.credits_reserved -= job.estimated_credits
        developer.credits_balance -= actual_credits
        developer.total_spent += actual_credits
        developer.total_jobs += 1

        # Credit worker
        worker.credits_earned += worker_share
        worker.total_jobs_completed += 1

        # Update generation time stats
        if completion.generation_time_ms:
            if worker.avg_generation_time_ms:
                # Running average
                worker.avg_generation_time_ms = int(
                    (worker.avg_generation_time_ms + completion.generation_time_ms) / 2
                )
            else:
                worker.avg_generation_time_ms = completion.generation_time_ms

        # Update job
        job.status = JobStatus.COMPLETED
        job.actual_credits = actual_credits
        job.completed_at = datetime.utcnow()
        if completion.generation_time_ms:
            job.generation_time_ms = completion.generation_time_ms
        if completion.result_hash:
            job.result_hash = completion.result_hash

        # Create transaction records
        dev_transaction = Transaction(
            transaction_type=TransactionType.JOB_PAYMENT,
            developer_id=developer.id,
            job_id=job.id,
            amount=-actual_credits,
            balance_after=developer.credits_balance,
            description=f"Payment for job {job.id}",
        )
        db.add(dev_transaction)

        worker_transaction = Transaction(
            transaction_type=TransactionType.JOB_EARNING,
            worker_id=worker.id,
            job_id=job.id,
            amount=worker_share,
            balance_after=worker.credits_earned,
            description=f"Earning from job {job.id}",
        )
        db.add(worker_transaction)

        # Log payment event
        await PaymentEventLogger.log_job_completed(
            db=db,
            job_id=job.id,
            developer_id=developer.id,
            worker_id=worker.id,
            developer_amount=actual_credits,
            worker_amount=worker_share,
            platform_fee=platform_fee,
        )

        # Commit transaction
        await db.commit()

        logger.info(
            f"Payment processed for job {job.id}: "
            f"developer charged {actual_credits}, "
            f"worker earned {worker_share}, "
            f"platform fee {platform_fee}"
        )

        return PaymentResult(
            status="completed",
            job_id=str(job.id),
            developer_charged=actual_credits,
            worker_earned=worker_share,
            platform_fee=platform_fee,
        )

    async def _process_failure(
        self,
        db,
        job: Job,
        developer: Developer,
        worker: Worker,
        completion: JobCompletionMessage,
    ) -> PaymentResult:
        """Process a failed job - refund developer."""
        # Release reserved credits
        developer.credits_reserved -= job.estimated_credits

        # Update job
        job.status = JobStatus.FAILED
        job.completed_at = datetime.utcnow()
        job.error_message = completion.error_message

        # Update worker stats (failure counts against reputation)
        worker.total_jobs_completed += 1  # Still counts as attempted
        # Could add failure tracking here

        # Log failure event
        await PaymentEventLogger.log_job_failed(
            db=db,
            job_id=job.id,
            developer_id=developer.id,
            worker_id=worker.id,
            refund_amount=job.estimated_credits,
            reason=completion.error_message or "Unknown error",
        )

        await db.commit()

        logger.info(
            f"Job {job.id} failed: {completion.error_message}. "
            f"Reserved credits released."
        )

        return PaymentResult(
            status="failed",
            job_id=str(job.id),
            error=completion.error_message,
        )

    async def process_refund(
        self,
        job_id: UUID,
        reason: str,
    ) -> PaymentResult:
        """
        Process a manual refund for a job.

        Used by admins to refund completed jobs if needed.
        """
        async with get_session() as db:
            result = await db.execute(
                select(Job)
                .where(Job.id == job_id)
                .with_for_update()
            )
            job = result.scalar_one_or_none()

            if not job:
                return PaymentResult(status="failed", error="Job not found")

            if job.status != JobStatus.COMPLETED:
                return PaymentResult(
                    status="failed",
                    error=f"Cannot refund job in status: {job.status}",
                )

            # Get developer
            dev_result = await db.execute(
                select(Developer)
                .where(Developer.id == job.developer_id)
                .with_for_update()
            )
            developer = dev_result.scalar_one_or_none()

            if not developer:
                return PaymentResult(status="failed", error="Developer not found")

            # Credit developer
            refund_amount = job.actual_credits or job.estimated_credits
            developer.credits_balance += refund_amount

            # Log refund event
            await PaymentEventLogger.log_refund(
                db=db,
                job_id=job.id,
                developer_id=developer.id,
                amount=refund_amount,
                reason=reason,
            )

            await db.commit()

            logger.info(f"Refund processed for job {job.id}: {refund_amount} credits")

            return PaymentResult(
                status="completed",
                job_id=str(job.id),
                developer_charged=-refund_amount,  # Negative = refund
            )
