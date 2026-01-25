"""
Benchmark runner for GPU performance testing
"""

import time
import logging
from typing import Any, Dict, List

import torch

logger = logging.getLogger(__name__)


def run_standard_benchmark(engine: 'DiffusersEngine') -> List[Dict[str, Any]]:
    """
    Run standard benchmark tests.
    Returns a list of test results.
    """
    results = []

    # Test 1: CUDA memory operations
    logger.info("Running CUDA memory test...")
    results.append(run_memory_test())

    # Test 2: Matrix operations
    logger.info("Running matrix operations test...")
    results.append(run_matrix_test())

    # Test 3: Convolution operations (simulates model inference)
    logger.info("Running convolution test...")
    results.append(run_conv_test())

    return results


def run_memory_test() -> Dict[str, Any]:
    """Test VRAM bandwidth and allocation speed."""
    start = time.time()

    # Allocate and transfer data
    for _ in range(10):
        x = torch.randn(512, 512, 512, device="cuda")
        y = x.clone()
        del x, y

    torch.cuda.synchronize()
    elapsed = time.time() - start

    return {
        "name": "memory_bandwidth",
        "time_ms": int(elapsed * 1000),
        "description": "VRAM allocation and transfer"
    }


def run_matrix_test() -> Dict[str, Any]:
    """Test matrix multiplication performance."""
    start = time.time()

    # Large matrix multiplications
    a = torch.randn(2048, 2048, device="cuda", dtype=torch.float16)
    b = torch.randn(2048, 2048, device="cuda", dtype=torch.float16)

    for _ in range(10):
        c = torch.matmul(a, b)

    torch.cuda.synchronize()
    elapsed = time.time() - start

    del a, b, c
    torch.cuda.empty_cache()

    return {
        "name": "matrix_multiply",
        "time_ms": int(elapsed * 1000),
        "description": "2048x2048 matrix multiplication (10x)"
    }


def run_conv_test() -> Dict[str, Any]:
    """Test convolution operations (similar to SD inference)."""
    start = time.time()

    # Simulate UNet-like convolutions
    x = torch.randn(1, 320, 64, 64, device="cuda", dtype=torch.float16)
    conv = torch.nn.Conv2d(320, 320, 3, padding=1).half().cuda()

    for _ in range(20):
        y = conv(x)

    torch.cuda.synchronize()
    elapsed = time.time() - start

    del x, y, conv
    torch.cuda.empty_cache()

    return {
        "name": "convolution",
        "time_ms": int(elapsed * 1000),
        "description": "UNet-like convolutions (20x)"
    }


def estimate_generation_time(benchmark_score: int, resolution: tuple) -> int:
    """
    Estimate generation time based on benchmark score and resolution.
    Returns estimated time in milliseconds.
    """
    width, height = resolution
    pixels = width * height

    # Base time for 512x512 at score 10000
    base_time = 3000  # 3 seconds
    base_pixels = 512 * 512

    # Scale by resolution
    resolution_factor = pixels / base_pixels

    # Scale by score (inverse relationship)
    score_factor = 10000 / benchmark_score if benchmark_score > 0 else 10

    estimated_ms = int(base_time * resolution_factor * score_factor)

    return estimated_ms


def calculate_images_per_hour(benchmark_score: int, resolution: tuple = (512, 512)) -> int:
    """
    Calculate estimated images per hour based on benchmark score.
    """
    time_per_image = estimate_generation_time(benchmark_score, resolution)

    if time_per_image <= 0:
        return 0

    images_per_hour = int(3600000 / time_per_image)  # 3600000 ms = 1 hour

    return images_per_hour
