#!/usr/bin/env python3
"""
Job Submission Script

Submits a generation job and polls for results.
Run alongside mock_worker.py to see the full flow.

Usage:
    python submit_job.py "a beautiful sunset over mountains"
    python submit_job.py --prompt "a cat" --width 768 --height 768
"""

import argparse
import asyncio
import base64
import io
import json
import os
import sys
import time
from datetime import datetime

import httpx

# Configuration
API_URL = os.getenv("API_URL", "http://localhost:8000")

# Fix Windows console encoding
if sys.platform == 'win32':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')


class Colors:
    CYAN = '\033[96m'
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    RED = '\033[91m'
    BLUE = '\033[94m'
    MAGENTA = '\033[95m'
    END = '\033[0m'
    BOLD = '\033[1m'


def log_dev(msg: str):
    print(f"{Colors.GREEN}[DEV] {msg}{Colors.END}")


def log_success(msg: str):
    print(f"{Colors.GREEN}[OK] {msg}{Colors.END}")


def log_info(msg: str):
    print(f"{Colors.BLUE}[INFO] {msg}{Colors.END}")


def log_warning(msg: str):
    print(f"{Colors.YELLOW}[WARN] {msg}{Colors.END}")


def log_error(msg: str):
    print(f"{Colors.RED}[ERROR] {msg}{Colors.END}")


def log_status(msg: str):
    print(f"{Colors.MAGENTA}[STATUS] {msg}{Colors.END}")


## Model-specific recommended configurations
MODEL_CONFIGS = {
    "flux-schnell": {
        "width": 1024, "height": 1024, "steps": 4,
        "cfg_scale": 1.0, "sampler": "euler",
    },
    "flux-dev": {
        "width": 1024, "height": 1024, "steps": 28,
        "cfg_scale": 3.5, "sampler": "euler",
    },
    "sdxl-turbo": {
        "width": 512, "height": 512, "steps": 4,
        "cfg_scale": 1.0, "sampler": "euler",
    },
    "sd-1.5": {
        "width": 512, "height": 512, "steps": 25,
        "cfg_scale": 7.5, "sampler": "euler_a",
    },
}


class DeveloperClient:
    """Simple developer client for job submission."""

    def __init__(self):
        self.api_key = None
        self.developer_id = None

    async def setup(self) -> bool:
        """Register developer and add credits."""
        email = f"test_dev_{int(time.time())}@example.com"
        log_dev(f"Setting up developer account: {email}")

        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
            # Register
            response = await client.post(
                f"{API_URL}/v1/developers/register",
                json={"email": email, "password": "testpassword123"}
            )
            if response.status_code != 201:
                log_error(f"Registration failed: {response.text}")
                return False

            data = response.json()
            self.api_key = data["api_key"]
            self.developer_id = data.get("id")
            log_success(f"Registered: {self.developer_id[:8]}...")

            # Add credits (with retry for race condition)
            for attempt in range(3):
                await asyncio.sleep(0.5)  # Brief delay for DB commit
                response = await client.post(
                    f"{API_URL}/v1/billing/credits/add",
                    headers={"X-API-Key": self.api_key},
                    params={"amount": 10000}
                )
                if response.status_code == 200:
                    break
                if attempt < 2:
                    log_warning(f"Retrying add credits (attempt {attempt + 2}/3)...")

            if response.status_code != 200:
                log_error(f"Adding credits failed: {response.text}")
                return False

            log_success(f"Added 10000 credits")
            return True

    async def submit_job(
        self,
        prompt: str,
        model: str = "sdxl-turbo",
        width: int = 512,
        height: int = 512,
        steps: int = 4,
        cfg_scale: float = 7.5,
        callback_url: str = "",
    ) -> str:
        """Submit a generation job."""
        log_dev(f"Submitting job...")
        log_info(f"  Prompt: {prompt[:50]}{'...' if len(prompt) > 50 else ''}")
        log_info(f"  Model: {model}")
        log_info(f"  Size: {width}x{height}")
        log_info(f"  Steps: {steps}")
        if callback_url:
            log_info(f"  Callback URL: {callback_url}")

        # Generate developer public key (mock)
        dev_pubkey = base64.b64encode(os.urandom(32)).decode()

        job_payload = {
            "prompt": prompt,
            "model": model,
            "width": width,
            "height": height,
            "steps": steps,
            "cfg_scale": cfg_scale,
            "sampler": "euler",
            "developer_pubkey": dev_pubkey,
        }
        if callback_url:
            job_payload["callback_url"] = callback_url

        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
            response = await client.post(
                f"{API_URL}/v1/jobs",
                headers={"X-API-Key": self.api_key},
                json=job_payload,
            )

            if response.status_code not in (200, 201):
                log_error(f"Job submission failed: {response.status_code}")
                log_error(f"Response: {response.text}")
                return None

            data = response.json()
            job_id = data["id"]
            log_success(f"Job created: {job_id}")
            log_info(f"  Estimated credits: {data.get('estimated_credits', 'N/A')}")

            return job_id

    async def poll_job_status(self, job_id: str, timeout: int = 120) -> dict:
        """Poll job status until completion or timeout."""
        log_dev("Polling job status...")
        start_time = time.time()

        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
            while time.time() - start_time < timeout:
                response = await client.get(
                    f"{API_URL}/v1/jobs/{job_id}",
                    headers={"X-API-Key": self.api_key}
                )

                if response.status_code != 200:
                    log_error(f"Failed to get job status: {response.status_code}")
                    await asyncio.sleep(2)
                    continue

                data = response.json()
                status = data.get("status", "unknown")
                elapsed = int(time.time() - start_time)

                log_status(f"{status.upper()} (elapsed: {elapsed}s)")

                if status in ("completed", "failed", "cancelled", "expired"):
                    return data

                await asyncio.sleep(2)

        log_warning("Timeout waiting for job completion")
        return {"status": "timeout"}

    async def get_balance(self) -> int:
        """Get current credit balance."""
        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
            response = await client.get(
                f"{API_URL}/v1/developers/me/balance",
                headers={"X-API-Key": self.api_key}
            )
            if response.status_code == 200:
                return response.json().get("balance", 0)
            return 0


