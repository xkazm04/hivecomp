"""
WebSocket message handlers.

Processes incoming messages from workers and updates session state.
"""

import json
import logging
from datetime import datetime
from typing import TYPE_CHECKING, Any, Dict, Optional
from uuid import UUID

from shared.nats_client import get_nats
from shared.constants import SUBJECT_JOB_COMPLETION, SUBJECT_WORKER_STATUS
from shared.schemas.messages import JobCompletionMessage, WorkerStatusMessage

from services.dispatcher.session import WorkerSession
from services.dispatcher.signaling import SignalingSession

if TYPE_CHECKING:
    from services.dispatcher.connection_manager import ConnectionManager

logger = logging.getLogger(__name__)

# Cap how much of a malformed value we log to avoid huge payloads in logs.
_MAX_LOGGED_ID_LEN = 64


def _parse_uuid(
    value: Any,
    field: str,
    worker_id: Optional[UUID] = None,
) -> Optional[UUID]:
    """
    Parse a worker-supplied UUID string defensively.

    Returns the parsed UUID, or None if the value is missing/malformed.
    Logs a warning on failure so a single bad message does not raise out
    of the handler and tear down the WebSocket session.
    """
    if not isinstance(value, str) or not value:
        logger.warning(
            "Worker %s sent missing/non-string %s",
            worker_id,
            field,
        )
        return None
    try:
        return UUID(value)
    except (ValueError, AttributeError, TypeError):
        safe = value[:_MAX_LOGGED_ID_LEN]
        truncated = "..." if len(value) > _MAX_LOGGED_ID_LEN else ""
        logger.warning(
            "Worker %s sent malformed %s: %r%s",
            worker_id,
            field,
            safe,
            truncated,
        )
        return None


