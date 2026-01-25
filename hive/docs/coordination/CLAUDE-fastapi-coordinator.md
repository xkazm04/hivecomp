# CLAUDE.md — FastAPI Coordinator Implementation

## Project Context

You are implementing the **Coordinator Server** for GPU Hive, a P2P marketplace connecting developers (who need AI image generation) with workers (who provide GPU capacity). This server handles job orchestration, billing, and worker management — but **never sees prompt content or generated images**.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                    COORDINATOR SERVER                           │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│                      ┌─────────────┐                            │
│                      │   FastAPI   │                            │
│                      │    Main     │                            │
│                      └──────┬──────┘                            │
│                             │                                   │
│         ┌───────────────────┼───────────────────┐               │
│         ▼                   ▼                   ▼               │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐         │
│  │  REST API   │    │  WebSocket  │    │  Background │         │
│  │  Routers    │    │  Gateway    │    │  Tasks      │         │
│  │             │    │             │    │             │         │
│  │ • /jobs     │    │ • Workers   │    │ • Cleanup   │         │
│  │ • /workers  │    │ • Dispatch  │    │ • Billing   │         │
│  │ • /billing  │    │ • Heartbeat │    │ • Metrics   │         │
│  └─────────────┘    └─────────────┘    └─────────────┘         │
│         │                   │                   │               │
│         └───────────────────┼───────────────────┘               │
│                             ▼                                   │
│                    ┌─────────────┐                              │
│                    │  Services   │                              │
│                    │             │                              │
│                    │ • JobMatcher│                              │
│                    │ • Billing   │                              │
│                    │ • Reputation│                              │
│                    └──────┬──────┘                              │
│                           │                                     │
│         ┌─────────────────┼─────────────────┐                   │
│         ▼                 ▼                 ▼                   │
│  ┌─────────────┐   ┌─────────────┐   ┌─────────────┐           │
│  │ PostgreSQL  │   │    Redis    │   │   S3/R2     │           │
│  │             │   │             │   │  (optional) │           │
│  │ • Jobs      │   │ • Queue     │   │             │           │
│  │ • Users     │   │ • Cache     │   │ • Relay     │           │
│  │ • Workers   │   │ • PubSub    │   │   payloads  │           │
│  └─────────────┘   └─────────────┘   └─────────────┘           │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
coordinator/
├── app/
│   ├── __init__.py
│   ├── main.py                 # FastAPI application entry
│   ├── config.py               # Settings and environment
│   │
│   ├── api/
│   │   ├── __init__.py
│   │   ├── deps.py             # Dependency injection
│   │   ├── jobs.py             # Job endpoints
│   │   ├── workers.py          # Worker endpoints
│   │   ├── developers.py       # Developer/auth endpoints
│   │   └── billing.py          # Billing endpoints
│   │
│   ├── ws/
│   │   ├── __init__.py
│   │   ├── gateway.py          # WebSocket connection manager
│   │   └── handlers.py         # Message handlers
│   │
│   ├── services/
│   │   ├── __init__.py
│   │   ├── job_service.py      # Job business logic
│   │   ├── job_matcher.py      # Worker matching algorithm
│   │   ├── worker_service.py   # Worker management
│   │   ├── billing_service.py  # Credits and payments
│   │   ├── reputation.py       # Trust scoring
│   │   └── rate_limiter.py     # Rate limiting
│   │
│   ├── models/
│   │   ├── __init__.py
│   │   ├── job.py              # Job SQLAlchemy model
│   │   ├── worker.py           # Worker model
│   │   ├── developer.py        # Developer model
│   │   └── transaction.py      # Billing transactions
│   │
│   ├── schemas/
│   │   ├── __init__.py
│   │   ├── job.py              # Pydantic schemas for jobs
│   │   ├── worker.py           # Worker schemas
│   │   ├── developer.py        # Developer schemas
│   │   └── ws.py               # WebSocket message schemas
│   │
│   └── core/
│       ├── __init__.py
│       ├── database.py         # Database connections
│       ├── redis.py            # Redis client
│       ├── security.py         # API key validation
│       └── exceptions.py       # Custom exceptions
│
├── tests/
│   ├── __init__.py
│   ├── conftest.py             # Pytest fixtures
│   ├── test_jobs.py
│   ├── test_workers.py
│   └── test_ws.py
│
├── alembic/
│   ├── versions/
│   └── env.py
│
├── docker-compose.yml
├── Dockerfile
├── requirements.txt
├── alembic.ini
└── .env.example
```

---

## Implementation Tasks

### Phase 1: Core Infrastructure

#### Task 1.1: Project Setup

**Create `requirements.txt`:**
```
fastapi==0.109.0
uvicorn[standard]==0.27.0
sqlalchemy[asyncio]==2.0.25
asyncpg==0.29.0
redis==5.0.1
pydantic==2.5.3
pydantic-settings==2.1.0
python-jose[cryptography]==3.3.0
passlib[bcrypt]==1.7.4
alembic==1.13.1
httpx==0.26.0
websockets==12.0
```

**Create `app/config.py`:**
```python
from pydantic_settings import BaseSettings
from functools import lru_cache

