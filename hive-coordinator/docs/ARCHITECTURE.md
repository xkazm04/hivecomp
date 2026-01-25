# Hive Coordinator Architecture Overview

## System Nodes

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              HIVE P2P GPU NETWORK                               │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│   ┌──────────────┐                                      ┌──────────────┐        │
│   │  DEVELOPER   │                                      │    WORKER    │        │
│   │   (Client)   │                                      │  (GPU Node)  │        │
│   │              │                                      │              │        │
│   │ - API Key    │                                      │ - Auth Token │        │
│   │ - Credits    │                                      │ - GPU Specs  │        │
│   │ - Jobs       │                                      │ - Earnings   │        │
│   └──────┬───────┘                                      └──────┬───────┘        │
│          │                                                     │                │
│          │ REST API                                  WebSocket │                │
│          │ (HTTP)                                       (WS)   │                │
│          │                                                     │                │
│          ▼                                                     ▼                │
│   ┌─────────────────────────────────────────────────────────────────────┐      │
│   │                      COORDINATION SERVICE                            │      │
│   │  ┌─────────────────────────────────────────────────────────────┐    │      │
│   │  │                         API SERVICE                          │    │      │
│   │  │                        (Port 8000)                           │    │      │
│   │  │  • Developer Registration    • Worker Registration           │    │      │
│   │  │  • Job CRUD                  • Billing/Credits               │    │      │
│   │  │  • Authentication            • Network Stats                 │    │      │
│   │  └─────────────────────────────────────────────────────────────┘    │      │
│   │                              │                                       │      │
│   │                              ▼                                       │      │
│   │  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐             │      │
│   │  │  DISPATCHER │    │   MATCHER   │    │    NATS     │             │      │
│   │  │ (Port 8001) │◄──►│  (Internal) │◄──►│ (Port 4222) │             │      │
│   │  │             │    │             │    │  JetStream  │             │      │
│   │  │ • WebSocket │    │ • Job Queue │    │  • Streams  │             │      │
│   │  │ • Sessions  │    │ • Matching  │    │  • Pub/Sub  │             │      │
│   │  └──────┬──────┘    └─────────────┘    └─────────────┘             │      │
│   │         │                                                           │      │
│   │         ▼                                                           │      │
│   │  ┌─────────────┐    ┌─────────────┐                                │      │
│   │  │    REDIS    │    │  POSTGRES   │                                │      │
│   │  │ (Port 6379) │    │ (Port 5432) │                                │      │
│   │  │             │    │             │                                │      │
│   │  │ • Sessions  │    │ • Users     │                                │      │
│   │  │ • Cache     │    │ • Jobs      │                                │      │
│   │  │ • Pub/Sub   │    │ • Txns      │                                │      │
│   │  └─────────────┘    └─────────────┘                                │      │
│   └─────────────────────────────────────────────────────────────────────┘      │
│                                                                                 │
│   ┌──────────────────────────────────────────────────────────────────┐         │
│   │                         TAURI APP (Desktop)                       │         │
│   │                                                                   │         │
│   │   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐         │         │
│   │   │   Worker    │    │     GPU     │    │   Wallet    │         │         │
│   │   │   Client    │    │   Engine    │    │  Manager    │         │         │
│   │   │             │    │             │    │             │         │         │
│   │   │ • WS Conn   │    │ • SD/Flux   │    │ • Solana    │         │         │
│   │   │ • Heartbeat │    │ • Inference │    │ • Earnings  │         │         │
│   │   └─────────────┘    └─────────────┘    └─────────────┘         │         │
│   └──────────────────────────────────────────────────────────────────┘         │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

---

## Flow Diagrams

### 1. Developer Registration & Authentication

