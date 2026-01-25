# Dashboard Real Data Integration Plan

## Overview

This document outlines the plan to replace mocked Dashboard data with real data from the coordinator API. The analysis covers **Service** (Job Queue), **Market**, and **Pools** modules.

---

## Current State Analysis

### Modules Using Mock Data

| Module | Component | Mock Data Location | Status |
|--------|-----------|-------------------|--------|
| Service | JobQueue | `dashboard/service/JobQueue.tsx` | Mock inline |
| Market | MarketModule | `dashboard/market/MarketModule.tsx` | Mock inline |
| Market | PricingModule | `dashboard/market/PricingModule.tsx` | Mock inline |
| Pools | PoolsModule | `dashboard/pools/PoolsModule.tsx` | Mock inline |

### Coordinator API Readiness

| Module | Required Endpoints | Existing | Missing | Readiness |
|--------|-------------------|----------|---------|-----------|
| **Service** | Queue stats, Job history, Earnings | 80% exist | Earnings history | **80%** |
| **Market** | Pricing, Market stats, Trends | 60% exist | Historical data, Forecasts | **60%** |
| **Pools** | Pool CRUD, Pool stats, Membership | 0% exist | All endpoints | **0%** |

---

## Coordinator API Analysis

### Available Endpoints (from `hive-coordinator/services/api/routers/`)

#### Worker Endpoints (`workers.py`)
```
GET  /v1/workers/me              - Get current worker profile
GET  /v1/workers/me/earnings     - Get worker earnings summary
GET  /v1/workers/queue/stats     - Get job queue statistics
POST /v1/workers/register        - Register new worker
PUT  /v1/workers/me/pricing      - Update worker pricing
```

#### Marketplace Endpoints (`marketplace.py`)
```
GET  /v1/marketplace/workers     - List available workers
GET  /v1/marketplace/stats       - Get marketplace statistics
GET  /v1/marketplace/models      - Get supported models
```

#### Jobs Endpoints (`jobs.py`)
```
GET  /v1/jobs                    - List jobs (with filters)
GET  /v1/jobs/{id}               - Get job details
POST /v1/jobs                    - Create new job
```

#### Billing Endpoints (`billing.py`)
```
GET  /v1/billing/balance         - Get account balance
GET  /v1/billing/transactions    - Get transaction history
POST /v1/billing/credits/add     - Add credits (dev only)
```

---

## Integration Plan by Module

---

## Module 1: Service (Job Queue)

### Current Mock Data Structure (JobQueue.tsx)

```typescript
// Lines 15-50 in JobQueue.tsx
const mockJobs = [
  {
    id: 'job-001',
    type: 'txt2img',
    model: 'SDXL Turbo',
    status: 'completed',
    progress: 100,
    estimatedTime: null,
    earnings: 0.15,
    startedAt: '2 min ago',
  },
  // ... more mock jobs
];
```

### Required Coordinator Changes

#### 1.1 New Endpoint: Worker Job History
**File**: `hive-coordinator/services/api/routers/workers.py`

```python
@router.get("/me/jobs", response_model=WorkerJobHistoryResponse)
async def get_worker_job_history(
    status: Optional[JobStatus] = None,
    limit: int = Query(default=50, le=100),
    offset: int = Query(default=0, ge=0),
    worker: WorkerModel = Depends(get_current_worker),
    db: AsyncSession = Depends(get_db)
):
    """Get job history for the current worker"""
    query = select(Job).where(Job.worker_id == worker.id)

    if status:
        query = query.where(Job.status == status)

    query = query.order_by(Job.created_at.desc()).offset(offset).limit(limit)
    result = await db.execute(query)
    jobs = result.scalars().all()

    return WorkerJobHistoryResponse(
        jobs=[JobSummary.from_orm(j) for j in jobs],
        total=len(jobs)
    )
```

#### 1.2 New Endpoint: Real-time Queue Status
**File**: `hive-coordinator/services/api/routers/workers.py`

```python
@router.get("/me/queue", response_model=WorkerQueueResponse)
async def get_worker_queue(
    worker: WorkerModel = Depends(get_current_worker),
    db: AsyncSession = Depends(get_db)
):
    """Get current queue status for worker"""
    # Active jobs (in_progress)
    active_query = select(Job).where(
        Job.worker_id == worker.id,
        Job.status == JobStatus.IN_PROGRESS
    )
    active_result = await db.execute(active_query)
    active_jobs = active_result.scalars().all()

    # Pending jobs assigned to this worker
    pending_query = select(Job).where(
        Job.worker_id == worker.id,
        Job.status == JobStatus.ASSIGNED
    )
    pending_result = await db.execute(pending_query)
    pending_jobs = pending_result.scalars().all()

    return WorkerQueueResponse(
        active=[JobSummary.from_orm(j) for j in active_jobs],
        pending=[JobSummary.from_orm(j) for j in pending_jobs],
        queue_size=len(active_jobs) + len(pending_jobs)
    )
```

