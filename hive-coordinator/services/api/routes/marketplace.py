"""
Marketplace endpoints for browsing available workers.
"""

from typing import Optional, List

from fastapi import APIRouter, Query
from sqlalchemy import select, func

from shared.models import Worker
from shared.constants import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE

from services.api.dependencies import DbSession

router = APIRouter()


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