```
┌───────────┐                              ┌───────────┐                    ┌───────────┐
│ DEVELOPER │                              │    API    │                    │ POSTGRES  │
└─────┬─────┘                              └─────┬─────┘                    └─────┬─────┘
      │                                          │                                │
      │  POST /v1/developers/register            │                                │
      │  {name, email}                           │                                │
      │─────────────────────────────────────────►│                                │
      │                                          │                                │
      │                                          │  Check email uniqueness        │
      │                                          │───────────────────────────────►│
      │                                          │                                │
      │                                          │◄───────────────────────────────│
      │                                          │                                │
      │                                          │  Generate API Key (SHA256)     │
      │                                          │  Create Developer record       │
      │                                          │───────────────────────────────►│
      │                                          │                                │
      │                                          │◄───────────────────────────────│
      │                                          │                                │
      │  {id, email, api_key}                    │                                │
      │◄─────────────────────────────────────────│                                │
      │                                          │                                │
      │                                          │                                │
      │  ═══════════════════════════════════════════════════════════════════════  │
      │                      SUBSEQUENT REQUESTS WITH API KEY                     │
      │  ═══════════════════════════════════════════════════════════════════════  │
      │                                          │                                │
      │  GET /v1/developers/me                   │                                │
      │  Header: X-API-Key: sk_live_xxx          │                                │
      │─────────────────────────────────────────►│                                │
      │                                          │                                │
      │                                          │  Verify API Key hash           │
      │                                          │───────────────────────────────►│
      │                                          │                                │
      │                                          │  Developer record              │
      │                                          │◄───────────────────────────────│
      │                                          │                                │
      │  {id, email, name, credits_balance...}   │                                │
      │◄─────────────────────────────────────────│                                │
      │                                          │                                │
```

---

### 2. Worker Registration & Connection

```
┌───────────┐   ┌───────────┐   ┌───────────┐   ┌───────────┐   ┌───────────┐   ┌───────────┐
│ TAURI APP │   │    API    │   │DISPATCHER │   │   REDIS   │   │   NATS    │   │ POSTGRES  │
└─────┬─────┘   └─────┬─────┘   └─────┬─────┘   └─────┬─────┘   └─────┬─────┘   └─────┬─────┘
      │               │               │               │               │               │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │                           STEP 1: REGISTRATION                                │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │               │               │               │               │               │
      │  POST /v1/workers/register    │               │               │               │
      │  {node_id, wallet_address,    │               │               │               │
      │   gpu_name, gpu_vram_mb,      │               │               │               │
      │   supported_models}           │               │               │               │
      │──────────────►│               │               │               │               │
      │               │               │               │               │               │
      │               │  Generate Worker Token (SHA256)               │               │
      │               │  Create Worker record         │               │               │
      │               │───────────────────────────────────────────────────────────────►│
      │               │               │               │               │               │
      │               │◄──────────────────────────────────────────────────────────────│
      │               │               │               │               │               │
      │  {id, node_id, token}         │               │               │               │
      │◄──────────────│               │               │               │               │
      │               │               │               │               │               │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │                        STEP 2: WEBSOCKET CONNECTION                           │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │               │               │               │               │               │
      │  WS /v1/ws?token=wt_xxx       │               │               │               │
      │───────────────────────────────►│               │               │               │
      │               │               │               │               │               │
      │               │               │  Verify token │               │               │
      │               │               │───────────────────────────────────────────────►│
      │               │               │               │               │               │
      │               │               │◄──────────────────────────────────────────────│
      │               │               │               │               │               │
      │               │               │  Create session               │               │
      │               │               │──────────────►│               │               │
      │               │               │               │               │               │
      │               │               │  Subscribe to job assignments │               │
      │               │               │───────────────────────────────►│               │
      │               │               │               │               │               │
      │  {type: "connected",          │               │               │               │
      │   dispatcher_id: "xxx"}       │               │               │               │
      │◄──────────────────────────────│               │               │               │
      │               │               │               │               │               │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │                           STEP 3: HEARTBEAT LOOP                              │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │               │               │               │               │               │
      │  {type: "heartbeat"}          │               │               │               │
      │───────────────────────────────►│               │               │               │
      │               │               │               │               │               │
      │               │               │  Update session TTL           │               │
      │               │               │──────────────►│               │               │
      │               │               │               │               │               │
      │  {type: "heartbeat_ack",      │               │               │               │
      │   timestamp: "..."}           │               │               │               │
      │◄──────────────────────────────│               │               │               │
      │               │               │               │               │               │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │                        STEP 4: SET AVAILABILITY                               │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │               │               │               │               │               │
      │  {type: "status_update",      │               │               │               │
      │   is_available: true}         │               │               │               │
      │───────────────────────────────►│               │               │               │
      │               │               │               │               │               │
      │               │               │  Update session               │               │
      │               │               │──────────────►│               │               │
      │               │               │               │               │               │
      │               │               │  Update worker status         │               │
      │               │               │───────────────────────────────────────────────►│
      │               │               │               │               │               │
      │  {type: "status_ack",         │               │               │               │
      │   is_available: true}         │               │               │               │
      │◄──────────────────────────────│               │               │               │
      │               │               │               │               │               │
```