class Settings(BaseSettings):
    # App
    app_name: str = "GPU Hive Coordinator"
    debug: bool = False
    
    # Database
    database_url: str = "postgresql+asyncpg://user:pass@localhost/gpuhive"
    
    # Redis  
    redis_url: str = "redis://localhost:6379/0"
    
    # Security
    api_key_salt: str = "change-me-in-production"
    jwt_secret: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    
    # Billing
    platform_fee_percent: float = 12.5
    min_withdrawal_credits: int = 1000
    
    # Rate Limiting
    rate_limit_requests: int = 100
    rate_limit_window: int = 60  # seconds
    
    # Job Settings
    job_timeout_seconds: int = 300
    max_job_retries: int = 2
    
    class Config:
        env_file = ".env"

@lru_cache()
def get_settings() -> Settings:
    return Settings()
```

**Create `app/main.py`:**
```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from app.config import get_settings
from app.core.database import init_db, close_db
from app.core.redis import init_redis, close_redis
from app.api import jobs, workers, developers, billing
from app.ws.gateway import router as ws_router

settings = get_settings()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    await init_db()
    await init_redis()
    yield
    # Shutdown
    await close_db()
    await close_redis()

app = FastAPI(
    title=settings.app_name,
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Configure for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# REST API routes
app.include_router(jobs.router, prefix="/v1/jobs", tags=["jobs"])
app.include_router(workers.router, prefix="/v1/workers", tags=["workers"])
app.include_router(developers.router, prefix="/v1/developers", tags=["developers"])
app.include_router(billing.router, prefix="/v1/billing", tags=["billing"])

# WebSocket route
app.include_router(ws_router, prefix="/v1/ws", tags=["websocket"])

@app.get("/health")
async def health_check():
    return {"status": "healthy"}
```

---

#### Task 1.2: Database Models

**Create `app/models/base.py`:**
```python
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import Column, DateTime
from datetime import datetime

class Base(DeclarativeBase):
    pass

class TimestampMixin:
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)
```

**Create `app/models/developer.py`:**
```python
from sqlalchemy import Column, String, Integer, Boolean, Float
from sqlalchemy.dialects.postgresql import UUID
import uuid

from app.models.base import Base, TimestampMixin

class Developer(Base, TimestampMixin):
    __tablename__ = "developers"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String(255), unique=True, nullable=False, index=True)
    api_key_hash = Column(String(255), nullable=False)  # Hashed API key
    name = Column(String(255))
    
    # Billing
    credits_balance = Column(Integer, default=0, nullable=False)  # In smallest unit
    credits_reserved = Column(Integer, default=0, nullable=False)  # Held for pending jobs
    
    # Settings
    is_active = Column(Boolean, default=True, nullable=False)
    rate_limit_override = Column(Integer, nullable=True)  # Custom rate limit
    
    # Stats
    total_jobs = Column(Integer, default=0, nullable=False)
    total_spent = Column(Integer, default=0, nullable=False)
```

**Create `app/models/worker.py`:**
```python
from sqlalchemy import Column, String, Integer, Boolean, Float, JSON
from sqlalchemy.dialects.postgresql import UUID, ARRAY
import uuid

from app.models.base import Base, TimestampMixin

class Worker(Base, TimestampMixin):
    __tablename__ = "workers"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    node_id = Column(String(64), unique=True, nullable=False, index=True)  # Public identifier
    auth_token_hash = Column(String(255), nullable=False)
    
    # Hardware info
    gpu_name = Column(String(255))
    gpu_vram_mb = Column(Integer)
    gpu_vendor = Column(String(50))  # nvidia, amd, intel
    
    # Capabilities
    supported_models = Column(ARRAY(String), default=[], nullable=False)
    max_resolution = Column(Integer, default=1024)
    
    # Status
    is_online = Column(Boolean, default=False, nullable=False)
    is_available = Column(Boolean, default=True, nullable=False)  # Not currently processing
    last_heartbeat = Column(DateTime)
    current_job_id = Column(UUID(as_uuid=True), nullable=True)
    
    # Location (for latency-based matching)
    region = Column(String(50))  # e.g., "us-east", "eu-west"
    
    # Reputation
    reputation_score = Column(Float, default=1.0, nullable=False)  # 0.0 - 1.0
    total_jobs_completed = Column(Integer, default=0, nullable=False)
    total_jobs_failed = Column(Integer, default=0, nullable=False)
    avg_generation_time_ms = Column(Integer)  # Rolling average
    
    # Billing
    credits_earned = Column(Integer, default=0, nullable=False)
    credits_pending = Column(Integer, default=0, nullable=False)  # Not yet withdrawable
    credits_withdrawn = Column(Integer, default=0, nullable=False)
    
    # Settings
    is_active = Column(Boolean, default=True, nullable=False)
    accepts_nsfw = Column(Boolean, default=False, nullable=False)
```

**Create `app/models/job.py`:**
```python
from sqlalchemy import Column, String, Integer, Float, Enum, ForeignKey, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
import uuid
import enum

from app.models.base import Base, TimestampMixin

class JobStatus(str, enum.Enum):
    PENDING = "pending"           # In queue, not assigned
    ASSIGNED = "assigned"         # Worker selected, not yet accepted
    ACCEPTED = "accepted"         # Worker accepted, processing
    PROCESSING = "processing"     # Generation in progress
    COMPLETED = "completed"       # Successfully finished
    FAILED = "failed"             # Failed after retries
    CANCELLED = "cancelled"       # Cancelled by developer
    EXPIRED = "expired"           # Timed out

