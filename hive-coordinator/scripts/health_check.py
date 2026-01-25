#!/usr/bin/env python3
"""
Health check script for all services.

Verifies that all services are running and healthy.

Usage:
    python scripts/health_check.py
    python scripts/health_check.py --verbose
"""

import argparse
import asyncio
import sys
from typing import Optional

import httpx


SERVICES = {
    "api": "http://localhost:8000/health",
    "dispatcher": "http://localhost:8001/health",
    "matcher": "http://localhost:8002/health",
    "payment": "http://localhost:8003/health",
}

INFRASTRUCTURE = {
    "postgres": ("localhost", 5432),
    "redis": ("localhost", 6379),
    "nats": ("localhost", 4222),
}


async def check_http_health(name: str, url: str, verbose: bool = False) -> tuple[str, bool, Optional[dict]]:
    """Check health of an HTTP service."""
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.get(url)
            if response.status_code == 200:
                data = response.json()
                return name, True, data if verbose else None
            else:
                return name, False, {"error": f"Status {response.status_code}"}
    except httpx.ConnectError:
        return name, False, {"error": "Connection refused"}
    except Exception as e:
        return name, False, {"error": str(e)}


async def check_tcp_health(name: str, host: str, port: int) -> tuple[str, bool, Optional[str]]:
    """Check if a TCP port is open."""
    try:
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(host, port),
            timeout=5.0,
        )
        writer.close()
        await writer.wait_closed()
        return name, True, None
    except asyncio.TimeoutError:
        return name, False, "Connection timeout"
    except ConnectionRefusedError:
        return name, False, "Connection refused"
    except Exception as e:
        return name, False, str(e)


async def main(verbose: bool = False):
    print("=" * 60)
    print("Hive Coordinator Health Check")
    print("=" * 60)
    print()

    all_healthy = True

    # Check infrastructure
    print("Infrastructure:")
    print("-" * 40)
    infra_tasks = [
        check_tcp_health(name, host, port)
        for name, (host, port) in INFRASTRUCTURE.items()
    ]
    infra_results = await asyncio.gather(*infra_tasks)

    for name, healthy, error in infra_results:
        status = "✓" if healthy else "✗"
        host, port = INFRASTRUCTURE[name]
        if healthy:
            print(f"  {status} {name}: {host}:{port}")
        else:
            print(f"  {status} {name}: {host}:{port} - {error}")
            all_healthy = False

    print()

    # Check services
    print("Services:")
    print("-" * 40)
    service_tasks = [
        check_http_health(name, url, verbose)
        for name, url in SERVICES.items()
    ]
    service_results = await asyncio.gather(*service_tasks)

    for name, healthy, data in service_results:
        status = "✓" if healthy else "✗"
        if healthy:
            print(f"  {status} {name}: healthy")
            if verbose and data:
                for key, value in data.items():
                    print(f"      {key}: {value}")
        else:
            error = data.get("error", "Unknown error") if data else "Unknown error"
            print(f"  {status} {name}: {error}")
            all_healthy = False

    print()
    print("=" * 60)

    if all_healthy:
        print("All services healthy!")
        return 0
    else:
        print("Some services are unhealthy!")
        return 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Check health of all services")
    parser.add_argument(
        "--verbose", "-v",
        action="store_true",
        help="Show detailed health information",
    )
    args = parser.parse_args()

    exit_code = asyncio.run(main(args.verbose))
    sys.exit(exit_code)
