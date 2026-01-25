# GPU Hive Marketplace — Solution Overview

## Executive Summary

GPU Hive Marketplace connects developers who need AI image generation with users who have idle GPU capacity. The hybrid architecture ensures **privacy** (prompts and images never touch our servers), **low operational costs** (we only handle metadata), and **reliability** (centralized coordination with direct data transfer).

---

## 1. System Architecture

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              GPU HIVE ECOSYSTEM                                 │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│    DEVELOPERS                    COORDINATOR                    WORKERS         │
│    (API Consumers)               (Our Server)                   (GPU Providers) │
│                                                                                 │
│   ┌─────────────┐              ┌─────────────┐              ┌─────────────┐    │
│   │             │   Metadata   │             │   Metadata   │             │    │
│   │  Web Apps   │◄────────────►│   FastAPI   │◄────────────►│ GPU Hive    │    │
│   │  Services   │   (REST)     │   Server    │ (WebSocket)  │ Desktop App │    │
│   │  Scripts    │              │             │              │             │    │
│   │             │              │             │              │             │    │
│   └──────┬──────┘              └─────────────┘              └──────┬──────┘    │
│          │                                                         │           │
│          │                                                         │           │
│          │            DIRECT CHANNEL (E2E Encrypted)               │           │
│          └─────────────────────────────────────────────────────────┘           │
│                        │                                                        │
│                        │  • Encrypted prompts                                   │
│                        │  • Encrypted images                                    │
│                        │  • Coordinator CANNOT decrypt                          │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Core Features

### 2.1 For Developers (API Consumers)

| Feature | Description |
|---------|-------------|
| **REST API** | Simple API for submitting generation jobs |
| **Multiple Models** | Access to SDXL, Flux, SD3, and community models |
| **Pay-per-Generation** | Credit-based billing, no subscriptions |
| **Webhook Callbacks** | Get notified when jobs complete |
| **SDK Libraries** | Python, JavaScript, and REST examples |
| **E2E Encryption** | Prompts never visible to GPU Hive |

### 2.2 For Workers (GPU Providers)

| Feature | Description |
|---------|-------------|
| **Desktop App** | Simple Tauri-based application |
| **Auto-Matching** | Receive jobs matching your GPU capabilities |
| **Earnings Dashboard** | Track income in real-time |
| **Gaming Mode** | Auto-pause when gaming detected |
| **Multiple Models** | Support multiple models to increase job variety |
| **Reputation System** | Build trust score for priority jobs |

### 2.3 Platform Features

| Feature | Description |
|---------|-------------|
| **Job Matching** | Smart routing based on model, capacity, latency |
| **Rate Limiting** | Protect network from abuse |
| **Reputation Scoring** | Track reliability of workers |
| **Escrow Payments** | Secure payment release on completion |
| **Dispute Resolution** | Handle failed/contested jobs |
| **Analytics** | Network health and capacity monitoring |

---

## 3. Data Flow

### 3.1 Job Lifecycle

```
 DEVELOPER                    COORDINATOR                      WORKER
     │                            │                               │
     │  ① Submit Job              │                               │
     │  POST /v1/jobs             │                               │
     │  {                         │                               │
     │    model: "sdxl",          │                               │
     │    width: 1024,            │                               │
     │    steps: 4,               │                               │
     │    pubkey: "dev_pub_xyz"   │                               │
     │  }                         │                               │
     │───────────────────────────►│                               │
     │                            │                               │
     │  ② Job Queued              │  ③ Find Best Worker           │
     │◄───────────────────────────│  (model match, capacity,      │
     │  { job_id: "job_123" }     │   reputation, latency)        │
     │                            │                               │
     │                            │  ④ Assign Job                 │
     │                            │  WS: job_assigned             │
     │                            │─────────────────────────────► │
     │                            │                               │
     │                            │  ⑤ Worker Accepts             │
     │                            │◄─────────────────────────────│
     │                            │                               │
     │  ⑥ Direct Connection       │                               │
     │◄ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─►│
     │                            │                               │
     │  ⑦ Key Exchange + Encrypted Prompt                         │
     │─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─►│
     │                            │                               │
     │                            │                               │  ⑧ Generate
     │                            │                               │     Image
     │                            │                               │
     │  ⑨ Encrypted Result        │                               │
     │◄─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─│
     │                            │                               │
     │  ⑩ Report Complete         │  ⑪ Report Complete            │
     │───────────────────────────►│◄─────────────────────────────│
     │                            │                               │
     │                            │  ⑫ Verify + Release Payment   │
     │                            │─────────────────────────────►│
     │                            │                               │
```

