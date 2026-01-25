"""
Marketplace endpoints for browsing available workers.
"""

from datetime import datetime, timedelta
from typing import Optional, List

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import select, func, and_

from shared.models import Worker, Job
from shared.models.job import JobStatus
from shared.constants import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE

from services.api.dependencies import DbSession, CurrentWorker

router = APIRouter()


# =============================================================================
# Response Models
# =============================================================================

class DetailedMarketStats(BaseModel):
    """Detailed marketplace statistics."""
    total_workers: int
    online_workers: int
    available_workers: int
    average_price: float
    average_reputation: float
    demand_level: str  # 'low', 'medium', 'high'
    jobs_completed_24h: int
    total_earnings_24h: float
    active_jobs: int
    models_available: dict


class PricingSuggestion(BaseModel):
    """Pricing suggestion for a worker."""
    current_price: int
    suggested_price: int
    market_average: float
    demand_level: str
    model: str
    reasoning: str


@router.get("/workers")
async def list_marketplace_workers(
    db: DbSession,
    model: Optional[str] = None,
    min_reputation: Optional[int] = Query(None, ge=0, le=1000),
    max_price: Optional[int] = None,
    min_vram_mb: Optional[int] = None,
    region: Optional[str] = None,
    limit: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
):
    """
    List workers available in the marketplace.

    Workers must have marketplace_enabled=True and be active.
    """
    query = select(Worker).where(
        Worker.marketplace_enabled == True,
        Worker.is_active == True,
    )

    # Apply filters
    if model:
        query = query.where(Worker.supported_models.contains([model]))

    if min_reputation is not None:
        query = query.where(Worker.reputation_score >= min_reputation)

    if max_price is not None:
        query = query.where(Worker.price_per_image <= max_price)

    if min_vram_mb is not None:
        query = query.where(Worker.gpu_vram_mb >= min_vram_mb)

    if region:
        query = query.where(Worker.region == region)

    # Order by reputation (highest first), then by price (lowest first)
    query = query.order_by(
        Worker.reputation_score.desc(),
        Worker.price_per_image.asc(),
    )

    # Apply pagination
    query = query.offset(offset).limit(limit)

    result = await db.execute(query)
    workers = result.scalars().all()

    # Format response
    return {
        "workers": [
            {
                "id": str(w.id),
                "gpu_name": w.gpu_name,
                "gpu_vram_mb": w.gpu_vram_mb,
                "supported_models": w.supported_models,
                "reputation_score": w.reputation_score,
                "total_jobs_completed": w.total_jobs_completed,
                "avg_generation_time_ms": w.avg_generation_time_ms,
                "price_per_image": w.price_per_image,
                "is_online": w.is_online,
                "is_available": w.is_available,
                "region": w.region,
            }
            for w in workers
        ],
        "pagination": {
            "offset": offset,
            "limit": limit,
            "count": len(workers),
        },
    }


@router.get("/stats")
async def get_marketplace_stats(
    db: DbSession,
):
    """Get marketplace statistics."""
    # Count marketplace workers
    marketplace_result = await db.execute(
        select(func.count()).where(
            Worker.marketplace_enabled == True,
            Worker.is_active == True,
        )
    )
    marketplace_count = marketplace_result.scalar() or 0

    # Count online marketplace workers
    online_result = await db.execute(
        select(func.count()).where(
            Worker.marketplace_enabled == True,
            Worker.is_online == True,
            Worker.is_active == True,
        )
    )
    online_count = online_result.scalar() or 0

    # Average price
    price_result = await db.execute(
        select(func.avg(Worker.price_per_image)).where(
            Worker.marketplace_enabled == True,
            Worker.is_active == True,
        )
    )
    avg_price = price_result.scalar() or 0

    # Average reputation
    reputation_result = await db.execute(
        select(func.avg(Worker.reputation_score)).where(
            Worker.marketplace_enabled == True,
            Worker.is_active == True,
        )
    )
    avg_reputation = reputation_result.scalar() or 0

    # Get supported models distribution
    models_result = await db.execute(
        select(Worker.supported_models).where(
            Worker.marketplace_enabled == True,
            Worker.is_active == True,
        )
    )
    all_models = models_result.scalars().all()

    # Count model occurrences
    model_counts = {}
    for models in all_models:
        if models:
            for model in models:
                model_counts[model] = model_counts.get(model, 0) + 1

    return {
        "total_workers": marketplace_count,
        "online_workers": online_count,
        "average_price": round(avg_price, 2),
        "average_reputation": round(avg_reputation, 2),
        "models_available": model_counts,
    }


