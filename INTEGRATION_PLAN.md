# Hive Worker ↔ Coordinator Integration Plan

## Executive Summary

This document outlines the plan to integrate the **Hive Worker** (Tauri desktop app) with the **hive-coordinator** (FastAPI backend) for local testing on a single machine, simulating two devices.

## Current State Analysis

### ✅ What's Already Built

#### Hive Worker (Tauri + React)
- ✅ Network client with WebSocket (`src-tauri/src/network/`)
  - WebSocket client with auto-reconnection
  - Heartbeat system
  - Message encryption support
  - Signature verification for job assignments
- ✅ Worker registration command (`register_worker`)
- ✅ Connection management (`connect_to_network`, `disconnect_from_network`)
- ✅ Job execution framework with crypto support
- ✅ Frontend connection store (`src/stores/connection-store.ts`)
- ✅ Recovery and reconnection logic
- ✅ Event emission to frontend

#### hive-coordinator (FastAPI + PostgreSQL + Redis)
- ✅ REST API with all endpoints functional
  - `/v1/workers/register` - Worker registration
  - `/v1/developers/register` - Developer registration
  - `/v1/jobs` - Job CRUD operations
  - `/v1/billing/*` - Credit system
  - `/v1/marketplace/*` - Worker discovery
- ✅ WebSocket dispatcher service (`services/dispatcher/`)
  - Connection manager
  - Message handler
  - Session management
- ✅ Job matcher service (`services/matcher/`)
  - Worker selection
  - Job assignment
- ✅ PostgreSQL database with Alembic migrations
- ✅ Redis for queuing and caching
- ✅ JWT + API key authentication
- ✅ Test coverage (~50+ tests)

### ❌ What's Missing

1. **Local Development Configuration**
   - No `.env` configuration in Hive for coordinator URL
   - Missing Docker Compose setup for running all services
   - No unified startup script

2. **Developer Testing Tool**
   - No CLI/API client for submitting test jobs
   - No way to simulate developer API calls

3. **Integration Testing**
   - No end-to-end test scenarios
   - No local testing documentation

4. **Configuration Management**
   - Hardcoded coordinator URL in Hive
   - Missing environment-based configuration

---

## Implementation Phases

### Phase 1: Local Infrastructure Setup (30 minutes)

**Goal**: Get all services running on localhost

#### Task 1.1: Configure Coordinator Environment
**File**: `hive-coordinator/.env`

```bash
# Database
DATABASE_URL=postgresql+asyncpg://gpuhive:gpuhive@localhost:5432/gpuhive

# Redis
REDIS_URL=redis://localhost:6379/0

# API
API_HOST=0.0.0.0
API_PORT=8000
DISPATCHER_PORT=8001
MATCHER_ENABLED=true

# Security
SECRET_KEY=dev-secret-key-change-in-production
API_KEY_SALT=dev-api-key-salt

# CORS (allow Tauri)
CORS_ORIGINS=["tauri://localhost","http://localhost:1420"]

# Billing
PLATFORM_FEE_PERCENT=12.5
MIN_WITHDRAWAL_CREDITS=1000

# Logging
LOG_LEVEL=INFO
```

#### Task 1.2: Update Hive Configuration
**File**: `hive/src-tauri/tauri.conf.json`

Add development environment variables:
```json
{
  "build": {
    "beforeBuildCommand": "",
    "beforeDevCommand": ""
  },
  "bundle": {
    "identifier": "com.hive.worker"
  }
}
```

**File**: `hive/.env.development` (new)
```bash
VITE_COORDINATOR_URL=http://localhost:8000
VITE_COORDINATOR_WS_URL=ws://localhost:8001
```

#### Task 1.3: Update Coordinator URL in Hive
**File**: `hive/src-tauri/src/state.rs`

Modify to read from environment:
```rust
pub fn get_coordinator_url() -> String {
    std::env::var("COORDINATOR_URL")
        .unwrap_or_else(|_| "http://localhost:8000".to_string())
}
```

