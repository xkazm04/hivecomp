#!/usr/bin/env python3
"""
Result Receiver - HTTP server that receives generated images from workers.

Listens on port 3001 for POST requests containing generated image results.
Saves received images to the ./received_images/ directory and opens them.

Usage:
    python result_receiver.py
    python result_receiver.py --port 3001
"""

import argparse
import base64
import io
import json
import os
import sys
import subprocess
from datetime import datetime
from http.server import HTTPServer, BaseHTTPRequestHandler

# Fix Windows console encoding
if sys.platform == 'win32':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')

OUTPUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "received_images")


class Colors:
    CYAN = '\033[96m'
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    RED = '\033[91m'
    BLUE = '\033[94m'
    MAGENTA = '\033[95m'
    END = '\033[0m'
    BOLD = '\033[1m'


def log_info(msg): print(f"{Colors.BLUE}[INFO] {msg}{Colors.END}")
def log_success(msg): print(f"{Colors.GREEN}[OK] {msg}{Colors.END}")
def log_error(msg): print(f"{Colors.RED}[ERROR] {msg}{Colors.END}")
def log_data(msg): print(f"{Colors.CYAN}[DATA] {msg}{Colors.END}")


class ResultHandler(BaseHTTPRequestHandler):
    """HTTP handler for receiving image results."""

    def do_POST(self):
        content_length = int(self.headers.get('Content-Length', 0))
        body = self.rfile.read(content_length)

        try:
            data = json.loads(body)
        except json.JSONDecodeError:
            self.send_response(400)
            self.end_headers()
            self.wfile.write(b'{"error": "Invalid JSON"}')
            log_error("Received invalid JSON")
            return

        job_id = data.get("job_id", "unknown")
        success = data.get("success", False)
        image_b64 = data.get("image_base64")
        gen_time = data.get("generation_time_ms", 0)
        result_hash = data.get("result_hash", "")
        width = data.get("width", 0)
        height = data.get("height", 0)
        model = data.get("model", "unknown")

        print()
        print(f"{Colors.BOLD}{'=' * 60}{Colors.END}")
        log_success(f"RECEIVED IMAGE RESULT")
        print(f"{'=' * 60}")
        log_data(f"Job ID:          {job_id}")
        log_data(f"Success:         {success}")
        log_data(f"Model:           {model}")
        log_data(f"Dimensions:      {width}x{height}")
        log_data(f"Generation time: {gen_time}ms")
        log_data(f"Result hash:     {result_hash[:50]}...")

        if image_b64 and success:
            # Decode and save the image
            image_bytes = base64.b64decode(image_b64)
            log_data(f"Image size:      {len(image_bytes)} bytes")

            os.makedirs(OUTPUT_DIR, exist_ok=True)
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            filename = f"{timestamp}_{job_id[:8]}_{model}.png"
            filepath = os.path.join(OUTPUT_DIR, filename)

            with open(filepath, "wb") as f:
                f.write(image_bytes)

            log_success(f"Image saved:     {filepath}")
            print(f"{'=' * 60}")
            print()

            # Try to open the image
            try:
                if sys.platform == 'win32':
                    os.startfile(filepath)
                elif sys.platform == 'darwin':
                    subprocess.run(['open', filepath])
                else:
                    subprocess.run(['xdg-open', filepath])
                log_info("Image opened in default viewer")
            except Exception as e:
                log_info(f"Could not auto-open image: {e}")
        else:
            if not success:
                log_error(f"Job failed: {data.get('error', 'Unknown error')}")
            print(f"{'=' * 60}")
            print()

        # Send success response
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps({"status": "received", "job_id": job_id}).encode())

    def do_GET(self):
        """Health check endpoint."""
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps({"status": "ready", "service": "result-receiver"}).encode())

    def log_message(self, format, *args):
        """Suppress default HTTP logging."""
        pass


def main():
    parser = argparse.ArgumentParser(description="Result receiver for generated images")
    parser.add_argument("--port", type=int, default=3001, help="Port to listen on")
    args = parser.parse_args()

    os.makedirs(OUTPUT_DIR, exist_ok=True)

    print(f"{Colors.BOLD}{Colors.CYAN}{'=' * 60}{Colors.END}")
    print(f"{Colors.BOLD}{Colors.CYAN}  Image Result Receiver{Colors.END}")
    print(f"{Colors.BOLD}{Colors.CYAN}{'=' * 60}{Colors.END}")
    log_info(f"Listening on http://localhost:{args.port}")
    log_info(f"Images will be saved to: {OUTPUT_DIR}")
    log_info(f"Use callback_url: http://localhost:{args.port}/result")
    print()
    log_info("Waiting for results...")
    print()

    server = HTTPServer(('0.0.0.0', args.port), ResultHandler)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
        server.shutdown()


if __name__ == "__main__":
    main()
