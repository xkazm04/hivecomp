"""
WebSocket gateway and handler tests.
"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4
from datetime import datetime

from app.ws.gateway import ConnectionManager
from app.ws.handlers import MessageHandler


class TestConnectionManager:
    """Tests for WebSocket ConnectionManager."""

    @pytest.fixture
    def manager(self):
        """Create a fresh ConnectionManager for each test."""
        return ConnectionManager()

    @pytest.fixture
    def mock_websocket(self):
        """Create a mock WebSocket."""
        ws = AsyncMock()
        ws.accept = AsyncMock()
        ws.send_json = AsyncMock()
        ws.close = AsyncMock()
        return ws

    @pytest.mark.asyncio
    async def test_connect(self, manager, mock_websocket):
        """Test connecting a worker."""
        worker_id = uuid4()

        await manager.connect(worker_id, mock_websocket)

        mock_websocket.accept.assert_called_once()
        assert worker_id in manager.active_connections
        assert manager.active_connections[worker_id] == mock_websocket

    def test_disconnect(self, manager, mock_websocket):
        """Test disconnecting a worker."""
        worker_id = uuid4()
        manager.active_connections[worker_id] = mock_websocket

        manager.disconnect(worker_id)

        assert worker_id not in manager.active_connections

    def test_disconnect_nonexistent(self, manager):
        """Test disconnecting a worker that isn't connected."""
        worker_id = uuid4()
        # Should not raise
        manager.disconnect(worker_id)

    @pytest.mark.asyncio
    async def test_send_to_worker_success(self, manager, mock_websocket):
        """Test sending message to connected worker."""
        worker_id = uuid4()
        manager.active_connections[worker_id] = mock_websocket
        message = {"type": "test", "data": "hello"}

        result = await manager.send_to_worker(worker_id, message)

        assert result is True
        mock_websocket.send_json.assert_called_once_with(message)

    @pytest.mark.asyncio
    async def test_send_to_worker_not_connected(self, manager):
        """Test sending message to disconnected worker."""
        worker_id = uuid4()
        message = {"type": "test", "data": "hello"}

        result = await manager.send_to_worker(worker_id, message)

        assert result is False

    @pytest.mark.asyncio
    async def test_send_to_worker_exception(self, manager, mock_websocket):
        """Test sending message when WebSocket raises exception."""
        worker_id = uuid4()
        mock_websocket.send_json.side_effect = Exception("Connection closed")
        manager.active_connections[worker_id] = mock_websocket
        message = {"type": "test", "data": "hello"}

        result = await manager.send_to_worker(worker_id, message)

        assert result is False

    @pytest.mark.asyncio
    async def test_broadcast(self, manager):
        """Test broadcasting message to all workers."""
        ws1 = AsyncMock()
        ws2 = AsyncMock()
        worker1 = uuid4()
        worker2 = uuid4()

        manager.active_connections[worker1] = ws1
        manager.active_connections[worker2] = ws2

        message = {"type": "announcement", "data": "hello all"}
        await manager.broadcast(message)

        ws1.send_json.assert_called_once_with(message)
        ws2.send_json.assert_called_once_with(message)

    @pytest.mark.asyncio
    async def test_broadcast_cleans_up_disconnected(self, manager):
        """Test that broadcast removes workers that fail to receive."""
        ws1 = AsyncMock()
        ws2 = AsyncMock()
        ws2.send_json.side_effect = Exception("Disconnected")
        worker1 = uuid4()
        worker2 = uuid4()

        manager.active_connections[worker1] = ws1
        manager.active_connections[worker2] = ws2

        await manager.broadcast({"type": "test"})

        assert worker1 in manager.active_connections
        assert worker2 not in manager.active_connections

    def test_get_online_workers(self, manager):
        """Test getting list of online workers."""
        worker1 = uuid4()
        worker2 = uuid4()
        ws = AsyncMock()

        manager.active_connections[worker1] = ws
        manager.active_connections[worker2] = ws

        online = manager.get_online_workers()

        assert len(online) == 2
        assert worker1 in online
        assert worker2 in online

    def test_is_worker_online(self, manager, mock_websocket):
        """Test checking if worker is online."""
        worker_id = uuid4()
        other_worker = uuid4()
        manager.active_connections[worker_id] = mock_websocket

        assert manager.is_worker_online(worker_id) is True
        assert manager.is_worker_online(other_worker) is False


