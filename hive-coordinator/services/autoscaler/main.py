"""
Auto-Scaler Service — GPU Droplet lifecycle management.

Polls coordinator queue stats and automatically provisions/destroys
DigitalOcean GPU Droplets based on demand, budget, and cooldown rules.
"""

import hmac
import logging
from contextlib import asynccontextmanager
from typing import Optional

import uvicorn
from fastapi import Depends, FastAPI, Header, HTTPException, status

from services.autoscaler.config import ScalingConfig
from services.autoscaler.scaler import AutoScaler

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

# Global scaler instance
scaler: AutoScaler = None


def _extract_key(
    x_api_key: Optional[str], authorization: Optional[str]
) -> Optional[str]:
    """Pull the presented key from X-API-Key or Authorization: Bearer."""
    if x_api_key:
        return x_api_key
    if authorization and authorization.startswith("Bearer "):
        return authorization[len("Bearer "):].strip()
    return None


async def require_api_key(
    x_api_key: Optional[str] = Header(default=None, alias="X-API-Key"),
    authorization: Optional[str] = Header(default=None),
) -> None:
    """
    Protect state-mutating endpoints with a static API key.

    The expected key is loaded from AUTOSCALER_API_KEY (via ScalingConfig).
    Accepts either an `X-API-Key: <key>` or `Authorization: Bearer <key>`
    header. Comparison is constant-time via hmac.compare_digest.

    Fails CLOSED: if no key is configured, every request is rejected with
    503 rather than leaving these money-spending routes open.
    """
    expected = ScalingConfig.from_env().api_key

    if not expected:
        logger.error(
            "AUTOSCALER_API_KEY is not set — rejecting request to a "
            "state-mutating endpoint (fail-closed)."
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Auto-scaler API key not configured; endpoint disabled.",
        )

    presented = _extract_key(x_api_key, authorization)

    if not presented or not hmac.compare_digest(presented, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid API key.",
            headers={"WWW-Authenticate": "Bearer"},
        )


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan — startup and shutdown."""
    global scaler

    logger.info("Starting Auto-Scaler service")

    config = ScalingConfig.from_env()

    if not config.do_api_token:
        logger.warning(
            "AUTOSCALER_DO_API_TOKEN not set — running in dry-run mode "
            "(metrics only, no provisioning)"
        )

    scaler = AutoScaler(config)
    await scaler.start()
    logger.info("Auto-scaler loop started")

    yield

    # Shutdown
    logger.info("Shutting down Auto-Scaler service")
    await scaler.stop()
    logger.info("Auto-Scaler service shutdown complete")


app = FastAPI(
    title="Hive GPU Auto-Scaler",
    description="Automatic GPU Droplet scaling for Hive compute network",
    version="1.0.0",
    lifespan=lifespan,
)


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "service": "autoscaler",
        "running": scaler._running if scaler else False,
    }


@app.get("/stats")
async def get_stats():
    """Get auto-scaler statistics and current state."""
    if not scaler:
        return {"error": "scaler not initialized"}

    managed = scaler.provider.managed_droplets
    metrics = scaler.metrics

    return {
        "running": scaler._running,
        "managed_droplets": len(managed),
        "max_workers": scaler.config.max_workers,
        "min_workers": scaler.config.min_workers,
        "queue": {
            "total_pending": metrics.total_pending,
            "total_processing": metrics.total_processing,
            "workers_online": metrics.workers_online,
            "workers_available": metrics.workers_available,
        },
        "spend": {
            "hourly_usd": round(scaler.spend.hourly_spend_usd, 2),
            "daily_usd": round(scaler.spend.daily_spend_usd, 2),
            "max_hourly_usd": scaler.config.max_hourly_spend_usd,
            "max_daily_usd": scaler.config.max_daily_spend_usd,
            "gpu_hourly_rate_usd": scaler.config.gpu_hourly_rate_usd,
        },
        "droplets": [
            {
                "id": d.droplet_id,
                "name": d.name,
                "status": d.status,
                "ip": d.ip_address,
                "idle_minutes": round(d.idle_seconds / 60.0, 1),
                "uptime_hours": round(d.uptime_hours, 2),
                "region": d.region,
            }
            for d in managed
        ],
        "config": {
            "scale_up_threshold": scaler.config.scale_up_queue_depth,
            "scale_down_idle_minutes": scaler.config.scale_down_idle_minutes,
            "cooldown_seconds": scaler.config.cooldown_seconds,
            "poll_interval_seconds": scaler.config.poll_interval_seconds,
        },
    }


@app.post("/scale/up", dependencies=[Depends(require_api_key)])
async def manual_scale_up():
    """Manually trigger a scale-up (provision one GPU Droplet)."""
    if not scaler:
        return {"error": "scaler not initialized"}

    if scaler.provider.managed_count >= scaler.config.max_workers:
        return {
            "error": f"At max workers ({scaler.config.max_workers})",
            "managed": scaler.provider.managed_count,
        }

    droplet = await scaler.provider.create_droplet()
    if droplet:
        return {
            "status": "created",
            "droplet_id": droplet.droplet_id,
            "name": droplet.name,
        }
    return {"error": "Failed to create Droplet"}


@app.post("/scale/down", dependencies=[Depends(require_api_key)])
async def manual_scale_down():
    """Manually trigger a scale-down (destroy oldest idle Droplet)."""
    if not scaler:
        return {"error": "scaler not initialized"}

    if scaler.provider.managed_count <= scaler.config.min_workers:
        return {
            "error": f"At min workers ({scaler.config.min_workers})",
            "managed": scaler.provider.managed_count,
        }

    # Find oldest Droplet
    droplets = sorted(
        scaler.provider.managed_droplets, key=lambda d: d.created_at
    )
    if not droplets:
        return {"error": "No managed Droplets"}

    target = droplets[0]
    success = await scaler.provider.destroy_droplet(target.droplet_id)
    if success:
        return {
            "status": "destroyed",
            "droplet_id": target.droplet_id,
            "name": target.name,
        }
    return {"error": f"Failed to destroy Droplet {target.droplet_id}"}


def main():
    """Run the auto-scaler server."""
    config = ScalingConfig.from_env()
    uvicorn.run(
        "services.autoscaler.main:app",
        host="0.0.0.0",
        port=config.health_port,
        log_level="info",
    )


if __name__ == "__main__":
    main()
