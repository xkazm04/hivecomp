# Cloud Workers Architecture

This document describes the cloud worker onboarding system that extends the Hive P2P GPU compute network with serverless inference (via fal-ai) and auto-scaled GPU Droplets (via DigitalOcean).

## Overview

The system adds three new components to the Hive network:

1. **Serverless Gateway** (`hive-serverless-gateway`) - Rust service that fulfills jobs via fal-ai cloud inference (no GPU needed)
2. **Headless GPU Worker** (`hive-headless`) - Rust binary that runs on GPU Droplets with full E2E encrypted inference
3. **Auto-Scaler** (`services/autoscaler`) - Python service that provisions/destroys GPU Droplets based on demand

```
                          +-----------------+
Developer submits job --> | Coordinator API | <-- Auto-Scaler polls /stats
                          +--------+--------+
                                   |
                          +--------+--------+
                          | Matcher Service  | routes jobs by encryption_mode
                          +--------+--------+
                                   |
                    +--------------+--------------+
                    |              |               |
             transport_only      e2e             e2e
                    |              |               |
            +-------+-------+ +---+---+     +-----+-----+
            | Serverless GW | | Tauri  |     | Headless  |
            | (fal-ai)      | | Desktop|     | GPU Worker|
            +---------------+ +--------+     +-----------+
                                              provisioned by
                                              Auto-Scaler via
                                              DO API
```

## Worker Types

| Worker Type   | `worker_type`  | `supports_encryption` | Models         | Runs On        |
|---------------|----------------|-----------------------|----------------|----------------|
| Desktop GPU   | `gpu`          | `true`                | All 4          | User's PC      |
| Serverless    | `serverless`   | `false`               | sdxl-turbo, flux-schnell | Any VM |
| Cloud GPU     | `cloud_gpu`    | `true`                | All 4          | DO GPU Droplet |

## Encryption Modes

| Mode             | Value              | Developer PubKey | Prompt Privacy | Worker Types           |
|------------------|--------------------|------------------|----------------|------------------------|
| End-to-End       | `e2e`              | Required         | Full           | `gpu`, `cloud_gpu`     |
| Transport Only   | `transport_only`   | Optional         | None           | `serverless`           |

## Coordinator Schema Changes

### Database Migration (`007_cloud_workers`)

**`workers` table:**
- `worker_type` (String, default `"gpu"`) - values: `gpu`, `serverless`, `cloud_gpu`
- `supports_encryption` (Boolean, default `True`)

**`jobs` table:**
- `encryption_mode` (String, default `"e2e"`) - values: `e2e`, `transport_only`
- `developer_pubkey` made nullable (not required for `transport_only`)

### Routing Logic

The **Matcher** service uses these fields to route jobs:

- `encryption_mode == "transport_only"` -> only match workers with `supports_encryption == False`
- `encryption_mode == "e2e"` -> only match workers with `supports_encryption == True`
- `worker_type == "serverless"` -> skip VRAM/resolution checks

## Shared Library: hive-core

The `hive-core` crate contains platform-independent Rust code shared between the Tauri desktop app and the headless worker.

```
hive-core/
  src/
    lib.rs
    crypto/           # X25519 key exchange + XChaCha20-Poly1305
      encryption.rs   # encrypt_image(), decrypt_prompt()
      keys.rs         # JobKeyPair, ZeroizingSharedSecret
      signature.rs    # Ed25519 signature verification
    events.rs         # WorkerEventEmitter trait
    jobs/
      model_config.rs # ModelConfig for all supported models
```

### WorkerEventEmitter Trait

Abstracts event emission across platforms:

| Implementation         | Environment     | Behavior                    |
|------------------------|-----------------|-----------------------------|
| `TauriEventEmitter`   | Desktop app     | `AppHandle::emit()` to React UI |
| `LoggingEventEmitter` | Headless worker | `tracing::info/warn/error`  |
| `NoopEventEmitter`    | Tests           | Silently discards events    |

## Cargo Workspace

```toml
[workspace]
members = [
    "hive-core",
    "hive-serverless-gateway",
    "hive-headless",
]
exclude = ["hive/src-tauri"]  # builds via Tauri CLI
```

## E2E Encryption Pipeline (Headless Worker)

```
1. Generate ephemeral X25519 keypair
2. Derive shared secret from developer's public key
3. Fetch encrypted payload from payload_url
4. Decrypt prompt (XChaCha20-Poly1305)
5. Run sd.cpp inference
6. Compute SHA-256 hash of plaintext image
7. Encrypt image with shared secret
8. Zeroize shared secret
9. Upload encrypted result to result_url (3x retry)
10. Destroy ephemeral keypair
```

## Auto-Scaling Flow

```
Auto-Scaler polls GET /v1/workers/stats every 30s
    |
    +-- pending_jobs >= threshold AND available < pending?
    |       YES -> Provision GPU Droplet via DO API
    |       NO  -> Check idle Droplets
    |
    +-- Any Droplet idle > 5 minutes AND above min_workers?
            YES -> Destroy via DO API
            NO  -> Wait for next poll
```

### Safety Controls

- **Cooldown**: 300s between scaling actions (prevents flapping)
- **Budget**: Configurable hourly/daily spend limits ($10/hr, $100/day default)
- **Min/Max Workers**: Guardrails on fleet size (0-3 default)
- **Dry-Run Mode**: When `DO_API_TOKEN` is not set, only metrics are collected

## Service Ports

| Service            | Port | Protocol  |
|--------------------|------|-----------|
| Coordinator API    | 8000 | HTTP      |
| Dispatcher         | 8001 | WebSocket |
| Matcher            | 8002 | HTTP      |
| Serverless Gateway | 8003 | HTTP      |
| Auto-Scaler        | 8004 | HTTP      |
| Headless Worker    | 9090 | HTTP      |

## File Inventory

### New Crates (Rust)

| Crate | Files | Purpose |
|-------|-------|---------|
| `hive-core` | 8 src files | Shared crypto, events, model config |
| `hive-serverless-gateway` | 6 src files | fal-ai inference gateway |
| `hive-headless` | 5 src files + Dockerfile | GPU Droplet E2E worker |

### Coordinator Changes (Python)

| File | Change |
|------|--------|
| `alembic/versions/007_cloud_workers.py` | Migration for worker_type, encryption_mode |
| `shared/models/worker.py`, `job.py` | New columns |
| `shared/schemas/worker.py`, `job.py`, `messages.py` | New fields |
| `shared/constants.py` | Worker types, encryption modes, auto-scaling defaults |
| `services/api/routes/jobs.py` | Encryption mode validation |
| `services/api/routes/workers.py` | Public stats include pending/processing counts |
| `services/matcher/worker_selector.py` | Encryption-aware routing |
| `services/dispatcher/session.py`, `connection_manager.py` | Worker type tracking |
| `services/autoscaler/` (new) | 4 Python files for auto-scaling |