class Job(Base, TimestampMixin):
    __tablename__ = "jobs"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    
    # Relationships
    developer_id = Column(UUID(as_uuid=True), ForeignKey("developers.id"), nullable=False)
    worker_id = Column(UUID(as_uuid=True), ForeignKey("workers.id"), nullable=True)
    
    # Job specification (what we CAN see)
    model = Column(String(100), nullable=False, index=True)
    width = Column(Integer, nullable=False)
    height = Column(Integer, nullable=False)
    steps = Column(Integer, nullable=False)
    cfg_scale = Column(Float, default=7.5)
    sampler = Column(String(50), default="euler")
    
    # For matching (we don't see the actual prompt)
    prompt_hash = Column(String(64))  # SHA256 for dedup detection
    is_nsfw = Column(Boolean, default=False)  # Developer declares
    
    # Developer's encryption public key
    developer_pubkey = Column(String(255), nullable=False)
    
    # Developer endpoint for direct connection
    callback_url = Column(String(500), nullable=True)  # Webhook for completion
    payload_url = Column(String(500), nullable=True)   # Where worker fetches encrypted prompt
    
    # Status tracking
    status = Column(Enum(JobStatus), default=JobStatus.PENDING, nullable=False, index=True)
    retry_count = Column(Integer, default=0, nullable=False)
    
    # Timing
    assigned_at = Column(DateTime)
    accepted_at = Column(DateTime)
    started_at = Column(DateTime)
    completed_at = Column(DateTime)
    generation_time_ms = Column(Integer)  # Actual GPU time
    
    # Billing
    estimated_credits = Column(Integer, nullable=False)  # Reserved amount
    actual_credits = Column(Integer)  # Final charge
    
    # Result metadata (no actual image)
    result_hash = Column(String(64))  # SHA256 of result for verification
    error_message = Column(Text)
```

---

#### Task 1.3: Database Connection

**Create `app/core/database.py`:**
```python
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from app.config import get_settings
from app.models.base import Base

settings = get_settings()

engine = create_async_engine(
    settings.database_url,
    echo=settings.debug,
    pool_size=20,
    max_overflow=10,
)

async_session_maker = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)

async def init_db():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

async def close_db():
    await engine.dispose()

async def get_db() -> AsyncSession:
    async with async_session_maker() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()
```

---

#### Task 1.4: Redis Connection

**Create `app/core/redis.py`:**
```python
import redis.asyncio as redis
from app.config import get_settings

settings = get_settings()

redis_client: redis.Redis = None

async def init_redis():
    global redis_client
    redis_client = redis.from_url(
        settings.redis_url,
        encoding="utf-8",
        decode_responses=True,
    )

async def close_redis():
    global redis_client
    if redis_client:
        await redis_client.close()

def get_redis() -> redis.Redis:
    return redis_client
```

---

### Phase 2: REST API Implementation

#### Task 2.1: Pydantic Schemas

**Create `app/schemas/job.py`:**
```python
from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime
from uuid import UUID
from enum import Enum

class JobStatus(str, Enum):
    PENDING = "pending"
    ASSIGNED = "assigned"
    ACCEPTED = "accepted"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"
    EXPIRED = "expired"

class JobCreate(BaseModel):
    """Request to create a new generation job"""
    model: str = Field(..., example="sdxl-turbo")
    width: int = Field(..., ge=256, le=2048, example=1024)
    height: int = Field(..., ge=256, le=2048, example=1024)
    steps: int = Field(..., ge=1, le=100, example=4)
    cfg_scale: float = Field(default=7.5, ge=0, le=30)
    sampler: str = Field(default="euler")
    
    # Encryption
    developer_pubkey: str = Field(..., description="X25519 public key for encryption")
    
    # Optional
    callback_url: Optional[str] = Field(None, description="Webhook URL for completion")
    payload_url: Optional[str] = Field(None, description="URL where worker fetches encrypted prompt")
    is_nsfw: bool = Field(default=False)
    
    # For dedup/abuse detection (optional)
    prompt_hash: Optional[str] = Field(None, description="SHA256 of prompt for dedup")

class JobResponse(BaseModel):
    """Job information returned to developer"""
    id: UUID
    status: JobStatus
    model: str
    width: int
    height: int
    steps: int
    
    estimated_credits: int
    actual_credits: Optional[int] = None
    
    created_at: datetime
    assigned_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    generation_time_ms: Optional[int] = None
    
    worker_region: Optional[str] = None  # Where it's being processed
    error_message: Optional[str] = None
    
    class Config:
        from_attributes = True

class JobAssignment(BaseModel):
    """Sent to worker when job is assigned"""
    job_id: UUID
    model: str
    width: int
    height: int
    steps: int
    cfg_scale: float
    sampler: str
    
    developer_pubkey: str
    payload_url: str  # Where to fetch encrypted prompt
    result_url: str   # Where to send encrypted result
    
    timeout_seconds: int = 300

class JobCompletion(BaseModel):
    """Reported by both developer and worker on completion"""
    success: bool
    generation_time_ms: Optional[int] = None
    result_hash: Optional[str] = None  # SHA256 of result
    error_message: Optional[str] = None
