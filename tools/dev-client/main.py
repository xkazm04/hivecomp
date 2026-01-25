#!/usr/bin/env python3
"""
Hive Developer CLI - Test client for simulating developer API calls
"""
import asyncio
import httpx
import json
import sys
from typing import Optional
from datetime import datetime

class Colors:
    """ANSI color codes"""
    HEADER = '\033[95m'
    BLUE = '\033[94m'
    CYAN = '\033[96m'
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    RED = '\033[91m'
    END = '\033[0m'
    BOLD = '\033[1m'

def print_header(text: str):
    """Print formatted header"""
    print(f"\n{Colors.BOLD}{Colors.CYAN}{text}{Colors.END}")
    print("=" * 60)

def print_success(text: str):
    """Print success message"""
    print(f"{Colors.GREEN}✅ {text}{Colors.END}")

def print_info(text: str):
    """Print info message"""
    print(f"{Colors.BLUE}ℹ️  {text}{Colors.END}")

def print_warning(text: str):
    """Print warning message"""
    print(f"{Colors.YELLOW}⚠️  {text}{Colors.END}")

def print_error(text: str):
    """Print error message"""
    print(f"{Colors.RED}❌ {text}{Colors.END}")

class HiveDeveloperClient:
    """Client for interacting with Hive Coordinator API"""

    def __init__(self, base_url: str = "http://localhost:8000"):
        self.base_url = base_url
        self.api_key: Optional[str] = None
        self.developer_id: Optional[str] = None

    async def register(self, email: str, password: str) -> dict:
        """Register a new developer account"""
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{self.base_url}/v1/developers/register",
                json={"email": email, "password": password}
            )
            response.raise_for_status()
            data = response.json()
            self.api_key = data["api_key"]
            self.developer_id = data.get("id")
            return data

    async def get_profile(self) -> dict:
        """Get developer profile"""
        headers = {"X-API-Key": self.api_key}
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{self.base_url}/v1/developers/me",
                headers=headers
            )
            response.raise_for_status()
            return response.json()

    async def add_credits(self, amount: int) -> dict:
        """Add credits to developer account (testing only)"""
        headers = {"X-API-Key": self.api_key}
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{self.base_url}/v1/billing/credits/add",
                headers=headers,
                json={"amount": amount}
            )
            response.raise_for_status()
            return response.json()

    async def get_balance(self) -> dict:
        """Get credit balance"""
        headers = {"X-API-Key": self.api_key}
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{self.base_url}/v1/billing/credits/balance",
                headers=headers
            )
            response.raise_for_status()
            return response.json()

    async def list_workers(self) -> dict:
        """List available workers in marketplace"""
        headers = {"X-API-Key": self.api_key}
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{self.base_url}/v1/marketplace/workers",
                headers=headers
            )
            response.raise_for_status()
            return response.json()

    async def get_marketplace_stats(self) -> dict:
        """Get marketplace statistics"""
        headers = {"X-API-Key": self.api_key}
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{self.base_url}/v1/marketplace/stats",
                headers=headers
            )
            response.raise_for_status()
            return response.json()

    async def create_job(
        self,
        prompt: str,
        model: str = "sdxl-turbo",
        width: int = 512,
        height: int = 512,
        steps: int = 4,
        negative_prompt: str = "",
        cfg_scale: float = 7.5,
        sampler: str = "euler"
    ) -> dict:
        """Create a generation job"""
        headers = {"X-API-Key": self.api_key}
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{self.base_url}/v1/jobs",
                headers=headers,
                json={
                    "prompt": prompt,
                    "model": model,
                    "width": width,
                    "height": height,
                    "steps": steps,
                    "negative_prompt": negative_prompt,
                    "cfg_scale": cfg_scale,
                    "sampler": sampler
                }
            )
            response.raise_for_status()
            return response.json()

    async def get_job(self, job_id: str) -> dict:
        """Get job status"""
        headers = {"X-API-Key": self.api_key}
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{self.base_url}/v1/jobs/{job_id}",
                headers=headers
            )
            response.raise_for_status()
            return response.json()

    async def list_jobs(self, status: Optional[str] = None, limit: int = 10) -> dict:
        """List developer's jobs"""
        headers = {"X-API-Key": self.api_key}
        params = {"limit": limit}
        if status:
            params["status"] = status

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(
                f"{self.base_url}/v1/jobs",
                headers=headers,
                params=params
            )
            response.raise_for_status()
            return response.json()

    async def cancel_job(self, job_id: str) -> dict:
        """Cancel a pending job"""
        headers = {"X-API-Key": self.api_key}
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{self.base_url}/v1/jobs/{job_id}/cancel",
                headers=headers
            )
            response.raise_for_status()
            return response.json()

