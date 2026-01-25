"""
NATS JetStream client wrapper for reliable messaging.
"""

import asyncio
import json
import logging
from typing import Any, Callable, Optional
from uuid import UUID

import nats
from nats.js import JetStreamContext
from nats.js.api import ConsumerConfig, DeliverPolicy, AckPolicy, StreamConfig, RetentionPolicy, StorageType
from pydantic import BaseModel

from shared.config import get_settings
from shared.constants import NATS_STREAMS

logger = logging.getLogger(__name__)
settings = get_settings()


class NatsClient:
    """
    NATS JetStream client with connection management and helpers.

    Provides:
    - Automatic reconnection
    - JetStream stream/consumer management
    - Typed message publishing
    - Consumer group support
    """

    def __init__(self):
        self._nc: Optional[nats.NATS] = None
        self._js: Optional[JetStreamContext] = None
        self._subscriptions: list = []

    @property
    def is_connected(self) -> bool:
        return self._nc is not None and self._nc.is_connected

    async def connect(self) -> None:
        """Connect to NATS server and initialize JetStream."""
        options = {
            "servers": [settings.nats_url],
            "reconnect_time_wait": 2,
            "max_reconnect_attempts": -1,  # Unlimited
            "error_cb": self._error_callback,
            "disconnected_cb": self._disconnected_callback,
            "reconnected_cb": self._reconnected_callback,
        }

        if settings.nats_user and settings.nats_password:
            options["user"] = settings.nats_user
            options["password"] = settings.nats_password

        logger.info(f"Connecting to NATS at {settings.nats_url}")
        self._nc = await nats.connect(**options)
        self._js = self._nc.jetstream()
        logger.info("Connected to NATS and initialized JetStream")

        # Ensure streams exist
        await self._ensure_streams()

    async def close(self) -> None:
        """Close NATS connection."""
        if self._nc:
            for sub in self._subscriptions:
                try:
                    await sub.unsubscribe()
                except Exception as e:
                    logger.warning(f"Error unsubscribing: {e}")

            await self._nc.drain()
            self._nc = None
            self._js = None
            logger.info("NATS connection closed")

    async def _ensure_streams(self) -> None:
        """Create streams if they don't exist."""
        retention_map = {
            "limits": RetentionPolicy.LIMITS,
            "workqueue": RetentionPolicy.WORK_QUEUE,
            "interest": RetentionPolicy.INTEREST,
        }
        storage_map = {
            "file": StorageType.FILE,
            "memory": StorageType.MEMORY,
        }
        for stream_name, config in NATS_STREAMS.items():
            try:
                await self._js.stream_info(stream_name)
                logger.debug(f"Stream {stream_name} exists")
            except nats.js.errors.NotFoundError:
                logger.info(f"Creating stream {stream_name}")
                retention_str = config.get("retention", "limits")
                storage_str = config.get("storage", "file")
                await self._js.add_stream(
                    StreamConfig(
                        name=config["name"],
                        subjects=config["subjects"],
                        retention=retention_map.get(retention_str, RetentionPolicy.LIMITS),
                        max_msgs=config.get("max_msgs", 100000),
                        max_age=config.get("max_age", 86400_000_000_000),
                        storage=storage_map.get(storage_str, StorageType.FILE),
                    )
                )

    async def publish(
        self,
        subject: str,
        data: BaseModel | dict | str | bytes,
        headers: Optional[dict] = None,
    ) -> None:
        """
        Publish a message to a subject.

        Args:
            subject: NATS subject (e.g., "jobs.pending.sdxl-turbo")
            data: Message payload (Pydantic model, dict, string, or bytes)
            headers: Optional message headers
        """
        if not self._js:
            raise RuntimeError("NATS not connected")

        if isinstance(data, BaseModel):
            payload = data.model_dump_json().encode()
        elif isinstance(data, dict):
            payload = json.dumps(data).encode()
        elif isinstance(data, str):
            payload = data.encode()
        else:
            payload = data

        ack = await self._js.publish(subject, payload, headers=headers)
        logger.debug(f"Published to {subject}, stream={ack.stream}, seq={ack.seq}")

    async def subscribe(
        self,
        subject: str,
        callback: Callable,
        queue: Optional[str] = None,
        durable: Optional[str] = None,
        deliver_policy: DeliverPolicy = DeliverPolicy.ALL,
        ack_wait: int = 30,
        max_deliver: int = 3,
    ):
        """
        Subscribe to a subject with JetStream.

        Args:
            subject: Subject pattern (e.g., "jobs.pending.*")
            callback: Async function to handle messages
            queue: Queue group name for load balancing
            durable: Durable consumer name
            deliver_policy: Message delivery policy
            ack_wait: Seconds to wait for ACK
            max_deliver: Max delivery attempts before dead-letter
        """
        if not self._js:
            raise RuntimeError("NATS not connected")

        config = ConsumerConfig(
            deliver_policy=deliver_policy,
            ack_policy=AckPolicy.EXPLICIT,
            ack_wait=ack_wait,
            max_deliver=max_deliver,
        )

        sub = await self._js.subscribe(
            subject,
            cb=callback,
            queue=queue,
            durable=durable,
            config=config,
        )
        self._subscriptions.append(sub)
        logger.info(f"Subscribed to {subject} (queue={queue}, durable={durable})")
        return sub

    async def pull_subscribe(
        self,
        subject: str,
        durable: str,
        batch: int = 10,
        timeout: float = 5.0,
    ):
        """
        Create a pull-based subscription for batch processing.

        Returns an async iterator of message batches.
        """
        if not self._js:
            raise RuntimeError("NATS not connected")

        psub = await self._js.pull_subscribe(subject, durable=durable)
        self._subscriptions.append(psub)
        return psub

    async def subscribe_raw(
        self,
        subject: str,
        callback: Callable,
        queue: Optional[str] = None,
    ):
        """
        Subscribe to a subject using raw NATS (not JetStream).

        Args:
            subject: Subject pattern (e.g., "jobs.assigned.*")
            callback: Async function to handle messages
            queue: Optional queue group name
        """
        if not self._nc:
            raise RuntimeError("NATS not connected")

        sub = await self._nc.subscribe(subject, cb=callback, queue=queue or "")
        self._subscriptions.append(sub)
        logger.info(f"Subscribed (raw) to {subject}")
        return sub

    async def publish_raw(
        self,
        subject: str,
        data: dict | str | bytes,
        headers: Optional[dict] = None,
    ) -> None:
        """
        Publish a message using raw NATS (not JetStream).

        Args:
            subject: NATS subject
            data: Message payload (dict, string, or bytes)
            headers: Optional message headers
        """
        if not self._nc:
            raise RuntimeError("NATS not connected")

        if isinstance(data, dict):
            payload = json.dumps(data).encode()
        elif isinstance(data, str):
            payload = data.encode()
        else:
            payload = data

        await self._nc.publish(subject, payload, headers=headers)
        logger.debug(f"Published (raw) to {subject}")

    async def subscribe_consumer_group(
        self,
        stream: str,
        subject: str,
        consumer_name: str,
        callback: Callable,
    ):
        """
        Subscribe to a JetStream consumer group.

        Args:
            stream: Stream name
            subject: Subject filter
            consumer_name: Durable consumer name (shared across group)
            callback: Async function to handle messages
        """
        if not self._js:
            raise RuntimeError("NATS not connected")

        config = ConsumerConfig(
            deliver_policy=DeliverPolicy.ALL,
            ack_policy=AckPolicy.EXPLICIT,
            ack_wait=30,
            max_deliver=5,
        )

        sub = await self._js.subscribe(
            subject,
            cb=callback,
            durable=consumer_name,
            config=config,
        )
        self._subscriptions.append(sub)
        logger.info(f"Subscribed to consumer group {consumer_name} on {subject}")
        return sub

    # Callback handlers
    async def _error_callback(self, e: Exception) -> None:
        logger.error(f"NATS error: {e}")

    async def _disconnected_callback(self) -> None:
        logger.warning("NATS disconnected")

    async def _reconnected_callback(self) -> None:
        logger.info("NATS reconnected")


# Global client instance
_nats_client: Optional[NatsClient] = None


def get_nats() -> NatsClient:
    """Get the global NATS client instance."""
    global _nats_client
    if _nats_client is None:
        _nats_client = NatsClient()
    return _nats_client


async def init_nats() -> NatsClient:
    """Initialize and connect the global NATS client."""
    client = get_nats()
    if not client.is_connected:
        await client.connect()
    return client


async def close_nats() -> None:
    """Close the global NATS client."""
    global _nats_client
    if _nats_client:
        await _nats_client.close()
        _nats_client = None