#### Task 1.4: Create Unified Docker Compose
**File**: `hivecomp/docker-compose.yml`

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:15
    environment:
      POSTGRES_DB: gpuhive
      POSTGRES_USER: gpuhive
      POSTGRES_PASSWORD: gpuhive
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data

  coordinator-api:
    build:
      context: ./hive-coordinator
      dockerfile: Dockerfile
    environment:
      DATABASE_URL: postgresql+asyncpg://gpuhive:gpuhive@postgres:5432/gpuhive
      REDIS_URL: redis://redis:6379/0
      SECRET_KEY: dev-secret-key
      API_PORT: 8000
    ports:
      - "8000:8000"
    depends_on:
      - postgres
      - redis
    command: python -m uvicorn services.api.main:app --host 0.0.0.0 --port 8000

  coordinator-dispatcher:
    build:
      context: ./hive-coordinator
      dockerfile: Dockerfile
    environment:
      DATABASE_URL: postgresql+asyncpg://gpuhive:gpuhive@postgres:5432/gpuhive
      REDIS_URL: redis://redis:6379/0
    ports:
      - "8001:8001"
    depends_on:
      - postgres
      - redis
      - coordinator-api
    command: python services/dispatcher/main.py

  coordinator-matcher:
    build:
      context: ./hive-coordinator
      dockerfile: Dockerfile
    environment:
      DATABASE_URL: postgresql+asyncpg://gpuhive:gpuhive@postgres:5432/gpuhive
      REDIS_URL: redis://redis:6379/0
    depends_on:
      - postgres
      - redis
      - coordinator-api
    command: python services/matcher/main.py

volumes:
  postgres_data:
  redis_data:
```

#### Task 1.5: Create Startup Script
**File**: `hivecomp/scripts/start-local.sh`

```bash
#!/bin/bash
set -e

echo "🚀 Starting Hive Local Development Environment"

# Start infrastructure
echo "📦 Starting PostgreSQL and Redis..."
cd hive-coordinator/docker
docker-compose up -d postgres redis

# Wait for services
echo "⏳ Waiting for services to be ready..."
sleep 5

# Initialize database
echo "🗄️  Initializing database..."
cd ../
python scripts/init_db.py

# Start coordinator services
echo "🌐 Starting coordinator services..."
python scripts/run_all.py &
COORDINATOR_PID=$!

# Wait for coordinator to be ready
echo "⏳ Waiting for coordinator API..."
sleep 10

# Start Hive worker app
echo "💻 Starting Hive worker application..."
cd ../hive
cargo tauri dev &
TAURI_PID=$!

echo "✅ All services started!"
echo "📊 Coordinator API: http://localhost:8000"
echo "🔌 Coordinator WebSocket: ws://localhost:8001"
echo "🖥️  Hive Worker: Running in development mode"

# Keep script running
wait $COORDINATOR_PID $TAURI_PID
```

---

### Phase 2: Developer Testing Tool (45 minutes)

**Goal**: Create a simple CLI tool to simulate developer API calls

#### Task 2.1: Create Developer CLI Tool
**File**: `hivecomp/tools/dev-client/main.py`

```python
#!/usr/bin/env python3
"""
Developer CLI tool for testing Hive coordinator API
"""
import asyncio
import httpx
import json
from typing import Optional

class HiveDeveloperClient:
    def __init__(self, base_url: str = "http://localhost:8000"):
        self.base_url = base_url
        self.api_key: Optional[str] = None

    async def register(self, email: str, password: str) -> dict:
        """Register a new developer account"""
        async with httpx.AsyncClient() as client:
            response = await client.post(
                f"{self.base_url}/v1/developers/register",
                json={"email": email, "password": password}
            )
            response.raise_for_status()
            data = response.json()
            self.api_key = data["api_key"]
            return data

    async def add_credits(self, amount: int) -> dict:
        """Add credits to developer account (testing only)"""
        headers = {"X-API-Key": self.api_key}
        async with httpx.AsyncClient() as client:
            response = await client.post(
                f"{self.base_url}/v1/billing/credits/add",
                headers=headers,
                json={"amount": amount}
            )
            response.raise_for_status()
            return response.json()

    async def create_job(
        self,
        prompt: str,
        model: str = "sdxl-turbo",
        width: int = 512,
        height: int = 512,
        steps: int = 4
    ) -> dict:
        """Create a generation job"""
        headers = {"X-API-Key": self.api_key}
        async with httpx.AsyncClient() as client:
            response = await client.post(
                f"{self.base_url}/v1/jobs",
                headers=headers,
                json={
                    "prompt": prompt,
                    "model": model,
                    "width": width,
                    "height": height,
                    "steps": steps,
                    "negative_prompt": "",
                    "cfg_scale": 7.5,
                    "sampler": "euler"
                }
            )
            response.raise_for_status()
            return response.json()

    async def get_job(self, job_id: str) -> dict:
        """Get job status"""
        headers = {"X-API-Key": self.api_key}
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"{self.base_url}/v1/jobs/{job_id}",
                headers=headers
            )
            response.raise_for_status()
            return response.json()

    async def list_workers(self) -> dict:
        """List available workers in marketplace"""
        headers = {"X-API-Key": self.api_key}
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"{self.base_url}/v1/marketplace/workers",
                headers=headers
            )
            response.raise_for_status()
            return response.json()

