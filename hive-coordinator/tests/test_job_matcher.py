"""
Job matcher service tests.
"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4
from datetime import datetime

from app.services.job_matcher import JobMatcher, get_job_matcher
from app.models.job import JobStatus


class TestJobMatcher:
    """Tests for JobMatcher service."""

    @pytest.fixture
    def matcher(self):
        """Create a fresh JobMatcher for each test."""
        return JobMatcher()

    @pytest.fixture
    def mock_job(self):
        """Create a mock job."""
        job = MagicMock()
        job.id = uuid4()
        job.model = "sdxl-turbo"
        job.status = JobStatus.PENDING
        job.is_nsfw = False
        job.width = 512
        job.height = 512
        job.steps = 4
        job.cfg_scale = 7.0
        job.sampler = "euler"
        job.developer_pubkey = "test_pubkey"
        job.payload_url = None
        job.callback_url = None
        return job

    @pytest.fixture
    def mock_worker(self):
        """Create a mock worker."""
        worker = MagicMock()
        worker.id = uuid4()
        worker.is_active = True
        worker.is_online = True
        worker.is_available = True
        worker.supported_models = ["sdxl-turbo", "sd-1.5"]
        worker.accepts_nsfw = False
        worker.reputation_score = 500
        worker.avg_generation_time_ms = 5000
        return worker

    @pytest.mark.asyncio
    async def test_match_job_not_found(self, matcher):
        """Test matching when job doesn't exist."""
        job_id = uuid4()

        with patch("app.services.job_matcher.async_session_maker") as mock_session_maker:
            mock_session = AsyncMock()
            mock_session.__aenter__ = AsyncMock(return_value=mock_session)
            mock_session.__aexit__ = AsyncMock()
            mock_session.get = AsyncMock(return_value=None)
            mock_session_maker.return_value = mock_session

            result = await matcher.match_job(job_id)

        assert result is None

    @pytest.mark.asyncio
    async def test_match_job_not_pending(self, matcher, mock_job):
        """Test matching when job is not pending."""
        mock_job.status = JobStatus.PROCESSING

        with patch("app.services.job_matcher.async_session_maker") as mock_session_maker:
            mock_session = AsyncMock()
            mock_session.__aenter__ = AsyncMock(return_value=mock_session)
            mock_session.__aexit__ = AsyncMock()
            mock_session.get = AsyncMock(return_value=mock_job)
            mock_session_maker.return_value = mock_session

            result = await matcher.match_job(mock_job.id)

        assert result is None

    @pytest.mark.asyncio
    @patch("app.services.job_matcher.get_redis")
    async def test_match_job_no_workers_available(self, mock_get_redis, matcher, mock_job):
        """Test matching when no workers are available."""
        mock_redis = AsyncMock()
        mock_get_redis.return_value = mock_redis

        with patch("app.services.job_matcher.async_session_maker") as mock_session_maker:
            mock_session = AsyncMock()
            mock_session.__aenter__ = AsyncMock(return_value=mock_session)
            mock_session.__aexit__ = AsyncMock()
            mock_session.get = AsyncMock(return_value=mock_job)

            # Mock query to return no workers
            mock_result = MagicMock()
            mock_result.scalars.return_value.all.return_value = []
            mock_session.execute = AsyncMock(return_value=mock_result)

            mock_session_maker.return_value = mock_session

            result = await matcher.match_job(mock_job.id)

        # Job should be re-queued
        mock_redis.rpush.assert_called_once_with("job_queue", str(mock_job.id))
        assert result is None

    @pytest.mark.asyncio
    @patch("app.services.job_matcher.get_redis")
    async def test_match_job_success(self, mock_get_redis, matcher, mock_job, mock_worker):
        """Test successful job matching."""
        mock_redis = AsyncMock()
        mock_get_redis.return_value = mock_redis

        with patch("app.services.job_matcher.async_session_maker") as mock_session_maker:
            mock_session = AsyncMock()
            mock_session.__aenter__ = AsyncMock(return_value=mock_session)
            mock_session.__aexit__ = AsyncMock()
            mock_session.get = AsyncMock(return_value=mock_job)
            mock_session.commit = AsyncMock()

            # Mock query to return one worker
            mock_result = MagicMock()
            mock_result.scalars.return_value.all.return_value = [mock_worker]
            mock_session.execute = AsyncMock(return_value=mock_result)

            mock_session_maker.return_value = mock_session

            # Mock WebSocket dispatch
            with patch.object(matcher, "_dispatch_to_worker", new_callable=AsyncMock) as mock_dispatch:
                mock_dispatch.return_value = True

                result = await matcher.match_job(mock_job.id)

        # Job should be assigned to worker
        assert result == mock_worker.id
        assert mock_job.worker_id == mock_worker.id
        assert mock_job.status == JobStatus.ASSIGNED
        mock_dispatch.assert_called_once()

    @pytest.mark.asyncio
    async def test_dispatch_to_worker(self, matcher, mock_job):
        """Test dispatching job to worker via WebSocket."""
        worker_id = uuid4()

        with patch("app.services.job_matcher.get_connection_manager") as mock_get_manager:
            mock_manager = MagicMock()
            mock_manager.send_to_worker = AsyncMock(return_value=True)
            mock_get_manager.return_value = mock_manager

            result = await matcher._dispatch_to_worker(worker_id, mock_job)

        assert result is True
        mock_manager.send_to_worker.assert_called_once()

        # Verify message format
        call_args = mock_manager.send_to_worker.call_args[0]
        assert call_args[0] == worker_id
        message = call_args[1]
        assert message["type"] == "job_assigned"
        assert message["job"]["job_id"] == str(mock_job.id)
        assert message["job"]["model"] == mock_job.model

    @pytest.mark.asyncio
    async def test_dispatch_to_worker_offline(self, matcher, mock_job):
        """Test dispatching to offline worker."""
        worker_id = uuid4()

        with patch("app.services.job_matcher.get_connection_manager") as mock_get_manager:
            mock_manager = MagicMock()
            mock_manager.send_to_worker = AsyncMock(return_value=False)
            mock_get_manager.return_value = mock_manager

            result = await matcher._dispatch_to_worker(worker_id, mock_job)

        assert result is False

    def test_stop_matcher(self, matcher):
        """Test stopping the matcher."""
        matcher._running = True

        matcher.stop()

        assert matcher._running is False

    @pytest.mark.asyncio
    @patch("app.services.job_matcher.get_redis")
    async def test_matching_loop_processes_job(self, mock_get_redis, matcher):
        """Test that matching loop processes jobs from queue."""
        job_id = uuid4()
        mock_redis = AsyncMock()
        mock_redis.brpop = AsyncMock(side_effect=[
            ("job_queue", str(job_id).encode()),  # First call returns job
            None,  # Second call stops loop
        ])
        mock_get_redis.return_value = mock_redis

        # Mock match_job to stop the loop after one iteration
        async def match_and_stop(jid):
            matcher.stop()
            return None

        with patch.object(matcher, "match_job", side_effect=match_and_stop) as mock_match:
            await matcher.run_matching_loop()

        mock_match.assert_called_once_with(job_id)


