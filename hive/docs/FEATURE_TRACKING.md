# Hive Platform - Feature Tracking Document

> **Last Updated**: 2024-12-13
> **Repositories**: `hive` (Frontend/Tauri), `hive-coordinator` (Backend API)
> **Implementation Status**: Sprint 5 Complete

---

## Executive Summary

**Hive (Comqute)** is a peer-to-peer GPU compute network for AI image generation. GPU owners (Workers) earn money by processing inference jobs, while Developers access the network via API to submit image generation requests.

---

## Feature Matrix

### Legend
- **User**: `W` = Worker, `D` = Developer, `B` = Both
- **Integrated**: `Mock` = Mock data only, `Int` = Backend integrated, `Partial` = Partially integrated
- **Tests**: `Yes` = Has tests, `No` = No tests, `Partial` = Some coverage

---

## 1. Authentication & Registration

| Feature | User | Frontend | Backend | Integrated | Tests |
|---------|------|----------|---------|------------|-------|
| Developer Registration | D | N/A (API only) | `POST /v1/developers/register` | Int | Yes |
| Developer API Key Auth | D | N/A | `X-API-Key` header | Int | Yes |
| Developer API Key Rotation | D | N/A | `POST /v1/developers/me/api-key/rotate` | Int | Yes |
| Worker Registration | W | Onboarding Wizard | `POST /v1/workers/register` | Partial | Yes |
| Worker Token Auth | W | Auto (Tauri) | `Authorization: Bearer` | Partial | Yes |
| WebSocket Auth | W | Auto (Tauri) | `/v1/ws?token=xxx` | Partial | No |

---

## 2. Worker Onboarding (Frontend: `hive`)

| Feature | User | Component/Store | Backend Endpoint | Integrated | Tests |
|---------|------|-----------------|------------------|------------|-------|
| Welcome Step | W | `StepWelcome.tsx` | - | Mock | No |
| GPU Detection | W | `StepGpuDetection.tsx`, `useGpuStore` | Tauri IPC (NVML) | Mock | No |
| Engine Setup | W | `StepEngineSetup.tsx` | Tauri IPC (sd.cpp) | Mock | No |
| Model Selection | W | `StepModelSelection.tsx` | Tauri IPC | Mock | No |
| Completion | W | `StepComplete.tsx` | - | Mock | No |
| Onboarding State | W | `useOnboardingStore` | - | Mock (localStorage) | No |

---

## 3. Worker Dashboard (Frontend: `hive`)

| Feature | User | Component/Store | Backend Endpoint | Integrated | Tests |
|---------|------|-----------------|------------------|------------|-------|
| Worker Status Control | W | `StatusHeader.tsx`, `useWorkerStore` | WS: status_update | Mock | Partial |
| Start/Stop/Pause | W | `StatusHeader.tsx` | WS: status_update | Mock | No |
| Gaming Mode | W | `useWorkerDomainStore` | - | Mock | Partial |
| Earnings Display | W | `EarningsPanel.tsx`, `useEarningsStore` | `GET /v1/workers/me/earnings` | Mock | No |
| Daily/Weekly/Monthly | W | `useEarningsDomainStore` | - | Mock | No |
| GPU Stats Widget | W | `GpuStatsWidget.tsx`, `useGpuStore` | Tauri IPC (NVML) | Mock | No |
| Temperature/VRAM/Util | W | `CircularGauge.tsx` | Tauri IPC | Mock | No |
| Job Queue Panel | W | `JobQueuePanel.tsx`, `useJobQueueStore` | Redis (via WS) | Mock | No |
| Activity Feed | W | `ActivityFeed.tsx`, `useActivityStore` | - | Mock | No |
| Network Health | W | `NetworkHealthPanel.tsx`, `useNetworkHealthStore` | - | Mock | No |
| Pricing Panel | W | `PricingPanel.tsx`, `usePricingStore` | `GET /v1/billing/pricing` | Partial | No |
| Constraint Settings | W | `ConstraintSettingsPanel.tsx`, `useConstraintStore` | - | Mock | No |
| Smart Scheduler | W | `SmartScheduler.tsx` | - | Mock | No |
| Benchmark Panel | W | `BenchmarkPanel.tsx`, `useBenchmarkStore` | - | Mock | No |
| Optimization Advisor | W | `OptimizationAdvisor.tsx` | - | Mock | No |
| Market Heat Map | W | `MarketHeatMap.tsx` | - | Mock | No |
| Troubleshooting Wizard | W | `TroubleshootingWizard.tsx` | - | Mock | No |
| Opportunity Alerts | W | `OpportunityAlertsPanel.tsx`, `useOpportunityStore` | - | Mock | No |
| Buffer Overflow Alert | W | `BufferOverflowAlert.tsx`, `useBufferOverflowStore` | - | Mock | No |
| Command Log Viewer | W | `CommandLogViewer.tsx` | - | Mock | No |

