# Hive Auto-Scaler - Setup Guide

The Auto-Scaler is a Python service that automatically provisions and destroys DigitalOcean GPU Droplets based on job queue demand. It polls the coordinator for queue statistics and makes scaling decisions with configurable thresholds, cooldowns, and spend limits.

## How It Works

```
Auto-Scaler polls GET /v1/workers/stats every 30s
        |
        v
Queue depth >= threshold AND not enough available workers?
        |
    YES --> Provision GPU Droplet via DO API
        |     Droplet boots with cloud-init running hive-headless
        |     Worker auto-registers with coordinator
        |
    NO  --> Check for idle workers
              |
              Droplet idle > 5 minutes AND above min_workers?
                  YES --> Destroy Droplet via DO API
                  NO  --> Wait for next poll
```

## Prerequisites

- **Running Hive Coordinator**: API must be accessible on port 8000
- **DigitalOcean API token**: With Droplet create/delete permissions
- **Pre-built DO snapshot**: Containing `hive-headless`, `sd.cpp`, and model files (for GPU workers)
- **Python 3.11+** with `httpx`, `fastapi`, `uvicorn` (already in coordinator requirements)

## Configuration

All configuration is via environment variables:

### Core Settings

| Variable                            | Required | Default                | Description                                  |
|-------------------------------------|----------|------------------------|----------------------------------------------|
| `AUTOSCALER_COORDINATOR_URL`        | Yes      | `http://localhost:8000` | Coordinator API URL                         |
| `AUTOSCALER_DO_API_TOKEN`           | Yes*     | -                      | DigitalOcean API token                      |
| `AUTOSCALER_HEALTH_PORT`            | No       | `8004`                 | Health/stats endpoint port                  |

*Without `DO_API_TOKEN`, the service runs in **dry-run mode** (metrics only, no provisioning).

### DigitalOcean Settings

| Variable                            | Required | Default              | Description                                  |
|-------------------------------------|----------|----------------------|----------------------------------------------|
| `AUTOSCALER_DO_REGION`              | No       | `nyc1`               | DO region for new Droplets                  |
| `AUTOSCALER_DO_GPU_SIZE`            | No       | `gpu-h100x1-80gb`    | GPU Droplet size slug                       |
| `AUTOSCALER_DO_SNAPSHOT_ID`         | Yes*     | -                    | Pre-built snapshot ID with hive-headless    |
| `AUTOSCALER_DO_SSH_KEYS`            | No       | -                    | Comma-separated SSH key IDs or fingerprints |
| `AUTOSCALER_DO_VPC_UUID`            | No       | -                    | VPC UUID for network isolation              |
| `AUTOSCALER_DO_PROJECT_ID`          | No       | -                    | DO project for grouping Droplets            |
| `AUTOSCALER_DROPLET_TAG`            | No       | `hive-gpu-worker`    | Tag applied to managed Droplets             |
| `AUTOSCALER_DROPLET_PREFIX`         | No       | `hive-gpu`           | Name prefix for Droplets                    |

*Without a snapshot, new Droplets boot from the base image and need manual setup.

### Scaling Thresholds

| Variable                            | Default | Description                                  |
|-------------------------------------|---------|----------------------------------------------|
| `AUTOSCALER_SCALE_UP_QUEUE_DEPTH`   | `5`     | Scale up when pending jobs >= this value     |
| `AUTOSCALER_SCALE_DOWN_IDLE_MINUTES`| `5`     | Destroy after N minutes idle                 |
| `AUTOSCALER_MIN_WORKERS`            | `0`     | Minimum managed GPU workers                  |
| `AUTOSCALER_MAX_WORKERS`            | `3`     | Maximum managed GPU workers                  |
| `AUTOSCALER_COOLDOWN_SECONDS`       | `300`   | Minimum seconds between scaling actions      |
| `AUTOSCALER_POLL_INTERVAL`          | `30`    | Seconds between queue stat polls             |

### Budget Controls

| Variable                            | Default  | Description                                 |
|-------------------------------------|----------|---------------------------------------------|
| `AUTOSCALER_MAX_HOURLY_SPEND`       | `10.0`   | Maximum hourly spend on GPU Droplets (USD)  |
| `AUTOSCALER_MAX_DAILY_SPEND`        | `100.0`  | Maximum daily spend (USD)                   |
| `AUTOSCALER_GPU_HOURLY_RATE`        | `1.99`   | Cost per GPU Droplet hour (USD)             |

### Worker Registration URLs

| Variable                            | Default            | Description                                  |
|-------------------------------------|--------------------|----------------------------------------------|
| `AUTOSCALER_WORKER_COORDINATOR_URL` | Same as coordinator| URL workers use to reach coordinator API     |
| `AUTOSCALER_WORKER_DISPATCHER_URL`  | -                  | URL workers use to reach dispatcher WS       |

These are injected into the Droplet's cloud-init script. Use public URLs if the coordinator is behind a firewall.

## Running

### With Docker Compose (recommended)

The auto-scaler is included in the coordinator's `docker-compose.yml`:

```bash
cd hive-coordinator

# Set required env vars
export AUTOSCALER_DO_API_TOKEN="your-do-api-token"
export AUTOSCALER_DO_SNAPSHOT_ID="your-snapshot-id"

# Start all services including auto-scaler
docker-compose up -d
```

