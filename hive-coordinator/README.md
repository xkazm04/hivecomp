# Hive Coordinator

FastAPI-based coordinator server for the GPU Hive distributed image generation marketplace.

## Overview

The coordinator acts as the central hub connecting:
- **Developers**: API consumers who submit generation jobs
- **Workers**: GPU providers who process jobs and earn credits

Key features:
- Credit-based billing system
- Real-time WebSocket communication with workers
- Job matching based on model support and worker reputation
- End-to-end encryption (prompts/images never touch the coordinator)

## Quick Start

### Using Docker Compose (Recommended)

```bash
# Copy environment file
cp .env.example .env

# Edit .env with your settings
# At minimum, change SECRET_KEY

# Start all services
docker-compose up -d

# Run migrations
docker-compose exec api alembic upgrade head

# View logs
docker-compose logs -f api
```

### Local Development

```bash
# Create virtual environment
python -m venv venv
source venv/bin/activate  # Linux/Mac
# or: venv\Scripts\activate  # Windows

# Install dependencies
pip install -r requirements.txt

# Copy and edit environment
cp .env.example .env

# Start PostgreSQL and Redis (or use Docker)
docker-compose up -d postgres redis

# Run migrations
alembic upgrade head

# Start the server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## API Endpoints

### Developers

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/v1/developers/register` | Register new developer |
| GET | `/v1/developers/me` | Get profile |
| GET | `/v1/developers/me/balance` | Get credit balance |
| POST | `/v1/developers/me/api-key/rotate` | Rotate API key |
| GET | `/v1/developers/models` | List available models |

### Jobs

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/v1/jobs` | Create generation job |
| GET | `/v1/jobs/{id}` | Get job status |
| GET | `/v1/jobs` | List jobs |
| POST | `/v1/jobs/{id}/cancel` | Cancel pending job |

### Workers

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/v1/workers/register` | Register new worker |
| GET | `/v1/workers/me` | Get profile |
| GET | `/v1/workers/me/earnings` | Get earnings |
| POST | `/v1/workers/jobs/{id}/accept` | Accept assigned job |
| POST | `/v1/workers/jobs/{id}/complete` | Mark job complete |

### Billing

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/v1/billing/credits/add` | Add credits |
| GET | `/v1/billing/credits/balance` | Get balance |
| GET | `/v1/billing/worker/earnings` | Worker earnings |
| POST | `/v1/billing/worker/withdraw` | Request withdrawal |
| GET | `/v1/billing/pricing` | Get pricing info |

### WebSocket

Workers connect via WebSocket at `/v1/ws?token=<worker_token>` for:
- Receiving job assignments
- Sending heartbeats
- Reporting status updates

## Authentication

- **Developers**: Use `X-API-Key` header with API key from registration
- **Workers**: Use `Authorization: Bearer <token>` header

## Testing

```bash
# Install test dependencies
pip install pytest pytest-asyncio httpx aiosqlite

# Run tests
pytest
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| DATABASE_URL | postgresql+asyncpg://... | PostgreSQL connection |
| REDIS_URL | redis://localhost:6379/0 | Redis connection |
| SECRET_KEY | change-me | JWT signing key |
| DEBUG | false | Enable debug mode |
| CORS_ORIGINS | * | Allowed CORS origins |
| PLATFORM_FEE_PERCENT | 10 | Platform fee percentage |
| MIN_WITHDRAWAL_CREDITS | 1000 | Minimum withdrawal |

## Architecture

```
┌─────────────┐     HTTPS/REST      ┌─────────────────┐
│  Developer  │ ──────────────────▶ │                 │
│   (Client)  │                     │   Coordinator   │
└─────────────┘                     │    (FastAPI)    │
                                    │                 │
┌─────────────┐     WebSocket       │  ┌───────────┐  │
│   Worker    │ ◀─────────────────▶ │  │   Redis   │  │
│   (GPU)     │                     │  │  (Queue)  │  │
└─────────────┘                     │  └───────────┘  │
                                    │                 │
                                    │  ┌───────────┐  │
                                    │  │ PostgreSQL│  │
                                    │  │    (DB)   │  │
                                    └──┴───────────┴──┘
```

## Credit System

- 1 credit ≈ $0.01
- Job costs calculated based on: model + resolution + steps
- Workers receive 90% of job cost (10% platform fee)
- Minimum withdrawal: 1000 credits ($10)

## License

Proprietary - All rights reserved

## Start
  To Run Locally

  # 1. Start infrastructure
  cd hive-coordinator/docker
  docker-compose up -d postgres redis nats

  # 2. Initialize database
  cd ..
  python scripts/init_db.py

  # 3. Create test data (optional)
  python scripts/create_test_data.py

  # 4. Run all services
  python scripts/run_all.py

  # 5. Check health
  python scripts/health_check.py

  To Run Tests

  cd hive-coordinator
  pip install -r requirements.txt
  pytest tests/integration/

  Key Improvements

  | Feature         | Old             | New                        |
  |-----------------|-----------------|----------------------------|
  | Job Queue       | Redis LPUSH     | NATS JetStream (durable)   |
  | Worker Sessions | In-memory dict  | Redis (horizontal scaling) |
  | Job Matching    | Never started   | Consumer groups + ACKs     |
  | Payments        | Race conditions | Atomic DB transactions     |
  | Messages        | Fire-and-forget | Acknowledgments + retry    |