### Frontend Integration

#### 1.3 Create API Hook
**File**: `hive/src/hooks/useWorkerJobs.ts`

```typescript
import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';

interface Job {
  id: string;
  type: string;
  model: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  progress: number;
  earnings: number;
  startedAt: string;
  completedAt?: string;
}

interface QueueStats {
  active: Job[];
  pending: Job[];
  queueSize: number;
}

export function useWorkerJobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [queue, setQueue] = useState<QueueStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchJobs = async () => {
    try {
      const [jobHistory, queueStats] = await Promise.all([
        invoke<Job[]>('get_worker_job_history', { limit: 50 }),
        invoke<QueueStats>('get_worker_queue'),
      ]);
      setJobs(jobHistory);
      setQueue(queueStats);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch jobs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchJobs();
    // Poll every 5 seconds for real-time updates
    const interval = setInterval(fetchJobs, 5000);
    return () => clearInterval(interval);
  }, []);

  return { jobs, queue, loading, error, refresh: fetchJobs };
}
```

#### 1.4 Create Tauri Commands
**File**: `hive/src-tauri/src/commands/jobs.rs`

```rust
use crate::state::AppState;
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Debug, Serialize, Deserialize)]
pub struct JobSummary {
    pub id: String,
    pub job_type: String,
    pub model: String,
    pub status: String,
    pub progress: u8,
    pub earnings: f64,
    pub started_at: String,
    pub completed_at: Option<String>,
}

#[tauri::command]
pub async fn get_worker_job_history(
    state: State<'_, AppState>,
    limit: Option<u32>,
) -> Result<Vec<JobSummary>, String> {
    let client = state.network_client.lock().await;

    let url = format!(
        "{}/v1/workers/me/jobs?limit={}",
        state.coordinator_url,
        limit.unwrap_or(50)
    );

    let response = client
        .get(&url)
        .header("Authorization", format!("Bearer {}", state.auth_token))
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let jobs: Vec<JobSummary> = response.json().await.map_err(|e| e.to_string())?;
    Ok(jobs)
}

#[tauri::command]
pub async fn get_worker_queue(
    state: State<'_, AppState>,
) -> Result<QueueStats, String> {
    // Similar implementation
}
```

#### 1.5 Update JobQueue Component
**File**: `hive/src/components/dashboard/service/JobQueue.tsx`

```typescript
// Replace mock data with real hook
import { useWorkerJobs } from '@/hooks/useWorkerJobs';

export function JobQueue() {
  const { jobs, queue, loading, error } = useWorkerJobs();

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorMessage error={error} />;

  // Map API response to component format
  const displayJobs = jobs.map(job => ({
    id: job.id,
    type: job.type,
    model: job.model,
    status: job.status,
    progress: job.progress,
    earnings: job.earnings,
    startedAt: formatRelativeTime(job.startedAt),
  }));

  return (
    // ... existing JSX with displayJobs
  );
}
```

---

## Module 2: Market

### Current Mock Data Structure

```typescript
// MarketModule.tsx - Lines 12-35
const mockMarketData = {
  totalWorkers: 1247,
  activeJobs: 89,
  avgPrice: 0.12,
  trend: '+5.2%',
};

// PricingModule.tsx - Lines 10-40
const mockPricingData = {
  currentPrice: 0.15,
  suggestedPrice: 0.14,
  marketAvg: 0.12,
  demandLevel: 'high',
};
```

### Required Coordinator Changes

#### 2.1 Enhance Marketplace Stats
**File**: `hive-coordinator/services/api/routers/marketplace.py`

