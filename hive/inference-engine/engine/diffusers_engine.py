"""
Diffusers-based inference engine implementation
"""

import gc
import io
import base64
import logging
import time
from typing import Any, Dict, List, Optional

import torch
from PIL import Image

from .base import BaseEngine
from ipc.protocol import send_notification

logger = logging.getLogger(__name__)


class DiffusersEngine(BaseEngine):
    """
    Inference engine using HuggingFace Diffusers library.
    Supports SD 1.5, SDXL, and other diffusers-compatible models.
    """

    def __init__(self):
        self.models: Dict[str, Any] = {}
        self.cuda_available = torch.cuda.is_available()
        self.device = "cuda" if self.cuda_available else "cpu"

        logger.info(f"Diffusers engine initialized. CUDA available: {self.cuda_available}")
        if self.cuda_available:
            logger.info(f"GPU: {torch.cuda.get_device_name(0)}")
            logger.info(f"VRAM: {torch.cuda.get_device_properties(0).total_memory / 1024**3:.1f} GB")

    def load_model(
        self,
        model_id: str,
        path: str,
        model_type: str,
        config: Dict[str, Any]
    ) -> bool:
        """Load a model into GPU memory."""
        try:
            logger.info(f"Loading model {model_id} from {path} (type: {model_type})")

            # Import here to avoid slow startup if not needed
            from diffusers import StableDiffusionPipeline, StableDiffusionXLPipeline

            # Select pipeline class based on model type
            if model_type == "sdxl":
                pipeline_class = StableDiffusionXLPipeline
            else:
                pipeline_class = StableDiffusionPipeline

            # Load the pipeline
            dtype = torch.float16 if self.cuda_available else torch.float32

            pipe = pipeline_class.from_single_file(
                path,
                torch_dtype=dtype,
                use_safetensors=True
            )

            # Move to GPU
            pipe = pipe.to(self.device)

            # Enable memory optimizations
            if hasattr(pipe, 'enable_attention_slicing'):
                pipe.enable_attention_slicing()

            # Store the pipeline
            self.models[model_id] = {
                "pipeline": pipe,
                "type": model_type,
                "path": path
            }

            logger.info(f"Model {model_id} loaded successfully")
            return True

        except Exception as e:
            logger.error(f"Failed to load model {model_id}: {e}")
            return False

    def unload_model(self, model_id: str) -> bool:
        """Unload a model from GPU memory."""
        if model_id not in self.models:
            logger.warning(f"Model {model_id} not loaded")
            return False

        try:
            # Delete the model
            del self.models[model_id]

            # Clear CUDA cache
            if self.cuda_available:
                torch.cuda.empty_cache()
            gc.collect()

            logger.info(f"Model {model_id} unloaded")
            return True

        except Exception as e:
            logger.error(f"Failed to unload model {model_id}: {e}")
            return False

    def generate(
        self,
        model_id: str,
        prompt: str,
        negative_prompt: str = "",
        width: int = 512,
        height: int = 512,
        steps: int = 20,
        guidance_scale: float = 7.5,
        seed: Optional[int] = None
    ) -> Dict[str, Any]:
        """Generate an image."""
        if model_id not in self.models:
            return {
                "success": False,
                "error": f"Model {model_id} not loaded"
            }

        try:
            start_time = time.time()

            pipe = self.models[model_id]["pipeline"]

            # Set up generator for reproducibility
            generator = None
            if seed is not None:
                generator = torch.Generator(device=self.device).manual_seed(seed)

            # Progress callback
            def progress_callback(step: int, timestep: int, latents: torch.Tensor):
                percent = int((step / steps) * 100)
                send_notification("progress", {
                    "step": step,
                    "total_steps": steps,
                    "percent": percent
                })

            # Generate
            result = pipe(
                prompt=prompt,
                negative_prompt=negative_prompt if negative_prompt else None,
                width=width,
                height=height,
                num_inference_steps=steps,
                guidance_scale=guidance_scale,
                generator=generator,
                callback=progress_callback,
                callback_steps=1
            )

            # Get the image
            image = result.images[0]

            # Convert to base64
            buffer = io.BytesIO()
            image.save(buffer, format="PNG")
            image_base64 = base64.b64encode(buffer.getvalue()).decode()

            generation_time = time.time() - start_time

            return {
                "success": True,
                "image": image_base64,
                "generation_time_ms": int(generation_time * 1000),
                "actual_steps": steps,
                "seed": seed
            }

        except Exception as e:
            logger.error(f"Generation failed: {e}")
            return {
                "success": False,
                "error": str(e)
            }

    def run_benchmark(self, test_type: str) -> Dict[str, Any]:
        """Run a performance benchmark."""
        logger.info(f"Running benchmark: {test_type}")

        results = {
            "test_type": test_type,
            "cuda_available": self.cuda_available,
            "device": self.device,
            "tests": []
        }

        if not self.cuda_available:
            results["error"] = "CUDA not available, benchmark skipped"
            return results

        try:
            # Import benchmark utilities
            from benchmark.runner import run_standard_benchmark

            benchmark_results = run_standard_benchmark(self)
            results["tests"] = benchmark_results

            # Calculate overall score
            if benchmark_results:
                avg_time = sum(t["time_ms"] for t in benchmark_results) / len(benchmark_results)
                # Score is inversely proportional to time (faster = higher score)
                results["score"] = int(10000 / (avg_time / 1000))
            else:
                results["score"] = 0

        except ImportError:
            # Fallback if benchmark module not available
            logger.warning("Benchmark module not available, running simple test")

            # Simple CUDA test
            start = time.time()
            x = torch.randn(1000, 1000, device="cuda")
            y = torch.matmul(x, x)
            torch.cuda.synchronize()
            elapsed = time.time() - start

            results["tests"] = [{
                "name": "matrix_multiply",
                "time_ms": int(elapsed * 1000)
            }]
            results["score"] = int(1000 / elapsed)

        return results

    def is_ready(self) -> bool:
        """Check if the engine is ready for inference."""
        return len(self.models) > 0

    def get_loaded_models(self) -> List[str]:
        """Get list of currently loaded model IDs."""
        return list(self.models.keys())

    def get_vram_usage(self) -> int:
        """Get current VRAM usage in MB."""
        if not self.cuda_available:
            return 0

        return int(torch.cuda.memory_allocated() / 1024 / 1024)

    def get_vram_total(self) -> int:
        """Get total VRAM in MB."""
        if not self.cuda_available:
            return 0

        return int(torch.cuda.get_device_properties(0).total_memory / 1024 / 1024)

    def shutdown(self) -> None:
        """Cleanup and shutdown the engine."""
        logger.info("Shutting down inference engine...")

        # Unload all models
        for model_id in list(self.models.keys()):
            self.unload_model(model_id)

        # Final cleanup
        if self.cuda_available:
            torch.cuda.empty_cache()
        gc.collect()

        logger.info("Inference engine shutdown complete")