```

**Create `app/schemas/worker.py`:**
```python
from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime
from uuid import UUID

class WorkerRegister(BaseModel):
    """Worker registration request"""
    gpu_name: str = Field(..., example="NVIDIA GeForce RTX 3070")
    gpu_vram_mb: int = Field(..., example=8192)
    gpu_vendor: str = Field(..., example="nvidia")
    supported_models: List[str] = Field(..., example=["sdxl-turbo", "sd-1.5"])
    max_resolution: int = Field(default=1024)
    region: Optional[str] = Field(None, example="us-east")
    accepts_nsfw: bool = Field(default=False)

class WorkerResponse(BaseModel):
    """Worker info returned after registration"""
    id: UUID
    node_id: str
    auth_token: str  # Only returned once on registration
    
    class Config:
        from_attributes = True

class WorkerStatus(BaseModel):
    """Worker status update (heartbeat)"""
    is_available: bool = True
    current_load: float = Field(default=0.0, ge=0.0, le=1.0)
    supported_models: Optional[List[str]] = None  # Update if changed

class WorkerProfile(BaseModel):
    """Public worker profile"""
    node_id: str
    gpu_name: str
    supported_models: List[str]
    region: Optional[str]
    reputation_score: float
    total_jobs_completed: int
    is_online: bool
    
    class Config:
        from_attributes = True

class WorkerEarnings(BaseModel):
    """Worker earnings summary"""
    credits_earned: int
    credits_pending: int
    credits_available: int  # earned - pending
    credits_withdrawn: int
    total_jobs: int
    avg_job_value: float
```

---

#### Task 2.2: Jobs API Router

**Create `app/api/jobs.py`:**
```python
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List, Optional
from uuid import UUID

from app.core.database import get_db
from app.core.security import get_current_developer
from app.schemas.job import JobCreate, JobResponse, JobCompletion
from app.services.job_service import JobService
from app.services.rate_limiter import check_rate_limit
from app.models.developer import Developer

router = APIRouter()

@router.post("", response_model=JobResponse, status_code=status.HTTP_201_CREATED)
async def create_job(
    job_data: JobCreate,
    db: AsyncSession = Depends(get_db),
    developer: Developer = Depends(get_current_developer),
):
    """
    Submit a new image generation job.
    
    The job will be queued and assigned to an available worker.
    Use the returned job_id to check status.
    """
    # Rate limit check
    await check_rate_limit(developer.id)
    
    job_service = JobService(db)
    
    # Validate developer has sufficient credits
    estimated_cost = job_service.estimate_cost(job_data)
    if developer.credits_balance - developer.credits_reserved < estimated_cost:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"Insufficient credits. Need {estimated_cost}, have {developer.credits_balance - developer.credits_reserved}"
        )
    
    # Create job
    job = await job_service.create_job(developer, job_data)
    
    return job

@router.get("/{job_id}", response_model=JobResponse)
async def get_job(
    job_id: UUID,
    db: AsyncSession = Depends(get_db),
    developer: Developer = Depends(get_current_developer),
):
    """Get job status and details."""
    job_service = JobService(db)
    job = await job_service.get_job(job_id, developer.id)
    
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found"
        )
    
    return job

@router.get("", response_model=List[JobResponse])
async def list_jobs(
    status: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
    db: AsyncSession = Depends(get_db),
    developer: Developer = Depends(get_current_developer),
):
    """List developer's jobs with optional filtering."""
    job_service = JobService(db)
    jobs = await job_service.list_jobs(
        developer_id=developer.id,
        status=status,
        limit=limit,
        offset=offset,
    )
    return jobs

@router.post("/{job_id}/cancel", response_model=JobResponse)
async def cancel_job(
    job_id: UUID,
    db: AsyncSession = Depends(get_db),
    developer: Developer = Depends(get_current_developer),
):
    """Cancel a pending or assigned job."""
    job_service = JobService(db)
    job = await job_service.cancel_job(job_id, developer.id)
    
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found or cannot be cancelled"
        )
    
    return job

@router.post("/{job_id}/complete")
async def report_completion(
    job_id: UUID,
    completion: JobCompletion,
    db: AsyncSession = Depends(get_db),
    developer: Developer = Depends(get_current_developer),
):
    """
    Developer reports job completion.
    
    Called after receiving result from worker directly.
    Both parties must report for payment to be released.
    """
    job_service = JobService(db)
    await job_service.developer_report_completion(job_id, developer.id, completion)
    
    return {"status": "ok"}
```

---

#### Task 2.3: Workers API Router

**Create `app/api/workers.py`:**
```python
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from uuid import UUID

from app.core.database import get_db
from app.core.security import get_current_worker
from app.schemas.worker import WorkerRegister, WorkerResponse, WorkerProfile, WorkerEarnings
from app.schemas.job import JobCompletion
from app.services.worker_service import WorkerService
from app.models.worker import Worker

router = APIRouter()

