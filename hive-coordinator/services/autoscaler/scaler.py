"""
Auto-scaling decision engine.

Polls coordinator queue stats and makes scale-up/scale-down decisions
based on configurable thresholds, cooldowns, and spend limits.
"""

import asyncio
import logging
import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional

import httpx

from services.autoscaler.config import ScalingConfig
from services.autoscaler.do_provider import DropletProvider, ManagedDroplet

logger = logging.getLogger(__name__)


@dataclass
class ScalingMetrics:
    """Current scaling metrics snapshot."""

    total_pending: int = 0
    total_processing: int = 0
    workers_online: int = 0
    workers_available: int = 0
    pending_by_model: Dict[str, int] = field(default_factory=dict)
    timestamp: float = 0.0


@dataclass
class SpendTracker:
    """Tracks GPU Droplet spend for budget enforcement."""

    hourly_spend_usd: float = 0.0
    daily_spend_usd: float = 0.0
    _hour_start: float = 0.0
    _day_start: float = 0.0
    _hourly_rate: float = 0.0

    def __post_init__(self):
        now = time.time()
        self._hour_start = now
        self._day_start = now

    def update(self, active_droplets: int, hourly_rate: float) -> None:
        """Update spend based on active Droplets."""
        now = time.time()
        self._hourly_rate = hourly_rate

        # Reset hourly counter
        if now - self._hour_start >= 3600:
            self._hour_start = now
            self.hourly_spend_usd = 0.0

        # Reset daily counter
        if now - self._day_start >= 86400:
            self._day_start = now
            self.daily_spend_usd = 0.0

        # Accumulate spend (proportional to poll interval)
        if active_droplets > 0:
            elapsed_hours = (now - self._hour_start) / 3600.0
            self.hourly_spend_usd = active_droplets * hourly_rate * elapsed_hours

            elapsed_day_hours = (now - self._day_start) / 3600.0
            self.daily_spend_usd = active_droplets * hourly_rate * elapsed_day_hours

    def can_afford_new_droplet(
        self, max_hourly: float, max_daily: float, hourly_rate: float
    ) -> bool:
        """Check if budget allows provisioning another Droplet."""
        projected_hourly = self.hourly_spend_usd + hourly_rate
        projected_daily = self.daily_spend_usd + hourly_rate * 24

        if projected_hourly > max_hourly:
            logger.warning(
                "Budget limit: projected hourly spend $%.2f exceeds max $%.2f",
                projected_hourly,
                max_hourly,
            )
            return False

        if projected_daily > max_daily:
            logger.warning(
                "Budget limit: projected daily spend $%.2f exceeds max $%.2f",
                projected_daily,
                max_daily,
            )
            return False

        return True