class MessageHandler:
    """Handles incoming WebSocket messages from workers."""

    def __init__(self, manager: "ConnectionManager"):
        self.manager = manager

    async def handle_message(
        self,
        worker_id: UUID,
        session: WorkerSession,
        message: Dict[str, Any],
    ) -> Dict[str, Any] | None:
        """
        Route and handle an incoming message.

        Returns a response message if applicable.
        """
        msg_type = message.get("type")

        if msg_type == "heartbeat":
            return await self._handle_heartbeat(session, message)

        elif msg_type == "status_update":
            return await self._handle_status_update(session, message)

        elif msg_type == "job_acknowledged":
            return await self._handle_job_ack(session, message)

        elif msg_type == "job_progress":
            return await self._handle_job_progress(session, message)

        elif msg_type == "job_completed":
            return await self._handle_job_completed(session, message)

        elif msg_type == "job_failed":
            return await self._handle_job_failed(session, message)

        # WebRTC signaling messages
        elif msg_type == "webrtc_ready":
            return await self._handle_webrtc_ready(worker_id, session, message)

        elif msg_type == "answer":
            return await self._handle_webrtc_answer(worker_id, session, message)

        elif msg_type == "ice_candidate":
            return await self._handle_webrtc_candidate(worker_id, session, message)

        else:
            logger.warning(f"Unknown message type: {msg_type} from worker {worker_id}")
            return {"type": "error", "message": f"Unknown message type: {msg_type}"}

    async def _handle_heartbeat(self, session: WorkerSession, message: Dict[str, Any]) -> Dict[str, Any]:
        """Handle heartbeat - update availability/models and refresh session TTL."""
        # Update availability and models from heartbeat payload
        if "is_available" in message:
            new_available = bool(message["is_available"])
            if new_available != session.is_available:
                if new_available:
                    await session.set_available()
                else:
                    session.is_available = False
                    await session.save()
                logger.info(f"Worker {session.worker_id} availability changed to {new_available}")

        if "supported_models" in message and message["supported_models"]:
            session.supported_models = message["supported_models"]

        await session.refresh()
        logger.debug(f"Heartbeat from worker {session.worker_id} (available={session.is_available}, models={session.supported_models})")
        return {"type": "heartbeat_ack", "timestamp": datetime.utcnow().isoformat()}

    async def _handle_status_update(
        self,
        session: WorkerSession,
        message: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Handle worker status update."""
        data = message.get("data", {})

        # Update session state
        if "is_available" in data:
            if data["is_available"]:
                await session.set_available()
            else:
                session.is_available = False
                await session.save()

        if "supported_models" in data:
            session.supported_models = data["supported_models"]
            await session.save()

        if "accepts_nsfw" in data:
            session.accepts_nsfw = data["accepts_nsfw"]
            await session.save()

        # Publish status update to NATS
        nats = get_nats()
        status_msg = WorkerStatusMessage(
            worker_id=str(session.worker_id),
            dispatcher_id=session.dispatcher_id,
            is_online=True,
            is_available=session.is_available,
            supported_models=session.supported_models,
            current_job_id=str(session.current_job_id) if session.current_job_id else None,
            timestamp=datetime.utcnow(),
        )
        await nats.publish(SUBJECT_WORKER_STATUS, status_msg)

        logger.info(f"Worker {session.worker_id} status updated: available={session.is_available}")

        return {"type": "status_ack", "success": True}

    async def _handle_job_ack(
        self,
        session: WorkerSession,
        message: Dict[str, Any],
    ) -> Dict[str, Any] | None:
        """
        Handle job acknowledgment from worker.

        Worker confirms they received and can process the job,
        or rejects it (e.g., model no longer available).
        """
        data = message.get("data", {})
        job_id = data.get("job_id")
        accepted = data.get("accepted", True)
        rejection_reason = data.get("rejection_reason")

        if not job_id:
            return {"type": "error", "message": "job_id required"}

        job_uuid = _parse_uuid(job_id, "job_id", session.worker_id)
        if job_uuid is None:
            return {"type": "error", "message": "Invalid job_id"}

        nats = get_nats()

        if accepted:
            # Worker accepted - mark as busy
            await session.set_busy(job_uuid)
            logger.info(f"Worker {session.worker_id} accepted job {job_id}")

            # Notify matcher that job was accepted
            await nats.publish_raw(
                f"jobs.ack.{job_id}",
                {"accepted": True, "worker_id": str(session.worker_id)},
            )
        else:
            # Worker rejected - notify matcher to reassign
            logger.warning(
                f"Worker {session.worker_id} rejected job {job_id}: {rejection_reason}"
            )
            await nats.publish_raw(
                f"jobs.ack.{job_id}",
                {
                    "accepted": False,
                    "worker_id": str(session.worker_id),
                    "reason": rejection_reason,
                },
            )

        return None  # No response needed

    async def _handle_job_progress(
        self,
        session: WorkerSession,
        message: Dict[str, Any],
    ) -> None:
        """Handle job progress update (e.g., step count)."""
        data = message.get("data", {})
        job_id = data.get("job_id")
        progress = data.get("progress", 0)
        step = data.get("step")
        total_steps = data.get("total_steps")

        logger.debug(
            f"Job {job_id} progress: {progress}% (step {step}/{total_steps})"
        )

        # Could publish to NATS for developer callbacks
        # For now, just log
        return None

    async def _handle_job_completed(
        self,
        session: WorkerSession,
        message: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Handle job completion from worker."""
        data = message.get("data", {})
        job_id = data.get("job_id")
        result_hash = data.get("result_hash")
        generation_time_ms = data.get("generation_time_ms")

        if not job_id:
            return {"type": "error", "message": "job_id required"}

        job_uuid = _parse_uuid(job_id, "job_id", session.worker_id)
        if job_uuid is None:
            return {"type": "error", "message": "Invalid job_id"}

        # Load job and verify ownership BEFORE mutating any state. Without
        # this check a malicious or buggy worker could complete a job owned
        # by someone else, redirecting payment to themselves.
        from shared.database import get_session as get_db_session
        from shared.models import Job, JobStatus

        developer_id: Optional[str] = None
        ownership_ok = False
        try:
            async with get_db_session() as db:
                from sqlalchemy import select
                result = await db.execute(
                    select(Job).where(Job.id == job_uuid)
                )
                job = result.scalar_one_or_none()
                if job is None:
                    logger.error(
                        f"Job {job_id} not found when worker {session.worker_id} "
                        f"reported completion; skipping completion publish"
                    )
                elif job.worker_id != session.worker_id:
                    logger.warning(
                        f"Worker {session.worker_id} attempted to complete job "
                        f"{job_id} owned by worker {job.worker_id}; rejecting"
                    )
                else:
                    ownership_ok = True
                    developer_id = str(job.developer_id)
                    job.status = JobStatus.COMPLETED
                    job.result_hash = result_hash
                    job.generation_time_ms = generation_time_ms
                    job.completed_at = datetime.utcnow()
                    await db.commit()
                    logger.info(f'Job {job_id} status updated to COMPLETED')
        except Exception as e:
            logger.error(f'Error updating job status: {e}')

        if not ownership_ok or not developer_id:
            return {"type": "error", "message": "Job not owned by worker"}

        # Mark worker as available again now that ownership is confirmed.
        await session.set_available()

        # Publish completion to NATS for payment processor
        nats = get_nats()
        completion_msg = JobCompletionMessage(
            job_id=job_id,
            worker_id=str(session.worker_id),
            developer_id=developer_id,
            success=True,
            result_hash=result_hash,
            generation_time_ms=generation_time_ms,
            completed_at=datetime.utcnow(),
            reporter="worker",
        )
        await nats.publish(SUBJECT_JOB_COMPLETION, completion_msg)

        logger.info(
            f"Worker {session.worker_id} completed job {job_id} "
            f"in {generation_time_ms}ms"
        )

        return {"type": "job_complete_ack", "job_id": job_id}

    async def _handle_job_failed(
        self,
        session: WorkerSession,
        message: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Handle job failure from worker."""
        data = message.get("data", {})
        job_id = data.get("job_id")
        error_message = data.get("error_message", "Unknown error")

        if not job_id:
            return {"type": "error", "message": "job_id required"}

        job_uuid = _parse_uuid(job_id, "job_id", session.worker_id)
        if job_uuid is None:
            return {"type": "error", "message": "Invalid job_id"}

        # Load job and verify ownership BEFORE mutating any state. Without
        # this check a buggy or malicious worker could fail a job owned by
        # someone else, silently dropping it and triggering a refund debit
        # against the wrong developer.
        from shared.database import get_session as get_db_session
        from shared.models import Job

        developer_id: Optional[str] = None
        ownership_ok = False
        try:
            async with get_db_session() as db:
                from sqlalchemy import select
                result = await db.execute(
                    select(Job).where(Job.id == job_uuid)
                )
                job = result.scalar_one_or_none()
                if job is None:
                    logger.error(
                        f"Job {job_id} not found when worker {session.worker_id} "
                        f"reported failure; skipping failure publish"
                    )
                elif job.worker_id != session.worker_id:
                    logger.warning(
                        f"Worker {session.worker_id} attempted to fail job "
                        f"{job_id} owned by worker {job.worker_id}; rejecting"
                    )
                else:
                    ownership_ok = True
                    developer_id = str(job.developer_id)
        except Exception as e:
            logger.error(f"Error loading job {job_id} for failure publish: {e}")

        if not ownership_ok or not developer_id:
            return {"type": "error", "message": "Job not owned by worker"}

        # Mark worker as available again now that ownership is confirmed.
        await session.set_available()

        # Publish failure to NATS for payment processor
        nats = get_nats()
        completion_msg = JobCompletionMessage(
            job_id=job_id,
            worker_id=str(session.worker_id),
            developer_id=developer_id,
            success=False,
            error_message=error_message,
            completed_at=datetime.utcnow(),
            reporter="worker",
        )
        await nats.publish(SUBJECT_JOB_COMPLETION, completion_msg)

        logger.warning(
            f"Worker {session.worker_id} failed job {job_id}: {error_message}"
        )

        return {"type": "job_fail_ack", "job_id": job_id}

    # =========================================================================
    # WebRTC Signaling Handlers
    # =========================================================================

    async def _handle_webrtc_ready(
        self,
        worker_id: UUID,
        session: WorkerSession,
        message: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Handle worker ready for WebRTC.

        Worker signals they are ready to receive the SDP offer from the developer.
        """
        job_id = message.get("job_id")
        if not job_id:
            return {"type": "error", "message": "job_id required"}

        job_uuid = _parse_uuid(job_id, "job_id", worker_id)
        if job_uuid is None:
            return {"type": "error", "message": "Invalid job_id"}

        # Update signaling session
        signaling = await SignalingSession.load(job_uuid)
        if not signaling:
            logger.warning(f"No signaling session for job {job_id}")
            return {"type": "error", "message": "Signaling session not found"}

        # Set worker info
        await signaling.set_worker(worker_id, self.manager.dispatcher_id)

        logger.info(f"Worker {worker_id} ready for WebRTC on job {job_id}")

        # If developer is already connected and has sent an offer, forward it
        if signaling.developer_connected and signaling.offer_sdp:
            await self.manager.send_to_worker(worker_id, {
                "type": "offer",
                "job_id": job_id,
                "sdp": signaling.offer_sdp,
            })
            # Forward any pending ICE candidates
            for candidate in signaling.developer_candidates:
                candidate_data = json.loads(candidate)
                await self.manager.send_to_worker(worker_id, {
                    "type": "ice_candidate",
                    "job_id": job_id,
                    **candidate_data,
                })

        return {"type": "webrtc_ready_ack", "job_id": job_id}

    async def _handle_webrtc_answer(
        self,
        worker_id: UUID,
        session: WorkerSession,
        message: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        """
        Relay SDP answer from worker to developer.
        """
        job_id = message.get("job_id")
        sdp = message.get("sdp")

        if not job_id or not sdp:
            return {"type": "error", "message": "job_id and sdp required"}

        job_uuid = _parse_uuid(job_id, "job_id", worker_id)
        if job_uuid is None:
            return {"type": "error", "message": "Invalid job_id"}

        # Update signaling session
        signaling = await SignalingSession.load(job_uuid)
        if not signaling:
            return {"type": "error", "message": "Signaling session not found"}

        await signaling.set_answer(sdp)

        # Relay answer to developer via signaling manager
        await self.manager.relay_to_developer(job_id, {
            "type": "answer",
            "job_id": job_id,
            "sdp": sdp,
        })

        logger.info(f"Relayed WebRTC answer for job {job_id}")
        return None

    async def _handle_webrtc_candidate(
        self,
        worker_id: UUID,
        session: WorkerSession,
        message: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        """
        Relay ICE candidate from worker to developer.
        """
        job_id = message.get("job_id")
        candidate = message.get("candidate")

        if not job_id or not candidate:
            return {"type": "error", "message": "job_id and candidate required"}

        job_uuid = _parse_uuid(job_id, "job_id", worker_id)
        if job_uuid is None:
            return {"type": "error", "message": "Invalid job_id"}

        # Update signaling session
        signaling = await SignalingSession.load(job_uuid)
        if not signaling:
            return {"type": "error", "message": "Signaling session not found"}

        # Store candidate
        candidate_data = json.dumps({
            "candidate": candidate,
            "sdp_mid": message.get("sdp_mid"),
            "sdp_mline_index": message.get("sdp_mline_index"),
        })
        await signaling.add_worker_candidate(candidate_data)

        # Relay to developer
        await self.manager.relay_to_developer(job_id, {
            "type": "ice_candidate",
            "job_id": job_id,
            "candidate": candidate,
            "sdp_mid": message.get("sdp_mid"),
            "sdp_mline_index": message.get("sdp_mline_index"),
        })

        logger.debug(f"Relayed ICE candidate for job {job_id}")
        return None