async def main():
    """Run interactive developer test session"""
    print_header("🎨 Hive Developer CLI - Test Client")

    # Initialize client
    client = HiveDeveloperClient()

    try:
        # Step 1: Register developer
        print_header("Step 1: Register Developer")
        email = f"test_{datetime.now().timestamp()}@example.com"
        password = "password123"
        print_info(f"Registering with email: {email}")

        dev_data = await client.register(email, password)
        print_success(f"Registered successfully!")
        print_info(f"Developer ID: {dev_data.get('id')}")
        print_info(f"API Key: {dev_data['api_key'][:30]}...")

        # Step 2: Add credits
        print_header("Step 2: Add Credits")
        print_info("Adding 10,000 credits ($100 equivalent)...")

        credits_data = await client.add_credits(10000)
        print_success(f"Balance: {credits_data['balance']} credits")

        # Step 3: Check marketplace
        print_header("Step 3: Check Marketplace")
        print_info("Fetching marketplace statistics...")

        try:
            stats_data = await client.get_marketplace_stats()
            print_success(f"Total workers: {stats_data.get('total_workers', 0)}")
            print_success(f"Online workers: {stats_data.get('online_workers', 0)}")
        except Exception as e:
            print_warning(f"Could not fetch marketplace stats: {e}")

        print_info("Listing available workers...")
        workers_data = await client.list_workers()
        workers = workers_data.get('workers', [])

        if not workers:
            print_error("No workers available!")
            print_warning("Please start the Hive worker application first:")
            print_info("  cd hive")
            print_info("  npm run tauri dev")
            print_warning("\nThen wait for the worker to connect and register.")
            return

        print_success(f"Found {len(workers)} worker(s):")
        for idx, worker in enumerate(workers[:5], 1):
            status = "🟢 Online" if worker.get('is_online') else "⚫ Offline"
            print_info(f"  {idx}. {worker.get('gpu_name', 'Unknown')} - {status}")
            print_info(f"     Models: {', '.join(worker.get('supported_models', [])[:3])}")

        # Step 4: Create test job
        print_header("Step 4: Create Generation Job")

        prompt = "a cute robot holding a flower, digital art"
        print_info(f"Prompt: \"{prompt}\"")
        print_info(f"Model: sdxl-turbo")
        print_info(f"Resolution: 512x512")
        print_info(f"Steps: 4")

        job_data = await client.create_job(
            prompt=prompt,
            model="sdxl-turbo",
            width=512,
            height=512,
            steps=4
        )

        job_id = job_data["id"]
        print_success(f"Job created!")
        print_info(f"Job ID: {job_id}")
        print_info(f"Status: {job_data['status']}")
        print_info(f"Cost: {job_data.get('cost_credits', 0)} credits")

        # Step 5: Poll for job completion
        print_header("Step 5: Wait for Job Completion")
        print_info("Polling job status (max 60 seconds)...")

        completed = False
        for i in range(60):
            await asyncio.sleep(1)
            job_status = await client.get_job(job_id)
            status = job_status['status']

            if i % 5 == 0 or status != 'pending':
                print_info(f"[{i+1}s] Status: {status}")

            if status == "completed":
                print_success("Job completed successfully!")
                if job_status.get("result_url"):
                    print_info(f"Result URL: {job_status['result_url']}")
                print_info(f"Processing time: {job_status.get('processing_time_ms', 0)}ms")
                completed = True
                break
            elif status in ["failed", "cancelled", "expired"]:
                print_error(f"Job ended with status: {status}")
                if job_status.get("error_message"):
                    print_error(f"Error: {job_status['error_message']}")
                break

        if not completed:
            print_warning("Job did not complete within 60 seconds")
            print_info("This might be normal for complex generations")

        # Step 6: Check final balance
        print_header("Step 6: Final Balance")
        balance_data = await client.get_balance()
        print_success(f"Final balance: {balance_data['balance']} credits")

        # Summary
        print_header("✨ Test Summary")
        print_success("All steps completed successfully!")
        print_info(f"Developer registered: {email}")
        print_info(f"Job created: {job_id}")
        print_info(f"Final status: {status}")

    except httpx.HTTPStatusError as e:
        print_error(f"HTTP Error: {e.response.status_code}")
        print_error(f"Response: {e.response.text}")
        sys.exit(1)
    except Exception as e:
        print_error(f"Error: {e}")
        sys.exit(1)

if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n\n👋 Interrupted by user")
        sys.exit(0)