async def main():
    parser = argparse.ArgumentParser(description="Submit image generation job")
    parser.add_argument("prompt", nargs="?", default="a beautiful sunset over mountains",
                       help="Generation prompt")
    parser.add_argument("--model", default="flux-schnell",
                       choices=list(MODEL_CONFIGS.keys()),
                       help="Model to use (default: flux-schnell)")
    parser.add_argument("--width", type=int, default=None, help="Image width (uses model default if not set)")
    parser.add_argument("--height", type=int, default=None, help="Image height (uses model default if not set)")
    parser.add_argument("--steps", type=int, default=None, help="Number of steps (uses model default if not set)")
    parser.add_argument("--cfg-scale", type=float, default=None, help="CFG scale (uses model default if not set)")
    parser.add_argument("--callback-url", default="http://localhost:3002/result",
                       help="URL to receive the generated image (default: http://localhost:3002/result)")
    parser.add_argument("--timeout", type=int, default=120, help="Timeout in seconds")

    args = parser.parse_args()

    # Apply model-specific defaults for any unset parameters
    model_cfg = MODEL_CONFIGS.get(args.model, MODEL_CONFIGS["flux-schnell"])
    if args.width is None:
        args.width = model_cfg["width"]
    if args.height is None:
        args.height = model_cfg["height"]
    if args.steps is None:
        args.steps = model_cfg["steps"]
    if args.cfg_scale is None:
        args.cfg_scale = model_cfg["cfg_scale"]

    print(f"{Colors.BOLD}{Colors.CYAN}{'=' * 60}{Colors.END}")
    print(f"{Colors.BOLD}{Colors.CYAN}Image Generation Job Submission{Colors.END}")
    print(f"{Colors.BOLD}{Colors.CYAN}{'=' * 60}{Colors.END}")
    log_info(f"API URL: {API_URL}")
    print()

    # Check API
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            r = await client.get(f"{API_URL}/health")
            if r.status_code != 200:
                log_error("API service not healthy")
                return
    except Exception as e:
        log_error(f"Cannot reach API: {e}")
        return

    # Setup developer
    dev = DeveloperClient()
    if not await dev.setup():
        return

    print()

    # Submit job
    job_id = await dev.submit_job(
        prompt=args.prompt,
        model=args.model,
        width=args.width,
        height=args.height,
        steps=args.steps,
        cfg_scale=args.cfg_scale,
        callback_url=args.callback_url,
    )

    if not job_id:
        return

    print()

    # Poll for results
    result = await dev.poll_job_status(job_id, timeout=args.timeout)

    print()
    print(f"{Colors.BOLD}{'=' * 60}{Colors.END}")
    print(f"{Colors.BOLD}Result{Colors.END}")
    print(f"{'=' * 60}")

    status = result.get("status", "unknown")
    if status == "completed":
        log_success("Job completed successfully!")
        log_info(f"  Job ID: {job_id}")
        log_info(f"  Generation time: {result.get('generation_time_ms', 'N/A')}ms")
        log_info(f"  Credits used: {result.get('actual_credits', 'N/A')}")
        log_info(f"  Result hash: {result.get('result_hash', 'N/A')[:40]}...")
        log_info(f"  Worker ID: {result.get('worker_id', 'N/A')[:8] if result.get('worker_id') else 'N/A'}...")
    elif status == "failed":
        log_error("Job failed!")
        log_info(f"  Error: {result.get('error_message', 'Unknown error')}")
    elif status == "pending":
        log_warning("Job still pending - no worker available")
        log_info("Make sure mock_worker.py is running!")
    elif status == "assigned":
        log_warning("Job assigned but not completed")
        log_info("Worker may have disconnected")
    else:
        log_warning(f"Job status: {status}")

    # Show final balance
    balance = await dev.get_balance()
    log_info(f"Remaining credits: {balance}")

    print()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nCancelled.")