```python
@router.get("/stats/detailed", response_model=DetailedMarketStats)
async def get_detailed_market_stats(
    db: AsyncSession = Depends(get_db)
):
    """Get detailed marketplace statistics"""
    # Total workers
    workers_query = select(func.count(Worker.id)).where(Worker.status == 'online')
    total_workers = await db.scalar(workers_query)

    # Active jobs
    active_jobs_query = select(func.count(Job.id)).where(
        Job.status.in_(['pending', 'in_progress'])
    )
    active_jobs = await db.scalar(active_jobs_query)

    # Average pricing
    avg_price_query = select(func.avg(Worker.price_per_step)).where(
        Worker.status == 'online'
    )
    avg_price = await db.scalar(avg_price_query)

    # Demand calculation (jobs per worker ratio)
    demand_ratio = active_jobs / max(total_workers, 1)
    demand_level = (
        'high' if demand_ratio > 0.5 else
        'medium' if demand_ratio > 0.2 else
        'low'
    )

    return DetailedMarketStats(
        total_workers=total_workers,
        active_jobs=active_jobs,
        average_price=avg_price or 0.10,
        demand_level=demand_level,
        jobs_completed_24h=await get_jobs_completed_last_24h(db),
        total_earnings_24h=await get_total_earnings_last_24h(db),
    )
```

#### 2.2 New Endpoint: Price Suggestions
**File**: `hive-coordinator/services/api/routers/marketplace.py`

```python
@router.get("/pricing/suggestion", response_model=PricingSuggestion)
async def get_pricing_suggestion(
    model: str,
    worker: WorkerModel = Depends(get_current_worker),
    db: AsyncSession = Depends(get_db)
):
    """Get pricing suggestion based on market conditions"""
    # Get market average for this model
    avg_query = select(func.avg(Worker.price_per_step)).where(
        Worker.status == 'online',
        Worker.supported_models.contains([model])
    )
    market_avg = await db.scalar(avg_query) or 0.10

    # Get demand level
    demand = await calculate_model_demand(db, model)

    # Calculate suggested price
    multiplier = 1.1 if demand == 'high' else 0.95 if demand == 'low' else 1.0
    suggested_price = market_avg * multiplier

    return PricingSuggestion(
        current_price=worker.price_per_step,
        suggested_price=round(suggested_price, 4),
        market_average=market_avg,
        demand_level=demand,
        model=model,
    )
```

### Frontend Integration

#### 2.3 Create Market Hook
**File**: `hive/src/hooks/useMarketData.ts`

```typescript
import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';

interface MarketStats {
  totalWorkers: number;
  activeJobs: number;
  averagePrice: number;
  demandLevel: 'low' | 'medium' | 'high';
  jobsCompleted24h: number;
  totalEarnings24h: number;
}

interface PricingSuggestion {
  currentPrice: number;
  suggestedPrice: number;
  marketAverage: number;
  demandLevel: string;
}

export function useMarketData() {
  const [stats, setStats] = useState<MarketStats | null>(null);
  const [pricing, setPricing] = useState<PricingSuggestion | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [marketStats, pricingData] = await Promise.all([
          invoke<MarketStats>('get_market_stats'),
          invoke<PricingSuggestion>('get_pricing_suggestion'),
        ]);
        setStats(marketStats);
        setPricing(pricingData);
      } catch (err) {
        console.error('Failed to fetch market data:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
    // Refresh every 30 seconds
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, []);

  return { stats, pricing, loading };
}
```

---

## Module 3: Pools

### Current Mock Data Structure

```typescript
// PoolsModule.tsx - Lines 15-60
const mockPools = [
  {
    id: 'pool-1',
    name: 'Premium GPU Pool',
    members: 24,
    totalEarnings: 1250.50,
    yourShare: 125.05,
    status: 'active',
  },
  // ... more mock pools
];
```

### Required Coordinator Changes

**Status: NOT IMPLEMENTED** - Pools feature requires full backend implementation.

#### 3.1 Database Schema
**File**: `hive-coordinator/services/api/models/pool.py`

```python
from sqlalchemy import Column, String, Integer, Float, ForeignKey, DateTime, Enum
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import UUID
from datetime import datetime
import uuid

from .base import Base

class Pool(Base):
    __tablename__ = "pools"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(100), nullable=False)
    description = Column(String(500))
    owner_id = Column(UUID(as_uuid=True), ForeignKey("workers.id"), nullable=False)

    # Pool settings
    min_reputation = Column(Float, default=0.0)
    fee_percent = Column(Float, default=5.0)  # Pool operator fee
    distribution_method = Column(
        Enum('equal', 'contribution', 'reputation', name='distribution_method'),
        default='contribution'
    )

    # Stats
    total_earnings = Column(Float, default=0.0)
    jobs_completed = Column(Integer, default=0)

    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    owner = relationship("Worker", back_populates="owned_pools")
    members = relationship("PoolMembership", back_populates="pool")


class PoolMembership(Base):
    __tablename__ = "pool_memberships"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    pool_id = Column(UUID(as_uuid=True), ForeignKey("pools.id"), nullable=False)
    worker_id = Column(UUID(as_uuid=True), ForeignKey("workers.id"), nullable=False)

    # Membership stats
    contribution = Column(Float, default=0.0)  # Jobs contributed
    earnings_share = Column(Float, default=0.0)  # Earnings received

    # Status
    status = Column(Enum('active', 'pending', 'left', name='membership_status'), default='pending')
    joined_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    pool = relationship("Pool", back_populates="members")
    worker = relationship("Worker", back_populates="pool_memberships")
```

