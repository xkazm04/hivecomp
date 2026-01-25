"""
Redis client wrapper for session management and caching.
"""

import json
import logging
from datetime import datetime
from typing import Any, List, Optional
from uuid import UUID

import redis.asyncio as redis
from pydantic import BaseModel

from shared.config import get_settings
from shared.constants import SESSION_TTL_SECONDS

logger = logging.getLogger(__name__)
settings = get_settings()


class WorkerSession(BaseModel):
    """
    Worker session stored in Redis.

    Represents the real-time state of a connected worker.
    """

    worker_id: str
    dispatcher_id: str
    connected_at: datetime
    last_heartbeat: datetime
    is_available: bool = False
    supported_models: List[str] = []
    current_job_id: Optional[str] = None

    def redis_key(self) -> str:
        return f"session:{self.worker_id}"

    @classmethod
    def from_redis(cls, data: str) -> "WorkerSession":
        return cls.model_validate_json(data)


class RedisClient:
    """
    Redis client with session management helpers.

    Provides:
    - Worker session CRUD
    - Distributed locking
    - Rate limiting
    - Caching
    """

    def __init__(self):
        self._redis: Optional[redis.Redis] = None

    @property
    def is_connected(self) -> bool:
        return self._redis is not None

    async def connect(self) -> None:
        """Connect to Redis server."""
        logger.info(f"Connecting to Redis at {settings.redis_url}")
        self._redis = redis.from_url(
            settings.redis_url,
            encoding="utf-8",
            decode_responses=True,
        )
        # Test connection
        await self._redis.ping()
        logger.info("Connected to Redis")

    async def close(self) -> None:
        """Close Redis connection."""
        if self._redis:
            await self._redis.close()
            self._redis = None
            logger.info("Redis connection closed")

    # ==========================================================================
    # Session Management
    # ==========================================================================

    async def save_session(
        self,
        session: WorkerSession,
        ttl: int = SESSION_TTL_SECONDS,
    ) -> None:
        """Save a worker session with TTL."""
        await self._redis.set(
            session.redis_key(),
            session.model_dump_json(),
            ex=ttl,
        )
        # Also add to dispatcher's worker set
        await self._redis.sadd(
            f"dispatcher:{session.dispatcher_id}:workers",
            session.worker_id,
        )
        # Add to online workers sorted set (for quick availability queries)
        await self._redis.zadd(
            "workers:online",
            {session.worker_id: session.last_heartbeat.timestamp()},
        )

    async def get_session(self, worker_id: str) -> Optional[WorkerSession]:
        """Get a worker session by ID."""
        data = await self._redis.get(f"session:{worker_id}")
        if data:
            return WorkerSession.from_redis(data)
        return None

    async def delete_session(self, worker_id: str) -> None:
        """Delete a worker session."""
        session = await self.get_session(worker_id)
        if session:
            await self._redis.delete(session.redis_key())
            await self._redis.srem(
                f"dispatcher:{session.dispatcher_id}:workers",
                worker_id,
            )
            await self._redis.zrem("workers:online", worker_id)

    async def refresh_session(
        self,
        worker_id: str,
        ttl: int = SESSION_TTL_SECONDS,
    ) -> bool:
        """Refresh session TTL. Returns True if session exists."""
        key = f"session:{worker_id}"
        return await self._redis.expire(key, ttl)

    async def update_session_heartbeat(
        self,
        worker_id: str,
        is_available: bool,
        supported_models: List[str],
        current_job_id: Optional[str] = None,
    ) -> Optional[WorkerSession]:
        """Update session with heartbeat data."""
        session = await self.get_session(worker_id)
        if session:
            session.last_heartbeat = datetime.utcnow()
            session.is_available = is_available
            session.supported_models = supported_models
            session.current_job_id = current_job_id
            await self.save_session(session)
            return session
        return None

    # ==========================================================================
    # Worker Queries
    # ==========================================================================

    async def get_available_workers(
        self,
        model: Optional[str] = None,
    ) -> List[WorkerSession]:
        """Get all available workers, optionally filtered by model."""
        workers = []

        # Get all online worker IDs
        worker_ids = await self._redis.zrange("workers:online", 0, -1)

        for worker_id in worker_ids:
            session = await self.get_session(worker_id)
            if session and session.is_available:
                if model is None or model in session.supported_models:
                    workers.append(session)

        return workers

    async def get_dispatcher_workers(self, dispatcher_id: str) -> List[str]:
        """Get all worker IDs connected to a dispatcher."""
        return list(await self._redis.smembers(f"dispatcher:{dispatcher_id}:workers"))

    # ==========================================================================
    # Distributed Locking
    # ==========================================================================

    async def acquire_lock(
        self,
        name: str,
        ttl: int = 30,
    ) -> bool:
        """Acquire a distributed lock. Returns True if acquired."""
        return await self._redis.set(
            f"lock:{name}",
            settings.instance_id or "unknown",
            nx=True,
            ex=ttl,
        )

    async def release_lock(self, name: str) -> None:
        """Release a distributed lock."""
        await self._redis.delete(f"lock:{name}")

    # ==========================================================================
    # Rate Limiting
    # ==========================================================================

    async def check_rate_limit(
        self,
        key: str,
        limit: int,
        window_seconds: int,
    ) -> tuple[bool, int]:
        """
        Check rate limit using sliding window.

        Returns (allowed, remaining).
        """
        now = datetime.utcnow().timestamp()
        window_start = now - window_seconds
        rate_key = f"rate:{key}"

        # Remove old entries
        await self._redis.zremrangebyscore(rate_key, 0, window_start)

        # Count current entries
        count = await self._redis.zcard(rate_key)

        if count >= limit:
            return False, 0

        # Add new entry
        await self._redis.zadd(rate_key, {str(now): now})
        await self._redis.expire(rate_key, window_seconds)

        return True, limit - count - 1

    # ==========================================================================
    # Generic Cache Operations
    # ==========================================================================

    async def get(self, key: str) -> Optional[str]:
        """Get a value by key."""
        return await self._redis.get(key)

    async def set(
        self,
        key: str,
        value: str,
        ttl: Optional[int] = None,
    ) -> None:
        """Set a value with optional TTL."""
        if ttl:
            await self._redis.set(key, value, ex=ttl)
        else:
            await self._redis.set(key, value)

    async def delete(self, key: str) -> None:
        """Delete a key."""
        await self._redis.delete(key)

    async def exists(self, key: str) -> bool:
        """Check if a key exists."""
        return await self._redis.exists(key) > 0


# Global client instance
_redis_client: Optional[RedisClient] = None


def get_redis() -> RedisClient:
    """Get the global Redis client instance."""
    global _redis_client
    if _redis_client is None:
        _redis_client = RedisClient()
    return _redis_client


async def init_redis() -> RedisClient:
    """Initialize and connect the global Redis client."""
    client = get_redis()
    if not client.is_connected:
        await client.connect()
    return client


async def close_redis() -> None:
    """Close the global Redis client."""
    global _redis_client
    if _redis_client:
        await _redis_client.close()
        _redis_client = None
