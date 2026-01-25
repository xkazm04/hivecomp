#!/usr/bin/env python3
"""
Mock Worker for E2E Testing

A Python worker that connects to the coordinator, accepts jobs,
and generates test images. This demonstrates the full job flow
without requiring the Tauri app or GPU.

Usage:
    pip install httpx websockets pillow
    python mock_worker.py
"""

import asyncio
import base64
import hashlib
import io
import json
import os
import sys
import time
from datetime import datetime
from typing import Optional
from uuid import uuid4

import httpx
import websockets

# Try to import PIL for image generation
try:
    from PIL import Image, ImageDraw, ImageFont
    HAS_PIL = True
except ImportError:
    HAS_PIL = False
    print("WARNING: Pillow not installed. Install with: pip install pillow")
    print("         Will use placeholder data instead of generating images.")

# Configuration
API_URL = os.getenv("API_URL", "http://localhost:8000")
DISPATCHER_WS_URL = os.getenv("DISPATCHER_WS_URL", "ws://localhost:8001")

# Fix Windows console encoding
if sys.platform == 'win32':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')


class Colors:
    CYAN = '\033[96m'
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    RED = '\033[91m'
    BLUE = '\033[94m'
    END = '\033[0m'
    BOLD = '\033[1m'


def log_worker(msg: str):
    print(f"{Colors.CYAN}[WORKER] {msg}{Colors.END}")


def log_success(msg: str):
    print(f"{Colors.GREEN}[OK] {msg}{Colors.END}")


def log_info(msg: str):
    print(f"{Colors.BLUE}[INFO] {msg}{Colors.END}")


def log_warning(msg: str):
    print(f"{Colors.YELLOW}[WARN] {msg}{Colors.END}")


def log_error(msg: str):
    print(f"{Colors.RED}[ERROR] {msg}{Colors.END}")


