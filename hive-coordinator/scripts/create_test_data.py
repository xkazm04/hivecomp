#!/usr/bin/env python3
"""
Create test data for development.

Creates test developers and workers for local testing.

Usage:
    python scripts/create_test_data.py
"""

import asyncio
import sys
from pathlib import Path
from uuid import uuid4

# Add project root to path
PROJECT_ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(PROJECT_ROOT))


async def create_test_data():
    """Create test developers and workers."""
    from shared.database import get_session
    from shared.models import Developer, Worker
    from services.api.security import generate_api_key, generate_worker_token

    print("Creating test data...")
    print()

    async with get_session() as db:
        # Create test developer
        api_key, api_key_hash = generate_api_key()
        developer = Developer(
            id=uuid4(),
            email="dev@example.com",
            name="Test Developer",
            api_key_hash=api_key_hash,
            credits_balance=100000,
            credits_reserved=0,
        )
        db.add(developer)

        print("Test Developer:")
        print(f"  Email: {developer.email}")
        print(f"  API Key: {api_key}")
        print(f"  Credits: {developer.credits_balance}")
        print()

        # Create test workers
        workers_data = [
            {
                "node_id": "test-worker-1",
                "gpu_name": "RTX 4090",
                "gpu_vram_mb": 24576,
                "supported_models": ["flux-dev", "flux-schnell", "sdxl-1.0", "sdxl-turbo"],
                "region": "us-west",
            },
            {
                "node_id": "test-worker-2",
                "gpu_name": "RTX 3090",
                "gpu_vram_mb": 24576,
                "supported_models": ["sdxl-1.0", "sdxl-turbo", "sd-1.5"],
                "region": "us-east",
            },
            {
                "node_id": "test-worker-3",
                "gpu_name": "RTX 3080",
                "gpu_vram_mb": 10240,
                "supported_models": ["sd-1.5", "sdxl-turbo"],
                "region": "eu-west",
            },
        ]

        print("Test Workers:")
        for data in workers_data:
            token, token_hash = generate_worker_token()
            worker = Worker(
                id=uuid4(),
                node_id=data["node_id"],
                auth_token_hash=token_hash,
                gpu_name=data["gpu_name"],
                gpu_vram_mb=data["gpu_vram_mb"],
                gpu_vendor="NVIDIA",
                supported_models=data["supported_models"],
                max_resolution=2048,
                region=data["region"],
                is_online=False,
                is_available=False,
                is_active=True,
                accepts_nsfw=False,
                marketplace_enabled=True,
                reputation_score=500,
            )
            db.add(worker)

            print(f"  {data['node_id']}:")
            print(f"    GPU: {data['gpu_name']}")
            print(f"    Token: {token}")
            print()

        await db.commit()

    print("Test data created successfully!")
    print()
    print("To start a worker, use the token above in the Tauri app.")


def main():
    asyncio.run(create_test_data())


if __name__ == "__main__":
    main()