### 3.2 What Each Party Sees

| Data | Developer | Coordinator | Worker |
|------|-----------|-------------|--------|
| Job ID | ✓ | ✓ | ✓ |
| Model requested | ✓ | ✓ | ✓ |
| Dimensions/steps | ✓ | ✓ | ✓ |
| **Prompt** | ✓ | ✗ (encrypted) | ✓ |
| **Generated image** | ✓ | ✗ (never touches) | ✓ |
| Generation time | ✓ | ✓ | ✓ |
| Payment amount | ✓ | ✓ | ✓ |

---

## 4. Architecture Components

### 4.1 Coordinator Server (FastAPI)

```
┌─────────────────────────────────────────────────────────────┐
│                    COORDINATOR SERVER                       │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│   ┌─────────────────────────────────────────────────────┐   │
│   │                    FastAPI                          │   │
│   │                                                     │   │
│   │  REST API            WebSocket Gateway              │   │
│   │  ─────────           ─────────────────              │   │
│   │  • POST /jobs        • Worker connections           │   │
│   │  • GET /jobs/{id}    • Real-time job dispatch       │   │
│   │  • POST /complete    • Heartbeat monitoring         │   │
│   │  • GET /balance      • Status updates               │   │
│   │                                                     │   │
│   └─────────────────────────────────────────────────────┘   │
│                            │                                │
│         ┌──────────────────┼──────────────────┐             │
│         ▼                  ▼                  ▼             │
│   ┌───────────┐     ┌───────────┐      ┌───────────┐       │
│   │ PostgreSQL│     │   Redis   │      │ S3 / R2   │       │
│   │           │     │           │      │ (optional)│       │
│   │ • Jobs    │     │ • Queue   │      │           │       │
│   │ • Users   │     │ • Cache   │      │ • Relay   │       │
│   │ • Workers │     │ • PubSub  │      │   payloads│       │
│   │ • Billing │     │ • Sessions│      │           │       │
│   └───────────┘     └───────────┘      └───────────┘       │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

**Key Responsibilities:**
- Authentication (API keys, worker tokens)
- Job queue management
- Worker matching algorithm
- Rate limiting
- Billing and credits
- Reputation tracking
- Analytics and monitoring

### 4.2 Worker Client (Tauri Desktop App)

```
┌─────────────────────────────────────────────────────────────┐
│                    GPU HIVE DESKTOP APP                     │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│   ┌─────────────────────────────────────────────────────┐   │
│   │                   React Frontend                    │   │
│   │                                                     │   │
│   │  • Dashboard (earnings, status)                     │   │
│   │  • Job activity feed                                │   │
│   │  • Settings & model management                      │   │
│   └─────────────────────────────────────────────────────┘   │
│                            │                                │
│                            ▼                                │
│   ┌─────────────────────────────────────────────────────┐   │
│   │                   Rust Backend                      │   │
│   │                                                     │   │
│   │  ┌─────────────┐ ┌─────────────┐ ┌─────────────┐   │   │
│   │  │  Network    │ │  Crypto     │ │  Inference  │   │   │
│   │  │  Client     │ │  Module     │ │  Engine     │   │   │
│   │  │             │ │             │ │             │   │   │
│   │  │ • WebSocket │ │ • X25519    │ │ • sd.cpp    │   │   │
│   │  │ • HTTP      │ │ • XChaCha20 │ │ • Job exec  │   │   │
│   │  │ • Reconnect │ │ • Key mgmt  │ │ • Progress  │   │   │
│   │  └─────────────┘ └─────────────┘ └─────────────┘   │   │
│   │                                                     │   │
│   └─────────────────────────────────────────────────────┘   │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