@router.get("/stats/detailed", response_model=DetailedMarketStats)
async def get_detailed_market_stats(
    db: DbSession,
):
    """
    Get detailed marketplace statistics including demand metrics.

    Returns comprehensive market data useful for worker dashboards.
    """
    # Count marketplace workers
    marketplace_result = await db.execute(
        select(func.count()).where(
            Worker.marketplace_enabled == True,
            Worker.is_active == True,
        )
    )
    total_workers = marketplace_result.scalar() or 0

    # Count online marketplace workers
    online_result = await db.execute(
        select(func.count()).where(
            Worker.marketplace_enabled == True,
            Worker.is_online == True,
            Worker.is_active == True,
        )
    )
    online_workers = online_result.scalar() or 0

    # Count available workers (online and not busy)
    available_result = await db.execute(
        select(func.count()).where(
            Worker.marketplace_enabled == True,
            Worker.is_online == True,
            Worker.is_available == True,
            Worker.is_active == True,
        )
    )
    available_workers = available_result.scalar() or 0

    # Average price
    price_result = await db.execute(
        select(func.avg(Worker.price_per_image)).where(
            Worker.marketplace_enabled == True,
            Worker.is_active == True,
        )
    )
    avg_price = price_result.scalar() or 0

    # Average reputation
    reputation_result = await db.execute(
        select(func.avg(Worker.reputation_score)).where(
            Worker.marketplace_enabled == True,
            Worker.is_active == True,
        )
    )
    avg_reputation = reputation_result.scalar() or 0

    # Active jobs (pending + processing)
    active_jobs_result = await db.execute(
        select(func.count()).where(
            Job.status.in_([JobStatus.PENDING, JobStatus.ASSIGNED, JobStatus.PROCESSING])
        )
    )
    active_jobs = active_jobs_result.scalar() or 0

    # Jobs completed in last 24 hours
    twenty_four_hours_ago = datetime.utcnow() - timedelta(hours=24)
    completed_result = await db.execute(
        select(func.count()).where(
            Job.status == JobStatus.COMPLETED,
            Job.completed_at >= twenty_four_hours_ago,
        )
    )
    jobs_completed_24h = completed_result.scalar() or 0

    # Total earnings in last 24 hours
    earnings_result = await db.execute(
        select(func.coalesce(func.sum(Job.actual_credits), 0)).where(
            Job.status == JobStatus.COMPLETED,
            Job.completed_at >= twenty_four_hours_ago,
        )
    )
    total_earnings_24h = float(earnings_result.scalar() or 0)

    # Calculate demand level based on jobs per available worker
    if available_workers > 0:
        demand_ratio = active_jobs / available_workers
        if demand_ratio > 2.0:
            demand_level = "high"
        elif demand_ratio > 0.5:
            demand_level = "medium"
        else:
            demand_level = "low"
    else:
        demand_level = "high" if active_jobs > 0 else "low"

    # Get supported models distribution
    models_result = await db.execute(
        select(Worker.supported_models).where(
            Worker.marketplace_enabled == True,
            Worker.is_active == True,
        )
    )
    all_models = models_result.scalars().all()

    model_counts = {}
    for models in all_models:
        if models:
            for model in models:
                model_counts[model] = model_counts.get(model, 0) + 1

    return DetailedMarketStats(
        total_workers=total_workers,
        online_workers=online_workers,
        available_workers=available_workers,
        average_price=round(avg_price, 2),
        average_reputation=round(avg_reputation, 2),
        demand_level=demand_level,
        jobs_completed_24h=jobs_completed_24h,
        total_earnings_24h=round(total_earnings_24h / 100, 2),  # Convert cents to dollars
        active_jobs=active_jobs,
        models_available=model_counts,
    )


@router.get("/pricing/suggestion", response_model=PricingSuggestion)
async def get_pricing_suggestion(
    model: str,
    worker: CurrentWorker,
    db: DbSession,
):
    """
    Get pricing suggestion for a specific model based on market conditions.

    The suggestion considers:
    - Current market average price for the model
    - Demand level (jobs per available worker)
    - Worker's current price setting
    """
    # Get market average price for workers supporting this model
    avg_price_result = await db.execute(
        select(func.avg(Worker.price_per_image)).where(
            Worker.marketplace_enabled == True,
            Worker.is_active == True,
            Worker.supported_models.contains([model]),
        )
    )
    market_avg = avg_price_result.scalar() or 10  # Default 10 cents if no data

    # Count workers supporting this model
    workers_for_model_result = await db.execute(
        select(func.count()).where(
            Worker.is_online == True,
            Worker.is_available == True,
            Worker.supported_models.contains([model]),
        )
    )
    workers_for_model = workers_for_model_result.scalar() or 0

    # Count pending jobs for this model
    pending_jobs_result = await db.execute(
        select(func.count()).where(
            Job.status == JobStatus.PENDING,
            Job.model == model,
        )
    )
    pending_jobs = pending_jobs_result.scalar() or 0

    # Calculate demand level for this model
    if workers_for_model > 0:
        demand_ratio = pending_jobs / workers_for_model
        if demand_ratio > 2.0:
            demand_level = "high"
            multiplier = 1.15  # Suggest 15% above market avg
            reasoning = "High demand - you can price above market average"
        elif demand_ratio > 0.5:
            demand_level = "medium"
            multiplier = 1.0  # Suggest market avg
            reasoning = "Moderate demand - market average pricing recommended"
        else:
            demand_level = "low"
            multiplier = 0.90  # Suggest 10% below market avg
            reasoning = "Low demand - consider pricing below market average for more jobs"
    else:
        demand_level = "high" if pending_jobs > 0 else "low"
        multiplier = 1.1 if pending_jobs > 0 else 0.9
        reasoning = "Limited market data - suggestion based on job queue"

    # Calculate suggested price
    suggested_price = int(market_avg * multiplier)
    suggested_price = max(1, suggested_price)  # Minimum 1 cent

    return PricingSuggestion(
        current_price=worker.price_per_image,
        suggested_price=suggested_price,
        market_average=round(float(market_avg), 2),
        demand_level=demand_level,
        model=model,
        reasoning=reasoning,
    )