---

### 3. Job Creation & Matching Flow

```
┌───────────┐   ┌───────────┐   ┌───────────┐   ┌───────────┐   ┌───────────┐   ┌───────────┐
│ DEVELOPER │   │    API    │   │  MATCHER  │   │   NATS    │   │   REDIS   │   │ POSTGRES  │
└─────┬─────┘   └─────┬─────┘   └─────┬─────┘   └─────┬─────┘   └─────┬─────┘   └─────┬─────┘
      │               │               │               │               │               │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │                           STEP 1: CREATE JOB                                  │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │               │               │               │               │               │
      │  POST /v1/jobs                │               │               │               │
      │  {model, width, height,       │               │               │               │
      │   steps, prompt, pubkey}      │               │               │               │
      │──────────────►│               │               │               │               │
      │               │               │               │               │               │
      │               │  Validate & calculate cost    │               │               │
      │               │  Check developer credits      │               │               │
      │               │───────────────────────────────────────────────────────────────►│
      │               │               │               │               │               │
      │               │  Reserve credits              │               │               │
      │               │  Create Job (status: PENDING) │               │               │
      │               │───────────────────────────────────────────────────────────────►│
      │               │               │               │               │               │
      │               │  Publish to NATS              │               │               │
      │               │  jobs.pending.{model}         │               │               │
      │               │───────────────────────────────►│               │               │
      │               │               │               │               │               │
      │  {id, status: "pending",      │               │               │               │
      │   estimated_credits: N}       │               │               │               │
      │◄──────────────│               │               │               │               │
      │               │               │               │               │               │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │                           STEP 2: JOB MATCHING                                │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │               │               │               │               │               │
      │               │               │  Subscribe: jobs.pending.*    │               │
      │               │               │◄──────────────│               │               │
      │               │               │               │               │               │
      │               │               │  Receive pending job          │               │
      │               │               │  {job_id, model, params...}   │               │
      │               │               │               │               │               │
      │               │               │  Query available workers      │               │
      │               │               │──────────────────────────────►│               │
      │               │               │               │               │               │
      │               │               │  Get worker sessions          │               │
      │               │               │  (model support, reputation)  │               │
      │               │               │◄─────────────────────────────│               │
      │               │               │               │               │               │
      │               │               │  Select best worker           │               │
      │               │               │  (WorkerSelector algorithm)   │               │
      │               │               │               │               │               │
      │               │               │  Update job: ASSIGNED         │               │
      │               │               │───────────────────────────────────────────────►│
      │               │               │               │               │               │
      │               │               │  Publish assignment           │               │
      │               │               │  jobs.assigned.{dispatcher}.{worker}          │
      │               │               │──────────────►│               │               │
      │               │               │               │               │               │
      │               │               │  ACK original message         │               │
      │               │               │──────────────►│               │               │
      │               │               │               │               │               │
```

---

### 4. Job Processing & Completion Flow