---

## 4. Developer Dashboard (Frontend: `hive`)

| Feature | User | Component/Store | Backend Endpoint | Integrated | Tests |
|---------|------|-----------------|------------------|------------|-------|
| Worker Marketplace | D | `DeveloperPage.tsx`, `useMarketplaceStore` | `GET /v1/marketplace/workers` | Int | No |
| Worker Filtering | D | `useMarketplaceStore` | Query params | Int | No |
| Worker Sorting | D | `useMarketplaceStore` | `sort_by` param | Int | No |
| Budget Estimator | D | `BudgetEstimator` component | `GET /v1/jobs/{id}/estimate` | Partial | No |
| API Documentation | D | Inline curl examples | - | Mock | No |
| Network Stats | D | `useMarketplaceStore` | `GET /v1/marketplace/stats` | Int | No |

---

## 5. Job Management

### 5.1 Frontend (Worker-side)

| Feature | User | Component/Store | Backend Endpoint | Integrated | Tests |
|---------|------|-----------------|------------------|------------|-------|
| Receive Job Assignment | W | `useWorkerStore` | WS: `job_assigned` | Mock | No |
| Accept Job | W | Auto | `POST /v1/workers/jobs/{id}/accept` | Mock | No |
| Report Completion | W | Auto | `POST /v1/workers/jobs/{id}/complete` | Mock | No |
| Report Failure | W | Auto | `POST /v1/workers/jobs/{id}/fail` | Mock | No |
| Job Progress | W | `useJobStore` | WS: `job_progress` | Mock | No |

### 5.2 Backend (Developer API)

| Feature | User | Frontend | Backend Endpoint | Integrated | Tests |
|---------|------|----------|------------------|------------|-------|
| Create Job | D | N/A (API) | `POST /v1/jobs` | Int | Yes |
| Get Job Status | D | N/A (API) | `GET /v1/jobs/{id}` | Int | Yes |
| List Jobs | D | N/A (API) | `GET /v1/jobs` | Int | Yes |
| Cancel Job | D | N/A (API) | `POST /v1/jobs/{id}/cancel` | Int | Yes |
| Report Completion | D | N/A (API) | `POST /v1/jobs/{id}/complete` | Int | No |
| Estimate Cost | D | N/A (API) | `GET /v1/jobs/{id}/estimate` | Int | No |

---

## 6. Marketplace

### 6.1 Model Marketplace (Workers)

| Feature | User | Component/Store | Backend Endpoint | Integrated | Tests |
|---------|------|-----------------|------------------|------------|-------|
| Browse Models | W | `MarketplacePage.tsx`, `useMarketplaceModelsStore` | Tauri IPC / static | Mock | No |
| Model Details | W | Model cards | - | Mock | No |
| Download Model | W | `useModelDownload` hook | Tauri IPC | Mock | No |
| Model Compatibility | W | `gpu-compatibility.ts` | - | Mock | No |

### 6.2 Worker Marketplace (Developers)

| Feature | User | Component/Store | Backend Endpoint | Integrated | Tests |
|---------|------|-----------------|------------------|------------|-------|
| Browse Workers | D | `useMarketplaceStore` | `GET /v1/marketplace/workers` | Int | No |
| Filter by Model | D | Query param | `?model=` | Int | No |
| Filter by Reputation | D | Query param | `?min_reputation=` | Int | No |
| Filter by Price | D | Query param | `?max_price=` | Int | No |
| Filter by Latency | D | Query param | `?max_latency_ms=` | Int | No |
| Filter by VRAM | D | Query param | `?min_vram_mb=` | Int | No |
| Filter by GPU Vendor | D | Query param | `?gpu_vendor=` | Int | No |
| Filter by Region | D | Query param | `?region=` | Int | No |
| Sort Options | D | Query param | `?sort_by=` | Int | No |
| Pagination | D | Query params | `?page=&page_size=` | Int | No |
| Marketplace Stats | D | `useMarketplaceStore` | `GET /v1/marketplace/stats` | Int | No |

---

## 7. Pools System

### 7.1 Frontend (Worker-side)

