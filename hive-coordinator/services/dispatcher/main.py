"""
Dispatcher Service - WebSocket gateway for worker connections.

This service handles real-time communication with workers,
storing session state in Redis for horizontal scaling.
Also handles WebRTC signaling for direct worker-developer P2P connections.
"""

import json
import logging
import os
import uuid as uuid_module
from contextlib import asynccontextmanager
from uuid import UUID

import uvicorn
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Query, HTTPException, status
from sqlalchemy import select

from shared.config import get_settings
from shared.database import init_db, close_db, get_session
from shared.nats_client import init_nats, close_nats
from shared.redis_client import init_redis, close_redis
from shared.models import Worker
from shared.ice_servers import get_ice_servers

from services.dispatcher.connection_manager import ConnectionManager
from services.dispatcher.signaling import SignalingSession
from services.api.security import verify_worker_token, verify_signaling_token

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

settings = get_settings()

# Generate unique dispatcher ID
DISPATCHER_ID = os.getenv("DISPATCHER_ID", f"dispatcher-{uuid_module.uuid4().hex[:8]}")

# Connection manager (initialized in lifespan)
manager: ConnectionManager = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan - startup and shutdown."""
    global manager

    logger.info(f"Starting Dispatcher service ({DISPATCHER_ID})")

    await init_db()
    logger.info("Database initialized")

    await init_redis()
    logger.info("Redis connected")

    await init_nats()
    logger.info("NATS connected")

    # Initialize connection manager
    manager = ConnectionManager(DISPATCHER_ID)
    await manager.start()
    logger.info(f"Connection manager started with ID: {DISPATCHER_ID}")

    yield

    # Shutdown
    logger.info("Shutting down Dispatcher service")
    await manager.stop()
    await close_nats()
    await close_redis()
    await close_db()
    logger.info("Dispatcher service shutdown complete")


app = FastAPI(
    title="Hive Dispatcher",
    description="WebSocket gateway for GPU Hive workers",
    version="2.0.0",
    lifespan=lifespan,
)


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "service": "dispatcher",
        "dispatcher_id": DISPATCHER_ID,
        "connections": manager.connection_count if manager else 0,
    }


@app.get("/stats")
async def get_stats():
    """Get dispatcher statistics."""
    return {
        "dispatcher_id": DISPATCHER_ID,
        "local_connections": manager.connection_count if manager else 0,
    }


async def authenticate_worker(token: str) -> UUID:
    """
    Authenticate a worker by their token.

    Args:
        token: Worker auth token

    Returns:
        Worker ID if valid

    Raises:
        HTTPException if invalid
    """
    logger.info(f"Authenticating worker with token: {token[:20]}...")

    async with get_session() as db:
        # Get all workers and check token hash
        result = await db.execute(
            select(Worker).where(Worker.is_active == True)
        )
        workers = result.scalars().all()

        logger.info(f"Found {len(workers)} active workers in database")

        for worker in workers:
            logger.debug(f"Checking worker {worker.id}: hash={worker.auth_token_hash[:20]}...")
            if verify_worker_token(token, worker.auth_token_hash):
                logger.info(f"Worker {worker.id} authenticated successfully")
                return worker.id

    logger.warning(f"Authentication failed for token: {token[:20]}...")
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid authentication token",
    )


@app.websocket("/v1/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: str = Query(..., description="Worker authentication token"),
):
    """
    WebSocket endpoint for worker connections.

    Workers connect with their auth token and maintain a persistent
    connection for receiving job assignments and sending updates.

    Message Types (Incoming):
    - heartbeat: Keep connection alive
    - status_update: Update availability/capabilities
    - job_acknowledged: Confirm/reject job assignment
    - job_progress: Progress update during generation
    - job_completed: Job finished successfully
    - job_failed: Job failed with error

    Message Types (Outgoing):
    - connected: Initial connection confirmation
    - heartbeat_ack: Heartbeat response
    - job_assignment: New job to process
    - error: Error message
    """
    # Authenticate
    try:
        worker_id = await authenticate_worker(token)
    except HTTPException:
        await websocket.close(code=4001, reason="Authentication failed")
        return

    # Handle connection
    await manager.handle_connection(worker_id, websocket)


@app.websocket("/v1/ws/{worker_id}")
async def websocket_endpoint_with_id(
    websocket: WebSocket,
    worker_id: str,
    token: str = Query(..., description="Worker authentication token"),
):
    """
    Alternative WebSocket endpoint with worker_id in path.

    Useful for load balancer sticky sessions based on worker_id.
    """
    # Authenticate
    try:
        authenticated_worker_id = await authenticate_worker(token)
    except HTTPException:
        await websocket.close(code=4001, reason="Authentication failed")
        return

    # Verify worker_id matches token
    if str(authenticated_worker_id) != worker_id:
        await websocket.close(code=4003, reason="Worker ID mismatch")
        return

    # Handle connection
    await manager.handle_connection(authenticated_worker_id, websocket)


# =============================================================================
# WebRTC Signaling Endpoint
# =============================================================================


@app.websocket("/v1/signaling/{job_id}")
async def signaling_websocket(
    websocket: WebSocket,
    job_id: str,
    token: str = Query(..., description="Signaling token for this job"),
):
    """
    WebSocket endpoint for WebRTC signaling.

    Developers connect here to exchange WebRTC offers/answers/candidates
    with workers for direct P2P communication.

    Message Types (Incoming from Developer):
    - offer: SDP offer to establish WebRTC connection
    - ice_candidate: ICE candidate for connection

    Message Types (Outgoing to Developer):
    - ice_servers: ICE server configuration
    - worker_ready: Worker is ready for WebRTC
    - answer: SDP answer from worker
    - ice_candidate: ICE candidate from worker
    - error: Error message
    """
    # Verify signaling token
    if not verify_signaling_token(token, job_id):
        await websocket.close(code=4001, reason="Invalid signaling token")
        return

    # Load signaling session
    try:
        job_uuid = UUID(job_id)
    except ValueError:
        await websocket.close(code=4000, reason="Invalid job ID format")
        return

    session = await SignalingSession.load(job_uuid)
    if not session:
        await websocket.close(code=4004, reason="Signaling session not found or expired")
        return

    # Accept the WebSocket connection
    await websocket.accept()

    # Mark developer as connected
    await session.set_developer_connected(True)

    # Register connection with manager
    manager.add_signaling_connection(job_id, websocket)

    # Send ICE server configuration
    await websocket.send_json({
        "type": "ice_servers",
        "servers": get_ice_servers(),
    })

    # If worker is already ready, notify developer
    if session.worker_ready:
        await websocket.send_json({
            "type": "worker_ready",
            "job_id": job_id,
            "worker_id": str(session.worker_id),
        })
        # Forward any pending ICE candidates from worker
        for candidate in session.worker_candidates:
            candidate_data = json.loads(candidate)
            await websocket.send_json({
                "type": "ice_candidate",
                "job_id": job_id,
                **candidate_data,
            })
        # Forward answer if available
        if session.answer_sdp:
            await websocket.send_json({
                "type": "answer",
                "job_id": job_id,
                "sdp": session.answer_sdp,
            })

    logger.info(f"Developer connected to signaling for job {job_id}")

    try:
        while True:
            # Receive message from developer
            data = await websocket.receive_json()
            await handle_developer_signaling(job_id, session, data)

    except WebSocketDisconnect:
        logger.info(f"Developer disconnected from signaling for job {job_id}")
        await session.set_developer_connected(False)
    except Exception as e:
        logger.error(f"Signaling error for job {job_id}: {e}")
    finally:
        manager.remove_signaling_connection(job_id)


async def handle_developer_signaling(
    job_id: str,
    session: SignalingSession,
    message: dict,
) -> None:
    """
    Handle signaling messages from developer.

    Args:
        job_id: The job ID
        session: The SignalingSession
        message: The received message
    """
    msg_type = message.get("type")

    if msg_type == "offer":
        # Store the SDP offer
        sdp = message.get("sdp")
        if sdp:
            await session.set_offer(sdp)
            logger.info(f"Received SDP offer for job {job_id}")

            # If worker is ready, forward the offer
            if session.worker_ready and session.worker_id:
                await relay_to_worker(session, {
                    "type": "offer",
                    "job_id": job_id,
                    "sdp": sdp,
                })

    elif msg_type == "ice_candidate":
        # Store and relay ICE candidate
        candidate = message.get("candidate")
        if candidate:
            candidate_data = json.dumps({
                "candidate": candidate,
                "sdp_mid": message.get("sdp_mid"),
                "sdp_mline_index": message.get("sdp_mline_index"),
            })
            await session.add_developer_candidate(candidate_data)

            # If worker is ready, forward immediately
            if session.worker_ready and session.worker_id:
                await relay_to_worker(session, {
                    "type": "ice_candidate",
                    "job_id": job_id,
                    "candidate": candidate,
                    "sdp_mid": message.get("sdp_mid"),
                    "sdp_mline_index": message.get("sdp_mline_index"),
                })

    else:
        logger.warning(f"Unknown signaling message type: {msg_type}")


async def relay_to_worker(session: SignalingSession, message: dict) -> bool:
    """
    Relay a signaling message to the worker.

    Args:
        session: The SignalingSession containing worker info
        message: The message to relay

    Returns:
        True if sent successfully
    """
    if not session.worker_id:
        return False

    # Send via the manager's worker connection
    return await manager.send_to_worker(session.worker_id, message)


def main():
    """Run the dispatcher server."""
    port = int(os.getenv("DISPATCHER_PORT", "8001"))
    uvicorn.run(
        "services.dispatcher.main:app",
        host="0.0.0.0",
        port=port,
        reload=settings.debug,
        log_level="info",
    )


if __name__ == "__main__":
    main()