```
┌───────────┐   ┌───────────┐   ┌───────────┐   ┌───────────┐   ┌───────────┐   ┌───────────┐
│ TAURI APP │   │DISPATCHER │   │   NATS    │   │  MATCHER  │   │ POSTGRES  │   │ DEVELOPER │
└─────┬─────┘   └─────┬─────┘   └─────┬─────┘   └─────┬─────┘   └─────┬─────┘   └─────┬─────┘
      │               │               │               │               │               │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │                        STEP 1: RECEIVE ASSIGNMENT                             │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │               │               │               │               │               │
      │               │  jobs.assigned.{dispatcher}.{worker}          │               │
      │               │◄──────────────│               │               │               │
      │               │               │               │               │               │
      │  {type: "job_assignment",     │               │               │               │
      │   data: {job_id, model,       │               │               │               │
      │          params...}}          │               │               │               │
      │◄──────────────│               │               │               │               │
      │               │               │               │               │               │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │                          STEP 2: ACCEPT/REJECT                                │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │               │               │               │               │               │
      │  {type: "job_accepted",       │               │               │               │
      │   job_id: "xxx"}              │               │               │               │
      │──────────────►│               │               │               │               │
      │               │               │               │               │               │
      │               │  Publish: jobs.ack.{job_id}   │               │               │
      │               │──────────────►│               │               │               │
      │               │               │               │               │               │
      │               │               │  Receive ACK  │               │               │
      │               │               │──────────────►│               │               │
      │               │               │               │               │               │
      │               │               │               │  Update: ACCEPTED             │
      │               │               │               │──────────────►│               │
      │               │               │               │               │               │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │                         STEP 3: GPU PROCESSING                                │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │               │               │               │               │               │
      │  ┌─────────────────────────┐  │               │               │               │
      │  │    GPU ENGINE           │  │               │               │               │
      │  │                         │  │               │               │               │
      │  │  • Load model           │  │               │               │               │
      │  │  • Run inference        │  │               │               │               │
      │  │  • Generate image       │  │               │               │               │
      │  └─────────────────────────┘  │               │               │               │
      │               │               │               │               │               │
      │  {type: "job_progress",       │               │               │               │
      │   job_id, progress: 50%}      │               │               │               │
      │──────────────►│               │               │               │               │
      │               │               │               │               │               │
      │               │  Publish: jobs.progress.{job_id}              │               │
      │               │──────────────►│               │               │               │
      │               │               │               │               │               │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │                          STEP 4: COMPLETION                                   │
      │  ════════════════════════════════════════════════════════════════════════════ │
      │               │               │               │               │               │
      │  {type: "job_completed",      │               │               │               │
      │   job_id, result_url,         │               │               │               │
      │   generation_time_ms}         │               │               │               │
      │──────────────►│               │               │               │               │
      │               │               │               │               │               │
      │               │  Publish: jobs.completion     │               │               │
      │               │──────────────►│               │               │               │
      │               │               │               │               │               │
      │               │               │               │  Update: COMPLETED            │
      │               │               │               │  Transfer credits             │
      │               │               │               │  (dev → worker - fee)         │
      │               │               │               │──────────────►│               │
      │               │               │               │               │               │
      │               │               │               │               │  Webhook/Poll │
      │               │               │               │               │──────────────►│
      │               │               │               │               │               │
```

---

### 5. Billing & Credits Flow

```
┌───────────┐                    ┌───────────┐                    ┌───────────┐
│ DEVELOPER │                    │    API    │                    │ POSTGRES  │
└─────┬─────┘                    └─────┬─────┘                    └─────┬─────┘
      │                                │                                │
      │  ════════════════════════════════════════════════════════════  │
      │                      ADD CREDITS (TEST/DEV)                    │
      │  ════════════════════════════════════════════════════════════  │
      │                                │                                │
      │  POST /v1/billing/credits/add  │                                │
      │  ?amount=1000                  │                                │
      │───────────────────────────────►│                                │
      │                                │                                │
      │                                │  Update credits_balance        │
      │                                │  Create Transaction record     │
      │                                │───────────────────────────────►│
      │                                │                                │
      │  {credits_added, new_balance,  │                                │
      │   transaction_id}              │                                │
      │◄───────────────────────────────│                                │
      │                                │                                │


┌───────────┐                    ┌───────────┐                    ┌───────────┐
│  WORKER   │                    │    API    │                    │ POSTGRES  │
└─────┬─────┘                    └─────┬─────┘                    └─────┬─────┘
      │                                │                                │
      │  ════════════════════════════════════════════════════════════  │
      │                       CHECK EARNINGS                           │
      │  ════════════════════════════════════════════════════════════  │
      │                                │                                │
      │  GET /v1/billing/worker/earnings                               │
      │───────────────────────────────►│                                │
      │                                │                                │
      │                                │  Query worker credits_earned   │
      │                                │───────────────────────────────►│
      │                                │                                │
      │  {total_earned,                │                                │
      │   available_balance,           │                                │
      │   pending_withdrawal}          │                                │
      │◄───────────────────────────────│                                │
      │                                │                                │
      │  ════════════════════════════════════════════════════════════  │
      │                       REQUEST WITHDRAWAL                       │
      │  ════════════════════════════════════════════════════════════  │
      │                                │                                │
      │  POST /v1/billing/worker/withdraw                              │
      │  {amount, wallet_address}      │                                │
      │───────────────────────────────►│                                │
      │                                │                                │
      │                                │  Validate min withdrawal       │
      │                                │  Create pending withdrawal     │
      │                                │───────────────────────────────►│
      │                                │                                │
      │  {withdrawal_id, status,       │                                │
      │   amount, estimated_time}      │                                │
      │◄───────────────────────────────│                                │
      │                                │                                │
```

