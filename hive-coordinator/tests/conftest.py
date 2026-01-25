"""
Test fixtures for the hive-coordinator v2 architecture.

Provides:
- In-memory SQLite database
- Mock NATS client
- Mock Redis client
- Test developer and worker fixtures
"""

import pytest
import asyncio
from typing import AsyncGenerator, Generator
from uuid import uuid4
from unittest.mock import AsyncMock, MagicMock

from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker

from shared.models import Base, Developer, Worker
from shared.database import get_session
from services.api.security import generate_api_key, hash_api_key, generate_worker_token, hash_worker_token
from services.api.main import app
from services.api.dependencies import get_db, get_nats, get_redis

# Use SQLite for testing
TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest.fixture(scope="session")
def event_loop() -> Generator:
    """Create an instance of the default event loop for each test case."""
    loop = asyncio.get_event_loop_policy().new_event_loop()
    yield loop
    loop.close()


@pytest.fixture(scope="function")
async def engine():
    """Create a test database engine."""
    engine = create_async_engine(
        TEST_DATABASE_URL,
        echo=False,
    )

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    yield engine

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)

    await engine.dispose()


@pytest.fixture(scope="function")
async def db_session(engine) -> AsyncGenerator[AsyncSession, None]:
    """Create a test database session."""
    async_session_maker = async_sessionmaker(
        engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )

    async with async_session_maker() as session:
        yield session


@pytest.fixture
def mock_nats():
    """Create a mock NATS client."""
    mock = AsyncMock()
    mock.publish = AsyncMock()
    mock.publish_raw = AsyncMock()
    mock.subscribe = AsyncMock()
    mock.subscribe_raw = AsyncMock()
    mock.subscribe_consumer_group = AsyncMock()
    return mock


@pytest.fixture
def mock_redis():
    """Create a mock Redis client."""
    mock = AsyncMock()
    mock.get = AsyncMock(return_value=None)
    mock.set = AsyncMock()
    mock.delete = AsyncMock()
    mock.sadd = AsyncMock()
    mock.srem = AsyncMock()
    mock.smembers = AsyncMock(return_value=set())
    mock.expire = AsyncMock()
    return mock


@pytest.fixture(scope="function")
async def client(db_session: AsyncSession, mock_nats, mock_redis) -> AsyncGenerator[AsyncClient, None]:
    """Create a test client with database, NATS, and Redis overrides."""

    async def override_get_db():
        yield db_session

    async def override_get_nats():
        return mock_nats

    async def override_get_redis():
        return mock_redis

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_nats] = override_get_nats
    app.dependency_overrides[get_redis] = override_get_redis

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac

    app.dependency_overrides.clear()


@pytest.fixture
async def test_developer(db_session: AsyncSession) -> tuple[Developer, str]:
    """Create a test developer and return with API key."""
    api_key, api_key_hash = generate_api_key()

    developer = Developer(
        id=uuid4(),
        email="test@example.com",
        name="Test Developer",
        api_key_hash=api_key_hash,
        credits_balance=10000,
        credits_reserved=0,
    )

    db_session.add(developer)
    await db_session.commit()
    await db_session.refresh(developer)

    return developer, api_key


@pytest.fixture
async def test_worker(db_session: AsyncSession) -> tuple[Worker, str]:
    """Create a test worker and return with token."""
    token, token_hash = generate_worker_token()

    worker = Worker(
        id=uuid4(),
        node_id=f"test-node-{uuid4().hex[:8]}",
        auth_token_hash=token_hash,
        gpu_name="RTX 4090",
        gpu_vram_mb=24576,
        gpu_vendor="NVIDIA",
        supported_models=["sd-1.5", "sdxl-turbo", "sdxl-1.0", "flux-schnell"],
        max_resolution=2048,
        region="us-west",
        is_online=True,
        is_available=True,
        is_active=True,
        accepts_nsfw=False,
        marketplace_enabled=True,
        reputation_score=500,
    )

    db_session.add(worker)
    await db_session.commit()
    await db_session.refresh(worker)

    return worker, token


@pytest.fixture
async def test_developer_headers(test_developer) -> dict:
    """Get headers with developer API key."""
    _, api_key = await test_developer
    return {"X-API-Key": api_key}


@pytest.fixture
async def test_worker_headers(test_worker) -> dict:
    """Get headers with worker token."""
    _, token = await test_worker
    return {"Authorization": f"Bearer {token}"}


# === Integration Test Fixtures ===

@pytest.fixture
async def multiple_workers(db_session: AsyncSession) -> list[tuple[Worker, str]]:
    """Create multiple test workers with varying capabilities."""
    workers = []

    configs = [
        {
            "gpu_name": "RTX 4090",
            "gpu_vram_mb": 24576,
            "supported_models": ["flux-dev", "flux-schnell", "sdxl-1.0"],
            "reputation_score": 800,
            "region": "us-west",
        },
        {
            "gpu_name": "RTX 3090",
            "gpu_vram_mb": 24576,
            "supported_models": ["sdxl-1.0", "sdxl-turbo", "sd-1.5"],
            "reputation_score": 600,
            "region": "us-east",
        },
        {
            "gpu_name": "RTX 3080",
            "gpu_vram_mb": 10240,
            "supported_models": ["sd-1.5", "sdxl-turbo"],
            "reputation_score": 400,
            "region": "eu-west",
        },
    ]

    for i, config in enumerate(configs):
        token, token_hash = generate_worker_token()

        worker = Worker(
            id=uuid4(),
            node_id=f"test-node-{i}-{uuid4().hex[:8]}",
            auth_token_hash=token_hash,
            gpu_name=config["gpu_name"],
            gpu_vram_mb=config["gpu_vram_mb"],
            gpu_vendor="NVIDIA",
            supported_models=config["supported_models"],
            max_resolution=2048,
            region=config["region"],
            is_online=True,
            is_available=True,
            is_active=True,
            accepts_nsfw=False,
            marketplace_enabled=True,
            reputation_score=config["reputation_score"],
        )

        db_session.add(worker)
        workers.append((worker, token))

    await db_session.commit()

    for worker, _ in workers:
        await db_session.refresh(worker)

    return workers
