"""
Health check endpoints.
"""

from fastapi import APIRouter

from shared.nats_client import get_nats
from shared.redis_client import get_redis

router = APIRouter()


@router.get("/health")
async def health_check():
    """Basic health check endpoint."""
    return {"status": "healthy", "service": "api"}


@router.get("/health/ready")
async def readiness_check():
    """
    Readiness check - verifies all dependencies are available.

    Used by Kubernetes/load balancers to determine if the service
    can accept traffic.
    """
    checks = {
        "redis": False,
        "nats": False,
    }

    # Check Redis
    try:
        redis = get_redis()
        if redis.is_connected:
            checks["redis"] = True
    except Exception:
        pass

    # Check NATS
    try:
        nats = get_nats()
        if nats.is_connected:
            checks["nats"] = True
    except Exception:
        pass

    all_healthy = all(checks.values())

    return {
        "status": "ready" if all_healthy else "not_ready",
        "checks": checks,
    }