---

## Credit Flow During Job Processing

```
┌────────────────────────────────────────────────────────────────────────────────┐
│                           CREDIT LIFECYCLE                                      │
├────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│   1. JOB CREATION                                                               │
│   ┌─────────────────────────────────────────────────────────────────────────┐  │
│   │  Developer Balance: 1000 credits                                         │  │
│   │  Job Cost Estimate: 8 credits                                            │  │
│   │                                                                          │  │
│   │  → credits_balance: 1000                                                 │  │
│   │  → credits_reserved: 8  (locked for this job)                            │  │
│   │  → credits_available: 992                                                │  │
│   └─────────────────────────────────────────────────────────────────────────┘  │
│                                                                                 │
│   2. JOB COMPLETED SUCCESSFULLY                                                 │
│   ┌─────────────────────────────────────────────────────────────────────────┐  │
│   │  Actual Cost: 8 credits                                                  │  │
│   │  Platform Fee: 12.5% = 1 credit                                          │  │
│   │  Worker Payout: 87.5% = 7 credits                                        │  │
│   │                                                                          │  │
│   │  Developer:                                                              │  │
│   │  → credits_balance: 992                                                  │  │
│   │  → credits_reserved: 0                                                   │  │
│   │  → total_spent: +8                                                       │  │
│   │                                                                          │  │
│   │  Worker:                                                                 │  │
│   │  → credits_earned: +7                                                    │  │
│   │                                                                          │  │
│   │  Platform:                                                               │  │
│   │  → fee_collected: +1                                                     │  │
│   └─────────────────────────────────────────────────────────────────────────┘  │
│                                                                                 │
│   3. JOB FAILED/CANCELLED                                                       │
│   ┌─────────────────────────────────────────────────────────────────────────┐  │
│   │  Reserved credits returned to developer                                  │  │
│   │                                                                          │  │
│   │  Developer:                                                              │  │
│   │  → credits_balance: 1000 (unchanged)                                     │  │
│   │  → credits_reserved: 0                                                   │  │
│   │                                                                          │  │
│   │  Worker reputation may be affected if failure was their fault            │  │
│   └─────────────────────────────────────────────────────────────────────────┘  │
│                                                                                 │
└────────────────────────────────────────────────────────────────────────────────┘
```

---

## Job Status State Machine

```
                                    ┌─────────────────┐
                                    │                 │
                                    │    PENDING      │
                                    │                 │
                                    └────────┬────────┘
                                             │
                          ┌──────────────────┼──────────────────┐
                          │                  │                  │
                          ▼                  ▼                  ▼
                   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐
                   │             │    │             │    │             │
                   │  CANCELLED  │    │  ASSIGNED   │    │   EXPIRED   │
                   │             │    │             │    │ (no worker) │
                   │  (by dev)   │    │             │    │             │
                   └─────────────┘    └──────┬──────┘    └─────────────┘
                                             │
                          ┌──────────────────┼──────────────────┐
                          │                  │                  │
                          ▼                  ▼                  ▼
                   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐
                   │             │    │             │    │             │
                   │  REJECTED   │    │  ACCEPTED   │    │   TIMEOUT   │
                   │ (by worker) │    │             │    │ (no ACK)    │
                   │             │    │             │    │             │
                   └──────┬──────┘    └──────┬──────┘    └──────┬──────┘
                          │                  │                  │
                          │                  ▼                  │
                          │           ┌─────────────┐           │
                          │           │             │           │
                          │           │ PROCESSING  │           │
                          │           │             │           │
                          │           └──────┬──────┘           │
                          │                  │                  │
                          │    ┌─────────────┼─────────────┐    │
                          │    │             │             │    │
                          │    ▼             ▼             ▼    │
                          │ ┌───────┐  ┌───────────┐  ┌───────┐ │
                          │ │       │  │           │  │       │ │
                          │ │FAILED │  │ COMPLETED │  │TIMEOUT│ │
                          │ │       │  │           │  │       │ │
                          │ └───┬───┘  └───────────┘  └───┬───┘ │
                          │     │                        │     │
                          └─────┴────────────┬───────────┴─────┘
                                             │
                                             ▼
                                    ┌─────────────────┐
                                    │                 │
                                    │ RETRY PENDING   │
                                    │ (if retries < 3)│
                                    │                 │
                                    └─────────────────┘
```