#### 3.2 Pool Router
**File**: `hive-coordinator/services/api/routers/pools.py`

```python
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from typing import List, Optional
from uuid import UUID

from ..models import Pool, PoolMembership, Worker
from ..schemas.pool import (
    PoolCreate, PoolResponse, PoolDetailResponse,
    PoolMembershipResponse, JoinPoolRequest
)
from ..dependencies import get_db, get_current_worker

router = APIRouter(prefix="/v1/pools", tags=["pools"])


@router.get("", response_model=List[PoolResponse])
async def list_pools(
    status: Optional[str] = None,
    limit: int = Query(default=20, le=100),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db)
):
    """List all available pools"""
    query = select(Pool)
    if status:
        query = query.where(Pool.status == status)
    query = query.offset(offset).limit(limit)

    result = await db.execute(query)
    pools = result.scalars().all()
    return [PoolResponse.from_orm(p) for p in pools]


@router.post("", response_model=PoolResponse)
async def create_pool(
    data: PoolCreate,
    worker: Worker = Depends(get_current_worker),
    db: AsyncSession = Depends(get_db)
):
    """Create a new pool (worker becomes owner)"""
    pool = Pool(
        name=data.name,
        description=data.description,
        owner_id=worker.id,
        min_reputation=data.min_reputation,
        fee_percent=data.fee_percent,
        distribution_method=data.distribution_method,
    )
    db.add(pool)

    # Auto-join as member
    membership = PoolMembership(
        pool_id=pool.id,
        worker_id=worker.id,
        status='active'
    )
    db.add(membership)

    await db.commit()
    await db.refresh(pool)
    return PoolResponse.from_orm(pool)


@router.get("/{pool_id}", response_model=PoolDetailResponse)
async def get_pool(
    pool_id: UUID,
    db: AsyncSession = Depends(get_db)
):
    """Get pool details"""
    pool = await db.get(Pool, pool_id)
    if not pool:
        raise HTTPException(status_code=404, detail="Pool not found")
    return PoolDetailResponse.from_orm(pool)


@router.post("/{pool_id}/join", response_model=PoolMembershipResponse)
async def join_pool(
    pool_id: UUID,
    worker: Worker = Depends(get_current_worker),
    db: AsyncSession = Depends(get_db)
):
    """Request to join a pool"""
    pool = await db.get(Pool, pool_id)
    if not pool:
        raise HTTPException(status_code=404, detail="Pool not found")

    # Check reputation requirement
    if worker.reputation < pool.min_reputation:
        raise HTTPException(
            status_code=400,
            detail=f"Minimum reputation {pool.min_reputation} required"
        )

    # Check if already member
    existing = await db.execute(
        select(PoolMembership).where(
            PoolMembership.pool_id == pool_id,
            PoolMembership.worker_id == worker.id
        )
    )
    if existing.scalar():
        raise HTTPException(status_code=400, detail="Already a member")

    membership = PoolMembership(
        pool_id=pool_id,
        worker_id=worker.id,
        status='pending'  # Requires approval
    )
    db.add(membership)
    await db.commit()
    await db.refresh(membership)

    return PoolMembershipResponse.from_orm(membership)


@router.delete("/{pool_id}/leave")
async def leave_pool(
    pool_id: UUID,
    worker: Worker = Depends(get_current_worker),
    db: AsyncSession = Depends(get_db)
):
    """Leave a pool"""
    membership = await db.execute(
        select(PoolMembership).where(
            PoolMembership.pool_id == pool_id,
            PoolMembership.worker_id == worker.id,
            PoolMembership.status == 'active'
        )
    )
    membership = membership.scalar()

    if not membership:
        raise HTTPException(status_code=404, detail="Not a member of this pool")

    membership.status = 'left'
    await db.commit()

    return {"message": "Successfully left pool"}


@router.get("/me/memberships", response_model=List[PoolMembershipResponse])
async def get_my_memberships(
    worker: Worker = Depends(get_current_worker),
    db: AsyncSession = Depends(get_db)
):
    """Get pools the current worker is a member of"""
    result = await db.execute(
        select(PoolMembership).where(
            PoolMembership.worker_id == worker.id,
            PoolMembership.status == 'active'
        )
    )
    memberships = result.scalars().all()
    return [PoolMembershipResponse.from_orm(m) for m in memberships]
```

