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

from sqlalchemy import func, select

from shared.database import get_session
from shared.models import Worker
from shared.redis_client import get_redis
from shared.schemas.messages import JobPendingMessage

from services.dispatcher.session import WorkerSession

logger = logging.getLogger(__name__)

# Rarity floor — never report 0% even if no workers hold a badge yet, so
# the UI can still render a "<X%" pill instead of a confusing "0%".
_MIN_RARITY_PERCENT = 0.1

# Achievement unlock thresholds, mirrored from
# hive/src/types/reputation/constants.ts. The matcher only needs the stat
# field and the requirement; it computes rarity by counting workers whose
# reputation row crosses the threshold.
#
# Kept here (not imported) because the coordinator currently has no shared
# achievement registry — promoting one is a larger refactor and out of scope
# for the featured-achievement-showcase feature. When that registry exists,
# this list should be removed in favor of the shared source.
_ACHIEVEMENT_THRESHOLDS: list[tuple[str, str, float]] = [
    ("jobs_100", "total_jobs_completed", 100),
    ("jobs_500", "total_jobs_completed", 500),
    ("jobs_1000", "total_jobs_completed", 1000),
    ("jobs_5000", "total_jobs_completed", 5000),
    ("jobs_10000", "total_jobs_completed", 10000),
    # Reputation-derived tiers (proxy for uptime / quality / streak achievements,
    # since the coordinator doesn't track those granularly yet).
    ("uptime_90", "reputation_score", 400),
    ("uptime_95", "reputation_score", 550),
    ("uptime_99", "reputation_score", 700),
    ("uptime_999", "reputation_score", 850),
    ("quality_95", "reputation_score", 500),
    ("quality_99", "reputation_score", 700),
    ("quality_999", "reputation_score", 900),
]


class WorkerSelector:
    """
    Selects the optimal worker for a job.

    Uses Redis for available worker queries and PostgreSQL
    for reputation and capability data.
    """

    def __init__(self):
        self._reputation_cache: dict[UUID, int] = {}
        # achievement_id -> rarity percent (0-100). Populated by
        # refresh_reputation_cache(); read by the public-profile API to
        # power the rarity badges and auto-suggest pins.
        self._achievement_rarity: dict[str, float] = {}

    @property
    def achievement_rarity(self) -> dict[str, float]:
        """Snapshot of achievement_id -> rarity percent (held by N% of active workers)."""
        return dict(self._achievement_rarity)

    async def refresh_reputation_cache(self) -> None:
        """Refresh worker reputation scores and achievement rarity from database.

        The cache is rebuilt from scratch into a new dict and atomically swapped
        in, so workers that become inactive, get deleted, or have their score
        reset are evicted on the next refresh. Never mutate the existing dict
        in-place (e.g. ``self._reputation_cache[worker_id] = score``) — that
        would leak stale entries for deactivated workers and let them keep
        winning matches on a cached high score.
        """
        async with get_session() as db:
            result = await db.execute(
                select(Worker.id, Worker.reputation_score).where(
                    Worker.is_active == True
                )
            )
            new_cache: dict[UUID, int] = {worker_id: score for worker_id, score in result}

            # Aggregate achievement unlock counts in the same transaction so
            # rarity is consistent with the reputation snapshot.
            total_workers = await db.execute(
                select(func.count(Worker.id)).where(Worker.is_active == True)
            )
            total = total_workers.scalar() or 0
            rarity: dict[str, float] = {}
            if total > 0:
                for achievement_id, field, threshold in _ACHIEVEMENT_THRESHOLDS:
                    column = getattr(Worker, field, None)
                    if column is None:
                        continue
                    unlocked = await db.execute(
                        select(func.count(Worker.id)).where(
                            Worker.is_active == True, column >= threshold
                        )
                    )
                    count = unlocked.scalar() or 0
                    pct = max(_MIN_RARITY_PERCENT, (count / total) * 100.0)
                    rarity[achievement_id] = round(pct, 2)

        evicted = self._reputation_cache.keys() - new_cache.keys()
        self._reputation_cache = new_cache
        self._achievement_rarity = rarity
        if evicted:
            logger.info(
                f"Evicted {len(evicted)} worker(s) from reputation cache "
                f"(deactivated/deleted): {sorted(str(w) for w in evicted)[:10]}"
            )
        logger.debug(
            f"Refreshed reputation cache: {len(self._reputation_cache)} workers, "
            f"{len(self._achievement_rarity)} achievement rarities, "
            f"{len(evicted)} evicted"
        )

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
        from shared.constants import ENCRYPTION_E2E, ENCRYPTION_TRANSPORT_ONLY, WORKER_TYPE_SERVERLESS

        encryption_mode = getattr(job, 'encryption_mode', ENCRYPTION_E2E)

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
            # Filter by encryption compatibility
            session_supports_encryption = getattr(session, 'supports_encryption', True)
            if encryption_mode == ENCRYPTION_TRANSPORT_ONLY and session_supports_encryption:
                # transport_only jobs should only go to workers that don't require encryption
                continue
            if encryption_mode == ENCRYPTION_E2E and not session_supports_encryption:
                # e2e jobs need workers that support encryption
                continue

            # Check NSFW capability
            if job.is_nsfw and not getattr(session, 'accepts_nsfw', False):
                continue

            session_worker_type = getattr(session, 'worker_type', 'gpu')

            # Skip VRAM and resolution checks for serverless workers
            if session_worker_type != WORKER_TYPE_SERVERLESS:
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
                worker_type=session_worker_type,
                supports_encryption=session_supports_encryption,
            )
            candidates.append(worker_session)

        if not candidates:
            logger.debug(f"No suitable workers for job {job.job_id}")
            return None

        # Defensive DB-level drain check: skip workers in graceful-drain mode
        # so we don't immediately re-assign their in-flight job to themselves
        # or pick them for a new one before their heartbeat reflects the new
        # is_available state. Mirrors kubectl-drain / Heroku dyno-drain.
        candidate_ids = [c.worker_id for c in candidates]
        async with get_session() as db:
            draining_rows = await db.execute(
                select(Worker.id).where(
                    Worker.id.in_(candidate_ids),
                    Worker.is_draining == True,
                )
            )
            draining_ids = {row[0] for row in draining_rows}
        if draining_ids:
            candidates = [c for c in candidates if c.worker_id not in draining_ids]
            logger.debug(
                f"Filtered {len(draining_ids)} draining worker(s) from candidates for job {job.job_id}"
            )
            if not candidates:
                logger.debug(
                    f"All eligible workers for job {job.job_id} are draining; deferring assignment"
                )
                return None

        # Sort by reputation (highest first)
        candidates.sort(
            key=lambda s: self._reputation_cache.get(s.worker_id, 0),
            reverse=True,
        )

        best = candidates[0]
        logger.info(
            f"Selected worker {best.worker_id} for job {job.job_id} "
            f"(reputation: {self._reputation_cache.get(best.worker_id, 0)}, "
            f"type: {best.worker_type}, encryption: {encryption_mode})"
        )

        return best

    def _estimate_vram_requirement(self, job: JobPendingMessage) -> int:
        """
        Estimate VRAM requirement in MB for a job.

        This is a rough estimate based on model and resolution.
        """
        base_vram = {
            "flux-dev": 16000,
            "flux-schnell": 12000,
            "sd35-medium": 10000,
            "sd35-large": 16000,
            "sd35-large-turbo": 16000,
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