@router.post("/register", response_model=WorkerResponse, status_code=status.HTTP_201_CREATED)
async def register_worker(
    worker_data: WorkerRegister,
    db: AsyncSession = Depends(get_db),
):
    """
    Register a new worker node.
    
    Returns auth_token that must be used for all subsequent requests.
    Store this securely - it cannot be retrieved again.
    """
    worker_service = WorkerService(db)
    worker, auth_token = await worker_service.register_worker(worker_data)
    
    return WorkerResponse(
        id=worker.id,
        node_id=worker.node_id,
        auth_token=auth_token,
    )

@router.get("/me", response_model=WorkerProfile)
async def get_worker_profile(
    worker: Worker = Depends(get_current_worker),
):
    """Get current worker's profile."""
    return worker

@router.get("/me/earnings", response_model=WorkerEarnings)
async def get_worker_earnings(
    db: AsyncSession = Depends(get_db),
    worker: Worker = Depends(get_current_worker),
):
    """Get worker's earnings summary."""
    return WorkerEarnings(
        credits_earned=worker.credits_earned,
        credits_pending=worker.credits_pending,
        credits_available=worker.credits_earned - worker.credits_pending,
        credits_withdrawn=worker.credits_withdrawn,
        total_jobs=worker.total_jobs_completed,
        avg_job_value=(
            worker.credits_earned / worker.total_jobs_completed 
            if worker.total_jobs_completed > 0 else 0
        ),
    )

@router.post("/jobs/{job_id}/accept")
async def accept_job(
    job_id: UUID,
    db: AsyncSession = Depends(get_db),
    worker: Worker = Depends(get_current_worker),
):
    """
    Accept an assigned job.
    
    Worker must call this after receiving job_assigned via WebSocket.
    Returns job details needed for processing.
    """
    worker_service = WorkerService(db)
    job_details = await worker_service.accept_job(worker, job_id)
    
    if not job_details:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found or not assigned to you"
        )
    
    return job_details

@router.post("/jobs/{job_id}/complete")
async def complete_job(
    job_id: UUID,
    completion: JobCompletion,
    db: AsyncSession = Depends(get_db),
    worker: Worker = Depends(get_current_worker),
):
    """
    Report job completion.
    
    Worker calls this after sending result to developer.
    Both parties must report for payment to be released.
    """
    worker_service = WorkerService(db)
    await worker_service.report_completion(worker, job_id, completion)
    
    return {"status": "ok"}

@router.post("/jobs/{job_id}/fail")
async def fail_job(
    job_id: UUID,
    error_message: str,
    db: AsyncSession = Depends(get_db),
    worker: Worker = Depends(get_current_worker),
):
    """Report job failure."""
    worker_service = WorkerService(db)
    await worker_service.report_failure(worker, job_id, error_message)
    
    return {"status": "ok"}
```

---

### Phase 3: WebSocket Gateway

#### Task 3.1: Connection Manager

**Create `app/ws/gateway.py`:**
```python
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends
from sqlalchemy.ext.asyncio import AsyncSession
import asyncio
import json
from typing import Dict
from uuid import UUID

from app.core.database import get_db
from app.core.redis import get_redis
from app.services.worker_service import WorkerService
from app.ws.handlers import MessageHandler

router = APIRouter()

class ConnectionManager:
    """Manages WebSocket connections for workers."""
    
    def __init__(self):
        # worker_id -> WebSocket
        self.active_connections: Dict[UUID, WebSocket] = {}
        
    async def connect(self, worker_id: UUID, websocket: WebSocket):
        await websocket.accept()
        self.active_connections[worker_id] = websocket
        
    def disconnect(self, worker_id: UUID):
        if worker_id in self.active_connections:
            del self.active_connections[worker_id]
            
    async def send_to_worker(self, worker_id: UUID, message: dict):
        if worker_id in self.active_connections:
            websocket = self.active_connections[worker_id]
            await websocket.send_json(message)
            return True
        return False
    
    async def broadcast(self, message: dict):
        for websocket in self.active_connections.values():
            await websocket.send_json(message)
            
    def get_online_workers(self) -> list[UUID]:
        return list(self.active_connections.keys())

# Global connection manager
manager = ConnectionManager()

def get_connection_manager() -> ConnectionManager:
    return manager

@router.websocket("")
async def worker_websocket(
    websocket: WebSocket,
    token: str,  # Query param: /v1/ws?token=xxx
):
    """
    WebSocket endpoint for workers.
    
    Workers connect here to:
    - Receive job assignments
    - Send heartbeats
    - Report status changes
    """
    # Validate token and get worker
    async with async_session_maker() as db:
        worker_service = WorkerService(db)
        worker = await worker_service.authenticate_by_token(token)
        
        if not worker:
            await websocket.close(code=4001, reason="Invalid token")
            return
        
        worker_id = worker.id
    
    # Connect
    await manager.connect(worker_id, websocket)
    handler = MessageHandler(worker_id, manager)
    
    try:
        # Mark worker online
        async with async_session_maker() as db:
            worker_service = WorkerService(db)
            await worker_service.set_online(worker_id, True)
        
        # Send welcome message
        await websocket.send_json({
            "type": "connected",
            "worker_id": str(worker_id),
        })
        
        # Start heartbeat checker
        heartbeat_task = asyncio.create_task(
            handler.heartbeat_checker(websocket)
        )
        
        # Listen for messages
        while True:
            data = await websocket.receive_json()
            await handler.handle_message(data, websocket)
            
    except WebSocketDisconnect:
        pass
    finally:
        # Cleanup
        heartbeat_task.cancel()
        manager.disconnect(worker_id)
        
        async with async_session_maker() as db:
            worker_service = WorkerService(db)
            await worker_service.set_online(worker_id, False)