| Feature | User | Component/Store | Backend Endpoint | Integrated | Tests |
|---------|------|-----------------|------------------|------------|-------|
| Browse Pools | W | `PoolsPage.tsx`, `PoolList.tsx` | `GET /v1/pools/` | Int | No |
| Pool Details | W | `PoolDetail.tsx` | `GET /v1/pools/{id}` | Int | No |
| Create Pool | W | `CreatePoolModal.tsx` | `POST /v1/pools/` | Int | No |
| Join Pool | W | `usePoolStore` | `POST /v1/pools/{id}/join` | Int | No |
| Leave Pool | W | `usePoolStore` | `POST /v1/pools/{id}/leave` | Int | No |
| Accept/Decline Requests | W | `MyPools.tsx` | `POST /v1/pools/{id}/requests/{req_id}/approve` | Int | No |
| Pool Statistics | W | `PoolCard.tsx` | `GET /v1/pools/{id}` | Int | No |
| Pool Activity | W | `usePoolStore` | `GET /v1/pools/{id}/members` | Int | No |

### 7.2 Backend API

| Feature | Endpoint | Model/Service | Status | Tests |
|---------|----------|---------------|--------|-------|
| List Public Pools | `GET /v1/pools/` | `Pool` | Int | No |
| Get Pool Details | `GET /v1/pools/{id}` | `Pool` | Int | No |
| Create Pool | `POST /v1/pools/` | `PoolService.create_pool` | Int | No |
| Update Pool | `PATCH /v1/pools/{id}` | `PoolService.update_pool` | Int | No |
| Get My Pools | `GET /v1/pools/me/pools` | `PoolService.get_worker_pools` | Int | No |
| List Pool Members | `GET /v1/pools/{id}/members` | `PoolMember` | Int | No |
| Request to Join | `POST /v1/pools/{id}/join` | `PoolJoinRequest` | Int | No |
| Leave Pool | `POST /v1/pools/{id}/leave` | `PoolService.remove_member` | Int | No |
| Approve Join | `POST /v1/pools/{id}/requests/{req_id}/approve` | `PoolService.approve_join_request` | Int | No |
| Reject Join | `POST /v1/pools/{id}/requests/{req_id}/reject` | `PoolService.reject_join_request` | Int | No |

**Database Models (Sprint 4):**
- `Pool` - Pool definition with config JSON, visibility, status
- `PoolMember` - Membership with role (owner/admin/member), contribution stats
- `PoolJoinRequest` - Join request handling with status workflow
- `PoolInvitation` - Invitation system with expiration

**Migration:** `alembic/versions/004_pools.py`

---

## 8. Reputation System

### 8.1 Frontend (Worker-side)

| Feature | User | Component/Store | Backend Endpoint | Integrated | Tests |
|---------|------|-----------------|------------------|------------|-------|
| Reputation Display | W | `ReputationPanel.tsx`, `useReputationStore` | `GET /v1/workers/me` | Int | No |
| Tier Progress | W | `TierProgressCard.tsx` | `GET /v1/workers/me` | Int | No |
| Achievements | W | `AchievementShowcase.tsx`, `AchievementBadge.tsx` | `GET /v1/achievements/me` | Int | No |
| Public Profile | W | `PublicProfileCard.tsx` | `GET /v1/workers/me` | Int | No |
| Feedback Cards | W | `FeedbackCard.tsx` | - | Mock | No |

### 8.2 Backend API

| Feature | Endpoint | Model/Service | Status | Tests |
|---------|----------|---------------|--------|-------|
| Get Reputation Tier | `GET /v1/workers/me` | `ReputationService.calculate_tier` | Int | No |
| Update Score on Success | Internal | `ReputationService.update_score_on_success` | Int | No |
| Update Score on Failure | Internal | `ReputationService.update_score_on_failure` | Int | No |
| Get Tier Multiplier | Internal | `ReputationService.get_tier_multiplier` | Int | No |
| List Achievement Defs | `GET /v1/achievements/definitions` | `AchievementDefinition` | Int | No |
| Get Worker Achievements | `GET /v1/achievements/me` | `WorkerAchievement` | Int | No |
| Refresh Achievements | `POST /v1/achievements/me/refresh` | `AchievementService.check_and_update_all_achievements` | Int | No |

**Reputation Tier System (Sprint 4):**
- Scale: 0-1000 (integer)
- Tiers: Newcomer (0-199), Trusted (200-399), Verified (400-599), Expert (600-799), Elite (800-1000)
- Multipliers: 1.0x - 1.2x based on tier
- Job count requirements for tier upgrades

**Database Models (Sprint 4):**
- `Worker.reputation_score` - Changed from float (0.0-1.0) to integer (0-1000)
- `AchievementDefinition` - Static achievement definitions with categories/tiers
- `WorkerAchievement` - Worker progress tracking with timestamps