class AutoScaler:
    """Main auto-scaling engine.

    Periodically polls coordinator queue stats and manages GPU Droplet
    lifecycle based on demand, cooldowns, and budget constraints.
    """

    def __init__(self, config: ScalingConfig):
        self.config = config
        self.provider = DropletProvider(config)
        self.spend = SpendTracker()
        self._last_scale_action: float = 0.0
        self._running = False
        self._task: Optional[asyncio.Task] = None
        self._http = httpx.AsyncClient(timeout=15.0)
        self._metrics = ScalingMetrics()

    @property
    def metrics(self) -> ScalingMetrics:
        """Current scaling metrics."""
        return self._metrics

    async def start(self) -> None:
        """Start the auto-scaling loop."""
        self._running = True
        self._task = asyncio.create_task(self._loop())
        logger.info(
            "Auto-scaler started (poll=%ds, up_threshold=%d, down_idle=%dm, "
            "max_workers=%d, max_hourly=$%.2f)",
            self.config.poll_interval_seconds,
            self.config.scale_up_queue_depth,
            self.config.scale_down_idle_minutes,
            self.config.max_workers,
            self.config.max_hourly_spend_usd,
        )

    async def stop(self) -> None:
        """Stop the auto-scaling loop."""
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        await self._http.aclose()
        await self.provider.close()
        logger.info("Auto-scaler stopped")

    async def _loop(self) -> None:
        """Main polling loop."""
        while self._running:
            try:
                await self._tick()
            except Exception as e:
                logger.error("Auto-scaler tick error: %s", e, exc_info=True)

            await asyncio.sleep(self.config.poll_interval_seconds)

    async def _tick(self) -> None:
        """Single scaling decision cycle."""
        # 1. Fetch queue stats from coordinator
        metrics = await self._fetch_queue_stats()
        if metrics is None:
            return
        self._metrics = metrics

        # 2. Sync Droplet state with DO API
        await self.provider.sync_droplets()

        # 3. Update spend tracking
        active_count = sum(
            1 for d in self.provider.managed_droplets if d.status == "active"
        )
        self.spend.update(active_count, self.config.gpu_hourly_rate_usd)

        # 4. Evaluate scaling decisions
        await self._evaluate_scale_up(metrics)
        await self._evaluate_scale_down(metrics)

    async def _fetch_queue_stats(self) -> Optional[ScalingMetrics]:
        """Fetch queue statistics from the coordinator API.

        Uses the public /v1/workers/stats endpoint (no auth required).
        """
        try:
            # Fetch public worker stats
            stats_resp = await self._http.get(
                f"{self.config.coordinator_url}/v1/workers/stats"
            )
            if stats_resp.status_code != 200:
                logger.warning(
                    "Failed to fetch worker stats: %d", stats_resp.status_code
                )
                return None

            stats = stats_resp.json()

            # Also try to get pending job count from health endpoint
            # (The /queue/stats requires auth, so we use available public data)
            health_resp = await self._http.get(
                f"{self.config.coordinator_url}/health"
            )

            metrics = ScalingMetrics(
                workers_online=stats.get("workers_online", 0),
                workers_available=stats.get("workers_available", 0),
                total_pending=stats.get("total_pending", 0),
                total_processing=stats.get("total_processing", 0),
                timestamp=time.time(),
            )

            logger.debug(
                "Queue stats: pending=%d, processing=%d, online=%d, available=%d",
                metrics.total_pending,
                metrics.total_processing,
                metrics.workers_online,
                metrics.workers_available,
            )

            return metrics

        except httpx.HTTPError as e:
            logger.warning("Failed to fetch queue stats: %s", e)
            return None

    async def _evaluate_scale_up(self, metrics: ScalingMetrics) -> None:
        """Decide whether to scale up (provision new GPU Droplet)."""
        # Check cooldown
        if not self._cooldown_elapsed():
            return

        # Check max workers limit
        if self.provider.managed_count >= self.config.max_workers:
            logger.debug(
                "At max workers (%d/%d), skipping scale-up",
                self.provider.managed_count,
                self.config.max_workers,
            )
            return

        # Check budget
        if not self.spend.can_afford_new_droplet(
            self.config.max_hourly_spend_usd,
            self.config.max_daily_spend_usd,
            self.config.gpu_hourly_rate_usd,
        ):
            return

        # Scale-up condition: pending jobs exceed threshold AND
        # not enough available workers to handle them
        should_scale = (
            metrics.total_pending >= self.config.scale_up_queue_depth
            and metrics.workers_available < metrics.total_pending
        )

        if should_scale:
            logger.info(
                "SCALE UP: pending=%d >= threshold=%d, available_workers=%d",
                metrics.total_pending,
                self.config.scale_up_queue_depth,
                metrics.workers_available,
            )
            droplet = await self.provider.create_droplet()
            if droplet:
                self._last_scale_action = time.time()
                logger.info(
                    "Provisioned GPU Droplet: %s (id=%d). "
                    "Managed workers: %d/%d. Estimated hourly: $%.2f",
                    droplet.name,
                    droplet.droplet_id,
                    self.provider.managed_count,
                    self.config.max_workers,
                    self.provider.managed_count * self.config.gpu_hourly_rate_usd,
                )

    async def _evaluate_scale_down(self, metrics: ScalingMetrics) -> None:
        """Decide whether to scale down (destroy idle GPU Droplets)."""
        # Check cooldown
        if not self._cooldown_elapsed():
            return

        # Enforce minimum workers
        if self.provider.managed_count <= self.config.min_workers:
            return

        # Find idle Droplets
        idle_threshold = self.config.scale_down_idle_minutes * 60
        idle_droplets = self.provider.get_idle_droplets(idle_threshold)

        if not idle_droplets:
            return

        # Don't scale down below minimum
        can_destroy = self.provider.managed_count - self.config.min_workers

        for droplet in idle_droplets[:can_destroy]:
            # Don't destroy if there are still pending jobs and this
            # would leave us with fewer workers than pending jobs
            remaining = self.provider.managed_count - 1
            if metrics.total_pending > 0 and remaining < 1:
                logger.debug(
                    "Skipping scale-down: pending jobs (%d) need workers",
                    metrics.total_pending,
                )
                continue

            logger.info(
                "SCALE DOWN: Droplet %s (id=%d) idle for %.1f minutes",
                droplet.name,
                droplet.droplet_id,
                droplet.idle_seconds / 60.0,
            )
            success = await self.provider.destroy_droplet(droplet.droplet_id)
            if success:
                self._last_scale_action = time.time()
                logger.info(
                    "Destroyed idle Droplet. Managed workers: %d/%d",
                    self.provider.managed_count,
                    self.config.max_workers,
                )

    def _cooldown_elapsed(self) -> bool:
        """Check if enough time has passed since the last scaling action."""
        if self._last_scale_action == 0:
            return True
        return (time.time() - self._last_scale_action) >= self.config.cooldown_seconds
