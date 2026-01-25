"""
Job Matcher - Core matching logic with NATS consumer group.

Consumes pending jobs, matches to available workers,
and publishes assignments with acknowledgment handling.
"""

import asyncio
import json
import logging
from datetime import datetime
from typing import Optional
from uuid import UUID

from sqlalchemy import select

from shared.database import get_session
from shared.models import Job, JobStatus
from shared.nats_client import get_nats
from shared.redis_client import get_redis
from shared.schemas.messages import JobPendingMessage, JobAssignedMessage
from shared.constants import (
    STREAM_JOBS,
    SUBJECT_JOB_PENDING_WILDCARD,
    CONSUMER_MATCHERS,
)

from services.matcher.worker_selector import WorkerSelector
from services.dispatcher.session import WorkerSession

logger = logging.getLogger(__name__)


class JobMatcher:
    """
    Matches pending jobs to available workers.

    Uses NATS JetStream consumer groups for reliable,
    scalable job processing across multiple matcher instances.
    """

    def __init__(self):
        self.worker_selector = WorkerSelector()
        self._running = False
        self._subscription = None
        self._ack_timeout = 30  # seconds
        self._max_retries = 3
        self._retry_delay_base = 5  # seconds

    async def start(self) -> None:
        """Start the matcher and begin consuming jobs."""
        self._running = True

        # Refresh reputation cache
        await self.worker_selector.refresh_reputation_cache()

        # Start reputation cache refresh task
        asyncio.create_task(self._reputation_refresh_loop())

        # Subscribe to pending jobs
        nats = get_nats()
        self._subscription = await nats.subscribe_consumer_group(
            stream=STREAM_JOBS,
            subject=SUBJECT_JOB_PENDING_WILDCARD,
            consumer_name=CONSUMER_MATCHERS,
            callback=self._handle_pending_job,
        )

        logger.info("Job matcher started")

    async def stop(self) -> None:
        """Stop the matcher gracefully."""
        self._running = False

        if self._subscription:
            await self._subscription.unsubscribe()

        logger.info("Job matcher stopped")

    async def _reputation_refresh_loop(self) -> None:
        """Periodically refresh worker reputation cache."""
        while self._running:
            try:
                await asyncio.sleep(60)  # Refresh every minute
                await self.worker_selector.refresh_reputation_cache()
            except Exception as e:
                logger.error(f"Error refreshing reputation cache: {e}")

    async def _handle_pending_job(self, msg) -> None:
        """
        Handle a pending job from NATS.

        This is called by the NATS consumer for each job message.
        """
        try:
            # Parse job message
            job = JobPendingMessage.model_validate_json(msg.data.decode())
            logger.info(f"Received pending job: {job.job_id} (model: {job.model})")

            # Check job retry count
            metadata = msg.metadata
            num_delivered = getattr(metadata, 'num_delivered', 1)

            if num_delivered > self._max_retries:
                logger.warning(f"Job {job.job_id} exceeded max retries, dead-lettering")
                await self._dead_letter_job(job)
                await msg.ack()
                return

            # Find a worker
            worker = await self.worker_selector.find_best_worker(job)

            if not worker:
                # No workers available, NAK with delay for retry
                delay = self._retry_delay_base * num_delivered
                logger.info(f"No workers for job {job.job_id}, retrying in {delay}s")
                await msg.nak(delay=delay)
                return

            # Assign the job
            success = await self._assign_job(job, worker)

            if success:
                await msg.ack()
            else:
                # Assignment failed (worker disconnected?), retry
                await msg.nak(delay=self._retry_delay_base)

        except Exception as e:
            logger.error(f"Error handling pending job: {e}")
            await msg.nak(delay=self._retry_delay_base)

    async def _assign_job(
        self,
        job: JobPendingMessage,
        worker: WorkerSession,
    ) -> bool:
        """
        Assign a job to a worker.

        Updates job status and publishes to dispatcher.

        Returns:
            True if assignment successful, False otherwise
        """
        try:
            # Update job status in database
            async with get_session() as db:
                result = await db.execute(
                    select(Job).where(Job.id == UUID(job.job_id))
                )
                db_job = result.scalar_one_or_none()

                if not db_job:
                    logger.error(f"Job {job.job_id} not found in database")
                    return False

                if db_job.status != JobStatus.PENDING:
                    logger.warning(f"Job {job.job_id} not pending: {db_job.status}")
                    return True  # ACK to prevent retry

                # Update status
                db_job.status = JobStatus.ASSIGNED
                db_job.worker_id = worker.worker_id
                db_job.assigned_at = datetime.utcnow()
                await db.commit()

            # Mark worker as busy (optimistically)
            await worker.set_busy(UUID(job.job_id))

            # Publish assignment to dispatcher
            nats = get_nats()
            assignment = JobAssignedMessage(
                job_id=job.job_id,
                worker_id=str(worker.worker_id),
                model=job.model,
                width=job.width,
                height=job.height,
                steps=job.steps,
                cfg_scale=job.cfg_scale,
                sampler=job.sampler,
                
                developer_pubkey=job.developer_pubkey,
                payload_url=job.payload_url or "",
                result_url=job.callback_url or "",
                timeout_seconds=self._ack_timeout,
                assigned_at=datetime.utcnow(),
                
            )

            # Publish to dispatcher's subject for this worker
            subject = f"jobs.assigned.{worker.dispatcher_id}.{worker.worker_id}"
            await nats.publish_raw(subject, assignment.model_dump_json())

            logger.info(
                f"Assigned job {job.job_id} to worker {worker.worker_id} "
                f"via dispatcher {worker.dispatcher_id}"
            )

            # Start ACK timeout monitor
            asyncio.create_task(
                self._monitor_ack(job.job_id, str(worker.worker_id))
            )

            return True

        except Exception as e:
            logger.error(f"Error assigning job {job.job_id}: {e}")
            return False

    async def _monitor_ack(self, job_id: str, worker_id: str) -> None:
        """
        Monitor for job acknowledgment from worker.

        If ACK not received within timeout, mark worker as problematic
        and the job will be reassigned by the NAK handler.
        """
        try:
            nats = get_nats()

            # Subscribe to ACK subject
            ack_received = asyncio.Event()

            async def on_ack(msg):
                data = json.loads(msg.data.decode())
                if data.get("accepted"):
                    ack_received.set()
                    logger.info(f"Job {job_id} acknowledged by worker {worker_id}")
                else:
                    # Worker rejected, update job status
                    reason = data.get("reason", "unknown")
                    logger.warning(f"Worker {worker_id} rejected job {job_id}: {reason}")
                    await self._handle_job_rejection(job_id, worker_id)

            sub = await nats.subscribe_raw(f"jobs.ack.{job_id}", on_ack)

            try:
                # Wait for ACK with timeout
                await asyncio.wait_for(ack_received.wait(), timeout=self._ack_timeout)
            except asyncio.TimeoutError:
                logger.warning(f"ACK timeout for job {job_id} from worker {worker_id}")
                await self._handle_ack_timeout(job_id, worker_id)
            finally:
                await sub.unsubscribe()

        except Exception as e:
            logger.error(f"Error monitoring ACK for job {job_id}: {e}")

    async def _handle_job_rejection(self, job_id: str, worker_id: str) -> None:
        """Handle worker rejecting a job."""
        async with get_session() as db:
            result = await db.execute(
                select(Job).where(Job.id == UUID(job_id))
            )
            job = result.scalar_one_or_none()

            if job and job.status == JobStatus.ASSIGNED:
                # Reset to pending for reassignment
                job.status = JobStatus.PENDING
                job.worker_id = None
                job.assigned_at = None
                await db.commit()

                # Re-publish to pending queue
                nats = get_nats()
                pending_msg = JobPendingMessage(
                    job_id=job_id,
                    developer_id=str(job.developer_id),
                    model=job.model,
                    width=job.width,
                    height=job.height,
                    steps=job.steps,
                    cfg_scale=job.cfg_scale,
                    sampler=job.sampler,
                    is_nsfw=job.is_nsfw,
                    developer_pubkey=job.developer_pubkey,
                    payload_url=job.payload_url,
                    callback_url=job.callback_url,
                    estimated_credits=job.estimated_credits,
                    created_at=job.created_at,
                )
                from shared.constants import SUBJECT_JOB_PENDING
                await nats.publish(
                    SUBJECT_JOB_PENDING.format(model=job.model),
                    pending_msg,
                )

                logger.info(f"Job {job_id} returned to pending after rejection")

    async def _handle_ack_timeout(self, job_id: str, worker_id: str) -> None:
        """Handle ACK timeout - worker didn't respond."""
        # Similar to rejection, but also mark worker as potentially problematic
        await self._handle_job_rejection(job_id, worker_id)

        # Could also update worker reputation or mark as offline
        # For now, session will expire naturally if worker is truly offline

    async def _dead_letter_job(self, job: JobPendingMessage) -> None:
        """
        Move job to dead-letter queue after max retries.

        The job can be manually reviewed and requeued.
        """
        async with get_session() as db:
            result = await db.execute(
                select(Job).where(Job.id == UUID(job.job_id))
            )
            db_job = result.scalar_one_or_none()

            if db_job:
                db_job.status = JobStatus.EXPIRED
                await db.commit()

        # Publish to dead-letter subject
        nats = get_nats()
        await nats.publish_raw("jobs.deadletter", {
            "job_id": job.job_id,
            "reason": "max_retries_exceeded",
            "model": job.model,
            "timestamp": datetime.utcnow().isoformat(),
        })

        logger.warning(f"Job {job.job_id} moved to dead-letter queue")