### Standalone

```bash
cd hive-coordinator

export AUTOSCALER_COORDINATOR_URL="http://localhost:8000"
export AUTOSCALER_DO_API_TOKEN="your-do-api-token"
export AUTOSCALER_DO_SNAPSHOT_ID="your-snapshot-id"
export PYTHONPATH=$(pwd)

python services/autoscaler/main.py
```

## API Endpoints

### `GET /health`

```bash
curl http://localhost:8004/health
```

```json
{
  "status": "healthy",
  "service": "autoscaler",
  "running": true
}
```

### `GET /stats`

Full auto-scaler status including managed Droplets, queue metrics, and spend tracking.

```bash
curl http://localhost:8004/stats
```

```json
{
  "running": true,
  "managed_droplets": 2,
  "max_workers": 3,
  "min_workers": 0,
  "queue": {
    "total_pending": 12,
    "total_processing": 3,
    "workers_online": 5,
    "workers_available": 2
  },
  "spend": {
    "hourly_usd": 3.98,
    "daily_usd": 47.76,
    "max_hourly_usd": 10.0,
    "max_daily_usd": 100.0,
    "gpu_hourly_rate_usd": 1.99
  },
  "droplets": [
    {
      "id": 123456,
      "name": "hive-gpu-1-4532",
      "status": "active",
      "ip": "159.89.1.2",
      "idle_minutes": 2.3,
      "uptime_hours": 1.5,
      "region": "nyc1"
    }
  ],
  "config": {
    "scale_up_threshold": 5,
    "scale_down_idle_minutes": 5,
    "cooldown_seconds": 300,
    "poll_interval_seconds": 30
  }
}
```

### `POST /scale/up`

Manually provision one GPU Droplet (bypasses queue threshold check, respects max_workers).

```bash
curl -X POST http://localhost:8004/scale/up
```

### `POST /scale/down`

Manually destroy the oldest managed Droplet (respects min_workers).

```bash
curl -X POST http://localhost:8004/scale/down
```

## Scaling Logic

### Scale Up Conditions

All must be true:

1. Cooldown period has elapsed (300s default)
2. Managed Droplets < `max_workers`
3. Budget allows another Droplet
4. `pending_jobs >= scale_up_queue_depth`
5. `available_workers < pending_jobs`

### Scale Down Conditions

All must be true:

1. Cooldown period has elapsed
2. Managed Droplets > `min_workers`
3. Droplet has been idle for > `scale_down_idle_minutes`
4. Destroying won't leave fewer workers than pending jobs

### Orphan Detection

On each sync cycle, the auto-scaler queries DO for all Droplets with the `hive-gpu-worker` tag. Any Droplets found that aren't already tracked are adopted into the managed set.

## Creating a DO Snapshot

To create a pre-built snapshot for auto-scaled workers:

```bash
# 1. Create a GPU Droplet manually
doctl compute droplet create hive-snapshot-builder \
  --size gpu-h100x1-80gb \
  --image ubuntu-24-04-x64 \
  --region nyc1

# 2. SSH in and install dependencies
ssh root@<droplet-ip>

# Install CUDA runtime
apt-get update && apt-get install -y nvidia-cuda-toolkit

# Create directories
mkdir -p /opt/hive/bin /opt/hive/models /tmp/hive-outputs

# Copy binaries (from your build machine)
scp target/release/hive-headless root@<ip>:/opt/hive/bin/
scp sd root@<ip>:/opt/hive/bin/

# Download model files
cd /opt/hive/models
# ... download your model .safetensors files

# 3. Create snapshot
doctl compute droplet-action snapshot <droplet-id> --snapshot-name "hive-gpu-worker-v1"

# 4. Note the snapshot ID for AUTOSCALER_DO_SNAPSHOT_ID
doctl compute snapshot list --resource droplet
```

## Dry-Run Mode

When `AUTOSCALER_DO_API_TOKEN` is not set, the auto-scaler runs in dry-run mode:

- Queue stats are polled and logged normally
- `/stats` endpoint returns real metrics
- No Droplets are provisioned or destroyed
- Scaling decisions are logged but not acted upon

This is useful for testing thresholds before enabling real provisioning.

## Troubleshooting

### Auto-scaler not scaling up

- Check `/stats` endpoint for current metrics
- Verify `total_pending >= scale_up_threshold`
- Check budget limits haven't been exceeded
- Verify cooldown period has elapsed
- Confirm `managed_droplets < max_workers`

### Droplets created but not registering with coordinator

- Verify `AUTOSCALER_WORKER_COORDINATOR_URL` resolves from the Droplet's network
- Check the snapshot has `hive-headless` at `/opt/hive/bin/hive-headless`
- SSH into the Droplet and check cloud-init logs: `cat /var/log/cloud-init-output.log`

### Budget exceeded warning

```
Budget limit: projected hourly spend $12.00 exceeds max $10.00
```

- Increase `AUTOSCALER_MAX_HOURLY_SPEND` or reduce `AUTOSCALER_MAX_WORKERS`
- Or reduce GPU Droplet tier to a cheaper size