class TestMessageHandler:
    """Tests for WebSocket MessageHandler."""

    @pytest.fixture
    def mock_manager(self):
        """Create a mock ConnectionManager."""
        return MagicMock()

    @pytest.fixture
    def mock_websocket(self):
        """Create a mock WebSocket."""
        ws = AsyncMock()
        ws.send_json = AsyncMock()
        ws.close = AsyncMock()
        return ws

    @pytest.fixture
    def handler(self, mock_manager):
        """Create a MessageHandler for testing."""
        worker_id = uuid4()
        return MessageHandler(worker_id, mock_manager)

    @pytest.mark.asyncio
    async def test_handle_unknown_message_type(self, handler, mock_websocket):
        """Test handling unknown message type."""
        data = {"type": "unknown_type", "data": "test"}

        await handler.handle_message(data, mock_websocket)

        mock_websocket.send_json.assert_called_once()
        call_args = mock_websocket.send_json.call_args[0][0]
        assert call_args["type"] == "error"
        assert "Unknown message type" in call_args["message"]

    @pytest.mark.asyncio
    @patch("app.ws.handlers.get_redis")
    async def test_handle_heartbeat(self, mock_get_redis, handler, mock_websocket):
        """Test handling heartbeat message."""
        mock_redis = AsyncMock()
        mock_get_redis.return_value = mock_redis

        data = {
            "type": "heartbeat",
            "is_available": True,
            "current_load": 50,
        }

        await handler.handle_heartbeat(data, mock_websocket)

        # Verify Redis was updated
        mock_redis.hset.assert_called_once()
        mock_redis.expire.assert_called_once()

        # Verify acknowledgment was sent
        mock_websocket.send_json.assert_called_once()
        call_args = mock_websocket.send_json.call_args[0][0]
        assert call_args["type"] == "heartbeat_ack"
        assert "timestamp" in call_args

    @pytest.mark.asyncio
    @patch("app.ws.handlers.get_redis")
    async def test_handle_status_update(self, mock_get_redis, handler, mock_websocket):
        """Test handling status update message."""
        mock_redis = AsyncMock()
        mock_get_redis.return_value = mock_redis

        data = {
            "type": "status_update",
            "is_available": False,
            "supported_models": ["sd-1.5", "sdxl-base"],
        }

        # Mock database operations
        with patch("app.ws.handlers.async_session_maker") as mock_session_maker:
            mock_session = AsyncMock()
            mock_session.__aenter__ = AsyncMock(return_value=mock_session)
            mock_session.__aexit__ = AsyncMock()
            mock_session.get = AsyncMock(return_value=None)  # Worker not found
            mock_session_maker.return_value = mock_session

            await handler.handle_status_update(data, mock_websocket)

        # Verify Redis was updated
        mock_redis.hset.assert_called_once()

        # Verify acknowledgment was sent
        mock_websocket.send_json.assert_called_once()
        call_args = mock_websocket.send_json.call_args[0][0]
        assert call_args["type"] == "status_ack"
        assert call_args["status"] == "updated"

    @pytest.mark.asyncio
    @patch("app.ws.handlers.get_redis")
    async def test_handle_job_progress(self, mock_get_redis, handler, mock_websocket):
        """Test handling job progress message."""
        mock_redis = AsyncMock()
        mock_get_redis.return_value = mock_redis
        job_id = str(uuid4())

        data = {
            "type": "job_progress",
            "job_id": job_id,
            "progress": 50,
            "stage": "generating",
        }

        await handler.handle_job_progress(data, mock_websocket)

        # Verify Redis was updated with progress
        mock_redis.hset.assert_called_once()
        call_args = mock_redis.hset.call_args
        assert f"job:{job_id}:progress" in call_args[0]
        mock_redis.expire.assert_called_once()

    @pytest.mark.asyncio
    @patch("app.ws.handlers.get_redis")
    async def test_handle_job_progress_no_job_id(self, mock_get_redis, handler, mock_websocket):
        """Test handling job progress without job_id."""
        mock_redis = AsyncMock()
        mock_get_redis.return_value = mock_redis

        data = {
            "type": "job_progress",
            "progress": 50,
        }

        await handler.handle_job_progress(data, mock_websocket)

        # Should return early without updating Redis
        mock_redis.hset.assert_not_called()

    @pytest.mark.asyncio
    async def test_handle_job_started(self, handler, mock_websocket):
        """Test handling job started message."""
        job_id = str(uuid4())

        data = {
            "type": "job_started",
            "job_id": job_id,
        }

        # Mock database operations
        with patch("app.ws.handlers.async_session_maker") as mock_session_maker:
            mock_session = AsyncMock()
            mock_session.__aenter__ = AsyncMock(return_value=mock_session)
            mock_session.__aexit__ = AsyncMock()
            mock_session.get = AsyncMock(return_value=None)  # Job not found
            mock_session.commit = AsyncMock()
            mock_session_maker.return_value = mock_session

            await handler.handle_job_started(data, mock_websocket)

        # Verify acknowledgment was sent
        mock_websocket.send_json.assert_called_once()
        call_args = mock_websocket.send_json.call_args[0][0]
        assert call_args["type"] == "job_started_ack"
        assert call_args["job_id"] == job_id

    @pytest.mark.asyncio
    async def test_handle_job_started_no_job_id(self, handler, mock_websocket):
        """Test handling job started without job_id."""
        data = {"type": "job_started"}

        await handler.handle_job_started(data, mock_websocket)

        # Should return early without sending response
        mock_websocket.send_json.assert_not_called()

    def test_handler_initializes_last_heartbeat(self, mock_manager):
        """Test that handler initializes last_heartbeat."""
        worker_id = uuid4()
        before = datetime.utcnow()

        handler = MessageHandler(worker_id, mock_manager)

        assert handler.last_heartbeat >= before
        assert handler.worker_id == worker_id
        assert handler.manager == mock_manager