```

---

#### Task 3.2: Message Handlers

**Create `app/ws/handlers.py`:**
```python
from fastapi import WebSocket
import asyncio
from uuid import UUID
from datetime import datetime

from app.core.redis import get_redis

class MessageHandler:
    """Handles WebSocket messages from workers."""
    
    def __init__(self, worker_id: UUID, manager):
        self.worker_id = worker_id
        self.manager = manager
        self.last_heartbeat = datetime.utcnow()
        
    async def handle_message(self, data: dict, websocket: WebSocket):
        msg_type = data.get("type")
        
        if msg_type == "heartbeat":
            await self.handle_heartbeat(data, websocket)
        elif msg_type == "status_update":
            await self.handle_status_update(data)
        elif msg_type == "job_progress":
            await self.handle_job_progress(data)
        else:
            await websocket.send_json({
                "type": "error",
                "message": f"Unknown message type: {msg_type}"
            })
    
    async def handle_heartbeat(self, data: dict, websocket: WebSocket):
        """Process heartbeat and respond."""
        self.last_heartbeat = datetime.utcnow()
        
        # Update Redis with worker status
        redis = get_redis()
        await redis.hset(
            f"worker:{self.worker_id}",
            mapping={
                "last_heartbeat": self.last_heartbeat.isoformat(),
                "is_available": str(data.get("is_available", True)),
                "current_load": str(data.get("current_load", 0)),
            }
        )
        await redis.expire(f"worker:{self.worker_id}", 60)  # Expire if no heartbeat
        
        await websocket.send_json({
            "type": "heartbeat_ack",
            "timestamp": datetime.utcnow().isoformat(),
        })
    
    async def handle_status_update(self, data: dict):
        """Worker reports status change."""
        redis = get_redis()
        await redis.hset(
            f"worker:{self.worker_id}",
            mapping={
                "is_available": str(data.get("is_available", True)),
                "supported_models": ",".join(data.get("supported_models", [])),
            }
        )
    
    async def handle_job_progress(self, data: dict):
        """Worker reports job progress (optional, for monitoring)."""
        job_id = data.get("job_id")
        progress = data.get("progress")  # 0-100
        stage = data.get("stage")  # loading, generating, decoding
        
        redis = get_redis()
        await redis.hset(
            f"job:{job_id}:progress",
            mapping={
                "progress": str(progress),
                "stage": stage,
                "updated_at": datetime.utcnow().isoformat(),
            }
        )
        await redis.expire(f"job:{job_id}:progress", 300)
    
    async def heartbeat_checker(self, websocket: WebSocket):
        """Check for heartbeat timeout."""
        while True:
            await asyncio.sleep(30)
            
            elapsed = (datetime.utcnow() - self.last_heartbeat).total_seconds()
            if elapsed > 60:  # No heartbeat for 60 seconds
                await websocket.close(code=4002, reason="Heartbeat timeout")
                break
```

---

### Phase 4: Core Services

#### Task 4.1: Job Service

**Create `app/services/job_service.py`:**
```python
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from sqlalchemy.orm import selectinload
from uuid import UUID
from datetime import datetime
from typing import Optional, List

from app.models.job import Job, JobStatus
from app.models.developer import Developer
from app.schemas.job import JobCreate, JobCompletion
from app.services.job_matcher import JobMatcher
from app.core.redis import get_redis

