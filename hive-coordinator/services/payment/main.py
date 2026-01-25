"""
Payment Service - Atomic payment processing.

This service consumes job completion events and
processes payments with database atomicity.
"""

import logging
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI

from shared.config import get_settings
from shared.database import init_db, close_db
from shared.nats_client import init_nats, close_nats
from shared.redis_client import init_redis, close_redis

from services.payment.processor import PaymentProcessor

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

settings = get_settings()

# Global processor instance
processor: PaymentProcessor = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan - startup and shutdown."""
    global processor

    logger.info("Starting Payment service")

    await init_db()
    logger.info("Database initialized")

    await init_redis()
    logger.info("Redis connected")

    await init_nats()
    logger.info("NATS connected")

    # Initialize and start processor
    processor = PaymentProcessor()
    await processor.start()
    logger.info("Payment processor started")

    yield

    # Shutdown
    logger.info("Shutting down Payment service")
    await processor.stop()
    await close_nats()
    await close_redis()
    await close_db()
    logger.info("Payment service shutdown complete")


app = FastAPI(
    title="Hive Payment Processor",
    description="Atomic payment processing for GPU Hive",
    version="2.0.0",
    lifespan=lifespan,
)


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "service": "payment",
        "running": processor._running if processor else False,
    }


@app.get("/stats")
async def get_stats():
    """Get processor statistics."""
    return {
        "running": processor._running if processor else False,
        "pending_confirmations": len(processor._pending_confirmations) if processor else 0,
    }


def main():
    """Run the payment server."""
    uvicorn.run(
        "services.payment.main:app",
        host="0.0.0.0",
        port=8003,
        reload=settings.debug,
        log_level="info",
    )


if __name__ == "__main__":
    main()