async def main():
    """Run interactive developer session"""
    client = HiveDeveloperClient()

    print("🎨 Hive Developer Client")
    print("=" * 50)

    # Register developer
    print("\n📝 Registering developer...")
    dev_data = await client.register("test@example.com", "password123")
    print(f"✅ Registered! API Key: {dev_data['api_key'][:20]}...")

    # Add credits
    print("\n💰 Adding 10000 credits...")
    credits_data = await client.add_credits(10000)
    print(f"✅ Balance: {credits_data['balance']} credits")

    # List workers
    print("\n👷 Checking for available workers...")
    workers_data = await client.list_workers()
    print(f"✅ Found {len(workers_data.get('workers', []))} workers")

    if not workers_data.get('workers'):
        print("⚠️  No workers connected. Start the Hive worker app first!")
        return

    # Create job
    print("\n🎨 Creating generation job...")
    job_data = await client.create_job(
        prompt="a cute robot holding a flower, digital art",
        model="sdxl-turbo",
        width=512,
        height=512,
        steps=4
    )
    job_id = job_data["id"]
    print(f"✅ Job created! ID: {job_id}")
    print(f"   Status: {job_data['status']}")

    # Poll job status
    print("\n⏳ Waiting for job completion...")
    for i in range(60):  # Poll for up to 60 seconds
        await asyncio.sleep(1)
        job_status = await client.get_job(job_id)
        print(f"   [{i+1}s] Status: {job_status['status']}")

        if job_status["status"] in ["completed", "failed", "cancelled"]:
            print(f"\n✅ Job finished with status: {job_status['status']}")
            if job_status.get("result_url"):
                print(f"   Result: {job_status['result_url']}")
            break
    else:
        print("\n⏰ Timeout waiting for job completion")

if __name__ == "__main__":
    asyncio.run(main())
```

#### Task 2.2: Create Requirements File
**File**: `hivecomp/tools/dev-client/requirements.txt`

```
httpx==0.26.0
```

---

### Phase 3: End-to-End Integration Test (1 hour)

#### Task 3.1: Create Test Scenario Script
**File**: `hivecomp/tests/e2e/test_full_flow.sh`

```bash
#!/bin/bash
set -e

echo "🧪 Hive End-to-End Integration Test"
echo "=" | tr -d '\n' | head -c 50 && echo

# 1. Start all services
echo "\n1️⃣  Starting services..."
./scripts/start-local.sh &
SERVICES_PID=$!

# Wait for everything to be ready
sleep 15

# 2. Register worker (simulated via Hive app startup)
echo "\n2️⃣  Worker registration will happen via Hive app..."

# 3. Run developer client test
echo "\n3️⃣  Running developer test client..."
cd tools/dev-client
python main.py

# 4. Verify results
echo "\n4️⃣  Verification complete!"

# Cleanup
kill $SERVICES_PID
```

#### Task 3.2: Create Integration Test Checklist
**File**: `hivecomp/tests/e2e/CHECKLIST.md`

```markdown
# Integration Test Checklist

## Infrastructure
- [ ] PostgreSQL is running on port 5432
- [ ] Redis is running on port 6379
- [ ] Database is initialized with schema
- [ ] Coordinator API is accessible at http://localhost:8000
- [ ] Coordinator WebSocket is accessible at ws://localhost:8001

## Worker Registration
- [ ] Hive app can detect GPU
- [ ] Hive app can call register_worker command
- [ ] Coordinator receives registration request
- [ ] Coordinator assigns worker ID and auth token
- [ ] Hive app stores credentials locally