class JobService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.matcher = JobMatcher()
        
    def estimate_cost(self, job_data: JobCreate) -> int:
        """Estimate credit cost for a job."""
        # Base cost by model
        model_costs = {
            "sd-1.5": 5,
            "sdxl-turbo": 8,
            "sdxl-base": 10,
            "flux-schnell": 15,
            "flux-dev": 25,
        }
        base = model_costs.get(job_data.model, 10)
        
        # Resolution multiplier
        pixels = job_data.width * job_data.height
        resolution_mult = pixels / (512 * 512)
        
        # Steps multiplier
        steps_mult = job_data.steps / 20
        
        return int(base * resolution_mult * steps_mult)
    
    async def create_job(self, developer: Developer, job_data: JobCreate) -> Job:
        """Create a new job and add to queue."""
        estimated_cost = self.estimate_cost(job_data)
        
        # Reserve credits
        developer.credits_reserved += estimated_cost
        
        # Create job
        job = Job(
            developer_id=developer.id,
            model=job_data.model,
            width=job_data.width,
            height=job_data.height,
            steps=job_data.steps,
            cfg_scale=job_data.cfg_scale,
            sampler=job_data.sampler,
            developer_pubkey=job_data.developer_pubkey,
            callback_url=job_data.callback_url,
            payload_url=job_data.payload_url,
            prompt_hash=job_data.prompt_hash,
            is_nsfw=job_data.is_nsfw,
            estimated_credits=estimated_cost,
            status=JobStatus.PENDING,
        )
        
        self.db.add(job)
        await self.db.flush()
        
        # Add to Redis queue for matching
        redis = get_redis()
        await redis.lpush("job_queue", str(job.id))
        
        # Trigger matching (could be background task)
        await self.matcher.match_job(job.id)
        
        return job
    
    async def get_job(self, job_id: UUID, developer_id: UUID) -> Optional[Job]:
        """Get job by ID, ensuring ownership."""
        result = await self.db.execute(
            select(Job).where(
                Job.id == job_id,
                Job.developer_id == developer_id,
            )
        )
        return result.scalar_one_or_none()
    
    async def list_jobs(
        self,
        developer_id: UUID,
        status: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> List[Job]:
        """List jobs for a developer."""
        query = select(Job).where(Job.developer_id == developer_id)
        
        if status:
            query = query.where(Job.status == status)
        
        query = query.order_by(Job.created_at.desc()).offset(offset).limit(limit)
        
        result = await self.db.execute(query)
        return result.scalars().all()
    
    async def cancel_job(self, job_id: UUID, developer_id: UUID) -> Optional[Job]:
        """Cancel a job if still pending/assigned."""
        job = await self.get_job(job_id, developer_id)
        
        if not job:
            return None
        
        if job.status not in [JobStatus.PENDING, JobStatus.ASSIGNED]:
            return None
        
        # Release reserved credits
        developer = await self.db.get(Developer, developer_id)
        developer.credits_reserved -= job.estimated_credits
        
        job.status = JobStatus.CANCELLED
        
        return job
    
    async def developer_report_completion(
        self,
        job_id: UUID,
        developer_id: UUID,
        completion: JobCompletion,
    ):
        """Developer reports receiving result."""
        job = await self.get_job(job_id, developer_id)
        
        if not job:
            raise ValueError("Job not found")
        
        # Store developer's completion report in Redis
        redis = get_redis()
        await redis.hset(
            f"job:{job_id}:completion",
            mapping={
                "developer_reported": "true",
                "developer_success": str(completion.success),
                "developer_result_hash": completion.result_hash or "",
            }
        )
        
        # Check if worker also reported
        worker_reported = await redis.hget(f"job:{job_id}:completion", "worker_reported")
        
        if worker_reported == "true":
            # Both reported - finalize job
            await self._finalize_job(job, completion)
    
    async def _finalize_job(self, job: Job, completion: JobCompletion):
        """Finalize job and process payment."""
        job.status = JobStatus.COMPLETED if completion.success else JobStatus.FAILED
        job.completed_at = datetime.utcnow()
        job.generation_time_ms = completion.generation_time_ms
        job.result_hash = completion.result_hash
        
        if completion.success:
            # Calculate actual cost (might differ from estimate)
            job.actual_credits = job.estimated_credits  # Could add adjustment logic
            
            # Release reserved credits and deduct actual
            developer = await self.db.get(Developer, job.developer_id)
            developer.credits_reserved -= job.estimated_credits
            developer.credits_balance -= job.actual_credits
            developer.total_spent += job.actual_credits
            
            # Credit worker (minus platform fee)
            from app.config import get_settings
            settings = get_settings()
            
            worker_share = int(job.actual_credits * (1 - settings.platform_fee_percent / 100))
            
            from app.models.worker import Worker
            worker = await self.db.get(Worker, job.worker_id)
            worker.credits_earned += worker_share
            worker.total_jobs_completed += 1
```

---

#### Task 4.2: Job Matcher

**Create `app/services/job_matcher.py`:**
```python
from uuid import UUID
from typing import Optional, List
import asyncio

from app.core.redis import get_redis
from app.ws.gateway import get_connection_manager

class JobMatcher:
    """Matches pending jobs to available workers."""
    
    async def match_job(self, job_id: UUID) -> Optional[UUID]:
        """Find best worker for a job and dispatch."""
        from app.core.database import async_session_maker
        from app.models.job import Job
        from app.models.worker import Worker
        from sqlalchemy import select
        
        async with async_session_maker() as db:
            # Get job details
            job = await db.get(Job, job_id)
            if not job:
                return None
            
            # Find available workers with required model
            result = await db.execute(
                select(Worker).where(
                    Worker.is_active == True,
                    Worker.is_online == True,
                    Worker.is_available == True,
                    Worker.supported_models.contains([job.model]),
                ).order_by(
                    Worker.reputation_score.desc(),  # Prefer higher reputation
                    Worker.avg_generation_time_ms.asc(),  # Then faster workers
                )
            )
            
            workers = result.scalars().all()
            
            if not workers:
                # No workers available - stay in queue
                return None
            
            # Select best worker (first in sorted list)
            selected_worker = workers[0]
            
            # Assign job
            job.worker_id = selected_worker.id
            job.status = "assigned"
            job.assigned_at = datetime.utcnow()
            
            selected_worker.is_available = False
            selected_worker.current_job_id = job.id
            
            await db.commit()
            
            # Send assignment via WebSocket
            manager = get_connection_manager()
            await manager.send_to_worker(selected_worker.id, {
                "type": "job_assigned",
                "job": {
                    "job_id": str(job.id),
                    "model": job.model,
                    "width": job.width,
                    "height": job.height,
                    "steps": job.steps,
                    "cfg_scale": job.cfg_scale,
                    "sampler": job.sampler,
                    "developer_pubkey": job.developer_pubkey,
                    "payload_url": job.payload_url or f"/v1/jobs/{job.id}/payload",
                    "result_url": job.callback_url or f"/v1/jobs/{job.id}/result",
                    "timeout_seconds": 300,
                }
            })
            
            return selected_worker.id
    
    async def run_matching_loop(self):
        """Background task to continuously match queued jobs."""
        redis = get_redis()
        
        while True:
            # Get next job from queue (blocking)
            result = await redis.brpop("job_queue", timeout=5)
            
            if result:
                _, job_id = result
                await self.match_job(UUID(job_id))
            
            await asyncio.sleep(0.1)  # Small delay between matches
```

---

#### Task 4.3: Security / Authentication

**Create `app/core/security.py`:**
```python
from fastapi import Depends, HTTPException, status, Header
from fastapi.security import APIKeyHeader
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
import hashlib
import secrets

from app.core.database import get_db
from app.models.developer import Developer
from app.models.worker import Worker
from app.config import get_settings

settings = get_settings()

api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)