---

## Service Communication Summary

| From | To | Protocol | Subject/Endpoint | Purpose |
|------|-----|----------|------------------|---------|
| Developer | API | HTTP | `/v1/developers/*` | Registration, profile, API key |
| Developer | API | HTTP | `/v1/jobs/*` | Create, list, cancel jobs |
| Developer | API | HTTP | `/v1/billing/*` | Credits, balance |
| Tauri App | API | HTTP | `/v1/workers/*` | Registration, profile |
| Tauri App | Dispatcher | WebSocket | `/v1/ws` | Real-time connection |
| API | NATS | JetStream | `jobs.pending.{model}` | Publish new jobs |
| Matcher | NATS | JetStream | `jobs.pending.*` | Consume & match jobs |
| Matcher | NATS | Pub/Sub | `jobs.assigned.{d}.{w}` | Publish assignments |
| Dispatcher | NATS | Pub/Sub | `jobs.assigned.{d}.*` | Receive assignments |
| Dispatcher | NATS | Pub/Sub | `jobs.ack.{job_id}` | ACK handling |
| Dispatcher | NATS | Pub/Sub | `jobs.progress.{job_id}` | Progress updates |
| All Services | Redis | TCP | Sessions, Cache | Session management |
| All Services | Postgres | TCP | Tables | Persistent storage |

---

## Ports Reference

| Service | Port | Protocol | Purpose |
|---------|------|----------|---------|
| API | 8000 | HTTP | REST API endpoints |
| Dispatcher | 8001 | HTTP/WS | WebSocket connections |
| Matcher | 8002 (internal) | HTTP | Health checks only |
| PostgreSQL | 5432 | TCP | Database |
| Redis | 6379 | TCP | Cache & sessions |
| NATS | 4222 | TCP | Client connections |
| NATS | 8222 | HTTP | Monitoring UI |

---

## WebRTC Direct Communication (Phase 2)

### Overview

WebRTC enables direct peer-to-peer communication between Workers and Developers for:
- Real-time progress streaming during image generation
- Direct result delivery (bypassing coordinator bandwidth)
- Live preview frames during generation

```
┌───────────────────────────────────────────────────────────────────────────────┐
│                           WebRTC ARCHITECTURE                                  │
├───────────────────────────────────────────────────────────────────────────────┤
│                                                                                │
│   ┌──────────────┐         Signaling          ┌──────────────┐                │
│   │   DEVELOPER  │◄═══════════════════════════►│    WORKER    │                │
│   │              │    (via Dispatcher WS)      │  (Tauri App) │                │
│   └──────┬───────┘                             └──────┬───────┘                │
│          │                                            │                        │
│          │          ┌──────────────────┐              │                        │
│          │          │   COORDINATOR    │              │                        │
│          │          │                  │              │                        │
│          └─────────►│  • Signaling WS  │◄─────────────┘                        │
│           REST API  │  • ICE Config    │  Existing WS                          │
│           + Signal  │  • Billing       │                                       │
│                     └──────────────────┘                                       │
│                                                                                │
│          ╔════════════════════════════════════════════╗                       │
│          ║     WebRTC Data Channel (Direct P2P)       ║                       │
│   ┌──────╨───────┐                             ┌──────╨───────┐                │
│   │   DEVELOPER  │◄═══════════════════════════►│    WORKER    │                │
│   │              │  • Progress (0-100%)        │              │                │
│   │              │  • Preview frames           │              │                │
│   │              │  • Final result image       │              │                │
│   └──────────────┘  • Cancellation             └──────────────┘                │
│                                                                                │
└───────────────────────────────────────────────────────────────────────────────┘
```

### WebRTC Signaling Flow