**Services:**
- `ReputationService` (`app/services/reputation_service.py`)
- `AchievementService` (`app/services/achievement_service.py`)

**Migrations:**
- `alembic/versions/002_reputation_tiers.py` - Convert reputation_score float→int
- `alembic/versions/003_achievements.py` - Achievement tables with seed data

---

## 9. Billing & Credits

### 9.1 Developer Billing

| Feature | User | Frontend | Backend Endpoint | Integrated | Tests |
|---------|------|----------|------------------|------------|-------|
| Add Credits | D | N/A (API) | `POST /v1/billing/credits/add` | Int | No |
| Get Balance | D | N/A (API) | `GET /v1/billing/credits/balance` | Int | No |
| Get Pricing | B | N/A (API) | `GET /v1/billing/pricing` | Int | No |
| Credit Reservation | D | Auto | Internal | Int | Yes |
| Credit Deduction | D | Auto | Internal | Int | No |

### 9.2 Worker Earnings

| Feature | User | Frontend | Backend Endpoint | Integrated | Tests |
|---------|------|----------|------------------|------------|-------|
| Get Earnings | W | `EarningsPanel.tsx` | `GET /v1/billing/worker/earnings` | Partial | No |
| Request Withdrawal | W | N/A (API) | `POST /v1/billing/worker/withdraw` | Int | No |
| Platform Fee | W | Auto | Internal (12.5%) | Int | No |

---

## 10. WebSocket Events (Backend: `hive-coordinator`)

| Event | Direction | Handler | Description | Tests |
|-------|-----------|---------|-------------|-------|
| `connected` | S→W | Gateway | Welcome message | Yes |
| `job_assigned` | S→W | JobMatcher | New job assigned | Yes |
| `heartbeat` | W→S | `handle_heartbeat` | Keep-alive ping | Yes |
| `heartbeat_ack` | S→W | Response | Heartbeat acknowledgment | Yes |
| `status_update` | W→S | `handle_status_update` | Worker status change | Yes |
| `status_ack` | S→W | Response | Status update acknowledgment | Yes |
| `job_progress` | W→S | `handle_job_progress` | Job progress report | Yes |
| `job_started` | W→S | `handle_job_started` | Job processing started | Yes |
| `job_started_ack` | S→W | Response | Job started acknowledgment | Yes |

**Test Files (Sprint 5):**
- `tests/test_websocket.py` - ConnectionManager and MessageHandler tests
- `tests/test_job_matcher.py` - Job matching and worker selection tests

---

## 11. Settings (Frontend: `hive`)

| Feature | User | Component/Store | Backend Endpoint | Integrated | Tests |
|---------|------|-----------------|------------------|------------|-------|
| Display Settings | B | `DisplaySection.tsx`, `useDisplayStore` | - | Mock (localStorage) | No |
| UI Density | B | `useDensityStore` | - | Mock (localStorage) | No |
| Theme Toggle | B | `BottomBar.tsx` | - | Mock (localStorage) | No |
| Models Management | W | `ModelsSection.tsx`, `useModelsStore` | Tauri IPC | Mock | No |
| Beginner Mode | W | `BeginnerModeToggle.tsx` | - | Mock (localStorage) | No |

---

## 12. Infrastructure Features

| Feature | Location | Status | Tests |
|---------|----------|--------|-------|
| PostgreSQL Database | Coordinator | Int | Partial |
| Redis Queue/Cache | Coordinator | Int | No |
| Job Matching Loop | `job_matcher.py` | Int | No |
| Rate Limiting | `rate_limiter.py` | Int | No |
| Alembic Migrations | `alembic/` | Int | No |
| CORS Configuration | `main.py` | Int | No |
| Health Check | `/health` | Int | No |

---

## Test Coverage Summary

### Backend (`hive-coordinator`)

| Test File | Coverage Area | Tests |
|-----------|---------------|-------|
| `test_developers.py` | Developer registration, auth, balance | 8 tests |
| `test_workers.py` | Worker registration, auth, jobs | 10 tests |
| `test_jobs.py` | Job CRUD, cancellation | 6 tests |
| `test_websocket.py` | WebSocket gateway, handlers (Sprint 5) | 15+ tests |
| `test_job_matcher.py` | Job matching, worker selection (Sprint 5) | 10+ tests |
| **Total** | | **~50+ tests** |

### Frontend (`hive`)

| Test File | Coverage Area | Tests |
|-----------|---------------|-------|
| `Button.test.tsx` | UI component | Basic |
| `useToast.test.ts` | Toast hook | Basic |
| `worker-store.test.ts` | Worker store logic | Comprehensive |
| `job-store.test.ts` | Job store logic (Sprint 5) | Comprehensive |
| `connection-store.test.ts` | Connection store logic (Sprint 5) | Comprehensive |
| **Total** | | **~5 test files** |

