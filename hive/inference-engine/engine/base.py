"""
Base inference engine interface
"""

from abc import ABC, abstractmethod
from typing import Any, Dict, List, Optional


class BaseEngine(ABC):
    """Abstract base class for inference engines."""

    @abstractmethod
    def load_model(
        self,
        model_id: str,
        path: str,
        model_type: str,
        config: Dict[str, Any]
    ) -> bool:
        """Load a model into GPU memory."""
        pass

    @abstractmethod
    def unload_model(self, model_id: str) -> bool:
        """Unload a model from GPU memory."""
        pass

    @abstractmethod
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
        pass

    @abstractmethod
    def run_benchmark(self, test_type: str) -> Dict[str, Any]:
        """Run a performance benchmark."""
        pass

    @abstractmethod
    def is_ready(self) -> bool:
        """Check if the engine is ready for inference."""
        pass

    @abstractmethod
    def get_loaded_models(self) -> List[str]:
        """Get list of currently loaded model IDs."""
        pass

    @abstractmethod
    def get_vram_usage(self) -> int:
        """Get current VRAM usage in MB."""
        pass

    @abstractmethod
    def get_vram_total(self) -> int:
        """Get total VRAM in MB."""
        pass

    @abstractmethod
    def shutdown(self) -> None:
        """Cleanup and shutdown the engine."""
        pass
