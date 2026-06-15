# Hive Serverless Gateway - Setup Guide

> **Related docs**: [Cloud Workers Architecture](CLOUD_WORKERS_ARCHITECTURE.md) | [Headless GPU Worker Guide](HEADLESS_WORKER_GUIDE.md) | [Auto-Scaler Guide](AUTOSCALER_GUIDE.md)

The Serverless Gateway is a lightweight Rust service that connects to the Hive coordinator as a worker, receives image generation jobs, and fulfills them via DO Gradient AI (fal-ai). No GPU hardware is required.

## How It Works

```
Developer submits job (encryption_mode: "transport_only")
        |
        v
Coordinator publishes job to NATS
        |
        v
Matcher routes to serverless gateway worker
        |
        v
Gateway fetches plaintext prompt from payload_url
        |
        v
Gateway calls fal-ai API for inference
        |
        v
Gateway uploads result image to result_url
        |
        v
Gateway reports job_completed via WebSocket
```

The gateway registers as a `serverless` worker type with `supports_encryption: false`. It only receives `transport_only` jobs - prompts are sent in plaintext (no E2E encryption). This is suitable for non-sensitive workloads where convenience and availability matter more than prompt privacy.

## Supported Models

| Hive Model      | fal-ai Model              | Default Steps | Max Resolution |
|-----------------|---------------------------|---------------|----------------|
| `sdxl-turbo`    | `fal-ai/fast-sdxl`        | 4             | 1024px         |
| `flux-schnell`  | `fal-ai/flux/schnell`     | 4             | 2048px         |

## Prerequisites