```
Developer                Coordinator               Worker
    │                        │                        │
    │── POST /jobs ─────────►│                        │
    │◄── job_id, signal_url ─│                        │
    │                        │                        │
    │══ WS /signaling ══════►│                        │
    │                        │── job_assignment ─────►│
    │                        │                        │
    │                        │◄── webrtc_ready ───────│
    │◄── worker_ready ───────│                        │
    │                        │                        │
    │── offer (SDP) ────────►│── offer ──────────────►│
    │                        │                        │
    │◄── answer ─────────────│◄── answer ─────────────│
    │                        │                        │
    │◄══ ICE candidates ════►│◄══ ICE candidates ════►│
    │                        │                        │
    ╔════════════════════════════════════════════════╗
    ║         WebRTC Data Channel Established         ║
    ╚════════════════════════════════════════════════╝
    │                        │                        │
    │◄═══════════════ progress 25% ═════════════════│
    │◄═══════════════ progress 50% ═════════════════│
    │◄═══════════════ preview frame ════════════════│
    │◄═══════════════ progress 100% ════════════════│
    │◄═══════════════ result (image) ═══════════════│
    │═══════════════ ack (hash) ═══════════════════►│
    │                        │                        │
    │── POST /complete ─────►│◄── complete ──────────│
    │                        │                        │
    │◄── payment confirmed ──│── payment confirmed ──►│
```

### Signaling Session States

```
                    Job Created
                         │
                         ▼
              ┌──────────────────┐
              │                  │
              │  Session Created │
              │  in Redis        │
              │                  │
              └────────┬─────────┘
                       │
         ┌─────────────┼─────────────┐
         │             │             │
         ▼             ▼             ▼
    ┌─────────┐  ┌─────────┐  ┌─────────┐
    │Developer│  │ Worker  │  │ Either  │
    │Connects │  │ Ready   │  │ First   │
    └────┬────┘  └────┬────┘  └────┬────┘
         │             │             │
         └─────────────┼─────────────┘
                       │
                       ▼
              ┌──────────────────┐
              │                  │
              │  Both Connected  │
              │  SDP Exchange    │
              │                  │
              └────────┬─────────┘
                       │
                       ▼
              ┌──────────────────┐
              │                  │
              │  ICE Candidates  │
              │  Exchanged       │
              │                  │
              └────────┬─────────┘
                       │
                       ▼
              ┌──────────────────┐
              │                  │
              │  Data Channel    │
              │  Connected       │
              │                  │
              └──────────────────┘
```

### Data Channel Message Types

| Message Type | Direction | Content |
|--------------|-----------|---------|
| `progress` | Worker → Developer | Step progress (0-100%) |
| `preview` | Worker → Developer | Preview JPEG frame |
| `result` | Worker → Developer | Final PNG image + hash |
| `cancel` | Developer → Worker | Cancel generation |
| `ack` | Developer → Worker | Confirm result receipt |

### Hash-Based Billing Verification

```
                    Job Completed
                         │
                         ▼
         ┌───────────────────────────────┐
         │                               │
         │  Worker computes SHA-256      │
         │  of result image              │
         │                               │
         └──────────────┬────────────────┘
                        │
                        ▼
         ┌───────────────────────────────┐
         │                               │
         │  Worker sends result + hash   │
         │  via WebRTC data channel      │
         │                               │
         └──────────────┬────────────────┘
                        │
                        ▼
         ┌───────────────────────────────┐
         │                               │
         │  Developer verifies hash      │
         │  matches received image       │
         │                               │
         └──────────────┬────────────────┘
                        │
                        ▼
         ┌───────────────────────────────┐
         │                               │
         │  Both parties report hash     │
         │  to coordinator               │
         │                               │
         └──────────────┬────────────────┘
                        │
            ┌───────────┼───────────┐
            │           │           │
            ▼           ▼           ▼
      ┌─────────┐ ┌─────────┐ ┌─────────┐
      │ Hashes  │ │ Hashes  │ │ Missing │
      │ Match   │ │ Differ  │ │ Report  │
      └────┬────┘ └────┬────┘ └────┬────┘
           │           │           │
           ▼           ▼           ▼
      ┌─────────┐ ┌─────────┐ ┌─────────┐
      │ Payment │ │ Dispute │ │ Timeout │
      │Processed│ │ Review  │ │ Handling│
      └─────────┘ └─────────┘ └─────────┘
```

### Fallback Strategy

When WebRTC connection fails (~30% with public STUN only):

1. Worker detects connection timeout
2. Worker uploads result to coordinator storage
3. Worker reports completion with `delivery_method: "coordinator"`
4. Developer retrieves result via REST API
5. Billing proceeds normally via coordinator