**Key Responsibilities:**
- Maintain WebSocket connection to coordinator
- Accept and execute job assignments
- Establish direct encrypted channel with developers
- Report job completion and timing
- Manage local models and inference

### 4.3 Developer Integration

Developers integrate via REST API or SDK:

```python
# Python SDK Example
from gpuhive import Client

client = Client(api_key="sk_live_xxx")

# Submit job
job = client.generate(
    model="sdxl-turbo",
    prompt="a cyberpunk cityscape at night",
    width=1024,
    height=1024,
)

# Wait for result
result = job.wait()
result.save("output.png")
```

---

## 5. Security Model

### 5.1 Encryption Flow

```
┌──────────────────────────────────────────────────────────────────┐
│                      ENCRYPTION PROTOCOL                         │
├──────────────────────────────────────────────────────────────────┤
│                                                                  │
│  DEVELOPER                                         WORKER        │
│      │                                               │           │
│      │  1. Generate ephemeral X25519 keypair         │           │
│      │     dev_private, dev_public                   │           │
│      │                                               │           │
│      │  2. Submit job with dev_public                │           │
│      │────────────────────────────────────────────────►          │
│      │                                               │           │
│      │                    3. Worker generates        │           │
│      │                       worker_private,         │           │
│      │                       worker_public           │           │
│      │                                               │           │
│      │  4. Key exchange                              │           │
│      │     shared_secret = X25519(dev_pub,           │           │
│      │                            worker_priv)       │           │
│      │                                               │           │
│      │  5. Developer encrypts prompt                 │           │
│      │     encrypted = XChaCha20-Poly1305(           │           │
│      │                   prompt, shared_secret)      │           │
│      │─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─►│           │
│      │                                               │           │
│      │                    6. Worker decrypts         │           │
│      │                       prompt, generates       │           │
│      │                       image, encrypts         │           │
│      │                       result                  │           │
│      │                                               │           │
│      │  7. Encrypted image sent direct               │           │
│      │◄─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─│           │
│      │                                               │           │
│      │  8. Developer decrypts with shared_secret     │           │
│      │                                               │           │
└──────────────────────────────────────────────────────────────────┘
```

### 5.2 Trust Model

| Trust Assumption | Mitigation |
|------------------|------------|
| Coordinator is honest | Reputation is public, payments are verifiable |
| Worker executes correctly | Timing validation, optional result hashing |
| Developer pays | Pre-funded credits, escrow |
| Network is adversarial | E2E encryption, TLS everywhere |

---

## 6. Billing Model

### 6.1 Credit System

```
┌─────────────────────────────────────────────────────────────┐
│                     BILLING FLOW                            │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  DEVELOPER                                                  │
│      │                                                      │
│      │  1. Purchase credits ($10 = 1000 credits)            │
│      │     └─► Stripe / Crypto payment                      │
│      │                                                      │
│      │  2. Submit job (costs estimated 10 credits)          │
│      │     └─► Credits reserved (held)                      │
│      │                                                      │
│      │  3. Job completes                                    │
│      │     └─► Actual cost calculated (8 credits)           │
│      │     └─► 8 credits deducted, 2 returned               │
│      │                                                      │
│  WORKER                                                     │
│      │                                                      │
│      │  4. Worker credited (7 credits after 12.5% fee)      │
│      │     └─► Accumulates in balance                       │
│      │                                                      │
│      │  5. Withdrawal (min 1000 credits)                    │
│      │     └─► USDC to wallet or PayPal                     │
│      │                                                      │
└─────────────────────────────────────────────────────────────┘
```

