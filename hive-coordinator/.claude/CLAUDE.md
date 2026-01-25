# CLAUDE.md - Hive Coordinator

This file provides guidance to Claude Code when working with code in this repository.

## Project Overview

**Hive Coordinator** is the backend API server for the Hive P2P GPU compute network. It coordinates job matching between developers (API consumers) and workers (GPU providers), handles billing/credits, and manages real-time communication via WebSocket.

## Tech Stack

- **Framework**: FastAPI 0.109.0
- **Database**: PostgreSQL with SQLAlchemy 2.0 (async)
- **Cache/Queue**: Redis 5.0
- **Auth**: JWT + API Keys (python-jose, passlib)
- **Migrations**: Alembic
- **Testing**: pytest + pytest-asyncio + aiosqlite (in-memory)
- **WebSocket**: FastAPI WebSocket + websockets library

## Project Structure

```
hive-coordinator/
├── app/
│   ├── main.py              # FastAPI app, lifespan, routers
│   ├── config.py            # Pydantic settings from env
│   ├── api/                  # REST API endpoints
│   │   ├── jobs.py          # Job CRUD, create/get/list/cancel
│   │   ├── workers.py       # Worker registration, profile, job actions
│   │   ├── developers.py    # Developer registration, profile, API keys
│   │   ├── billing.py       # Credits, earnings, withdrawals
│   │   └── marketplace.py   # Worker browsing for developers
│   ├── core/                 # Core utilities
│   │   ├── database.py      # Async SQLAlchemy setup
│   │   ├── redis.py         # Redis client
│   │   ├── security.py      # Auth helpers, API key hashing
│   │   └── exceptions.py    # HTTP exception factories
│   ├── models/               # SQLAlchemy ORM models
│   │   ├── base.py          # Base model, TimestampMixin
│   │   ├── worker.py        # Worker model
│   │   ├── developer.py     # Developer model
│   │   ├── job.py           # Job model, JobStatus enum
│   │   └── transaction.py   # Transaction model
│   ├── schemas/              # Pydantic schemas
│   │   ├── job.py           # JobCreate, JobResponse, JobCompletion
│   │   ├── worker.py        # WorkerRegister, WorkerProfile
│   │   ├── developer.py     # DeveloperCreate, DeveloperResponse
│   │   ├── marketplace.py   # MarketplaceWorker, MarketplaceStats
│   │   └── ws.py            # WebSocket message schemas
│   ├── services/             # Business logic
│   │   ├── job_service.py   # Job creation, assignment, completion
│   │   ├── worker_service.py # Worker management
│   │   ├── billing_service.py # Credits, earnings
│   │   ├── job_matcher.py   # Background job matching loop
│   │   └── rate_limiter.py  # API rate limiting
│   └── ws/                   # WebSocket handling
│       ├── gateway.py       # ConnectionManager, WS endpoint
│       └── handlers.py      # Message handlers (heartbeat, status, etc.)
├── alembic/                  # Database migrations
│   ├── env.py
│   └── versions/
│       └── 001_initial_schema.py
├── tests/                    # pytest tests
│   ├── conftest.py          # Fixtures (client, db, test users)
│   ├── test_jobs.py
│   ├── test_workers.py
│   └── test_developers.py
├── requirements.txt          # Python dependencies
├── pytest.ini               # pytest configuration
├── Dockerfile               # Container build
└── docker-compose.yml       # Local dev stack
```

## Common Commands

### Development

```bash
# Install dependencies
pip install -r requirements.txt

# Run development server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Run with Docker Compose
docker-compose up -d

# Apply database migrations
alembic upgrade head

# Create new migration
alembic revision --autogenerate -m "description"
```

### Testing

```bash
# Run all tests
pytest

# Run with verbose output
pytest -v

# Run specific test file
pytest tests/test_jobs.py

# Run with coverage
pytest --cov=app
```

### Database

```bash
# PostgreSQL connection (default)
DATABASE_URL=postgresql+asyncpg://gpuhive:gpuhive@localhost/gpuhive

# Redis connection (default)
REDIS_URL=redis://localhost:6379/0
```

## API Endpoints

