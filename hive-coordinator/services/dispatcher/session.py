"""
Worker session model for Redis storage.

Each connected worker has a session stored in Redis, enabling
multiple dispatcher instances to know which workers are connected
and on which dispatcher.
"""

from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel

from shared.redis_client import get_redis


class WorkerSession(BaseModel):
    """
    Represents a connected worker's session.

    Stored in Redis with key: session:{worker_id}
    TTL is refreshed on each heartbeat.
    """
    worker_id: UUID
    dispatcher_id: str
    connected_at: datetime
    last_heartbeat: datetime
    is_available: bool = False
    supported_models: List[str] = []
    current_job_id: Optional[UUID] = None

    # Worker capabilities (cached from DB)
    gpu_name: Optional[str] = None
    gpu_vram_mb: Optional[int] = None
    accepts_nsfw: bool = False
    max_resolution: Optional[int] = None
    worker_type: str = "gpu"
    supports_encryption: bool = True

    def redis_key(self) -> str:
        """Get Redis key for this session."""
        return f"session:{self.worker_id}"

    def model_key(self, model: str) -> str:
        """Get Redis key for model availability index."""
        return f"model:{model}:workers"

    async def save(self, ttl: int = 60) -> None:
        """
        Save session to Redis with TTL.

        Args:
            ttl: Time-to-live in seconds (refreshed on heartbeat)
        """
        redis = get_redis()

        # Convert to the format expected by shared.redis_client.WorkerSession
        from shared.redis_client import WorkerSession as SharedSession
        shared_session = SharedSession(
            worker_id=str(self.worker_id),
            dispatcher_id=self.dispatcher_id,
            connected_at=self.connected_at,
            last_heartbeat=self.last_heartbeat,
            is_available=self.is_available,
            supported_models=self.supported_models,
            current_job_id=str(self.current_job_id) if self.current_job_id else None,
        )

        # Use RedisClient's save_session which properly maintains indexes
        await redis.save_session(shared_session, ttl)

    async def refresh(self, ttl: int = 60) -> None:
        """Refresh session TTL after heartbeat."""
        self.last_heartbeat = datetime.utcnow()
        await self.save(ttl)

    async def delete(self) -> None:
        """Remove session from Redis."""
        redis = get_redis()
        await redis.delete_session(str(self.worker_id))

    async def set_busy(self, job_id: UUID) -> None:
        """Mark worker as busy with a job."""
        self.is_available = False
        self.current_job_id = job_id
        await self.save()

    async def set_available(self) -> None:
        """Mark worker as available for jobs."""
        self.is_available = True
        self.current_job_id = None
        await self.save()

    @classmethod
    async def load(cls, worker_id: UUID) -> Optional["WorkerSession"]:
        """Load session from Redis."""
        redis = get_redis()
        data = await redis.get(f"session:{worker_id}")
        if data:
            return cls.model_validate_json(data)
        return None

    @classmethod
    async def get_available_for_model(cls, model: str) -> List[UUID]:
        """Get worker IDs available for a specific model."""
        # Note: This method is not used - availability is tracked via RedisClient
        return []