#### 3.3 Alembic Migration
**File**: `hive-coordinator/alembic/versions/xxx_add_pools_tables.py`

```python
"""Add pools tables

Revision ID: add_pools_tables
Revises: previous_revision
Create Date: 2024-XX-XX
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

def upgrade():
    # Create pools table
    op.create_table(
        'pools',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('name', sa.String(100), nullable=False),
        sa.Column('description', sa.String(500)),
        sa.Column('owner_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('workers.id')),
        sa.Column('min_reputation', sa.Float, default=0.0),
        sa.Column('fee_percent', sa.Float, default=5.0),
        sa.Column('distribution_method', sa.String(20), default='contribution'),
        sa.Column('total_earnings', sa.Float, default=0.0),
        sa.Column('jobs_completed', sa.Integer, default=0),
        sa.Column('created_at', sa.DateTime, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime, server_default=sa.func.now()),
    )

    # Create pool_memberships table
    op.create_table(
        'pool_memberships',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('pool_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('pools.id')),
        sa.Column('worker_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('workers.id')),
        sa.Column('contribution', sa.Float, default=0.0),
        sa.Column('earnings_share', sa.Float, default=0.0),
        sa.Column('status', sa.String(20), default='pending'),
        sa.Column('joined_at', sa.DateTime, server_default=sa.func.now()),
    )

    # Create indexes
    op.create_index('ix_pools_owner_id', 'pools', ['owner_id'])
    op.create_index('ix_pool_memberships_pool_id', 'pool_memberships', ['pool_id'])
    op.create_index('ix_pool_memberships_worker_id', 'pool_memberships', ['worker_id'])


def downgrade():
    op.drop_table('pool_memberships')
    op.drop_table('pools')
```

---

## Implementation Priority & Phases

### Phase 1: Service Module (Estimated: 2-3 hours)
**Priority: HIGH** - Core functionality

Tasks:
1. [ ] Add `/v1/workers/me/jobs` endpoint
2. [ ] Add `/v1/workers/me/queue` endpoint
3. [ ] Create `useWorkerJobs` hook
4. [ ] Add Tauri commands (`get_worker_job_history`, `get_worker_queue`)
5. [ ] Update `JobQueue.tsx` to use real data
6. [ ] Add real-time WebSocket updates for job status

### Phase 2: Market Module (Estimated: 2-3 hours)
**Priority: MEDIUM** - Useful but not blocking

Tasks:
1. [ ] Enhance `/v1/marketplace/stats` with detailed stats
2. [ ] Add `/v1/marketplace/pricing/suggestion` endpoint
3. [ ] Create `useMarketData` hook
4. [ ] Add Tauri commands for market data
5. [ ] Update `MarketModule.tsx` and `PricingModule.tsx`
6. [ ] Add demand level indicators

### Phase 3: Pools Module (Estimated: 6-8 hours)
**Priority: LOW** - New feature, not existing functionality

Tasks:
1. [ ] Design pool database schema
2. [ ] Create Alembic migration
3. [ ] Implement Pool model and schemas
4. [ ] Implement `/v1/pools` router with all endpoints
5. [ ] Add pool earnings distribution logic
6. [ ] Create `usePools` hook
7. [ ] Add Tauri commands for pools
8. [ ] Update `PoolsModule.tsx`
9. [ ] Add pool management UI (create, join, leave)

---

