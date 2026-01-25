"""
JSON-RPC Request Handlers
"""

import logging
from typing import Any, Dict

from .protocol import JsonRpcError, METHOD_NOT_FOUND, INVALID_PARAMS

logger = logging.getLogger(__name__)


class RequestHandler:
    """
    Handles JSON-RPC method calls by dispatching to the appropriate engine method.
    """

    def __init__(self, engine: 'DiffusersEngine'):
        self.engine = engine

        # Map method names to handler functions
        self.methods = {
            "load_model": self._handle_load_model,
            "unload_model": self._handle_unload_model,
            "generate": self._handle_generate,
            "benchmark": self._handle_benchmark,
            "status": self._handle_status,
            "shutdown": self._handle_shutdown,
            "get_vram_usage": self._handle_get_vram_usage,
        }

    def handle(self, method: str, params: Dict[str, Any]) -> Any:
        """
        Handle a JSON-RPC method call.
        """
        handler = self.methods.get(method)
        if handler is None:
            raise JsonRpcError(METHOD_NOT_FOUND, f"Method not found: {method}")

        return handler(params)

    def _handle_load_model(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """Load a model into GPU memory."""
        model_id = params.get("model_id")
        model_path = params.get("path")
        model_type = params.get("type", "sd15")
        config = params.get("config", {})

        if not model_id or not model_path:
            raise JsonRpcError(INVALID_PARAMS, "model_id and path are required")

        success = self.engine.load_model(model_id, model_path, model_type, config)

        return {
            "success": success,
            "model_id": model_id,
            "vram_used_mb": self.engine.get_vram_usage()
        }

    def _handle_unload_model(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """Unload a model from GPU memory."""
        model_id = params.get("model_id")

        if not model_id:
            raise JsonRpcError(INVALID_PARAMS, "model_id is required")

        success = self.engine.unload_model(model_id)

        return {
            "success": success,
            "model_id": model_id,
            "vram_used_mb": self.engine.get_vram_usage()
        }

    def _handle_generate(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """Generate an image."""
        # Required params
        model_id = params.get("model_id")
        prompt = params.get("prompt")

        if not model_id or not prompt:
            raise JsonRpcError(INVALID_PARAMS, "model_id and prompt are required")

        # Optional params with defaults
        negative_prompt = params.get("negative_prompt", "")
        width = params.get("width", 512)
        height = params.get("height", 512)
        steps = params.get("steps", 20)
        guidance_scale = params.get("guidance_scale", 7.5)
        seed = params.get("seed")

        result = self.engine.generate(
            model_id=model_id,
            prompt=prompt,
            negative_prompt=negative_prompt,
            width=width,
            height=height,
            steps=steps,
            guidance_scale=guidance_scale,
            seed=seed
        )

        return result

    def _handle_benchmark(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """Run a benchmark test."""
        test_type = params.get("test_type", "standard")

        result = self.engine.run_benchmark(test_type)

        return result

    def _handle_status(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """Get engine status."""
        return {
            "ready": self.engine.is_ready(),
            "loaded_models": self.engine.get_loaded_models(),
            "vram_used_mb": self.engine.get_vram_usage(),
            "cuda_available": self.engine.cuda_available
        }

    def _handle_shutdown(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """Shutdown the engine."""
        self.engine.shutdown()
        return {"success": True}

    def _handle_get_vram_usage(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """Get current VRAM usage."""
        return {
            "vram_used_mb": self.engine.get_vram_usage(),
            "vram_total_mb": self.engine.get_vram_total()
        }
