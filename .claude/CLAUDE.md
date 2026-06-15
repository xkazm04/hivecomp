# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

## Project Overview

**Comqute (GPU Hive)** - A P2P GPU compute marketplace for image generation. Developers submit Stable Diffusion jobs via API; workers (desktop, cloud GPU, or serverless) fulfill them and earn credits.

## Repository Structure

```
hivecomp/
  hive/                    # Tauri 2 desktop app (React 19 + Rust)
    src/                   # React frontend (329 .tsx files)
    src-tauri/             # Rust backend (83 .rs files)
  hive-core/               # Shared Rust library (crypto, events, model config)
  hive-serverless-gateway/ # Serverless worker (fal-ai inference, no GPU)
  hive-headless/           # Headless GPU worker (E2E encrypted, sd.cpp)
  hive-coordinator/        # FastAPI coordinator (API + Dispatcher + Matcher + AutoScaler)
  docs/                    # Project documentation
```

## Common Commands

### Rust (workspace)
```bash
cargo check -p hive-core          # Check shared library
cargo test -p hive-core            # Run 42 crypto/events tests
cargo check -p hive-headless       # Check headless worker
cargo check -p hive-serverless-gateway  # Check serverless gateway
```

### Tauri Desktop App
```bash
cd hive && npm run dev             # Start frontend dev server
cd hive/src-tauri && cargo check   # Check Rust backend (separate from workspace)
```

### Coordinator (Python)
```bash
cd hive-coordinator
docker-compose up -d               # Start all services
python services/api/main.py        # API on :8000
python services/dispatcher/main.py # Dispatcher on :8001
python services/matcher/main.py    # Matcher on :8002
python services/autoscaler/main.py # Auto-scaler on :8004
```

### Deployment
```bash
/deploy-cloud-workers              # Claude Code skill for DO deployment
```

## Architecture Overview

- **Coordinator**: FastAPI + PostgreSQL + Redis + NATS JetStream (4 microservices)
- **Worker Types**: Desktop GPU (`gpu`), Serverless (`serverless`), Cloud GPU (`cloud_gpu`)
- **Encryption**: E2E (X25519 + XChaCha20-Poly1305) for GPU workers, transport-only for serverless
- **Auto-Scaling**: Polls queue stats, provisions/destroys DO GPU Droplets with budget limits

## Key Documentation

- [Cloud Workers Architecture](docs/CLOUD_WORKERS_ARCHITECTURE.md) - System design
- [Serverless Gateway Guide](docs/SERVERLESS_GATEWAY_GUIDE.md) - fal-ai gateway setup
- [Headless Worker Guide](docs/HEADLESS_WORKER_GUIDE.md) - GPU Droplet worker setup
- [Auto-Scaler Guide](docs/AUTOSCALER_GUIDE.md) - Auto-scaling configuration
- [Coordinator Architecture](hive-coordinator/docs/ARCHITECTURE.md) - API reference

## Important Conventions

- Rust error codes: 1xxx GPU, 2xxx Model, 3xxx Inference, 4xxx Network, 5xxx Engine
- Frontend uses `@/` path aliases, Zustand stores with persist middleware
- Coordinator uses async SQLAlchemy 2.0, Pydantic schemas, NATS JetStream
- The `hive/src-tauri` crate is excluded from the workspace (builds via Tauri CLI)