## WebSocket Connection
- [ ] Hive app connects to WebSocket
- [ ] Coordinator accepts WebSocket connection
- [ ] Heartbeat messages flow bidirectionally
- [ ] Connection status updates emit to frontend

## Developer Registration
- [ ] Developer CLI can register new account
- [ ] API key is generated and returned
- [ ] Developer can add credits

## Job Flow
- [ ] Developer can list available workers
- [ ] Developer can create new job
- [ ] Job enters PENDING status in database
- [ ] Matcher service picks up job
- [ ] Matcher selects appropriate worker
- [ ] Job assignment sent via WebSocket
- [ ] Worker receives job_assigned message
- [ ] Worker acknowledges job
- [ ] Worker processes job (generates image)
- [ ] Worker reports completion
- [ ] Job status updates to COMPLETED
- [ ] Credits deducted from developer
- [ ] Earnings credited to worker (minus fee)

## Error Handling
- [ ] Worker can decline job (poor connection)
- [ ] Worker can report job failure
- [ ] Job timeout is enforced
- [ ] Reconnection works after disconnect
- [ ] Pending jobs are recovered after reconnection

## Verification
- [ ] Generated image exists at expected path
- [ ] Database state is consistent
- [ ] No orphaned connections in Redis
- [ ] Logs show no errors
```

---

### Phase 4: Configuration & Documentation (30 minutes)

#### Task 4.1: Create Environment Template
**File**: `hivecomp/.env.example`

```bash
# ======================
# Hive Coordinator Config
# ======================

# Database
DATABASE_URL=postgresql+asyncpg://gpuhive:gpuhive@localhost:5432/gpuhive

# Redis
REDIS_URL=redis://localhost:6379/0

# API Configuration
API_HOST=0.0.0.0
API_PORT=8000
DISPATCHER_PORT=8001
MATCHER_ENABLED=true

# Security (CHANGE IN PRODUCTION!)
SECRET_KEY=change-me-in-production
API_KEY_SALT=change-me-in-production

# CORS
CORS_ORIGINS=["tauri://localhost","http://localhost:1420"]

# Billing
PLATFORM_FEE_PERCENT=12.5
MIN_WITHDRAWAL_CREDITS=1000

# Logging
LOG_LEVEL=INFO

# ======================
# Hive Worker Config
# ======================

# Coordinator endpoints
COORDINATOR_URL=http://localhost:8000
COORDINATOR_WS_URL=ws://localhost:8001

# GPU Settings
ENABLE_MOCK_GPU=false
```

#### Task 4.2: Create Quick Start Guide
**File**: `hivecomp/QUICKSTART.md`

```markdown
# Hive Local Development Quick Start

## Prerequisites

- Docker & Docker Compose installed
- Rust toolchain (for Tauri)
- Node.js & npm (for Hive frontend)
- Python 3.10+ (for Coordinator)

## Step 1: Clone and Setup

```bash
# Install coordinator dependencies
cd hive-coordinator
pip install -r requirements.txt

# Install worker dependencies
cd ../hive
npm install
```

## Step 2: Configure Environment

```bash
# Copy environment template
cp .env.example .env

# Edit .env if needed (defaults work for local)
nano .env
```

## Step 3: Start All Services

```bash
# Option A: Use unified startup script (recommended)
chmod +x scripts/start-local.sh
./scripts/start-local.sh

# Option B: Manual startup
# Terminal 1: Infrastructure
cd hive-coordinator/docker
docker-compose up -d postgres redis

# Terminal 2: Initialize DB
cd hive-coordinator
python scripts/init_db.py

# Terminal 3: Coordinator services
python scripts/run_all.py

# Terminal 4: Hive worker
cd hive
cargo tauri dev
```

## Step 4: Run Test Scenario

```bash
# Terminal 5: Developer client
cd tools/dev-client
pip install -r requirements.txt
python main.py
```

## Verification

1. **Check Coordinator API**: http://localhost:8000/docs
2. **Check Worker Connection**: Look for "Connected to coordinator" in Hive app logs
3. **Submit Test Job**: Use developer client to create job
4. **Watch Logs**: See job flow through system
5. **Verify Output**: Check generated image in Hive outputs folder