def hash_api_key(api_key: str) -> str:
    """Hash an API key for storage."""
    return hashlib.sha256(
        (api_key + settings.api_key_salt).encode()
    ).hexdigest()

def generate_api_key() -> str:
    """Generate a new API key."""
    return f"sk_live_{secrets.token_urlsafe(32)}"

def generate_worker_token() -> str:
    """Generate a worker auth token."""
    return f"wt_{secrets.token_urlsafe(32)}"

async def get_current_developer(
    api_key: str = Depends(api_key_header),
    db: AsyncSession = Depends(get_db),
) -> Developer:
    """Validate API key and return developer."""
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing API key",
        )
    
    api_key_hash = hash_api_key(api_key)
    
    result = await db.execute(
        select(Developer).where(
            Developer.api_key_hash == api_key_hash,
            Developer.is_active == True,
        )
    )
    developer = result.scalar_one_or_none()
    
    if not developer:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API key",
        )
    
    return developer

async def get_current_worker(
    authorization: str = Header(...),
    db: AsyncSession = Depends(get_db),
) -> Worker:
    """Validate worker token and return worker."""
    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authorization header",
        )
    
    token = authorization[7:]
    token_hash = hash_api_key(token)
    
    result = await db.execute(
        select(Worker).where(
            Worker.auth_token_hash == token_hash,
            Worker.is_active == True,
        )
    )
    worker = result.scalar_one_or_none()
    
    if not worker:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid worker token",
        )
    
    return worker
```

---

## Testing

### Create `tests/conftest.py`:
```python
import pytest
import asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker

from app.main import app
from app.core.database import get_db
from app.models.base import Base

TEST_DATABASE_URL = "postgresql+asyncpg://test:test@localhost/gpuhive_test"

@pytest.fixture(scope="session")
def event_loop():
    loop = asyncio.get_event_loop_policy().new_event_loop()
    yield loop
    loop.close()

@pytest.fixture(scope="session")
async def test_engine():
    engine = create_async_engine(TEST_DATABASE_URL)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()

@pytest.fixture
async def db_session(test_engine):
    async_session = async_sessionmaker(test_engine, class_=AsyncSession)
    async with async_session() as session:
        yield session
        await session.rollback()

@pytest.fixture
async def client(db_session):
    def override_get_db():
        yield db_session
    
    app.dependency_overrides[get_db] = override_get_db
    
    async with AsyncClient(app=app, base_url="http://test") as client:
        yield client
    
    app.dependency_overrides.clear()
```

---

## Docker Setup

### Create `docker-compose.yml`:
```yaml
version: '3.8'

services:
  api:
    build: .
    ports:
      - "8000:8000"
    environment:
      - DATABASE_URL=postgresql+asyncpg://gpuhive:gpuhive@postgres/gpuhive
      - REDIS_URL=redis://redis:6379/0
    depends_on:
      - postgres
      - redis

  postgres:
    image: postgres:15
    environment:
      - POSTGRES_USER=gpuhive
      - POSTGRES_PASSWORD=gpuhive
      - POSTGRES_DB=gpuhive
    volumes:
      - postgres_data:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    volumes:
      - redis_data:/data

volumes:
  postgres_data:
  redis_data:
```

### Create `Dockerfile`:
```dockerfile
FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

---

## Quick Start Commands

```bash
# Start services
docker-compose up -d postgres redis

# Run migrations
alembic upgrade head

# Start server
uvicorn app.main:app --reload

# Run tests
pytest -v
```

---

## Implementation Checklist

### Phase 1: Infrastructure
- [ ] Project structure created
- [ ] Database models defined
- [ ] Database connection working
- [ ] Redis connection working
- [ ] Alembic migrations setup

### Phase 2: REST API
- [ ] Developer authentication
- [ ] Job CRUD endpoints
- [ ] Worker registration
- [ ] Worker job endpoints

### Phase 3: WebSocket
- [ ] Connection manager
- [ ] Worker connection handling
- [ ] Heartbeat system
- [ ] Job dispatch via WebSocket

### Phase 4: Services
- [ ] Job creation with credit reservation
- [ ] Job matching algorithm
- [ ] Completion handling
- [ ] Payment processing

### Phase 5: Production
- [ ] Rate limiting
- [ ] Error handling
- [ ] Logging
- [ ] Monitoring endpoints
