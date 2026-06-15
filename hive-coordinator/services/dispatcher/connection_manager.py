"""
Connection Manager - Redis-backed WebSocket session management.

Enables horizontal scaling by storing session state in Redis.
Each dispatcher instance maintains local WebSocket connections
but session state is shared across all instances.
"""

import asyncio
import json
import logging
from datetime import datetime
from typing import Dict, Optional
from uuid import UUID

from fastapi import WebSocket, WebSocketDisconnect
from sqlalchemy import select

from shared.database import get_session
from shared.models import Worker
from shared.nats_client import get_nats
from shared.redis_client import get_redis
from shared.constants import SUBJECT_JOB_ASSIGNED

from services.dispatcher.session import WorkerSession
from services.dispatcher.message_handler import MessageHandler
from services.dispatcher.signaling import SignalingSession

logger = logging.getLogger(__name__)


class ConnectionManager:
    """
    Manages WebSocket connections with Redis-backed sessions.

    Local connections are tracked for message routing.
    Session state is stored in Redis for cross-instance visibility.
    """

    def __init__(self, dispatcher_id: str):
        """
        Initialize the connection manager.

        Args:
            dispatcher_id: Unique identifier for this dispatcher instance
        """
        self.dispatcher_id = dispatcher_id
        self.local_connections: Dict[UUID, WebSocket] = {}
        self.message_handler = MessageHandler(self)
        self._nats_subscription = None
        # Developer signaling connections: job_id -> WebSocket
        self.signaling_connections: Dict[str, WebSocket] = {}

    async def start(self) -> None:
        """Start the connection manager and NATS subscription."""
        nats = get_nats()

        # Subscribe to job assignments for workers on this dispatcher
        self._nats_subscription = await nats.subscribe_raw(
            f"jobs.assigned.{self.dispatcher_id}.*",
            self._handle_job_assignment,
        )

        logger.info(f"Dispatcher {self.dispatcher_id} started")

    async def stop(self) -> None:
        """Stop the connection manager and cleanup."""
        if self._nats_subscription:
            await self._nats_subscription.unsubscribe()

        # Disconnect all local connections
        for worker_id in list(self.local_connections.keys()):
            await self.disconnect(worker_id, "dispatcher_shutdown")

        logger.info(f"Dispatcher {self.dispatcher_id} stopped")

    async def connect(
        self,
        worker_id: UUID,
        websocket: WebSocket,
    ) -> Optional[WorkerSession]:
        """
        Accept a new WebSocket connection from a worker.

        Args:
            worker_id: The authenticated worker's ID
            websocket: The WebSocket connection

        Returns:
            WorkerSession if connection successful, None otherwise
        """
        # Accept the WebSocket connection
        await websocket.accept()

        # Check if worker exists and is active
        async with get_session() as db:
            result = await db.execute(
                select(Worker).where(
                    Worker.id == worker_id,
                    Worker.is_active == True,
                )
            )
            worker = result.scalar_one_or_none()

            if not worker:
                await websocket.close(code=4001, reason="Worker not found or inactive")
                return None

            # Check for existing session (reconnection)
            existing_session = await WorkerSession.load(worker_id)
            if existing_session:
                # If on different dispatcher, the old one will timeout
                logger.info(
                    f"Worker {worker_id} reconnecting "
                    f"(was on {existing_session.dispatcher_id})"
                )

            # Create new session
            session = WorkerSession(
                worker_id=worker_id,
                dispatcher_id=self.dispatcher_id,
                connected_at=datetime.utcnow(),
                last_heartbeat=datetime.utcnow(),
                is_available=False,
                supported_models=worker.supported_models or [],
                gpu_name=worker.gpu_name,
                gpu_vram_mb=worker.gpu_vram_mb,
                accepts_nsfw=worker.accepts_nsfw,
                max_resolution=worker.max_resolution,
                worker_type=worker.worker_type,
                supports_encryption=worker.supports_encryption,
            )
            await session.save()

            # Update worker online status
            worker.is_online = True
            await db.commit()

        # Store local connection
        self.local_connections[worker_id] = websocket

        logger.info(f"Worker {worker_id} connected to dispatcher {self.dispatcher_id}")

        # Send welcome message
        await self.send_to_worker(worker_id, {
            "type": "connected",
            "worker_id": str(worker_id),
            "dispatcher_id": self.dispatcher_id,
            "session_ttl": 60,
        })

        return session

    async def disconnect(self, worker_id: UUID, reason: str = "unknown") -> None:
        """
        Handle worker disconnection.

        Args:
            worker_id: The worker's ID
            reason: Reason for disconnection
        """
        # Remove local connection
        websocket = self.local_connections.pop(worker_id, None)
        if websocket:
            try:
                await websocket.close(code=1000, reason=reason)
            except Exception:
                pass  # Already closed

        # Load and delete session
        session = await WorkerSession.load(worker_id)
        if session:
            # If job was in progress, it will timeout and be reassigned
            await session.delete()

        # Update worker status in DB
        async with get_session() as db:
            result = await db.execute(
                select(Worker).where(Worker.id == worker_id)
            )
            worker = result.scalar_one_or_none()
            if worker:
                worker.is_online = False
                worker.is_available = False
                await db.commit()

        logger.info(f"Worker {worker_id} disconnected: {reason}")

    async def send_to_worker(
        self,
        worker_id: UUID,
        message: dict,
    ) -> bool:
        """
        Send a message to a worker.

        Args:
            worker_id: The worker's ID
            message: Message dict to send

        Returns:
            True if sent successfully, False otherwise
        """
        websocket = self.local_connections.get(worker_id)
        if not websocket:
            logger.warning(f"No local connection for worker {worker_id}")
            return False

        try:
            await websocket.send_json(message)
            return True
        except Exception as e:
            logger.error(f"Failed to send to worker {worker_id}: {e}")
            await self.disconnect(worker_id, "send_error")
            return False

    async def handle_connection(
        self,
        worker_id: UUID,
        websocket: WebSocket,
    ) -> None:
        """
        Main connection handler loop.

        Receives messages and routes to appropriate handlers.
        """
        session = await self.connect(worker_id, websocket)
        if not session:
            return

        try:
            while True:
                # Receive message
                data = await websocket.receive_json()

                # Handle the message
                response = await self.message_handler.handle_message(
                    worker_id,
                    session,
                    data,
                )

                # Send response if any
                if response:
                    await self.send_to_worker(worker_id, response)

        except WebSocketDisconnect:
            await self.disconnect(worker_id, "client_disconnect")
        except Exception as e:
            logger.error(f"Connection error for worker {worker_id}: {e}")
            await self.disconnect(worker_id, f"error: {str(e)}")

    async def _handle_job_assignment(self, msg) -> None:
        """
        Handle job assignment from NATS.

        Subject: jobs.assigned.{dispatcher_id}.{worker_id}
        """
        try:
            # Parse subject to get worker_id
            # Format: jobs.assigned.{dispatcher_id}.{worker_id}
            parts = msg.subject.split(".")
            if len(parts) < 4:
                logger.error(f"Invalid job assignment subject: {msg.subject}")
                return

            worker_id = UUID(parts[3])
            job_data = json.loads(msg.data.decode())

            # Forward to worker
            success = await self.send_to_worker(worker_id, {
                "type": "job_assignment",
                "data": job_data,
            })

            if success:
                logger.info(f"Forwarded job {job_data.get('job_id')} to worker {worker_id}")
            else:
                # Worker not connected, NAK so matcher can reassign
                logger.warning(f"Worker {worker_id} not connected for job assignment")

        except Exception as e:
            logger.error(f"Error handling job assignment: {e}")

    async def broadcast_to_available(
        self,
        message: dict,
        model: Optional[str] = None,
    ) -> int:
        """
        Broadcast message to all available workers.

        Args:
            message: Message to broadcast
            model: Optional model filter

        Returns:
            Number of workers that received the message
        """
        # Snapshot worker IDs first: send_to_worker() can call disconnect() on
        # failure, which mutates self.local_connections. Iterating the live dict
        # across awaits would raise "dictionary changed size during iteration".
        worker_ids = list(self.local_connections.keys())

        async def deliver(worker_id: UUID) -> bool:
            session = await WorkerSession.load(worker_id)
            if not session or not session.is_available:
                return False
            if model and model not in session.supported_models:
                return False
            return await self.send_to_worker(worker_id, message)

        results = await asyncio.gather(
            *(deliver(wid) for wid in worker_ids),
            return_exceptions=True,
        )
        return sum(1 for r in results if r is True)

    @property
    def connection_count(self) -> int:
        """Get number of local connections."""
        return len(self.local_connections)

    # =========================================================================
    # Developer Signaling Connection Management
    # =========================================================================

    def add_signaling_connection(
        self,
        job_id: str,
        websocket: WebSocket,
    ) -> None:
        """
        Add a developer signaling connection.

        Args:
            job_id: The job ID this signaling connection is for
            websocket: The WebSocket connection
        """
        self.signaling_connections[job_id] = websocket

    def remove_signaling_connection(self, job_id: str) -> None:
        """
        Remove a developer signaling connection.

        Args:
            job_id: The job ID to remove
        """
        self.signaling_connections.pop(job_id, None)

    async def relay_to_developer(
        self,
        job_id: str,
        message: dict,
    ) -> bool:
        """
        Relay a message to a developer via their signaling connection.

        If the developer is connected to a different dispatcher,
        publish via NATS for cross-instance routing.

        Args:
            job_id: The job ID for the signaling session
            message: Message dict to send

        Returns:
            True if sent successfully, False otherwise
        """
        # Check local signaling connections first
        websocket = self.signaling_connections.get(job_id)
        if websocket:
            try:
                await websocket.send_json(message)
                return True
            except Exception as e:
                logger.error(f"Failed to send signaling message for job {job_id}: {e}")
                self.remove_signaling_connection(job_id)
                return False

        # If not local, the developer might be on another dispatcher
        # Use Redis pub/sub for cross-dispatcher signaling
        redis = get_redis()
        channel = f"signaling:relay:{job_id}"
        await redis.set(
            channel,
            json.dumps(message),
            ttl=30,  # Short TTL for relay messages
        )

        logger.debug(f"Published signaling relay for job {job_id}")
        return True

    async def send_to_signaling(
        self,
        job_id: str,
        message: dict,
    ) -> bool:
        """
        Send a message to a developer's signaling WebSocket.

        Args:
            job_id: The job ID
            message: Message to send

        Returns:
            True if sent successfully, False otherwise
        """
        websocket = self.signaling_connections.get(job_id)
        if not websocket:
            logger.warning(f"No signaling connection for job {job_id}")
            return False

        try:
            await websocket.send_json(message)
            return True
        except Exception as e:
            logger.error(f"Failed to send signaling to job {job_id}: {e}")
            self.remove_signaling_connection(job_id)
            return False
