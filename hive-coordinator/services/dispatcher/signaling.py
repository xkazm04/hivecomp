"""
WebRTC signaling session management.

Manages temporary signaling sessions between developers and workers
for WebRTC connection establishment.
"""

from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel

from shared.redis_client import get_redis


# TTL for signaling sessions (5 minutes)
SIGNALING_SESSION_TTL = 300


class SignalingSession(BaseModel):
    """
    WebRTC signaling session stored in Redis.

    Manages the state of WebRTC connection establishment between
    a developer and worker for a specific job.
    """

    job_id: UUID
    developer_id: UUID
    worker_id: Optional[UUID] = None
    dispatcher_id: Optional[str] = None

    # Connection state
    developer_connected: bool = False
    worker_ready: bool = False

    # WebRTC state
    offer_sdp: Optional[str] = None
    answer_sdp: Optional[str] = None
    developer_candidates: List[str] = []
    worker_candidates: List[str] = []

    created_at: datetime

    def redis_key(self) -> str:
        """Get Redis key for this session."""
        return f"signaling:{self.job_id}"

    @classmethod
    async def create(
        cls,
        job_id: UUID,
        developer_id: UUID,
    ) -> "SignalingSession":
        """
        Create a new signaling session.

        Args:
            job_id: The job this signaling session is for
            developer_id: The developer who created the job

        Returns:
            The created SignalingSession
        """
        session = cls(
            job_id=job_id,
            developer_id=developer_id,
            created_at=datetime.utcnow(),
        )
        await session.save()
        return session

    async def save(self, ttl: int = SIGNALING_SESSION_TTL) -> None:
        """
        Save session to Redis with TTL.

        Args:
            ttl: Time-to-live in seconds
        """
        redis = get_redis()
        await redis.set(
            self.redis_key(),
            self.model_dump_json(),
            ttl=ttl,
        )

    @classmethod
    async def load(cls, job_id: UUID) -> Optional["SignalingSession"]:
        """
        Load session from Redis.

        Args:
            job_id: The job ID to load the session for

        Returns:
            The SignalingSession if found, None otherwise
        """
        redis = get_redis()
        data = await redis.get(f"signaling:{job_id}")
        if data:
            return cls.model_validate_json(data)
        return None

    async def delete(self) -> None:
        """Delete session from Redis."""
        redis = get_redis()
        await redis.delete(self.redis_key())

    async def set_worker(
        self,
        worker_id: UUID,
        dispatcher_id: str,
    ) -> None:
        """
        Set the worker for this signaling session.

        Args:
            worker_id: The worker's ID
            dispatcher_id: The dispatcher the worker is connected to
        """
        self.worker_id = worker_id
        self.dispatcher_id = dispatcher_id
        self.worker_ready = True
        await self.save()

    async def set_developer_connected(self, connected: bool = True) -> None:
        """
        Set developer connection state.

        Args:
            connected: Whether the developer is connected
        """
        self.developer_connected = connected
        await self.save()

    async def set_offer(self, sdp: str) -> None:
        """
        Set the SDP offer from the developer.

        Args:
            sdp: The SDP offer string
        """
        self.offer_sdp = sdp
        await self.save()

    async def set_answer(self, sdp: str) -> None:
        """
        Set the SDP answer from the worker.

        Args:
            sdp: The SDP answer string
        """
        self.answer_sdp = sdp
        await self.save()

    async def add_developer_candidate(self, candidate: str) -> None:
        """
        Add an ICE candidate from the developer.

        Args:
            candidate: The ICE candidate JSON string
        """
        self.developer_candidates.append(candidate)
        await self.save()

    async def add_worker_candidate(self, candidate: str) -> None:
        """
        Add an ICE candidate from the worker.

        Args:
            candidate: The ICE candidate JSON string
        """
        self.worker_candidates.append(candidate)
        await self.save()