- **fal-ai API key**: Sign up at [fal.ai](https://fal.ai) and generate an API key
- **Running Hive Coordinator**: The coordinator API and dispatcher must be accessible
- **Rust toolchain** (for building from source) or **Docker**

## Installation

### Option A: Build from Source

```bash
# From the project root
cd hive-serverless-gateway
cargo build --release

# Binary is at: target/release/hive-serverless-gateway
```

### Option B: Docker

```bash
cd hive-serverless-gateway
docker build -t hive-serverless-gateway .
```

The resulting image is ~30-50 MB and runs on any minimal VM (no GPU needed).

## Configuration

All configuration is via environment variables:

| Variable                   | Required | Default            | Description                                    |
|----------------------------|----------|--------------------|------------------------------------------------|
| `GATEWAY_DO_API_KEY`       | Yes      | -                  | fal-ai API key                                 |
| `GATEWAY_COORDINATOR_URL`  | Yes      | -                  | Coordinator API URL (e.g. `http://coord:8000`)  |
| `GATEWAY_DISPATCHER_URL`   | Yes      | -                  | Dispatcher WS URL (e.g. `ws://dispatch:8001`)   |
| `GATEWAY_NODE_ID`          | No       | `do-serverless-1`  | Unique identifier for this gateway instance    |
| `GATEWAY_REGION`           | No       | `us-east-1`        | Region identifier for routing                  |
| `GATEWAY_MAX_CONCURRENT`   | No       | `5`                | Max parallel fal-ai API calls                  |
| `GATEWAY_RATE_LIMIT_RPM`   | No       | `60`               | Rate limit: requests per minute to fal-ai      |
| `GATEWAY_HEALTH_PORT`      | No       | `8003`             | Port for the HTTP health check endpoint        |

### Example `.env` file

```bash
GATEWAY_DO_API_KEY=your-fal-ai-api-key-here
GATEWAY_COORDINATOR_URL=http://localhost:8000
GATEWAY_DISPATCHER_URL=ws://localhost:8001
GATEWAY_NODE_ID=do-serverless-1
GATEWAY_REGION=us-east-1
GATEWAY_MAX_CONCURRENT=5
GATEWAY_RATE_LIMIT_RPM=60
GATEWAY_HEALTH_PORT=8003
```

## Running the Gateway

### From binary

```bash
export GATEWAY_DO_API_KEY="your-key"
export GATEWAY_COORDINATOR_URL="http://localhost:8000"
export GATEWAY_DISPATCHER_URL="ws://localhost:8001"

./target/release/hive-serverless-gateway
```

### With Docker

```bash
docker run -d \
  --name hive-gateway \
  -e GATEWAY_DO_API_KEY="your-key" \
  -e GATEWAY_COORDINATOR_URL="http://coord:8000" \
  -e GATEWAY_DISPATCHER_URL="ws://dispatch:8001" \
  -e GATEWAY_NODE_ID="do-serverless-1" \
  -p 8003:8003 \
  hive-serverless-gateway
```

### With Docker Compose

Add to your existing `docker-compose.yml`:

```yaml
  serverless-gateway:
    build: ./hive-serverless-gateway
    environment:
      GATEWAY_DO_API_KEY: "${FAL_AI_API_KEY}"
      GATEWAY_COORDINATOR_URL: "http://api:8000"
      GATEWAY_DISPATCHER_URL: "ws://dispatcher:8001"
      GATEWAY_NODE_ID: "do-serverless-1"
      GATEWAY_MAX_CONCURRENT: "5"
    ports:
      - "8003:8003"
    depends_on:
      - api
      - dispatcher
    restart: unless-stopped
```

## Startup Sequence

On launch the gateway performs:

1. **Register** - `POST /v1/workers/register` with `worker_type: "serverless"` and `supports_encryption: false`
2. **Connect** - Opens a WebSocket to the dispatcher at `/v1/ws?token={token}`
3. **Heartbeat** - Sends heartbeat every 30 seconds with availability status
4. **Health server** - Starts HTTP health endpoint on `GATEWAY_HEALTH_PORT`
5. **Job loop** - Waits for job assignments from the dispatcher

The registration happens once per process start. The returned auth token is stored in memory for the WebSocket connection.

## Registration Details

The gateway registers with these fields:

```json
{
  "node_id": "do-serverless-1",
  "gpu_name": "DO Gradient AI",
  "gpu_vram_mb": 0,
  "gpu_vendor": "cloud",
  "supported_models": ["sdxl-turbo", "flux-schnell"],
  "max_resolution": 2048,
  "region": "us-east-1",
  "worker_type": "serverless",
  "supports_encryption": false
}
```

After registration, verify the gateway appears in the network:

```bash
# Check worker stats (public endpoint)
curl http://localhost:8000/v1/workers/stats

# Should show the serverless worker counted as online
```

## Submitting Jobs to the Gateway

Developers submit `transport_only` jobs to the coordinator API. The matcher automatically routes them to serverless workers.

### Example: Create a transport_only job

```bash
curl -X POST http://localhost:8000/v1/jobs/ \
  -H "X-API-Key: your-developer-key" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "flux-schnell",
    "width": 1024,
    "height": 1024,
    "steps": 4,
    "cfg_scale": 1.0,
    "encryption_mode": "transport_only",
    "payload_url": "https://your-server.com/payload/abc123",
    "callback_url": "https://your-server.com/callback/abc123"
  }'
```

Key differences from regular E2E jobs:
- `encryption_mode` must be `"transport_only"`
- `developer_pubkey` is not required (no E2E encryption)
- `model` must be one of: `sdxl-turbo`, `flux-schnell`
- No WebRTC signaling info is returned in the response
- A 20% cost markup is applied over base GPU pricing

### Payload URL format

The gateway fetches the prompt from `payload_url` as plaintext JSON:

```json
{
  "prompt": "a photo of a cat wearing a tiny hat",
  "negative_prompt": "blurry, low quality"
}
```

### Result delivery

The gateway uploads the generated image (PNG bytes) to `result_url` via HTTP POST with `Content-Type: image/png`. The developer's callback URL receives a completion notification through the coordinator.

## Health Check

The gateway exposes a health endpoint:

```bash
curl http://localhost:8003/health
```

Response:

```json
{
  "status": "healthy",
  "jobs_processed": 42,
  "jobs_failed": 1,
  "active_jobs": 2
}
```

Use this for load balancer health checks and monitoring.

## Running Multiple Instances

Each gateway instance must have a unique `GATEWAY_NODE_ID`. Run multiple instances for higher throughput:

```bash
# Instance 1
GATEWAY_NODE_ID=do-serverless-1 ./hive-serverless-gateway

# Instance 2
GATEWAY_NODE_ID=do-serverless-2 ./hive-serverless-gateway
```

The coordinator distributes jobs across all registered serverless workers based on availability and reputation.

## Concurrency and Rate Limiting

- **Concurrency**: Controlled by `GATEWAY_MAX_CONCURRENT` (default 5). The gateway uses a semaphore to limit parallel fal-ai API calls. When all slots are busy, the heartbeat reports `is_available: false` and the matcher stops routing new jobs to this instance.

- **Rate limiting**: Controlled by `GATEWAY_RATE_LIMIT_RPM` (default 60). A token bucket limiter spaces out requests to stay within fal-ai API quotas.

## Error Handling

| Scenario                 | Error Code | Gateway Behavior                        |
|--------------------------|------------|-----------------------------------------|
| Bad request to fal-ai    | 4001       | Reports `job_failed`, moves on          |
| Invalid API key          | 4002       | Logs critical error, marks unavailable  |
| Rate limited by fal-ai   | 4004       | Retries with exponential backoff        |
| fal-ai server error      | 4005       | Retries up to 3 times, then job_failed  |
| Timeout (>2 min)         | 4006       | Reports `job_failed`                    |

## Pricing

Serverless jobs carry a 20% cost markup over base GPU job pricing to cover the fal-ai API costs. The cost formula:

```
serverless_cost = base_gpu_cost * 1.20
```

Where `base_gpu_cost` is calculated from model, resolution, and step count (same formula as GPU jobs).

## Troubleshooting

### Gateway fails to register

```
ERROR Failed to register with coordinator
```

- Verify `GATEWAY_COORDINATOR_URL` is correct and the API is running
- Check if the `node_id` is already registered (use a unique ID or delete the old worker)
- Ensure the coordinator has the `007_cloud_workers` migration applied

### WebSocket disconnects repeatedly

- Check `GATEWAY_DISPATCHER_URL` is accessible
- Verify the auth token is valid (re-register if needed)
- Check dispatcher logs for connection errors

### Jobs fail with "Unsupported model"

- Only `sdxl-turbo` and `flux-schnell` are supported for serverless
- Ensure jobs are submitted with `encryption_mode: "transport_only"`

### fal-ai returns 401

- Verify `GATEWAY_DO_API_KEY` is a valid fal-ai API key
- Check that the key has sufficient credits/quota on fal.ai

### No jobs being routed to gateway

- Confirm the gateway shows as online: `GET /v1/workers/stats`
- Ensure jobs are submitted with `encryption_mode: "transport_only"` (E2E jobs will never route to serverless workers)
- Check the matcher service logs for routing decisions