## Data Flow Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        HIVE WORKER (Tauri)                      │
├─────────────────────────────────────────────────────────────────┤
│  React Frontend                                                  │
│  ┌─────────────┐ ┌─────────────┐ ┌─────────────┐               │
│  │ JobQueue    │ │ Market      │ │ Pools       │               │
│  │ Component   │ │ Module      │ │ Module      │               │
│  └──────┬──────┘ └──────┬──────┘ └──────┬──────┘               │
│         │               │               │                       │
│  ┌──────▼───────────────▼───────────────▼──────┐               │
│  │              React Hooks                     │               │
│  │  useWorkerJobs  useMarketData  usePools     │               │
│  └──────────────────────┬──────────────────────┘               │
│                         │                                       │
│                    invoke()                                     │
├─────────────────────────┼───────────────────────────────────────┤
│  Rust Backend           │                                       │
│  ┌──────────────────────▼──────────────────────┐               │
│  │           Tauri Commands                     │               │
│  │  get_worker_jobs  get_market  get_pools     │               │
│  └──────────────────────┬──────────────────────┘               │
│                         │                                       │
│                    HTTP/REST                                    │
└─────────────────────────┼───────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────────┐
│                    COORDINATOR (FastAPI)                         │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────┐ ┌─────────────┐ ┌─────────────┐               │
│  │ /workers/*  │ │ /market/*   │ │ /pools/*    │               │
│  │  Endpoints  │ │  Endpoints  │ │  Endpoints  │               │
│  └──────┬──────┘ └──────┬──────┘ └──────┬──────┘               │
│         │               │               │                       │
│  ┌──────▼───────────────▼───────────────▼──────┐               │
│  │              PostgreSQL Database             │               │
│  │  jobs | workers | marketplace | pools        │               │
│  └─────────────────────────────────────────────┘               │
└─────────────────────────────────────────────────────────────────┘
```

---

## Testing Strategy

### Unit Tests (Coordinator)
```python
# tests/api/test_workers_jobs.py
async def test_get_worker_job_history():
    """Test worker can retrieve their job history"""
    # Create test worker and jobs
    # Call endpoint
    # Verify response structure and data

async def test_get_worker_queue():
    """Test worker can get current queue status"""
    # Similar pattern
```

### Integration Tests (Hive)
```typescript
// tests/integration/jobs.test.ts
describe('Worker Jobs Integration', () => {
  it('should fetch real job history from coordinator', async () => {
    // Setup: register worker, complete some jobs
    // Call: invoke get_worker_job_history
    // Assert: jobs match expected data
  });
});
```

### E2E Tests
```bash
# Test full flow: submit job -> worker processes -> history shows job
./scripts/test-job-flow.sh
```

---

## Migration Strategy

### Gradual Rollout

1. **Feature Flag**: Add `USE_REAL_API` flag in settings
   ```typescript
   const useRealApi = settings.get('USE_REAL_API') ?? false;
   const jobs = useRealApi ? await fetchRealJobs() : mockJobs;
   ```

2. **Fallback**: If API fails, show mock data with warning
   ```typescript
   try {
     return await invoke('get_worker_jobs');
   } catch (error) {
     console.warn('Falling back to mock data:', error);
     return MOCK_JOBS;
   }
   ```

3. **A/B Testing**: Test with subset of users first

---

## Success Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| API Response Time | < 200ms | P95 latency |
| Data Freshness | < 5 seconds | Poll interval |
| Error Rate | < 0.1% | Failed API calls |
| Data Accuracy | 100% | Jobs match database |

---

## Risks & Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| API unavailable | Dashboard shows stale data | Cache + fallback to mock |
| Slow API responses | Poor UX | Loading states, optimistic updates |
| Data inconsistency | Wrong earnings displayed | Transaction-based updates |
| Breaking changes | App crashes | API versioning (/v1/, /v2/) |

---

## Next Steps

1. **Immediate**: Implement Phase 1 (Service Module)
2. **Short-term**: Implement Phase 2 (Market Module)
3. **Medium-term**: Design and implement Phase 3 (Pools Module)
4. **Ongoing**: Add real-time WebSocket updates for live data

---

## Appendix: API Response Schemas

### JobSummary
```json
{
  "id": "uuid",
  "type": "txt2img",
  "model": "sdxl-turbo",
  "status": "completed",
  "progress": 100,
  "earnings": 0.15,
  "started_at": "2024-01-15T10:30:00Z",
  "completed_at": "2024-01-15T10:30:45Z"
}
```

### MarketStats
```json
{
  "total_workers": 1247,
  "active_jobs": 89,
  "average_price": 0.12,
  "demand_level": "high",
  "jobs_completed_24h": 15420,
  "total_earnings_24h": 1842.50
}
```

### PoolResponse
```json
{
  "id": "uuid",
  "name": "Premium GPU Pool",
  "description": "High-end GPUs for quality work",
  "owner_id": "uuid",
  "member_count": 24,
  "total_earnings": 1250.50,
  "min_reputation": 0.8,
  "fee_percent": 5.0,
  "distribution_method": "contribution"
}
```
