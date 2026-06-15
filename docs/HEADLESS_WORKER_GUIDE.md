# Hive Headless GPU Worker - Setup Guide

The Headless GPU Worker is a Rust binary that runs on cloud GPU instances (e.g. DigitalOcean GPU Droplets) without a GUI. It provides the same full E2E encrypted inference pipeline as the desktop Tauri app, using `hive-core` for cryptography and `sd.cpp` for Stable Diffusion inference.

## How It Works

```
Worker registers with coordinator (worker_type: "cloud_gpu")
        |
        v
Worker connects to dispatcher via WebSocket
        |
        v
Dispatcher sends job assignment (encryption_mode: "e2e")
        |
        v
Worker generates ephemeral X25519 keypair
        |
        v
Worker derives shared secret from developer's public key
        |
        v
Worker fetches + decrypts prompt (XChaCha20-Poly1305)
        |
        v
Worker runs sd.cpp inference on GPU
        |
        v
Worker encrypts result image + uploads to result_url
        |
        v
Worker reports job_completed via WebSocket
```

## Prerequisites

- **NVIDIA GPU** with CUDA support (RTX 4000 Ada recommended, 20GB VRAM)
- **CUDA Runtime** 12.6+ installed
- **sd.cpp** binary compiled with CUDA support
- **Model files** (.safetensors/.gguf) in the models directory
- **Running Hive Coordinator**: API and dispatcher must be accessible

## Installation

### Option A: Build from Source

```bash
# From the project root
cd hive-headless
cargo build --release

# Binary is at: target/release/hive-headless
```

### Option B: Docker (CUDA)

```bash
# Build the CUDA Docker image
# Prerequisites: sd.cpp binary and hive-headless binary must be pre-built

docker build -t hive-headless -f hive-headless/Dockerfile .
```

The Dockerfile uses `nvidia/cuda:12.6.0-runtime-ubuntu24.04` as the base image.

### Option C: Pre-built Snapshot (DigitalOcean)

For auto-scaled deployments, create a DO snapshot with:

1. Base Ubuntu 24.04 + CUDA 12.6 runtime
2. `hive-headless` binary at `/opt/hive/bin/hive-headless`
3. `sd` binary at `/opt/hive/bin/sd`
4. Model files at `/opt/hive/models/`

The auto-scaler uses this snapshot to create GPU Droplets on demand.

## Configuration

All configuration is via environment variables:

| Variable               | Required | Default              | Description                                    |
|------------------------|----------|----------------------|------------------------------------------------|
| `HIVE_COORDINATOR_URL` | Yes      | -                    | Coordinator API URL (e.g. `http://coord:8000`) |
| `HIVE_DISPATCHER_URL`  | Yes      | -                    | Dispatcher WS URL (e.g. `ws://dispatch:8001`)  |
| `HIVE_MODELS_DIR`      | No       | `/opt/hive/models`   | Directory containing model files               |
| `HIVE_BIN_DIR`         | No       | `/opt/hive/bin`      | Directory containing the `sd` binary           |
| `HIVE_OUTPUTS_DIR`     | No       | `/tmp/hive-outputs`  | Temporary directory for inference output       |
| `HIVE_NODE_ID`         | No       | `cloud-gpu-1`        | Unique identifier for this worker              |
| `HIVE_REGION`          | No       | `us-east-1`          | Region identifier for routing                  |
| `HIVE_GPU_NAME`        | No       | `RTX 4000 Ada`       | GPU name reported during registration          |
| `HIVE_GPU_VRAM_MB`     | No       | `20480`              | GPU VRAM in MB reported during registration    |
| `HIVE_HEALTH_PORT`     | No       | `9090`               | Port for the HTTP health check endpoint        |
| `RUST_LOG`             | No       | `hive_headless=info` | Logging level                                  |

### Example `.env` file

```bash
HIVE_COORDINATOR_URL=http://coordinator.example.com:8000
HIVE_DISPATCHER_URL=ws://dispatcher.example.com:8001
HIVE_MODELS_DIR=/opt/hive/models
HIVE_BIN_DIR=/opt/hive/bin
HIVE_OUTPUTS_DIR=/tmp/hive-outputs
HIVE_NODE_ID=cloud-gpu-nyc1-1
HIVE_REGION=nyc1
HIVE_GPU_NAME=RTX 4000 Ada
HIVE_GPU_VRAM_MB=20480
HIVE_HEALTH_PORT=9090
RUST_LOG=hive_headless=info
```

