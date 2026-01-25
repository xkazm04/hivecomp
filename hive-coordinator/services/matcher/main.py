"""
Matcher Service - Job matching with NATS consumer group.

This service consumes pending jobs from NATS, matches them
to available workers, and publishes assignments.
"""

import asyncio
import logging
import signal
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI

from shared.config import get_settings
from shared.database import init_db, close_db
from shared.nats_client import init_nats, close_nats
from shared.redis_client import init_redis, close_redis

from services.matcher.matcher import JobMatcher

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

settings = get_settings()

# Global matcher instance
matcher: JobMatcher = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan - startup and shutdown."""
    global matcher

    logger.info("Starting Matcher service")

    await init_db()
    logger.info("Database initialized")

    await init_redis()
    logger.info("Redis connected")

    await init_nats()
    logger.info("NATS connected")

    # Initialize and start matcher
    matcher = JobMatcher()
    await matcher.start()
    logger.info("Job matcher started")

    yield

    # Shutdown
    logger.info("Shutting down Matcher service")
    await matcher.stop()
    await close_nats()
    await close_redis()
    await close_db()
    logger.info("Matcher service shutdown complete")


app = FastAPI(
    title="Hive Job Matcher",
    description="Job matching service for GPU Hive",
    version="2.0.0",
    lifespan=lifespan,
)


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "service": "matcher",
        "running": matcher._running if matcher else False,
    }


@app.get("/stats")
async def get_stats():
    """Get matcher statistics."""
    return {
        "running": matcher._running if matcher else False,
        "reputation_cache_size": len(matcher.worker_selector._reputation_cache) if matcher else 0,
    }


def main():
    """Run the matcher server."""
    uvicorn.run(
        "services.matcher.main:app",
        host="0.0.0.0",
        port=8002,
        reload=settings.debug,
        log_level="info",
    )


if __name__ == "__main__":
    main()
