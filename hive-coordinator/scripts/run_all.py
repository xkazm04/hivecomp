#!/usr/bin/env python3
"""
Development script to run all services locally.

This script starts all services in separate processes for local development.
For production, use Docker Compose or Kubernetes.

Usage:
    python scripts/run_all.py
    python scripts/run_all.py --service api
    python scripts/run_all.py --service dispatcher
"""

import argparse
import asyncio
import os
import signal
import subprocess
import sys
from pathlib import Path

# Add project root to path
PROJECT_ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(PROJECT_ROOT))


SERVICES = {
    "api": {
        "module": "services.api.main",
        "port": 8000,
        "description": "REST API service",
    },
    "dispatcher": {
        "module": "services.dispatcher.main",
        "port": 8001,
        "description": "WebSocket dispatcher service",
    },
    "matcher": {
        "module": "services.matcher.main",
        "port": 8002,
        "description": "Job matcher service",
    },
    "payment": {
        "module": "services.payment.main",
        "port": 8003,
        "description": "Payment processor service",
    },
}


def run_service(name: str, config: dict) -> subprocess.Popen:
    """Start a service as a subprocess."""
    env = os.environ.copy()
    env["SERVICE_NAME"] = name

    print(f"Starting {name} on port {config['port']}...")

    process = subprocess.Popen(
        [sys.executable, "-m", config["module"]],
        env=env,
        cwd=PROJECT_ROOT,
    )

    return process


def main():
    parser = argparse.ArgumentParser(description="Run hive-coordinator services")
    parser.add_argument(
        "--service",
        "-s",
        choices=list(SERVICES.keys()) + ["all"],
        default="all",
        help="Service to run (default: all)",
    )
    args = parser.parse_args()

    processes = []

    def shutdown(sig, frame):
        print("\nShutting down services...")
        for p in processes:
            p.terminate()
        for p in processes:
            p.wait()
        sys.exit(0)

    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGTERM, shutdown)

    if args.service == "all":
        services_to_run = SERVICES
    else:
        services_to_run = {args.service: SERVICES[args.service]}

    print("=" * 60)
    print("Hive Coordinator - Development Mode")
    print("=" * 60)
    print()
    print("Services to start:")
    for name, config in services_to_run.items():
        print(f"  - {name}: {config['description']} (port {config['port']})")
    print()
    print("Prerequisites:")
    print("  - PostgreSQL running on localhost:5432")
    print("  - Redis running on localhost:6379")
    print("  - NATS running on localhost:4222")
    print()
    print("Press Ctrl+C to stop all services")
    print("=" * 60)
    print()

    for name, config in services_to_run.items():
        process = run_service(name, config)
        processes.append(process)

    # Wait for all processes
    try:
        for p in processes:
            p.wait()
    except KeyboardInterrupt:
        shutdown(None, None)


if __name__ == "__main__":
    main()