def generate_test_image(prompt: str, width: int, height: int, seed: int) -> bytes:
    """Generate a test image with the prompt text rendered on it."""
    if not HAS_PIL:
        # Return a minimal valid PNG (1x1 transparent pixel)
        return base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
        )

    # Create image with gradient background
    img = Image.new('RGB', (width, height))
    draw = ImageDraw.Draw(img)

    # Create a colorful gradient based on seed
    import random
    random.seed(seed)
    r1, g1, b1 = random.randint(50, 150), random.randint(50, 150), random.randint(100, 200)
    r2, g2, b2 = random.randint(100, 200), random.randint(50, 150), random.randint(50, 150)

    for y in range(height):
        ratio = y / height
        r = int(r1 * (1 - ratio) + r2 * ratio)
        g = int(g1 * (1 - ratio) + g2 * ratio)
        b = int(b1 * (1 - ratio) + b2 * ratio)
        draw.line([(0, y), (width, y)], fill=(r, g, b))

    # Add text overlay
    try:
        font = ImageFont.truetype("arial.ttf", min(width, height) // 20)
    except:
        font = ImageFont.load_default()

    # Wrap prompt text
    max_chars = width // 10
    lines = []
    words = prompt.split()
    current_line = ""
    for word in words:
        if len(current_line) + len(word) + 1 <= max_chars:
            current_line += (" " if current_line else "") + word
        else:
            if current_line:
                lines.append(current_line)
            current_line = word
    if current_line:
        lines.append(current_line)

    # Draw text with shadow
    y_offset = height // 4
    for line in lines[:5]:  # Max 5 lines
        bbox = draw.textbbox((0, 0), line, font=font)
        text_width = bbox[2] - bbox[0]
        x = (width - text_width) // 2
        # Shadow
        draw.text((x + 2, y_offset + 2), line, fill=(0, 0, 0), font=font)
        # Text
        draw.text((x, y_offset), line, fill=(255, 255, 255), font=font)
        y_offset += bbox[3] - bbox[1] + 10

    # Add metadata text
    meta_text = f"Mock Worker | {width}x{height} | Seed: {seed}"
    draw.text((10, height - 30), meta_text, fill=(200, 200, 200), font=font)

    # Convert to bytes
    buffer = io.BytesIO()
    img.save(buffer, format='PNG')
    return buffer.getvalue()


class MockWorker:
    """Mock worker that connects to coordinator and processes jobs."""

    def __init__(self):
        self.worker_id: Optional[str] = None
        self.auth_token: Optional[str] = None
        self.node_id: str = f"mock-worker-{uuid4().hex[:8]}"
        self.ws: Optional[websockets.WebSocketClientProtocol] = None
        self.running = True
        self.jobs_completed = 0
        self.current_job = None

    async def register(self) -> bool:
        """Register this worker with the coordinator."""
        log_worker(f"Registering as {self.node_id}...")

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{API_URL}/v1/workers/register",
                json={
                    "node_id": self.node_id,
                    "gpu_name": "Mock GPU (Python Worker)",
                    "gpu_vram_mb": 8192,
                    "gpu_vendor": "mock",
                    "supported_models": ["sdxl-turbo", "sd-1.5", "flux-schnell", "test-model"],
                    "max_resolution": 1024,
                    "region": "local",
                }
            )

            if response.status_code == 201:
                data = response.json()
                self.worker_id = data.get("id")
                self.auth_token = data.get("token")
                log_success(f"Registered! Worker ID: {self.worker_id[:8]}...")
                return True
            elif response.status_code == 400 and "already registered" in response.text.lower():
                log_warning("Node ID already registered. Try a different one.")
                return False
            else:
                log_error(f"Registration failed: {response.status_code} - {response.text}")
                return False

    async def connect_dispatcher(self) -> bool:
        """Connect to dispatcher WebSocket."""
        log_worker("Connecting to dispatcher...")

        ws_url = f"{DISPATCHER_WS_URL}/v1/ws?token={self.auth_token}"
        try:
            self.ws = await websockets.connect(ws_url)
            log_success("Connected to dispatcher!")
            return True
        except Exception as e:
            log_error(f"Failed to connect: {e}")
            return False

    async def send_heartbeat(self):
        """Send heartbeat to keep connection alive."""
        if self.ws:
            await self.ws.send(json.dumps({
                "type": "heartbeat",
            }))

    async def send_status_update(self):
        """Send status update to indicate availability and capabilities."""
        if self.ws:
            await self.ws.send(json.dumps({
                "type": "status_update",
                "data": {
                    "is_available": self.current_job is None,
                    "supported_models": ["sdxl-turbo", "sd-1.5", "flux-schnell", "test-model"],
                }
            }))
            log_info(f"Status update sent: available={self.current_job is None}")

    async def handle_job_assignment(self, job_data: dict):
        """Handle an assigned job."""
        job = job_data.get("job") or job_data.get("signed_job", {}).get("payload", {})
        job_id = job.get("job_id") or job.get("id")

        if not job_id:
            log_error("Invalid job assignment - no job_id")
            return

        log_worker(f"Job assigned: {job_id[:8]}...")
        log_info(f"  Model: {job.get('model', 'unknown')}")
        log_info(f"  Size: {job.get('width', 512)}x{job.get('height', 512)}")
        log_info(f"  Steps: {job.get('steps', 4)}")

        self.current_job = job_id

        # Acknowledge the job
        await self.ws.send(json.dumps({
            "type": "job_acknowledged",
            "data": {
                "job_id": job_id,
                "accepted": True,
            }
        }))
        log_success("Job accepted!")

        # Signal WebRTC ready (even though we won't use it in mock)
        await self.ws.send(json.dumps({
            "type": "webrtc_ready",
            "job_id": job_id,
        }))

        # Simulate generation with progress
        await self.simulate_generation(job)

    async def simulate_generation(self, job: dict):
        """Simulate image generation with progress updates."""
        job_id = job.get("job_id") or job.get("id")
        steps = job.get("steps", 4)
        width = job.get("width", 512)
        height = job.get("height", 512)

        log_worker(f"Starting generation...")

        # Simulate step-by-step progress
        for step in range(1, steps + 1):
            # Send progress update
            await self.ws.send(json.dumps({
                "type": "job_progress",
                "data": {
                    "job_id": job_id,
                    "step": step,
                    "total_steps": steps,
                    "percent": int((step / steps) * 100),
                }
            }))
            log_info(f"  Progress: {step}/{steps} ({int((step / steps) * 100)}%)")

            # Simulate generation time (200ms per step)
            await asyncio.sleep(0.2)

        # Generate the test image
        log_worker("Generating image...")
        prompt = job.get("prompt", "test image")
        seed = job.get("seed", int(time.time()))

        # Note: In real scenario, we'd fetch and decrypt the prompt
        # For mock, we just use a placeholder
        image_data = generate_test_image(f"Mock: {prompt}", width, height, seed)

        # Calculate hash
        result_hash = "sha256:" + hashlib.sha256(image_data).hexdigest()
        log_info(f"  Image size: {len(image_data)} bytes")
        log_info(f"  Result hash: {result_hash[:30]}...")

        # Report job completion
        await self.ws.send(json.dumps({
            "type": "job_completed",
            "data": {
                "job_id": job_id,
                "success": True,
                "result_hash": result_hash,
                "generation_time_ms": int(steps * 200),
                "delivery_method": "coordinator",
            }
        }))

        # In real scenario, we'd upload to result_url
        # For mock, we just report completion
        log_success(f"Job {job_id[:8]}... completed!")
        self.jobs_completed += 1
        self.current_job = None

        # Send status update to mark as available again
        await self.send_status_update()

    async def message_loop(self):
        """Main message handling loop."""
        heartbeat_interval = 10  # seconds
        status_interval = 15  # seconds (status updates less frequent)
        last_heartbeat = 0
        last_status = 0

        while self.running and self.ws:
            try:
                # Check if we need to send heartbeat
                now = time.time()
                if now - last_heartbeat >= heartbeat_interval:
                    await self.send_heartbeat()
                    last_heartbeat = now

                # Check if we need to send status update
                if now - last_status >= status_interval:
                    await self.send_status_update()
                    last_status = now

                # Wait for message with timeout
                try:
                    msg = await asyncio.wait_for(self.ws.recv(), timeout=1.0)
                    data = json.loads(msg)
                    msg_type = data.get("type", "unknown")

                    if msg_type == "connected":
                        log_success(f"Dispatcher confirmed connection")

                    elif msg_type == "heartbeat_ack":
                        pass  # Normal heartbeat response

                    elif msg_type == "status_ack":
                        pass  # Status update acknowledged

                    elif msg_type == "job_assignment":
                        await self.handle_job_assignment(data)

                    elif msg_type == "offer":
                        # WebRTC offer from developer - in mock we skip actual WebRTC
                        log_info("Received WebRTC offer (mock - not processing)")

                    elif msg_type == "error":
                        log_error(f"Server error: {data.get('message', 'unknown')}")

                    else:
                        log_info(f"Received: {msg_type}")

                except asyncio.TimeoutError:
                    continue

            except websockets.exceptions.ConnectionClosed:
                log_warning("Connection closed. Attempting reconnect...")
                await asyncio.sleep(5)
                if await self.connect_dispatcher():
                    log_success("Reconnected!")
                else:
                    log_error("Reconnect failed")
                    self.running = False

            except Exception as e:
                log_error(f"Error in message loop: {e}")
                await asyncio.sleep(1)

    async def run(self):
        """Main worker loop."""
        log_worker("=" * 50)
        log_worker("Mock Worker Starting")
        log_worker("=" * 50)
        log_info(f"API URL: {API_URL}")
        log_info(f"Dispatcher: {DISPATCHER_WS_URL}")
        log_worker("=" * 50)

        # Register
        if not await self.register():
            return

        # Connect to dispatcher
        if not await self.connect_dispatcher():
            return

        # Initial heartbeat and status update (mark as available)
        await self.send_heartbeat()
        await self.send_status_update()

        log_success("Worker ready and waiting for jobs!")
        log_info("Press Ctrl+C to stop")
        print()

        # Run message loop
        try:
            await self.message_loop()
        except KeyboardInterrupt:
            log_warning("Shutting down...")

        # Cleanup
        if self.ws:
            await self.ws.close()

        log_info(f"Total jobs completed: {self.jobs_completed}")


async def main():
    """Main entry point."""
    # Check services first
    log_info("Checking services...")

    services_ok = True
    async with httpx.AsyncClient(timeout=5.0) as client:
        try:
            r = await client.get(f"{API_URL}/health")
            if r.status_code == 200:
                log_success("API service: Running")
            else:
                log_error(f"API service: Unhealthy ({r.status_code})")
                services_ok = False
        except Exception as e:
            log_error(f"API service: Not reachable ({e})")
            services_ok = False

        try:
            r = await client.get("http://localhost:8001/health")
            if r.status_code == 200:
                log_success("Dispatcher service: Running")
            else:
                log_error(f"Dispatcher service: Unhealthy ({r.status_code})")
                services_ok = False
        except Exception as e:
            log_error(f"Dispatcher service: Not reachable ({e})")
            services_ok = False

    if not services_ok:
        log_error("Required services not running!")
        log_info("Start coordinator: cd hive-coordinator && docker-compose up -d")
        return

    print()

    # Run worker
    worker = MockWorker()
    await worker.run()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nWorker stopped.")
