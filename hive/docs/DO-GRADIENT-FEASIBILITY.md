# DigitalOcean Gradient AI Integration Feasibility Report

**Project**: Comqute (HiveComp) -- P2P GPU Compute Marketplace
**Date**: 2026-02-09
**Status**: Research / Feasibility Analysis

---

## Table of Contents

1. [What is DigitalOcean Gradient AI](#1-what-is-digitalocean-gradient-ai)
2. [Integration Path Analysis](#2-integration-path-analysis)
3. [Economics Comparison](#3-economics-comparison)
4. [Cloud Provider Alternatives Comparison](#4-cloud-provider-alternatives-comparison)
5. [Technical Requirements for Recommended Path](#5-technical-requirements-for-recommended-path)
6. [Strategic Recommendation](#6-strategic-recommendation)

---

## 1. What is DigitalOcean Gradient AI

DigitalOcean Gradient is a unified AI infrastructure brand encompassing three distinct products, each targeting a different tier of AI/ML workloads. All three products are available under the "Gradient" umbrella.

### 1.1 Gradient AI Platform (Serverless Inference)

A fully managed, serverless inference API. You send requests; DigitalOcean handles scaling, GPU allocation, and infrastructure. Pricing is usage-based with no idle costs.

**Supported Models (relevant to Hive):**
- **fal-ai/fast-sdxl** -- Stable Diffusion XL fast generation ($0.0011/compute-second)
- **fal-ai/flux/schnell** -- FLUX.1 Schnell image generation ($0.0030/megapixel)
- LLMs from Anthropic, OpenAI, Meta, Mistral, DeepSeek (token-based pricing)
- Embedding models from Alibaba, UKP Lab

**Key Characteristics:**
- Black-box API -- you cannot run custom binaries or GGUF models
- Models are pre-selected by DigitalOcean/Fal partnership
- No SD 1.5, no Flux Dev, no custom model weights
- No E2E encryption possible -- prompts are visible to DigitalOcean/Fal
- OpenAI-compatible API endpoint: `https://inference.do-ai.run`

**Serverless Inference Pricing (selected models):**

| Model | Input Price | Output Price |
|-------|-----------|-------------|
| fal-ai/fast-sdxl | $0.0011/compute-sec | -- |
| fal-ai/flux/schnell | $0.0030/megapixel | -- |
| Llama 3.1 8B | $0.198/1M tokens | $0.198/1M tokens |
| Claude Sonnet 4.5 | $3.00/1M tokens | $15.00/1M tokens |
| GPT-4o | $2.50/1M tokens | $10.00/1M tokens |

### 1.2 GPU Droplets (Virtual Machines)

Full Linux VMs with dedicated GPUs, CUDA drivers pre-installed, root/SSH access, and per-second billing (5-minute minimum). This is the most flexible option -- you can run any software.

**GPU Droplet Pricing (On-Demand):**

| GPU | VRAM | vCPUs | RAM | Storage | Price/hr |
|-----|------|-------|-----|---------|----------|
| **NVIDIA RTX 4000 Ada** | 20 GB | 8 | 32 GiB | 500 GiB NVMe | **$0.76** |
| **NVIDIA RTX 6000 Ada** | 48 GB | 8 | 64 GiB | 500 GiB NVMe | **$1.57** |
| **NVIDIA L40S** | 48 GB | 8 | 64 GiB | 500 GiB NVMe | **$1.57** |
| NVIDIA HGX H100 (1x) | 80 GB | 20 | 240 GiB | 720 GiB + 5 TiB scratch | **$3.39** |
| NVIDIA HGX H100 (8x) | 640 GB | 160 | 1,920 GiB | 2 TiB + 40 TiB scratch | **$23.92** |
| NVIDIA HGX H200 (1x) | 141 GB | 24 | 240 GiB | 720 GiB + 5 TiB scratch | **$3.44** |
| NVIDIA HGX H200 (8x) | 1,128 GB | 192 | 1,920 GiB | 2 TiB + 40 TiB scratch | **$27.52** |
| AMD Instinct MI300X (1x) | 192 GB | 20 | 240 GiB | 720 GiB + 5 TiB scratch | **$1.99** |
| AMD Instinct MI325X (1x) | 256 GB | 20 | 164 GiB | 720 GiB + 5 TiB scratch | **$2.29** |

**12-Month Committed Pricing (8-GPU configs only):**

| GPU | On-Demand/GPU/hr | Committed/GPU/hr | Savings |
|-----|-----------------|-------------------|---------|
| AMD MI300X x8 | $1.99 | $1.49 | 25% |
| NVIDIA H100 x8 | $2.99 | $1.99 | 33% |
| AMD MI325X x8 | $2.29 | $1.69 | 26% |

**Networking:** 10 Gbps public, 25 Gbps private.
**Regions:** NYC2, TOR1, ATL1, AMS3.
**Billing:** Per-second with 5-minute minimum.

### 1.3 Bare Metal GPUs

Dedicated, single-tenant physical servers with 8 GPUs. Contract-based pricing (not publicly listed -- requires contacting sales). Available with NVIDIA H100, H200, and AMD MI300X configurations. Managed through Paperspace. Available in NYC and AMS.

**Relevance to Hive:** Overkill for current scale. Only relevant if Hive needed to run a dedicated inference farm with guaranteed capacity. Not evaluated further in this report.

---

## 2. Integration Path Analysis

Three integration paths were evaluated for connecting DigitalOcean Gradient products with the Hive worker architecture.

### 2.1 Path A: Gradient Serverless as Worker Replacement

**Feasibility: LOW**

This path would replace the local sd.cpp worker with API calls to Gradient's serverless inference endpoint.

**Why this largely fails:**

| Concern | Detail |
|---------|--------|
| **Black-box API** | Cannot run sd.cpp, cannot load custom GGUF/safetensors models. Only pre-approved fal.ai models are available. |
| **Limited model coverage** | Only SDXL fast and Flux Schnell are available. No SD 1.5, no Flux Dev, no custom fine-tunes -- covering only 2 of Hive's 4 supported models. |
| **Breaks E2E encryption** | Hive's privacy model relies on X25519 key exchange + XChaCha20-Poly1305 between consumer and worker. Prompts are decrypted only on the worker machine. With serverless inference, the prompt must be sent in plaintext to DigitalOcean's API, destroying the privacy guarantee. |
| **No result encryption at source** | Generated images would come back unencrypted from the API, requiring a separate encryption step and breaking the trust model where only the worker (with the shared secret) produces encrypted output. |
| **Pricing disadvantage** | At ~$0.03-0.04/image (estimated for 1024x1024 Flux Schnell), this is 85-100x more expensive than a home RTX 4090 per image. |
| **No differentiation** | Any consumer could call the fal.ai API directly. There is zero value in Hive being a middleman for a serverless API. |

**Verdict:** Do not pursue. Fundamentally incompatible with Hive's architecture, privacy model, and value proposition.

### 2.2 Path B: GPU Droplets as Headless Cloud Workers

**Feasibility: HIGH** (Recommended)

This path deploys the Hive worker as a headless binary on GPU Droplets, running sd.cpp natively with full CUDA support.

**Why this works well:**

| Advantage | Detail |
|-----------|--------|
| **Full VM with CUDA** | GPU Droplets are standard Linux VMs with NVIDIA drivers and CUDA toolkit pre-installed. sd.cpp compiles and runs natively. |
| **Preserves E2E encryption** | The headless worker performs key exchange, decrypts prompts, runs inference, and encrypts results -- identical to the desktop path. The DigitalOcean VM is the worker; it holds the ephemeral key. |
| **All models supported** | GGUF and safetensors models can be downloaded and stored on the NVMe storage. All 4 Hive models work without modification. |
| **No NAT/TURN problems** | GPU Droplets have public IPv4 addresses with 10 Gbps bandwidth. WebRTC DataChannel connections work directly without STUN/TURN servers, eliminating Hive's biggest P2P delivery headache. |
| **Per-second billing** | Workers can be started/stopped programmatically via the DO API. No cost when idle (beyond the 5-minute minimum). |
| **Familiar infrastructure** | DigitalOcean's API, CLI (`doctl`), and Terraform provider are mature. Auto-scaling can be implemented with standard DevOps tooling. |

**Key challenge:** The current worker is embedded inside a Tauri desktop application. The Rust core depends on `tauri::AppHandle` and `tauri::Emitter` in 31 files across the codebase (261 total occurrences). Extracting a headless binary requires decoupling the job execution pipeline from Tauri's event system. See [Section 5](#5-technical-requirements-for-recommended-path) for detailed technical requirements.

**RTX 4000 Ada (20 GB VRAM) suitability for Hive models:**

| Model | VRAM Required | Fits on RTX 4000 Ada? | Notes |
|-------|---------------|----------------------|-------|
| SD 1.5 (GGUF Q8) | ~2 GB | Yes | Runs comfortably with room to spare |
| SDXL Turbo (GGUF Q8) | ~7 GB | Yes | 13 GB headroom |
| Flux Schnell (GGUF Q4) | ~12-14 GB | Yes | Tight but feasible in Q4 quantization |
| Flux Dev (GGUF Q4) | ~12-14 GB | Yes | Same as Schnell; Q8 would need RTX 6000 Ada |

At $0.76/hr, the RTX 4000 Ada is the sweet spot for Hive's current model lineup. The RTX 6000 Ada ($1.57/hr, 48 GB VRAM) provides headroom for larger models or higher quantization levels.

### 2.3 Path C: Gradient Serverless as Fallback API

**Feasibility: MEDIUM**

This path would use Gradient serverless inference as a degraded-mode fallback when no P2P workers are available.

**Pros:**
- Guarantees image delivery even with zero workers online
- Simple API integration (OpenAI-compatible endpoint)
- No infrastructure management

**Cons:**
- Only 2 of 4 models available (SDXL fast, Flux Schnell)
- Breaks E2E encryption -- consumer must consent to plaintext prompt delivery
- Higher cost per image ($0.03-0.04 vs $0.0003-0.004 on P2P workers)
- Consumer could use fal.ai directly, eliminating Hive's role

**When this might make sense:** Only as a "better than nothing" mode when the network has zero workers and a consumer explicitly opts into unencrypted fallback. Would require clear UI consent flow and different pricing tier. Not recommended as a priority.

---

## 3. Economics Comparison

### 3.1 Cost Per Image (Flux Schnell, 1024x1024, 4 steps)

Assumptions: Flux Schnell at 1024x1024 with 4 inference steps. RTX 4090 generates ~10-13 images/minute for SDXL-class models at 1024x1024. Home electricity at $0.12/kWh. GPU amortization over 3 years for home hardware.

| Platform | GPU | $/hr | Images/hr (est.) | $/image | Notes |
|----------|-----|------|-------------------|---------|-------|
| **Home RTX 4090** | RTX 4090 (24 GB) | ~$0.156 | ~450 (SD 1.5 512x) / ~80 (1024x) | **~$0.0003 - $0.002** | $0.054/hr electricity (450W) + $0.102/hr amortization ($1,599/3yr). Cheapest by far. |
| **DO RTX 4000 Ada** | RTX 4000 Ada (20 GB) | $0.76 | ~40-60 | **~$0.013 - $0.019** | Good VRAM coverage. ~40-50x more expensive than home. |
| **DO H100** | H100 (80 GB) | $3.39 | ~200-400 | **~$0.008 - $0.017** | Faster per-image but higher hourly cost. Overkill for SD inference. |
| **DO Gradient Serverless** | Managed (fal.ai) | Pay-per-use | N/A | **~$0.03 - $0.04** | $0.003/megapixel for Flux Schnell. ~1MP at 1024x1024. |
| **Vast.ai RTX 4090** | RTX 4090 (24 GB) | ~$0.18 | ~80 | **~$0.002 - $0.004** | Marketplace pricing, variable availability. Cheapest cloud option. |
| **RunPod RTX 4090** | RTX 4090 (24 GB) | ~$0.34 | ~80 | **~$0.004 - $0.008** | Community Cloud pricing. Secure Cloud is $0.51/hr. |
| **Lambda Labs H100** | H100 SXM (80 GB) | $3.29 | ~200-400 | **~$0.008 - $0.016** | No egress fees. Enterprise-grade. |

### 3.2 Monthly Cost at Scale (1,000 images/day)

| Platform | $/image (mid est.) | Monthly Cost (30K images) | vs. Home GPU |
|----------|-------------------|--------------------------|-------------|
| Home RTX 4090 | $0.001 | **$30** | Baseline |
| Vast.ai RTX 4090 | $0.003 | **$90** | 3x |
| RunPod RTX 4090 | $0.005 | **$150** | 5x |
| DO RTX 4000 Ada | $0.015 | **$450** | 15x |
| DO H100 | $0.012 | **$360** | 12x |
| DO Gradient Serverless | $0.035 | **$1,050** | 35x |

### 3.3 Key Takeaway

Home GPUs are unbeatable on cost. Cloud workers are 3-35x more expensive per image depending on provider. The value of cloud workers is not cost savings -- it is **availability**, **reliability**, **network quality**, and **elastic capacity** for demand spikes.

---

## 4. Cloud Provider Alternatives Comparison

| Factor | DigitalOcean GPU Droplets | RunPod | Vast.ai | Lambda Labs |
|--------|--------------------------|--------|---------|-------------|
| **Lowest GPU tier** | RTX 4000 Ada, $0.76/hr | RTX 4090, $0.34/hr (Community) | RTX 4090, ~$0.18/hr | A10, $0.75/hr |
| **Best price/perf for SD** | RTX 4000 Ada, $0.76/hr | RTX 4090, $0.34/hr | RTX 4090, $0.18/hr | A10, $0.75/hr |
| **H100 pricing** | $3.39/hr (on-demand) | $3.89/hr | ~$2.50/hr | $3.29/hr (SXM) |
| **Billing granularity** | Per-second (5-min min) | Per-second | Per-second | Per-hour |
| **API for auto-scaling** | Yes (doctl, Terraform) | Yes (REST API) | Yes (REST API) | Yes (REST API) |
| **Docker support** | Yes (full VM) | Native (pods) | Native (pods) | Yes (full VM) |
| **Networking** | 10 Gbps public / 25 Gbps private | Up to 10 Gbps | Variable (P2P marketplace) | 3.2 Tbps (cluster) |
| **Public IP** | Yes (always) | Yes (optional) | Variable | Yes |
| **Regions** | NYC, TOR, ATL, AMS | US, EU, multiple | Global (marketplace) | US (TX, UT), EU |
| **GPU availability** | Good (managed DC) | Good | Variable (marketplace) | Often limited |
| **Reliability/SLA** | Enterprise SLA | No SLA | No SLA | No SLA |
| **Ease of setup** | High (familiar DO UX) | Medium | Low (marketplace complexity) | Medium |
| **Egress fees** | Standard DO rates | None | None | None |
| **Serverless option** | Yes (Gradient) | Yes (Serverless) | No | No |
| **Best fit for Hive** | Cloud-first workers needing reliability | Cost-effective burst capacity | Cheapest per-image cloud | Large-scale training/inference |

### Verdict by Use Case

| Use Case | Best Provider | Reasoning |
|----------|-------------|-----------|
| **Reliable always-on workers** | DigitalOcean | Enterprise SLA, consistent networking, familiar platform |
| **Cheapest burst capacity** | Vast.ai | $0.18/hr RTX 4090, but variable availability |
| **Balanced cost/reliability** | RunPod | Good pricing, Docker-native, decent reliability |
| **Multi-cloud strategy** | DO + RunPod + Vast.ai | DO for base capacity, RunPod for overflow, Vast.ai for cost optimization |

---

## 5. Technical Requirements for Recommended Path

The recommended path (GPU Droplets as headless cloud workers) requires extracting the worker logic from the Tauri desktop application into a standalone headless binary.

### 5.1 Extracting the Headless Worker from Tauri

**Current state:** The worker's core loop (WebSocket connection, job reception, key exchange, decryption, sd.cpp invocation, encryption, result delivery) is implemented in Rust within the Tauri application. The critical modules are:

```
hive/src-tauri/src/
  jobs/
    executor.rs      -- Job execution pipeline (sd.cpp invocation, E2E crypto)
    model_config.rs  -- Model definitions (Flux Schnell/Dev, SDXL Turbo, SD 1.5)
    sandbox.rs       -- Process sandboxing for sd.cpp
    validation.rs    -- Job validation logic
    result_persistence.rs -- Persisting results locally
  network/
    client.rs        -- NetworkClient (WebSocket + HTTP, uses AppHandle/Emitter)
    websocket.rs     -- WebSocket connection management (uses AppHandle/Emitter)
    recovery.rs      -- Reconnection logic (uses AppHandle/Emitter)
    webrtc.rs        -- WebRTC DataChannel for P2P delivery
    binary_protocol.rs -- Binary message encoding
    http.rs          -- HTTP client for payload fetch
  crypto/            -- X25519 + XChaCha20-Poly1305 encryption
```

**Tauri coupling analysis:**
- `tauri::AppHandle` and `tauri::Emitter` appear in **31 files** with **261 total occurrences**
- The `jobs/executor.rs` module itself has **zero** direct Tauri dependencies -- it uses `NetworkClient` and crypto primitives
- The coupling is concentrated in: `network/client.rs`, `network/websocket.rs`, `network/recovery.rs`, `events/mod.rs`, and the `commands/*.rs` layer
- The `commands/*.rs` layer (24 files) is entirely Tauri-specific and would not be needed in a headless worker

**Extraction strategy:**

1. **Define a trait-based event interface:**
   ```rust
   pub trait WorkerEventEmitter: Send + Sync {
       fn emit_job_started(&self, job_id: &str);
       fn emit_job_completed(&self, job_id: &str, result: &JobResult);
       fn emit_job_failed(&self, job_id: &str, error: &str);
       fn emit_connection_status(&self, connected: bool);
       // ... other events
   }
   ```

2. **Implement for both Tauri and headless:**
   ```rust
   // Tauri desktop: forwards to AppHandle.emit()
   struct TauriEventEmitter { app_handle: AppHandle }

   // Headless: logs to stdout/tracing, or pushes to a monitoring endpoint
   struct HeadlessEventEmitter { /* optional webhook URL */ }
   ```

3. **Replace `AppHandle` with the trait** in `NetworkClient`, `WebSocketClient`, and `RecoveryState`. The 31 affected files would change from `app_handle: AppHandle` to `event_emitter: Arc<dyn WorkerEventEmitter>`.

4. **Create a standalone binary crate:**
   ```
   hive/src-tauri/
     src/bin/
       headless_worker.rs  -- Main entry point for cloud deployment
     src/lib.rs            -- Shared library (jobs, network, crypto)
   ```

5. **Configuration via environment variables** (replacing Tauri's managed state):
   - `HIVE_COORDINATOR_URL` -- WebSocket endpoint
   - `HIVE_MODELS_DIR` -- Path to GGUF/safetensors models
   - `HIVE_SDCPP_PATH` -- Path to sd.cpp binary
   - `HIVE_WORKER_ID` / `HIVE_AUTH_TOKEN` -- Worker credentials

**Estimated effort:** 2-3 weeks for a focused developer. The job execution pipeline (`executor.rs`, `sandbox.rs`, `model_config.rs`, `validation.rs`) and crypto layer have zero Tauri dependencies and would work as-is. The networking layer requires the trait extraction described above.

### 5.2 Docker Containerization

Once the headless binary exists, containerization is straightforward:

```dockerfile
FROM nvidia/cuda:12.6.0-runtime-ubuntu24.04

# Install sd.cpp (pre-built with CUDA support)
COPY sd.cpp /usr/local/bin/sd
COPY headless_worker /usr/local/bin/hive-worker

# Pre-download models (or mount a volume)
VOLUME /models

ENV HIVE_COORDINATOR_URL=wss://coordinator.comqute.io/ws
ENV HIVE_MODELS_DIR=/models
ENV HIVE_SDCPP_PATH=/usr/local/bin/sd

ENTRYPOINT ["hive-worker"]
```

**Image size:** ~4-6 GB (CUDA runtime + sd.cpp + worker binary). Models mounted as volumes or pulled on first boot from a model registry.

### 5.3 Auto-Scaling Based on Job Queue Depth

The coordinator already exposes job queue metrics. Auto-scaling logic:

```
if pending_jobs > threshold AND available_workers < required:
    provision new GPU Droplet via DO API
    wait for worker registration (~60-90 seconds boot + model load)

if idle_workers > 0 AND pending_jobs == 0 AND idle_time > cooldown:
    destroy idle GPU Droplet
```

**Implementation options:**
- **Simple:** A Python/Rust service polling coordinator metrics, calling `doctl compute droplet create` / `delete`
- **Robust:** Terraform + a custom auto-scaler, or Kubernetes with NVIDIA GPU operator on DO Kubernetes
- **Monitoring:** DigitalOcean Monitoring + alerts for queue depth thresholds

**Cost optimization:**
- Minimum 5-minute billing means very short bursts are inefficient
- Batch jobs during scale-up to maximize Droplet utilization
- Consider 1-month or 3-month commitments for base capacity if demand is predictable

### 5.4 Networking Advantages

| Issue | Desktop Worker (Current) | GPU Droplet Worker |
|-------|------------------------|--------------------|
| NAT traversal | Requires STUN/TURN servers; often fails behind CGNAT | Public IPv4 -- no NAT issues |
| Bandwidth | Residential upload (10-50 Mbps typical) | 10 Gbps public / 25 Gbps private |
| WebRTC DataChannel | Unreliable through firewalls | Direct connection, no relay needed |
| HTTP fallback | Needed frequently | Rarely needed |
| Latency to coordinator | Variable (ISP-dependent) | Low (same DC or nearby region) |
| Result delivery speed | 1-5 seconds for a 1MB image | <100ms within DO network |

This alone may justify cloud workers for production reliability, even before considering cost.

---

## 6. Strategic Recommendation

### The Headless Worker Refactor is the Key Unlock

The single most impactful engineering investment is extracting the Tauri-coupled worker into a standalone headless binary. This unlocks not just DigitalOcean, but every cloud provider and deployment target:

```
                    +-------------------+
                    | Headless Worker   |
                    | (Rust binary)     |
                    +--------+----------+
                             |
              +--------------+--------------+
              |              |              |
     +--------v---+  +------v------+  +----v--------+
     | DO GPU      |  | RunPod Pod  |  | Vast.ai     |
     | Droplet     |  |             |  | Instance    |
     +-------------+  +-------------+  +-------------+
              |              |              |
     +--------v---+  +------v------+  +----v--------+
     | Docker +   |  | Docker +    |  | Docker +    |
     | CUDA       |  | CUDA        |  | CUDA        |
     +-------------+  +-------------+  +-------------+
```

### Phased Approach

**Phase 1: Extract Headless Worker (2-3 weeks)**
- Define `WorkerEventEmitter` trait to replace `AppHandle`/`Emitter`
- Create `headless_worker.rs` binary entry point
- Environment-variable-based configuration
- Test locally without Tauri
- **Deliverable:** A Rust binary that connects to coordinator, accepts jobs, runs sd.cpp, and delivers results -- without any GUI

**Phase 2: Cloud Worker Deployment (1-2 weeks)**
- Dockerize the headless worker with CUDA support
- Deploy to DigitalOcean RTX 4000 Ada Droplet ($0.76/hr)
- Validate E2E: job submission -> cloud worker inference -> encrypted result delivery
- Set up basic monitoring (worker health, job success rate, GPU utilization)
- **Deliverable:** A working cloud worker on DigitalOcean, processing real jobs

**Phase 3: Auto-Scaling and Multi-Cloud (2-4 weeks)**
- Build auto-scaler service (monitors queue depth, provisions/destroys Droplets)
- Add RunPod as a secondary provider for cost optimization ($0.34/hr RTX 4090)
- Implement worker pool management in coordinator (cloud vs. P2P workers)
- Cost ceiling controls (max spend per hour/day/month)
- **Deliverable:** Elastic cloud worker fleet that scales with demand across providers

**Phase 4: Cost Optimization (Ongoing)**
- Evaluate Vast.ai for non-latency-sensitive workloads ($0.18/hr)
- Consider DO committed pricing for base capacity ($1.99/hr H100 with 12-month)
- Model pre-loading and caching strategies to minimize cold-start time
- Multi-region deployment for latency optimization

### Why DigitalOcean First

While Vast.ai and RunPod offer lower per-hour pricing, DigitalOcean is recommended as the first cloud target because:

1. **Reliability:** Enterprise SLA and consistent GPU availability vs. marketplace variability
2. **Networking:** 10 Gbps public bandwidth with guaranteed public IPs solves Hive's biggest P2P delivery problems
3. **Familiar platform:** Mature API (`doctl`), Terraform provider, and monitoring -- lower operational overhead
4. **Serverless fallback:** Gradient serverless inference provides a degraded-mode safety net for the 2 models it supports
5. **Future-proof:** DO is actively expanding GPU offerings (H200, MI325X, B300 announced) with competitive committed pricing

Once the headless worker exists, adding RunPod or Vast.ai as additional providers is a configuration change, not an architecture change. The investment in Phase 1 pays dividends across all future cloud integrations.

### Final Summary

| Aspect | Assessment |
|--------|-----------|
| **Gradient Serverless as Worker** | Not viable -- breaks E2E encryption, limited models, no differentiation |
| **GPU Droplets as Headless Workers** | Highly viable -- full CUDA, preserves security model, excellent networking |
| **Gradient as Fallback API** | Marginal value -- only for "zero workers available" degraded mode |
| **Key blocker** | Extracting headless worker from Tauri (2-3 week effort) |
| **Recommended first target** | DO RTX 4000 Ada ($0.76/hr, 20 GB VRAM) -- runs all 4 Hive models |
| **Longer-term cost optimization** | Multi-cloud: DO for reliability + RunPod/Vast.ai for cost |

---

*Sources: DigitalOcean GPU Droplets Pricing (digitalocean.com/pricing/gpu-droplets), DigitalOcean Gradient AI Platform Documentation (docs.digitalocean.com/products/gradient-ai-platform), RunPod Pricing (runpod.io/pricing), Vast.ai RTX 4090 Pricing (vast.ai/pricing/gpu/RTX-4090), Lambda Labs Pricing (lambda.ai/pricing), fal.ai Pricing (fal.ai/pricing). All pricing data verified as of February 2026.*
