# Comqute (GPU Hive)

A peer-to-peer GPU compute marketplace that connects developers needing AI image generation with GPU owners willing to share their idle compute power.

## How It Works

```
┌─────────────────┐          ┌──────────────────┐          ┌─────────────────┐
│   Developers    │  REST    │   Coordinator    │  WebSocket│    Workers      │
│                 │ ──────►  │                  │  ◄──────► │                 │
│  Submit jobs    │          │  Match & route   │           │  GPU inference  │
│  via API        │          │  jobs to workers │           │  via sd.cpp     │
└─────────────────┘          └──────────────────┘          └─────────────────┘
                                     │
                              ┌──────┴──────┐
                              │ PostgreSQL  │
                              │ Redis       │
                              │ NATS        │
                              └─────────────┘
```

**Developers** submit image generation requests through a REST API and pay with credits.
**Workers** run the desktop app, share their GPU, and earn credits per completed job.
**Coordinator** handles job matching, billing, and real-time communication.

## Repository Structure

```
hivecomp/
├── hive/                   # Desktop worker application (Tauri + React)
├── hive-coordinator/       # Backend coordinator services (FastAPI + Python)
├── tools/                  # Development & testing utilities
│   ├── dev-client/         # Developer API test client
│   ├── mock-worker/        # Simulated worker for testing
│   └── webrtc-e2e-test/    # WebRTC end-to-end tests
├── docs/                   # Cross-project documentation
├── QUICKSTART.md           # Local development setup guide
├── INTEGRATION_PLAN.md     # Integration roadmap
└── start-local.sh          # One-command local startup
```

## Tech Stack

### Hive Worker (`hive/`)

| Layer | Technology |
|-------|-----------|
| Desktop Framework | Tauri 2 (Rust backend) |
| Frontend | React 19, TypeScript, Tailwind CSS v4 |
| State Management | Zustand |
| Inference Engine | stable-diffusion.cpp (sd.cpp) |
| GPU Monitoring | NVML (NVIDIA Management Library) |
| Animations | Framer Motion |

The worker app detects the user's GPU, downloads compatible AI models, connects to the coordinator via WebSocket, and processes image generation jobs using sd.cpp as a sidecar process.

### Hive Coordinator (`hive-coordinator/`)

| Layer | Technology |
|-------|-----------|
| API Framework | FastAPI |
| Database | PostgreSQL (SQLAlchemy 2.0 async) |
| Cache / Sessions | Redis |
| Message Queue | NATS JetStream |
| Auth | JWT + API Keys (bcrypt hashed) |
| Migrations | Alembic |
| Containerization | Docker Compose |

The coordinator exposes REST endpoints for developers and workers, runs a WebSocket dispatcher for real-time job delivery, and a background matcher service that pairs pending jobs with available workers.

## Supported Models

| Model | Min VRAM | Price/Image |
|-------|----------|-------------|
| SD 1.5 | 4 GB | $0.001 |
| SDXL Turbo | 6 GB | $0.003 |
| SDXL Base 1.0 | 8 GB | $0.005 |
| Flux Schnell | 10 GB | $0.008 |
| Flux Dev | 12 GB | $0.015 |

## Prerequisites

- **Node.js** 18+ (worker frontend)
- **Rust** stable (Tauri backend)
- **Python** 3.10+ (coordinator)
- **Docker Desktop** (PostgreSQL, Redis, NATS)
- **NVIDIA GPU** with updated drivers (for actual inference; optional for development)

## Quick Start

See [QUICKSTART.md](./QUICKSTART.md) for detailed local development setup.

### TL;DR

```bash
# 1. Start coordinator infrastructure
cd hive-coordinator/docker
docker-compose up -d postgres redis nats

# 2. Initialize database
cd ..
python scripts/init_db.py

# 3. Run coordinator services
python scripts/run_all.py

# 4. Start worker app (new terminal)
cd ../hive
npm install
npm run tauri dev
```

## API Overview

The coordinator exposes the following endpoint groups at `http://localhost:8000`:

| Group | Prefix | Purpose |
|-------|--------|---------|
| Developers | `/v1/developers` | Registration, API key management |
| Jobs | `/v1/jobs` | Create, list, cancel generation jobs |
| Workers | `/v1/workers` | Registration, job acceptance, earnings |
| Billing | `/v1/billing` | Credits, withdrawals, pricing |
| Marketplace | `/v1/marketplace` | Browse available workers |
| WebSocket | `/v1/ws` | Real-time worker communication |

Interactive API docs available at `http://localhost:8000/docs` when running locally.

## Credit System

- 1 credit = $0.01
- Job cost based on: model + resolution + steps
- Workers receive 87.5% of job cost (12.5% platform fee)
- Minimum withdrawal: 1000 credits ($10)

## Development

### Worker App

```bash
cd hive
npm install
npm run tauri dev      # Full app with Rust backend
npm run dev            # Frontend only (Vite)
npm run build          # Production frontend build
npm run lint:fix       # ESLint + Prettier
npm run doctor         # Environment health check
```

### Coordinator

```bash
cd hive-coordinator
pip install -r requirements.txt
uvicorn services.api.main:app --reload --port 8000   # API server
pytest                                                # Run tests
alembic upgrade head                                  # Apply migrations
```

## Architecture Highlights

- **End-to-end encryption**: Prompts and generated images never touch the coordinator
- **Gamer-friendly**: Auto-pauses inference when games are detected
- **Durable job queue**: NATS JetStream with acknowledgments and retry
- **Horizontal scaling**: Worker sessions stored in Redis
- **Atomic payments**: Database transactions prevent race conditions

## License

Proprietary - All rights reserved