## Running

### From binary

```bash
export HIVE_COORDINATOR_URL="http://coordinator:8000"
export HIVE_DISPATCHER_URL="ws://dispatcher:8001"

./target/release/hive-headless
```

### With Docker

```bash
docker run -d \
  --gpus all \
  --name hive-gpu-worker \
  -e HIVE_COORDINATOR_URL="http://coordinator:8000" \
  -e HIVE_DISPATCHER_URL="ws://dispatcher:8001" \
  -e HIVE_NODE_ID="cloud-gpu-1" \
  -v /path/to/models:/opt/hive/models \
  -p 9090:9090 \
  hive-headless
```

## Supported Models

The worker auto-detects models by scanning `HIVE_MODELS_DIR` on startup. It looks for files matching these model IDs:

| Model ID       | Expected Filename Pattern          | Default Resolution | Default Steps |
|----------------|------------------------------------|--------------------|---------------|
| `flux-schnell` | `flux-schnell.safetensors`         | 1024x1024          | 4             |
| `flux-dev`     | `flux-dev.safetensors`             | 1024x1024          | 28            |
| `sdxl-turbo`   | `sdxl-turbo.safetensors`           | 512x512            | 4             |
| `sd-1.5`       | `sd-1.5.safetensors`               | 512x512            | 20            |

The worker only registers models it finds on disk.

## Registration Details

The worker registers with these fields:

```json
{
  "node_id": "cloud-gpu-nyc1-1",
  "gpu_name": "RTX 4000 Ada",
  "gpu_vram_mb": 20480,
  "gpu_vendor": "nvidia",
  "supported_models": ["flux-schnell", "flux-dev", "sdxl-turbo", "sd-1.5"],
  "max_resolution": 2048,
  "region": "nyc1",
  "worker_type": "cloud_gpu",
  "supports_encryption": true
}
```

## Health Check

```bash
curl http://localhost:9090/health
```

Response:

```json
{
  "status": "healthy",
  "worker_type": "cloud_gpu",
  "jobs_processed": 15,
  "jobs_failed": 0,
  "active_jobs": 1
}
```

## Security

### E2E Encryption

Every job uses a fresh ephemeral X25519 keypair. The shared secret is derived via Diffie-Hellman key exchange with the developer's public key. Prompts and results are encrypted with XChaCha20-Poly1305.

- Keypairs are never reused across jobs
- Shared secrets are zeroized immediately after encryption
- Keypairs are destroyed after result upload
- No plaintext prompts or images are stored on disk

### Key Validation

The worker validates developer public keys against:
- Invalid base64 encoding
- Wrong key length (must be exactly 32 bytes for X25519)
- All-zero keys (identity element)
- Known low-order points (small subgroup attack prevention)

## Graceful Shutdown

On SIGTERM or Ctrl+C:

1. Heartbeat reports `is_available: false`
2. Waits up to 30 seconds for active jobs to complete
3. Disconnects WebSocket
4. Exits

## Troubleshooting

### Worker fails to register

- Verify `HIVE_COORDINATOR_URL` is correct and the API is reachable
- Check if the `node_id` is already in use (use a unique ID)
- Ensure coordinator has the `007_cloud_workers` migration applied

### No models detected

```
WARN No model files found — worker will register but cannot process jobs
```

- Check `HIVE_MODELS_DIR` exists and contains model files
- File names must match expected patterns (e.g. `flux-schnell.safetensors`)

### sd.cpp binary not found

- Ensure `HIVE_BIN_DIR` contains the `sd` binary
- On Linux, verify it has execute permissions: `chmod +x /opt/hive/bin/sd`

### Inference timeout

- Default timeout is calculated dynamically: `1.5s * steps * sqrt(resolution_factor)`
- Maximum 10 minutes, minimum 30 seconds
- Check GPU memory availability and CUDA driver version