## Troubleshooting

### Worker not connecting
- Check coordinator URL in Hive config
- Verify WebSocket port 8001 is accessible
- Check worker logs for connection errors

### Job not being assigned
- Verify matcher service is running
- Check worker has registered successfully
- Ensure worker supports requested model

### Database errors
- Run migrations: `alembic upgrade head`
- Check PostgreSQL is running: `docker ps`
- Verify DATABASE_URL is correct

## Architecture

```
┌─────────────────┐
│  Developer CLI  │ ─HTTP─┐
└─────────────────┘       │
                          ▼
                  ┌───────────────┐
                  │ Coordinator   │
                  │ (FastAPI)     │
                  │               │
                  │ - API (8000)  │
                  │ - WS (8001)   │
                  │ - Matcher     │
                  └───────────────┘
                        │ │
           PostgreSQL ──┘ └── Redis
                        │
                        ▼ WebSocket
                  ┌───────────────┐
                  │  Hive Worker  │
                  │  (Tauri App)  │
                  └───────────────┘
```
```

---

## Implementation Timeline

| Phase | Tasks | Estimated Time | Priority |
|-------|-------|----------------|----------|
| Phase 1 | Infrastructure Setup | 30 min | HIGH |
| Phase 2 | Developer Testing Tool | 45 min | HIGH |
| Phase 3 | E2E Integration Test | 1 hour | HIGH |
| Phase 4 | Documentation | 30 min | MEDIUM |
| **Total** | | **~3 hours** | |

---

## Success Criteria

### Minimum Viable Integration
- [ ] Both services start successfully on localhost
- [ ] Worker can register and connect
- [ ] Developer can submit job
- [ ] Job reaches worker and completes
- [ ] Image generation works end-to-end

### Production Ready
- [ ] All error cases handled gracefully
- [ ] Reconnection logic verified
- [ ] Performance tested (latency, throughput)
- [ ] Security hardened (API keys, CORS, rate limiting)
- [ ] Monitoring and logging in place
- [ ] Documentation complete

---

## Next Steps After Local Testing

1. **Deploy to Cloud**
   - Setup VPS for coordinator
   - Configure DNS and SSL
   - Update Hive to use production coordinator URL

2. **Multi-Worker Testing**
   - Run multiple Hive instances simultaneously
   - Test job distribution and load balancing
   - Verify worker selection algorithm

3. **Developer Dashboard**
   - Build web UI for developers
   - Add job monitoring and analytics
   - Implement billing/payment integration

4. **Production Hardening**
   - Implement rate limiting
   - Add DDoS protection
   - Setup monitoring (Prometheus, Grafana)
   - Configure backups

---

## Architecture Decisions

### Why WebSocket for Workers?
- Real-time bidirectional communication needed
- Job assignments pushed immediately (no polling)
- Heartbeat mechanism for health monitoring
- Lower latency than HTTP polling

### Why REST API for Developers?
- Simpler integration (standard HTTP)
- Better for request-response patterns
- Easier to cache and rate limit
- Standard HTTP tools work (curl, Postman)

### Why Separate Services?
- **API Service**: Handles REST endpoints, horizontal scaling
- **Dispatcher**: Manages WebSocket connections, stateful
- **Matcher**: Background job matching, can run multiple instances
- Allows independent scaling and deployment

### Database Choice
- **PostgreSQL**: ACID guarantees for billing/credits
- **Redis**: Fast queue for pending jobs, session storage
- **Alembic**: Version-controlled schema migrations

---

## Common Issues and Solutions

| Issue | Cause | Solution |
|-------|-------|----------|
| Worker can't connect | Wrong coordinator URL | Check COORDINATOR_URL env var |
| Job timeout | Worker too slow | Increase JOB_TIMEOUT_SECONDS |
| Credits not deducting | Transaction rollback | Check database logs |
| WebSocket disconnects | Network instability | Verify reconnection logic |
| Jobs stuck in PENDING | Matcher not running | Start matcher service |

---

## References

- [Hive Worker Documentation](./hive/docs/)
- [Coordinator API Documentation](./hive-coordinator/README.md)
- [Feature Tracking](./hive/docs/FEATURE_TRACKING.md)
- [WebSocket Protocol](./hive-coordinator/services/dispatcher/README.md)
