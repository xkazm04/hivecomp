"""
Worker selection algorithm for job matching.

Selects the best available worker based on:
1. Model support
2. Capability requirements (VRAM, resolution)
3. NSFW handling
4. Reputation score
5. Current load
"""

import logging
from typing import List, Optional
from uuid import UUID

from sqlalchemy import select

from shared.database import get_session
from shared.models import Worker
from shared.redis_client import get_redis
from shared.schemas.messages import JobPendingMessage

from services.dispatcher.session import WorkerSession

logger = logging.getLogger(__name__)


class WorkerSelector:
    """
    Selects the optimal worker for a job.

    Uses Redis for available worker queries and PostgreSQL
    for reputation and capability data.
    """

    def __init__(self):
        self._reputation_cache: dict[UUID, int] = {}

    async def refresh_reputation_cache(self) -> None:
        """Refresh worker reputation scores from database."""
        async with get_session() as db:
            result = await db.execute(
                select(Worker.id, Worker.reputation_score).where(
                    Worker.is_active == True
                )
            )
            for worker_id, score in result:
                self._reputation_cache[worker_id] = score

        logger.debug(f"Refreshed reputation cache: {len(self._reputation_cache)} workers")

    async def find_best_worker(
        self,
        job: JobPendingMessage,
    ) -> Optional[WorkerSession]:
        """
        Find the best available worker for a job.

        Args:
            job: The job to match

        Returns:
            WorkerSession of the best match, or None if no workers available
        """
        # Get all available workers from Redis
        redis = get_redis()
        available_sessions = await redis.get_available_workers(model=job.model)

        if not available_sessions:
            logger.debug(f"No workers available for model {job.model}")
            return None

        logger.debug(f"Found {len(available_sessions)} available workers for model {job.model}")

        # Filter by capabilities
        candidates = []
        for session in available_sessions:
            # Check NSFW capability
            if job.is_nsfw and not getattr(session, 'accepts_nsfw', False):
                continue

            # Check VRAM requirement (approximate)
            min_vram = self._estimate_vram_requirement(job)
            gpu_vram = getattr(session, 'gpu_vram_mb', None)
            if gpu_vram and gpu_vram < min_vram:
                continue

            # Check resolution capability
            max_dim = max(job.width, job.height)
            max_res = getattr(session, 'max_resolution', None)
            if max_res and max_res < max_dim:
                continue

            # Convert to WorkerSession for compatibility
            worker_session = WorkerSession(
                worker_id=UUID(session.worker_id),
                dispatcher_id=session.dispatcher_id,
                connected_at=session.connected_at,
                last_heartbeat=session.last_heartbeat,
                is_available=session.is_available,
                supported_models=session.supported_models,
                current_job_id=UUID(session.current_job_id) if session.current_job_id else None,
            )
            candidates.append(worker_session)

        if not candidates:
            logger.debug(f"No suitable workers for job {job.job_id}")
            return None

        # Sort by reputation (highest first)
        candidates.sort(
            key=lambda s: self._reputation_cache.get(s.worker_id, 0),
            reverse=True,
        )

        best = candidates[0]
        logger.info(
            f"Selected worker {best.worker_id} for job {job.job_id} "
            f"(reputation: {self._reputation_cache.get(best.worker_id, 0)})"
        )

        return best

    def _estimate_vram_requirement(self, job: JobPendingMessage) -> int:
        """
        Estimate VRAM requirement in MB for a job.

        This is a rough estimate based on model and resolution.
        """
        base_vram = {
            "flux-dev": 24000,
            "flux-schnell": 16000,
            "sdxl-turbo": 8000,
            "sdxl-1.0": 8000,
            "sd-1.5": 4000,
            "sd-2.1": 6000,
        }

        model_vram = base_vram.get(job.model, 8000)

        # Add for higher resolutions
        pixels = job.width * job.height
        if pixels > 1024 * 1024:
            model_vram = int(model_vram * 1.5)
        elif pixels > 512 * 512:
            model_vram = int(model_vram * 1.2)

        return model_vram


class LoadBalancer:
    """
    Load balancing strategies for worker selection.

    Can be extended with different strategies:
    - Round-robin
    - Least connections
    - Weighted by reputation
    - Geographic proximity
    """

    @staticmethod
    async def select_round_robin(
        candidates: List[WorkerSession],
        job_id: str,
    ) -> Optional[WorkerSession]:
        """
        Simple round-robin selection.

        Uses job_id hash for deterministic selection.
        """
        if not candidates:
            return None

        index = hash(job_id) % len(candidates)
        return candidates[index]

    @staticmethod
    async def select_least_load(
        candidates: List[WorkerSession],
    ) -> Optional[WorkerSession]:
        """
        Select worker with lowest current load.

        Currently based on whether they're processing a job.
        Could be extended with queue depth tracking.
        """
        if not candidates:
            return None

        # Prefer workers not currently processing
        idle = [c for c in candidates if not c.current_job_id]
        if idle:
            return idle[0]

        return candidates[0]

    @staticmethod
    async def select_by_reputation(
        candidates: List[WorkerSession],
        reputation_cache: dict[UUID, int],
    ) -> Optional[WorkerSession]:
        """
        Select worker with highest reputation.
        """
        if not candidates:
            return None

        candidates.sort(
            key=lambda s: reputation_cache.get(s.worker_id, 0),
            reverse=True,
        )
        return candidates[0]