### ICE Server Configuration

Using public STUN servers (no TURN):

```python
ICE_SERVERS = [
    {"urls": "stun:stun.l.google.com:19302"},
    {"urls": "stun:stun1.l.google.com:19302"},
    {"urls": "stun:stun.cloudflare.com:3478"},
]
```

**Note**: TURN servers may be added in the future to improve connection success rate in symmetric NAT scenarios.

### WebRTC Implementation Status

#### Coordinator (Python) - Phase 1 ✅

| Component | File | Status |
|-----------|------|--------|
| Signaling Session Model | `services/dispatcher/signaling.py` | ✅ Complete |
| ICE Server Config | `shared/ice_servers.py` | ✅ Complete |
| Signaling Token Generation | `services/api/security.py` | ✅ Complete |
| Signaling WebSocket Endpoint | `services/dispatcher/main.py` | ✅ Complete |
| WebRTC Message Handlers | `services/dispatcher/message_handler.py` | ✅ Complete |
| Job Creation Signaling Info | `services/api/routes/jobs.py` | ✅ Complete |
| Connection Manager Updates | `services/dispatcher/connection_manager.py` | ✅ Complete |

#### Worker (Rust/Tauri) - Phase 2 ✅

| Component | File | Status |
|-----------|------|--------|
| WebRTC Dependency | `Cargo.toml` | ✅ Complete (`webrtc = "0.11"`) |
| Data Channel Messages | `src/network/datachannel.rs` | ✅ Complete |
| WebRTC Connection Manager | `src/network/webrtc.rs` | ✅ Complete |
| WebRTC Multi-Job Manager | `src/network/webrtc_manager.rs` | ✅ Complete |
| Signaling Message Types | `src/network/messages.rs` | ✅ Complete |
| Incoming Message Handlers | `src/commands/network.rs` | ✅ Complete |
| Job Executor Integration | `src/jobs/executor.rs` | ✅ Complete |
| AppState WebRTC Manager | `src/state.rs` | ✅ Complete |

### Worker WebRTC Module Structure

```
src/network/
├── datachannel.rs      # Data channel message types
│   ├── DataChannelOutgoing   # Progress, Preview, Result, Ready
│   └── DataChannelIncoming   # Cancel, Ack, RequestPreview
│
├── webrtc.rs           # Per-job WebRTC connection
│   ├── WebRTCConnection      # Peer connection wrapper
│   ├── WebRTCState           # Connection state enum
│   ├── SignalingOutgoing     # Ready, Answer, IceCandidate
│   └── IceServerConfig       # STUN/TURN server config
│
├── webrtc_manager.rs   # Multi-job connection manager
│   ├── WebRTCManager         # Manages connections by job_id
│   └── maybe_create_webrtc   # Helper for conditional creation
│
└── messages.rs         # Extended with WebRTC signaling
    ├── OutgoingMessage::WebRtcReady
    ├── OutgoingMessage::WebRtcAnswer
    ├── OutgoingMessage::WebRtcIceCandidate
    ├── IncomingMessage::IceServers
    ├── IncomingMessage::WebRtcOffer
    └── IncomingMessage::WebRtcIceCandidate
```

### Job Executor WebRTC Integration

The job executor now supports optional WebRTC for direct result delivery:

```rust
// In executor.rs
pub async fn execute_with_provenance(
    &self,
    job: CoordinatorJobAssignment,
    network: &NetworkClient,
    job_was_signed: bool,
) -> Result<JobResult, JobError> {
    // 1. Create WebRTC connection if enabled
    let webrtc = if job.webrtc_enabled {
        self.setup_webrtc_connection(&job).await
    } else {
        None
    };

    // 2. Execute inference with progress callbacks
    let result = self.run_inference(&job, |progress| {
        // Send progress via WebRTC if connected
        if let Some(ref rtc) = webrtc {
            rtc.send_progress(...);
        }
    }).await?;

    // 3. Deliver result
    if let Some(rtc) = webrtc {
        // Direct P2P delivery
        rtc.send_result(encrypted_image, hash).await?;
    } else {
        // Fallback: upload to coordinator
        network.upload_result(&job.job_id, encrypted_image).await?;
    }

    // 4. Report completion for billing
    network.report_completion(&job.job_id, report).await?;
}
```
