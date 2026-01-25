"""
FastAPI dependencies for authentication and database access.
"""

from typing import Annotated
from uuid import UUID

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shared.database import get_db
from shared.models import Developer, Worker
from shared.redis_client import get_redis, RedisClient
from shared.nats_client import get_nats, NatsClient

from services.api.security import verify_api_key, verify_worker_token


async def get_current_developer(
    x_api_key: Annotated[str, Header()],
    db: AsyncSession = Depends(get_db),
) -> Developer:
    """
    Authenticate developer using API key header.

    Usage:
        @router.get("/me")
        async def get_profile(developer: Developer = Depends(get_current_developer)):
            return developer
    """
    if not x_api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing X-API-Key header",
        )

    # Find developer by verifying API key
    result = await db.execute(select(Developer).where(Developer.is_active == True))
    developers = result.scalars().all()

    for developer in developers:
        if verify_api_key(x_api_key, developer.api_key_hash):
            return developer

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid API key",
    )


async def get_current_worker(
    authorization: Annotated[str, Header()],
    db: AsyncSession = Depends(get_db),
) -> Worker:
    """
    Authenticate worker using Bearer token header.

    Usage:
        @router.get("/me")
        async def get_profile(worker: Worker = Depends(get_current_worker)):
            return worker
    """
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header",
        )

    token = authorization.replace("Bearer ", "")

    # Find worker by verifying token
    result = await db.execute(select(Worker).where(Worker.is_active == True))
    workers = result.scalars().all()

    for worker in workers:
        if verify_worker_token(token, worker.auth_token_hash):
            return worker

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid token",
    )


def get_redis_client() -> RedisClient:
    """Get Redis client dependency."""
    return get_redis()


def get_nats_client() -> NatsClient:
    """Get NATS client dependency."""
    return get_nats()


# Type aliases for cleaner dependency injection
DbSession = Annotated[AsyncSession, Depends(get_db)]
CurrentDeveloper = Annotated[Developer, Depends(get_current_developer)]
CurrentWorker = Annotated[Worker, Depends(get_current_worker)]
Redis = Annotated[RedisClient, Depends(get_redis_client)]
Nats = Annotated[NatsClient, Depends(get_nats_client)]
