#!/usr/bin/env python3
"""
GPU Hive Inference Engine
Main entry point with JSON-RPC 2.0 IPC over stdin/stdout
"""

import sys
import json
import logging
from typing import Optional

from ipc.protocol import JsonRpcProtocol
from ipc.handlers import RequestHandler
from engine.diffusers_engine import DiffusersEngine

# Configure logging to stderr (stdout is for IPC)
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    stream=sys.stderr
)
logger = logging.getLogger(__name__)


def main():
    """Main entry point for the inference engine."""
    logger.info("GPU Hive Inference Engine starting...")

    # Initialize the inference engine
    engine = DiffusersEngine()

    # Initialize the request handler
    handler = RequestHandler(engine)

    # Initialize the protocol handler
    protocol = JsonRpcProtocol(handler)

    logger.info("Inference engine ready, waiting for commands...")

    # Main IPC loop
    try:
        while True:
            # Read a line from stdin
            line = sys.stdin.readline()

            if not line:
                # EOF - parent process closed stdin
                logger.info("Stdin closed, shutting down...")
                break

            line = line.strip()
            if not line:
                continue

            try:
                # Parse and handle the request
                response = protocol.handle_message(line)

                if response:
                    # Write response to stdout
                    print(json.dumps(response), flush=True)

            except Exception as e:
                logger.error(f"Error handling message: {e}")
                # Send error response
                error_response = {
                    "jsonrpc": "2.0",
                    "error": {
                        "code": -32603,
                        "message": str(e)
                    },
                    "id": None
                }
                print(json.dumps(error_response), flush=True)

    except KeyboardInterrupt:
        logger.info("Keyboard interrupt, shutting down...")
    finally:
        # Cleanup
        engine.shutdown()
        logger.info("Inference engine stopped.")


if __name__ == "__main__":
    main()