### 6.2 Pricing Factors

| Factor | Impact on Price |
|--------|-----------------|
| Model complexity | SDXL < Flux < SD3 |
| Resolution | 512px < 1024px < 2048px |
| Steps | Linear scaling |
| Queue depth | Surge pricing when busy |
| Worker tier | Premium workers cost more |

---

## 7. Infrastructure Costs

### 7.1 Coordinator Running Costs

| Component | Specification | Monthly Cost |
|-----------|---------------|--------------|
| Compute | 2 vCPU, 4GB RAM | $40 |
| PostgreSQL | Managed, 20GB | $25 |
| Redis | Managed, 1GB | $15 |
| Bandwidth | ~50GB (metadata only) | $5 |
| **Total** | | **~$85/month** |

*Note: Images never touch our servers, so bandwidth is minimal.*

### 7.2 Scaling Projection

| Scale | Workers | Jobs/Day | Infra Cost |
|-------|---------|----------|------------|
| MVP | 100 | 1,000 | $85/mo |
| Growth | 1,000 | 50,000 | $200/mo |
| Scale | 10,000 | 500,000 | $500/mo |

---

## 8. Implementation Phases

### Phase 1: MVP (4-6 weeks)

**Coordinator:**
- [ ] Basic REST API (jobs, workers)
- [ ] WebSocket gateway
- [ ] Simple round-robin matching
- [ ] Credit-based billing (manual top-up)
- [ ] PostgreSQL + Redis setup

**Worker:**
- [ ] WebSocket connection to coordinator
- [ ] Job acceptance and execution
- [ ] Direct HTTP channel to developer
- [ ] Basic encryption (can skip for MVP)

**Developer:**
- [ ] REST API documentation
- [ ] Python SDK
- [ ] Test endpoint

### Phase 2: Production (4-6 weeks)

**Coordinator:**
- [ ] E2E encryption support
- [ ] Smart worker matching (latency, reputation)
- [ ] Rate limiting
- [ ] Stripe integration
- [ ] Webhook callbacks

**Worker:**
- [ ] Full X25519 + XChaCha20 encryption
- [ ] Reputation reporting
- [ ] Multi-model support
- [ ] Earnings dashboard

**Developer:**
- [ ] JavaScript SDK
- [ ] Webhook support
- [ ] Usage analytics

### Phase 3: Scale (Ongoing)

- [ ] Geographic distribution
- [ ] Worker pools / teams
- [ ] Custom model uploads
- [ ] SLA tiers
- [ ] Mobile companion app

---

## 9. API Overview

### 9.1 Developer API

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/v1/jobs` | POST | Submit generation job |
| `/v1/jobs/{id}` | GET | Get job status |
| `/v1/jobs/{id}/result` | GET | Get result (if using relay) |
| `/v1/balance` | GET | Check credit balance |
| `/v1/models` | GET | List available models |

### 9.2 Worker API

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/v1/workers/register` | POST | Register new worker |
| `/v1/workers/ws` | WebSocket | Real-time job dispatch |
| `/v1/jobs/{id}/accept` | POST | Accept job assignment |
| `/v1/jobs/{id}/complete` | POST | Report completion |
| `/v1/workers/earnings` | GET | Get earnings summary |

---

## 10. Success Metrics

| Metric | Target (MVP) | Target (Scale) |
|--------|--------------|----------------|
| Job success rate | >95% | >99% |
| Average latency (small job) | <10s | <5s |
| Worker utilization | >50% | >70% |
| Developer churn | <10%/mo | <5%/mo |
| Worker churn | <20%/mo | <10%/mo |

---

*Document Version: 1.0*
*Last Updated: December 2024*