class TestGetJobMatcher:
    """Tests for get_job_matcher singleton."""

    def test_get_job_matcher_returns_instance(self):
        """Test that get_job_matcher returns a JobMatcher instance."""
        # Reset global instance
        import app.services.job_matcher as jm
        jm._matcher = None

        matcher = get_job_matcher()

        assert isinstance(matcher, JobMatcher)

    def test_get_job_matcher_singleton(self):
        """Test that get_job_matcher returns the same instance."""
        matcher1 = get_job_matcher()
        matcher2 = get_job_matcher()

        assert matcher1 is matcher2


class TestJobMatcherSelection:
    """Tests for worker selection logic."""

    @pytest.mark.asyncio
    @patch("app.services.job_matcher.get_redis")
    async def test_selects_highest_reputation_worker(self, mock_get_redis):
        """Test that matcher selects worker with highest reputation."""
        matcher = JobMatcher()
        mock_redis = AsyncMock()
        mock_get_redis.return_value = mock_redis

        mock_job = MagicMock()
        mock_job.id = uuid4()
        mock_job.model = "sdxl-turbo"
        mock_job.status = JobStatus.PENDING
        mock_job.is_nsfw = False

        # Create workers with different reputations
        worker1 = MagicMock()
        worker1.id = uuid4()
        worker1.reputation_score = 300

        worker2 = MagicMock()
        worker2.id = uuid4()
        worker2.reputation_score = 800

        worker3 = MagicMock()
        worker3.id = uuid4()
        worker3.reputation_score = 500

        # Mock returns workers sorted by reputation (as query should do)
        workers_sorted = [worker2, worker3, worker1]

        with patch("app.services.job_matcher.async_session_maker") as mock_session_maker:
            mock_session = AsyncMock()
            mock_session.__aenter__ = AsyncMock(return_value=mock_session)
            mock_session.__aexit__ = AsyncMock()
            mock_session.get = AsyncMock(return_value=mock_job)
            mock_session.commit = AsyncMock()

            mock_result = MagicMock()
            mock_result.scalars.return_value.all.return_value = workers_sorted
            mock_session.execute = AsyncMock(return_value=mock_result)

            mock_session_maker.return_value = mock_session

            with patch.object(matcher, "_dispatch_to_worker", new_callable=AsyncMock) as mock_dispatch:
                mock_dispatch.return_value = True

                result = await matcher.match_job(mock_job.id)

        # Should select worker2 (highest reputation)
        assert result == worker2.id
        assert mock_job.worker_id == worker2.id

    @pytest.mark.asyncio
    @patch("app.services.job_matcher.get_redis")
    async def test_nsfw_filter(self, mock_get_redis):
        """Test that NSFW jobs only match with workers accepting NSFW."""
        matcher = JobMatcher()
        mock_redis = AsyncMock()
        mock_get_redis.return_value = mock_redis

        mock_job = MagicMock()
        mock_job.id = uuid4()
        mock_job.model = "sdxl-turbo"
        mock_job.status = JobStatus.PENDING
        mock_job.is_nsfw = True  # NSFW job

        # Worker that accepts NSFW
        nsfw_worker = MagicMock()
        nsfw_worker.id = uuid4()
        nsfw_worker.accepts_nsfw = True
        nsfw_worker.reputation_score = 500

        with patch("app.services.job_matcher.async_session_maker") as mock_session_maker:
            mock_session = AsyncMock()
            mock_session.__aenter__ = AsyncMock(return_value=mock_session)
            mock_session.__aexit__ = AsyncMock()
            mock_session.get = AsyncMock(return_value=mock_job)
            mock_session.commit = AsyncMock()

            mock_result = MagicMock()
            mock_result.scalars.return_value.all.return_value = [nsfw_worker]
            mock_session.execute = AsyncMock(return_value=mock_result)

            mock_session_maker.return_value = mock_session

            with patch.object(matcher, "_dispatch_to_worker", new_callable=AsyncMock) as mock_dispatch:
                mock_dispatch.return_value = True

                result = await matcher.match_job(mock_job.id)

        assert result == nsfw_worker.id