### Jobs (`/v1/jobs`)
- `POST /` - Create new job (requires developer auth)
- `GET /{job_id}` - Get job details
- `GET /` - List developer's jobs
- `POST /{job_id}/cancel` - Cancel pending job
- `POST /{job_id}/complete` - Developer reports completion
- `GET /{job_id}/estimate` - Estimate job cost

### Workers (`/v1/workers`)
- `POST /register` - Register new worker
- `GET /me` - Get worker profile
- `GET /me/earnings` - Get worker earnings
- `PATCH /me` - Update worker profile
- `POST /me/marketplace/enable` - Enable marketplace visibility
- `POST /me/marketplace/disable` - Disable marketplace visibility
- `POST /jobs/{job_id}/accept` - Accept assigned job
- `POST /jobs/{job_id}/complete` - Report job completion
- `POST /jobs/{job_id}/fail` - Report job failure
- `GET /stats` - Get network statistics (public)

### Developers (`/v1/developers`)
- `POST /register` - Register new developer
- `GET /me` - Get developer profile
- `GET /me/balance` - Get credit balance
- `POST /me/api-key/rotate` - Rotate API key
- `GET /models` - List available models

### Marketplace (`/v1/marketplace`)
- `GET /workers` - List marketplace workers (filtered, paginated)
- `GET /stats` - Get marketplace statistics

### Billing (`/v1/billing`)
- `POST /credits/add` - Add credits (dev only for testing)
- `GET /credits/balance` - Get developer balance
- `GET /worker/earnings` - Get worker earnings
- `POST /worker/withdraw` - Request withdrawal
- `GET /pricing` - Get pricing information

### WebSocket (`/v1/ws`)
- Connect with `?token=xxx` query param
- Messages: `heartbeat`, `status_update`, `job_progress`, `job_started`

## Authentication

### Developer Auth
- Header: `X-API-Key: hive_xxxx`
- Generated on registration, can be rotated
- Hashed with bcrypt before storage

### Worker Auth
- Header: `Authorization: Bearer hive_xxxx`
- Token generated on registration
- WebSocket: `?token=xxx` query parameter

## Key Models

### Job Status Flow
```
PENDING → ASSIGNED → ACCEPTED → PROCESSING → COMPLETED
                                           ↘ FAILED
        ↘ CANCELLED
        ↘ EXPIRED
```

### Credit Flow
1. Developer creates job → credits reserved
2. Job completes → credits deducted from developer
3. Worker paid (minus 12.5% platform fee)

## Configuration (Environment Variables)

```env
# App
APP_NAME=GPU Hive Coordinator
DEBUG=false

# Database
DATABASE_URL=postgresql+asyncpg://gpuhive:gpuhive@localhost/gpuhive

# Redis
REDIS_URL=redis://localhost:6379/0

# Security
API_KEY_SALT=change-me-in-production
JWT_SECRET=change-me-in-production
JWT_ALGORITHM=HS256

# Billing
PLATFORM_FEE_PERCENT=12.5
MIN_WITHDRAWAL_CREDITS=1000

# Rate Limiting
RATE_LIMIT_REQUESTS=100
RATE_LIMIT_WINDOW=60

# Jobs
JOB_TIMEOUT_SECONDS=300
MAX_JOB_RETRIES=2
```

## Code Style

- **Type Hints**: All functions should have type hints
- **Async**: All database/Redis operations must be async
- **Pydantic**: Use Pydantic models for request/response validation
- **SQLAlchemy 2.0**: Use mapped_column syntax, async sessions
- **Error Handling**: Use custom exception factories from `core/exceptions.py`

## Testing Conventions

- Use `pytest-asyncio` for async tests
- Fixtures in `conftest.py` provide test client, db session, test users
- SQLite in-memory database for isolated tests
- Each test function gets fresh database

## Related Repository

**Frontend**: `hive` (Tauri + React + TypeScript)
- Connects to this API at `http://localhost:8000`
- WebSocket connection for real-time updates
- See `hive/docs/FEATURE_TRACKING.md` for integration status

## Current State

- **Functional**: REST API, WebSocket gateway, job matching, billing
- **Tested**: Developer/Worker/Job endpoints have test coverage
- **Missing Tests**: WebSocket handlers, billing service, job matcher
- **Production Ready**: Needs security hardening, proper secrets management
