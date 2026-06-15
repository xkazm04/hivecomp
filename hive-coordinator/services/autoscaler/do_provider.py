"""
DigitalOcean GPU Droplet provider.

Manages the lifecycle of GPU Droplets via the DigitalOcean API v2.
Handles creation, destruction, listing, and status tracking of
managed GPU worker instances.
"""

import base64
import logging
import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional

import httpx

from services.autoscaler.config import ScalingConfig

logger = logging.getLogger(__name__)

DO_API_BASE = "https://api.digitalocean.com/v2"


@dataclass
class ManagedDroplet:
    """Tracks a Droplet managed by the auto-scaler."""

    droplet_id: int
    name: str
    ip_address: Optional[str] = None
    status: str = "new"  # new, active, off
    created_at: float = 0.0  # Unix timestamp
    last_job_at: float = 0.0  # Last time this worker processed a job
    region: str = ""

    @property
    def idle_seconds(self) -> float:
        """Seconds since last job activity (or creation if no jobs)."""
        reference = self.last_job_at if self.last_job_at > 0 else self.created_at
        return time.time() - reference

    @property
    def uptime_hours(self) -> float:
        """Hours since Droplet creation."""
        return (time.time() - self.created_at) / 3600.0


class DropletProvider:
    """Manages DigitalOcean GPU Droplets for auto-scaling."""

    def __init__(self, config: ScalingConfig):
        self.config = config
        self._client = httpx.AsyncClient(
            base_url=DO_API_BASE,
            headers={
                "Authorization": f"Bearer {config.do_api_token}",
                "Content-Type": "application/json",
            },
            timeout=30.0,
        )
        # Track managed Droplets in memory (keyed by droplet_id)
        self._managed: Dict[int, ManagedDroplet] = {}

    @property
    def managed_count(self) -> int:
        """Number of currently managed Droplets."""
        return len(self._managed)

    @property
    def managed_droplets(self) -> List[ManagedDroplet]:
        """List of currently managed Droplets."""
        return list(self._managed.values())

    async def create_droplet(self) -> Optional[ManagedDroplet]:
        """Create a new GPU Droplet with hive-headless worker.

        Returns the ManagedDroplet on success, None on failure.
        """
        if not self.config.do_api_token:
            logger.error("Cannot create Droplet: DO API token not configured")
            return None

        # Generate unique name
        seq = len(self._managed) + 1
        name = f"{self.config.droplet_name_prefix}-{seq}-{int(time.time()) % 10000}"

        # Build cloud-init user_data to start hive-headless on boot
        user_data = self._build_user_data(name)

        # Build create request
        body = {
            "name": name,
            "region": self.config.do_region,
            "size": self.config.do_gpu_droplet_size,
            "image": (
                self.config.do_snapshot_id
                if self.config.do_snapshot_id
                else self.config.do_gpu_droplet_image
            ),
            "tags": [self.config.droplet_tag],
            "user_data": user_data,
        }

        if self.config.do_ssh_keys:
            body["ssh_keys"] = self.config.do_ssh_keys

        if self.config.do_vpc_uuid:
            body["vpc_uuid"] = self.config.do_vpc_uuid

        try:
            resp = await self._client.post("/droplets", json=body)

            if resp.status_code == 202:
                data = resp.json()["droplet"]
                droplet = ManagedDroplet(
                    droplet_id=data["id"],
                    name=name,
                    status=data["status"],
                    created_at=time.time(),
                    region=self.config.do_region,
                )
                self._managed[droplet.droplet_id] = droplet
                logger.info(
                    "Created GPU Droplet: %s (id=%d, region=%s)",
                    name,
                    droplet.droplet_id,
                    self.config.do_region,
                )
                return droplet
            else:
                logger.error(
                    "Failed to create Droplet: %d %s",
                    resp.status_code,
                    resp.text[:500],
                )
                return None

        except httpx.HTTPError as e:
            logger.error("HTTP error creating Droplet: %s", e)
            return None

    async def destroy_droplet(self, droplet_id: int) -> bool:
        """Destroy a managed GPU Droplet.

        Returns True if destruction was successful.
        """
        try:
            resp = await self._client.delete(f"/droplets/{droplet_id}")

            if resp.status_code == 204:
                name = self._managed.get(droplet_id, ManagedDroplet(droplet_id=droplet_id, name="unknown")).name
                self._managed.pop(droplet_id, None)
                logger.info(
                    "Destroyed GPU Droplet: %s (id=%d)", name, droplet_id
                )
                return True
            else:
                logger.error(
                    "Failed to destroy Droplet %d: %d %s",
                    droplet_id,
                    resp.status_code,
                    resp.text[:500],
                )
                return False

        except httpx.HTTPError as e:
            logger.error("HTTP error destroying Droplet %d: %s", droplet_id, e)
            return False

    async def sync_droplets(self) -> None:
        """Sync managed Droplets with DO API to get current status/IPs.

        Also discovers any orphaned Droplets with our tag.
        """
        if not self.config.do_api_token:
            return

        try:
            resp = await self._client.get(
                "/droplets",
                params={"tag_name": self.config.droplet_tag, "per_page": 100},
            )

            if resp.status_code != 200:
                logger.warning(
                    "Failed to list Droplets: %d %s",
                    resp.status_code,
                    resp.text[:200],
                )
                return

            data = resp.json()
            api_droplets = {d["id"]: d for d in data.get("droplets", [])}

            # Update known Droplets
            for droplet_id, info in api_droplets.items():
                if droplet_id in self._managed:
                    managed = self._managed[droplet_id]
                    managed.status = info["status"]
                    # Extract public IPv4
                    for net in info.get("networks", {}).get("v4", []):
                        if net.get("type") == "public":
                            managed.ip_address = net["ip_address"]
                            break
                else:
                    # Discovered orphaned Droplet with our tag — adopt it
                    ip = None
                    for net in info.get("networks", {}).get("v4", []):
                        if net.get("type") == "public":
                            ip = net["ip_address"]
                            break

                    managed = ManagedDroplet(
                        droplet_id=droplet_id,
                        name=info["name"],
                        ip_address=ip,
                        status=info["status"],
                        created_at=time.time(),  # Approximate
                        region=info.get("region", {}).get("slug", ""),
                    )
                    self._managed[droplet_id] = managed
                    logger.info(
                        "Adopted orphaned Droplet: %s (id=%d)",
                        info["name"],
                        droplet_id,
                    )

            # Remove Droplets that no longer exist in DO
            known_ids = set(self._managed.keys())
            api_ids = set(api_droplets.keys())
            stale_ids = known_ids - api_ids
            for stale_id in stale_ids:
                name = self._managed[stale_id].name
                del self._managed[stale_id]
                logger.info(
                    "Removed stale Droplet from tracking: %s (id=%d)",
                    name,
                    stale_id,
                )

        except httpx.HTTPError as e:
            logger.error("HTTP error syncing Droplets: %s", e)

    def mark_job_activity(self, droplet_id: int) -> None:
        """Update last_job_at timestamp for a Droplet."""
        if droplet_id in self._managed:
            self._managed[droplet_id].last_job_at = time.time()

    def get_idle_droplets(self, idle_threshold_seconds: float) -> List[ManagedDroplet]:
        """Get Droplets that have been idle longer than the threshold."""
        return [
            d
            for d in self._managed.values()
            if d.status == "active" and d.idle_seconds > idle_threshold_seconds
        ]

    def _build_user_data(self, node_id: str) -> str:
        """Build cloud-init script that starts hive-headless on boot."""
        coordinator_url = (
            self.config.worker_coordinator_url or self.config.coordinator_url
        )
        dispatcher_url = self.config.worker_dispatcher_url or coordinator_url.replace(
            ":8000", ":8001"
        )

        script = f"""#!/bin/bash
set -euo pipefail

# Start hive-headless GPU worker
export HIVE_COORDINATOR_URL="{coordinator_url}"
export HIVE_DISPATCHER_URL="{dispatcher_url}"
export HIVE_NODE_ID="{node_id}"
export HIVE_REGION="{self.config.do_region}"
export HIVE_MODELS_DIR="/opt/hive/models"
export HIVE_BIN_DIR="/opt/hive/bin"
export HIVE_OUTPUTS_DIR="/tmp/hive-outputs"
export HIVE_HEALTH_PORT="9090"
export RUST_LOG="hive_headless=info"

mkdir -p /tmp/hive-outputs

# Run headless worker (assumes binary is in snapshot at /opt/hive/bin/)
exec /opt/hive/bin/hive-headless
"""
        return script

    async def close(self) -> None:
        """Close the HTTP client."""
        await self._client.aclose()