---

## Integration Status Summary

| Area | Mock | Partial | Integrated |
|------|------|---------|------------|
| Worker Onboarding | 5 | 0 | 0 |
| Worker Dashboard | 15 | 2 | 5 |
| Developer Dashboard | 1 | 1 | 4 |
| Job Management | 2 | 0 | 10 |
| Marketplace | 2 | 0 | 12 |
| Pools | 0 | 0 | 10 |
| Reputation | 1 | 0 | 6 |
| Billing | 0 | 2 | 4 |
| Settings | 5 | 0 | 0 |

---

## Notes

1. **Frontend Mock Strategy**: The frontend (`hive`) uses `src/lib/tauri.ts` to provide mock responses when running in development mode (`npm run dev`) without Tauri. All Tauri IPC commands have mock implementations.

2. **Backend API Ready**: The coordinator backend has well-structured REST endpoints that are functional and tested. The WebSocket gateway is implemented and now has comprehensive tests (Sprint 5).

3. **Critical Missing Integration**: Worker ↔ Coordinator communication for job execution flow is mock-only on the frontend side.

4. **Pools Feature**: ~~Entirely frontend-only with no backend support~~ **Now fully implemented** with backend API, database models, and service layer (Sprint 4).

5. **Reputation System**: ~~Basic reputation scoring exists in backend Worker model, but achievements/tiers are frontend-only~~ **Now fully implemented** with 0-1000 tier system, achievements backend, and tier multipliers (Sprint 4).

6. **UX Improvements (Sprint 5)**:
   - Loading skeleton states for dashboard panels (`EarningsPanel`, etc.)
   - Error boundaries for graceful error handling (`PanelErrorBoundary`, `RouteErrorBoundary`)
   - Comprehensive Skeleton component library

---

## Implementation History

### Sprint 1-3 (Completed)
- Security fixes (input validation, CSRF protection)
- Job execution flow improvements
- Store consolidation and cleanup

### Sprint 4 (Completed)
- Reputation tier system with 0-1000 scale
- Achievement tracking system with definitions and progress
- Pools/teams system with full CRUD operations
- Database migrations for all new models

### Sprint 5 (Completed - Current)
- WebSocket gateway tests (`test_websocket.py`)
- Job matcher tests (`test_job_matcher.py`)
- Frontend store tests (`job-store.test.ts`, `connection-store.test.ts`)
- Skeleton loading states for dashboard panels
- Error boundary components for graceful error handling
- Documentation updates

---

## Files Added/Modified (Sprint 4-5)

### Backend (`hive-coordinator`)

**New Files:**
- `app/models/achievement.py` - Achievement database models
- `app/models/pool.py` - Pool database models
- `app/services/reputation_service.py` - Tier calculation logic
- `app/services/achievement_service.py` - Achievement tracking
- `app/services/pool_service.py` - Pool management
- `app/schemas/achievement.py` - Achievement API schemas
- `app/schemas/pool.py` - Pool API schemas
- `app/api/achievements.py` - Achievement endpoints
- `app/api/pools.py` - Pool endpoints
- `alembic/versions/002_reputation_tiers.py` - Reputation migration
- `alembic/versions/003_achievements.py` - Achievements migration
- `alembic/versions/004_pools.py` - Pools migration
- `tests/test_websocket.py` - WebSocket tests
- `tests/test_job_matcher.py` - Job matcher tests

**Modified Files:**
- `app/constants.py` - Updated reputation system constants
- `app/models/worker.py` - Changed reputation_score to integer
- `app/models/__init__.py` - Updated exports
- `app/services/job_service.py` - Added tier-based earnings multiplier
- `app/schemas/worker.py` - Added tier fields
- `app/schemas/marketplace.py` - Added tier filtering
- `app/api/workers.py` - Updated to return tier info
- `app/api/marketplace.py` - Updated with tier filtering
- `app/main.py` - Registered new routers

### Frontend (`hive`)

**New Files:**
- `src/stores/job-store.test.ts` - Job store tests
- `src/stores/connection-store.test.ts` - Connection store tests
- `src/components/ErrorBoundary.tsx` - Error boundary components

**Modified Files:**
- `src/components/ui/Skeleton.tsx` - Added panel-specific skeletons
- `src/components/ui/index.ts` - Updated exports
- `src/components/dashboard/EarningsPanel.tsx` - Added skeleton loading state
- `src/components/dashboard/DashboardLayout.tsx` - Added error boundaries
