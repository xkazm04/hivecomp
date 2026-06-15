"""
Auto-scaler configuration loaded from environment variables.
"""

import os
from dataclasses import dataclass, field
from typing import List


@dataclass
class ScalingConfig:
    """Configuration for the auto-scaler service."""

    # Coordinator API (internal, no auth needed for /stats and /health)
    coordinator_url: str = "http://localhost:8000"

    # API key protecting state-mutating endpoints (/scale/up, /scale/down).
    # If unset, those endpoints fail closed (503) and reject all requests.
    api_key: str = ""

    # DigitalOcean API
    do_api_token: str = ""
    do_region: str = "nyc1"
    do_gpu_droplet_size: str = "gpu-h100x1-80gb"  # GPU Droplet size slug
    do_gpu_droplet_image: str = "ubuntu-24-04-x64"  # Base image (overridden by snapshot)
    do_snapshot_id: str = ""  # Pre-built snapshot with hive-headless + sd.cpp + models
    do_vpc_uuid: str = ""  # Optional VPC for network isolation
    do_ssh_keys: List[str] = field(default_factory=list)
    do_project_id: str = ""  # Optional DO project for grouping

    # Scaling thresholds
    scale_up_queue_depth: int = 5  # Scale up when pending jobs >= this per model
    scale_down_idle_minutes: int = 5  # Destroy worker after N minutes idle
    min_workers: int = 0  # Minimum cloud GPU workers to keep alive
    max_workers: int = 3  # Maximum cloud GPU workers allowed
    cooldown_seconds: int = 300  # Minimum seconds between scaling actions

    # Spend limits
    max_hourly_spend_usd: float = 10.0  # Maximum hourly spend on GPU Droplets
    max_daily_spend_usd: float = 100.0  # Maximum daily spend
    gpu_hourly_rate_usd: float = 1.99  # Cost per GPU Droplet hour (DO pricing)

    # Polling
    poll_interval_seconds: int = 30  # How often to check queue stats
    health_port: int = 8004  # Health check endpoint port

    # Droplet configuration
    droplet_tag: str = "hive-gpu-worker"  # Tag for managed Droplets
    droplet_name_prefix: str = "hive-gpu"  # Name prefix for Droplets

    # Worker registration (passed to Droplet via user_data)
    worker_coordinator_url: str = ""  # URL the worker uses to reach coordinator
    worker_dispatcher_url: str = ""  # URL the worker uses to reach dispatcher

    @classmethod
    def from_env(cls) -> "ScalingConfig":
        """Load configuration from environment variables."""
        ssh_keys_raw = os.getenv("AUTOSCALER_DO_SSH_KEYS", "")
        ssh_keys = [k.strip() for k in ssh_keys_raw.split(",") if k.strip()]

        return cls(
            coordinator_url=os.getenv(
                "AUTOSCALER_COORDINATOR_URL", "http://localhost:8000"
            ),
            api_key=os.getenv("AUTOSCALER_API_KEY", ""),
            do_api_token=os.getenv("AUTOSCALER_DO_API_TOKEN", ""),
            do_region=os.getenv("AUTOSCALER_DO_REGION", "nyc1"),
            do_gpu_droplet_size=os.getenv(
                "AUTOSCALER_DO_GPU_SIZE", "gpu-h100x1-80gb"
            ),
            do_gpu_droplet_image=os.getenv(
                "AUTOSCALER_DO_IMAGE", "ubuntu-24-04-x64"
            ),
            do_snapshot_id=os.getenv("AUTOSCALER_DO_SNAPSHOT_ID", ""),
            do_vpc_uuid=os.getenv("AUTOSCALER_DO_VPC_UUID", ""),
            do_ssh_keys=ssh_keys,
            do_project_id=os.getenv("AUTOSCALER_DO_PROJECT_ID", ""),
            scale_up_queue_depth=int(
                os.getenv("AUTOSCALER_SCALE_UP_QUEUE_DEPTH", "5")
            ),
            scale_down_idle_minutes=int(
                os.getenv("AUTOSCALER_SCALE_DOWN_IDLE_MINUTES", "5")
            ),
            min_workers=int(os.getenv("AUTOSCALER_MIN_WORKERS", "0")),
            max_workers=int(os.getenv("AUTOSCALER_MAX_WORKERS", "3")),
            cooldown_seconds=int(os.getenv("AUTOSCALER_COOLDOWN_SECONDS", "300")),
            max_hourly_spend_usd=float(
                os.getenv("AUTOSCALER_MAX_HOURLY_SPEND", "10.0")
            ),
            max_daily_spend_usd=float(
                os.getenv("AUTOSCALER_MAX_DAILY_SPEND", "100.0")
            ),
            gpu_hourly_rate_usd=float(
                os.getenv("AUTOSCALER_GPU_HOURLY_RATE", "1.99")
            ),
            poll_interval_seconds=int(
                os.getenv("AUTOSCALER_POLL_INTERVAL", "30")
            ),
            health_port=int(os.getenv("AUTOSCALER_HEALTH_PORT", "8004")),
            droplet_tag=os.getenv("AUTOSCALER_DROPLET_TAG", "hive-gpu-worker"),
            droplet_name_prefix=os.getenv(
                "AUTOSCALER_DROPLET_PREFIX", "hive-gpu"
            ),
            worker_coordinator_url=os.getenv(
                "AUTOSCALER_WORKER_COORDINATOR_URL", ""
            ),
            worker_dispatcher_url=os.getenv(
                "AUTOSCALER_WORKER_DISPATCHER_URL", ""
            ),
        )
