"""
API Service - Stateless REST API for developers and workers.

This service handles all HTTP requests and publishes jobs to NATS.
It does NOT manage WebSocket connections (that's the dispatcher's job).
"""

import logging
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from shared.config import get_settings
from shared.database import init_db, close_db
from shared.nats_client import init_nats, close_nats
from shared.redis_client import init_redis, close_redis

from services.api.routes import developers, workers, jobs, billing, marketplace, health, characters, pools

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan - startup and shutdown."""
    # Startup
    logger.info(f"Starting API service ({settings.service_name})")

    await init_db()
    logger.info("Database initialized")

    await init_redis()
    logger.info("Redis connected")

    await init_nats()
    logger.info("NATS connected")

    yield

    # Shutdown
    logger.info("Shutting down API service")
    await close_nats()
    await close_redis()
    await close_db()
    logger.info("API service shutdown complete")


app = FastAPI(
    title="Hive Coordinator API",
    description="REST API for GPU Hive distributed compute marketplace",
    version="2.0.0",
    lifespan=lifespan,
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Global exception handler with CORS headers
# This ensures unhandled exceptions still return proper CORS headers
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Handle all unhandled exceptions with CORS headers."""
    origin = request.headers.get("origin", "*")
    # Only allow origin if it's in the configured list
    allowed_origins = settings.cors_origins_list
    if origin not in allowed_origins and "*" not in allowed_origins:
        origin = allowed_origins[0] if allowed_origins else "*"

    logger.error(f"Unhandled exception: {exc}", exc_info=True)

    return JSONResponse(
        status_code=500,
        content={
            "detail": str(exc),
            "type": type(exc).__name__,
        },
        headers={
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Methods": "*",
            "Access-Control-Allow-Headers": "*",
            "Access-Control-Allow-Credentials": "true",
        },
    )


# Include routers
app.include_router(health.router, tags=["Health"])
app.include_router(developers.router, prefix="/v1/developers", tags=["Developers"])
app.include_router(workers.router, prefix="/v1/workers", tags=["Workers"])
app.include_router(jobs.router, prefix="/v1/jobs", tags=["Jobs"])
app.include_router(billing.router, prefix="/v1/billing", tags=["Billing"])
app.include_router(marketplace.router, prefix="/v1/marketplace", tags=["Marketplace"])
app.include_router(characters.router, prefix="/v1/characters", tags=["Characters"])
app.include_router(pools.router, prefix="/v1/pools", tags=["Pools"])


def main():
    """Run the API server."""
    uvicorn.run(
        "services.api.main:app",
        host="0.0.0.0",
        port=8000,
        reload=settings.debug,
        log_level="info",
    )


if __name__ == "__main__":
    main()
