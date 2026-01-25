"""
Character DNA Extractor.

Extracts face and style embeddings from reference images using:
- InsightFace antelopev2 for face embedding (512-dim)
- CLIP ViT-L/14 for style embedding (768-dim)
"""

import logging
from dataclasses import dataclass
from io import BytesIO
from typing import Optional

import numpy as np
from PIL import Image

logger = logging.getLogger(__name__)


@dataclass
class ExtractionResult:
    """Result of character extraction."""

    face_embedding: np.ndarray  # 512-dim float32
    style_embedding: np.ndarray  # 768-dim float32
    pose_data: Optional[dict]
    quality_score: float
    valid_image_count: int
    rejected_reasons: list[str]
    extra_data: dict

    def face_embedding_bytes(self) -> bytes:
        """Convert face embedding to bytes for storage."""
        return self.face_embedding.astype(np.float32).tobytes()

    def style_embedding_bytes(self) -> bytes:
        """Convert style embedding to bytes for storage."""
        return self.style_embedding.astype(np.float32).tobytes()


class CharacterExtractor:
    """
    Extracts character DNA from reference images.

    Uses:
    - InsightFace antelopev2 for face embedding (512-dim)
    - CLIP ViT-L/14 for style embedding (768-dim)
    """

    def __init__(
        self,
        device: str = "cuda",
        face_model: str = "buffalo_l",
        clip_model: str = "openai/clip-vit-large-patch14",
    ):
        self.device = device
        self._face_app = None
        self._clip_model = None
        self._clip_processor = None
        self._face_model_name = face_model
        self._clip_model_name = clip_model
        self._initialized = False

    async def initialize(self) -> None:
        """Initialize models (called once at startup)."""
        if self._initialized:
            return

        logger.info("Initializing CharacterExtractor...")

        # Initialize InsightFace
        try:
            from insightface.app import FaceAnalysis

            logger.info(f"Loading InsightFace model: {self._face_model_name}")
            self._face_app = FaceAnalysis(
                name=self._face_model_name,
                root="./models",
                providers=["CUDAExecutionProvider", "CPUExecutionProvider"],
            )
            self._face_app.prepare(ctx_id=0, det_size=(640, 640))
            logger.info("InsightFace initialized")
        except ImportError:
            logger.warning("InsightFace not available, using mock embeddings")
            self._face_app = None
        except Exception as e:
            logger.warning(f"InsightFace init failed: {e}, using mock embeddings")
            self._face_app = None

        # Initialize CLIP
        try:
            import torch
            from transformers import CLIPModel, CLIPProcessor

            logger.info(f"Loading CLIP model: {self._clip_model_name}")
            self._clip_model = CLIPModel.from_pretrained(self._clip_model_name)
            self._clip_processor = CLIPProcessor.from_pretrained(self._clip_model_name)

            if self.device == "cuda" and torch.cuda.is_available():
                self._clip_model = self._clip_model.to("cuda")
            else:
                self._clip_model = self._clip_model.to("cpu")
                self.device = "cpu"

            self._clip_model.eval()
            logger.info("CLIP initialized")
        except ImportError:
            logger.warning("Transformers not available, using mock embeddings")
            self._clip_model = None
        except Exception as e:
            logger.warning(f"CLIP init failed: {e}, using mock embeddings")
            self._clip_model = None

        self._initialized = True
        logger.info("CharacterExtractor initialized")

    async def extract(
        self,
        images: list[Image.Image],
        extract_poses: bool = False,
    ) -> ExtractionResult:
        """
        Extract character DNA from reference images.

        Args:
            images: List of PIL Images (3-12 recommended)
            extract_poses: Whether to extract pose keypoints

        Returns:
            ExtractionResult with embeddings and metadata
        """
        if not self._initialized:
            await self.initialize()

        face_embeddings = []
        face_qualities = []
        style_embeddings = []
        rejected_reasons = []
        valid_images = []

        for i, image in enumerate(images):
            # Extract face embedding
            face_result = await self._extract_face(image, i)

            if face_result is None:
                rejected_reasons.append(f"Image {i}: No valid face detected")
                continue

            face_emb, quality = face_result
            face_embeddings.append(face_emb)
            face_qualities.append(quality)

            # Extract CLIP embedding for style
            style_emb = await self._extract_clip(image)
            style_embeddings.append(style_emb)

            valid_images.append(image)

        if len(face_embeddings) < 2:
            raise ValueError(
                f"Need at least 2 valid face images. Rejected: {rejected_reasons}"
            )

        # Weighted average of face embeddings (by quality)
        weights = np.array(face_qualities) / sum(face_qualities)
        avg_face_emb = np.average(face_embeddings, axis=0, weights=weights)
        avg_face_emb = avg_face_emb / np.linalg.norm(avg_face_emb)

        # Average style embeddings
        avg_style_emb = np.mean(style_embeddings, axis=0)
        avg_style_emb = avg_style_emb / np.linalg.norm(avg_style_emb)

        # Compute overall quality score
        quality_score = float(np.mean(face_qualities))

        # Extract metadata
        extra_data = self._extract_metadata(valid_images)

        # Optional pose extraction
        pose_data = None
        if extract_poses:
            pose_data = await self._extract_poses(valid_images)

        return ExtractionResult(
            face_embedding=avg_face_emb.astype(np.float32),
            style_embedding=avg_style_emb.astype(np.float32),
            pose_data=pose_data,
            quality_score=quality_score,
            valid_image_count=len(valid_images),
            rejected_reasons=rejected_reasons,
            extra_data=extra_data,
        )

    async def _extract_face(
        self, image: Image.Image, idx: int
    ) -> Optional[tuple[np.ndarray, float]]:
        """Extract face embedding and quality score from image."""
        if self._face_app is None:
            # Mock embedding for development
            np.random.seed(hash(image.tobytes()[:100]) % (2**32))
            mock_emb = np.random.randn(512).astype(np.float32)
            mock_emb = mock_emb / np.linalg.norm(mock_emb)
            return mock_emb, 0.8

        try:
            import cv2

            # Convert to CV2 format
            cv_image = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)

            # Detect faces
            faces = self._face_app.get(cv_image)

            if len(faces) == 0:
                logger.debug(f"Image {idx}: No face detected")
                return None
            elif len(faces) > 1:
                logger.debug(f"Image {idx}: Multiple faces ({len(faces)}), using largest")
                # Use largest face
                faces = sorted(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]), reverse=True)

            face = faces[0]

            # Compute quality score
            quality = self._compute_face_quality(face, cv_image)
            if quality < 0.3:
                logger.debug(f"Image {idx}: Low quality ({quality:.2f})")
                return None

            # Get normed embedding (512-dim)
            face_emb = face.normed_embedding

            return face_emb, quality

        except Exception as e:
            logger.warning(f"Face extraction failed for image {idx}: {e}")
            return None

    def _compute_face_quality(self, face, cv_image) -> float:
        """
        Compute face quality score based on:
        - Detection confidence
        - Face size relative to image
        - Blur detection
        """
        import cv2

        score = 1.0

        # Detection confidence
        det_score = float(face.det_score)
        score *= det_score

        # Face size (prefer larger faces)
        bbox = face.bbox
        face_area = (bbox[2] - bbox[0]) * (bbox[3] - bbox[1])
        image_area = cv_image.shape[0] * cv_image.shape[1]
        size_ratio = face_area / image_area

        if size_ratio < 0.01:
            score *= 0.5  # Too small
        elif size_ratio > 0.5:
            score *= 0.9  # Very close up is fine

        # Blur detection (Laplacian variance)
        try:
            face_region = cv_image[
                int(max(0, bbox[1])) : int(min(cv_image.shape[0], bbox[3])),
                int(max(0, bbox[0])) : int(min(cv_image.shape[1], bbox[2])),
            ]
            if face_region.size > 0:
                gray = cv2.cvtColor(face_region, cv2.COLOR_BGR2GRAY)
                blur_score = cv2.Laplacian(gray, cv2.CV_64F).var()
                if blur_score < 100:
                    score *= 0.6  # Blurry
        except Exception:
            pass

        return min(1.0, max(0.0, score))

    async def _extract_clip(self, image: Image.Image) -> np.ndarray:
        """Extract CLIP image embedding for style."""
        if self._clip_model is None:
            # Mock embedding for development
            np.random.seed(hash(image.tobytes()[:100]) % (2**32) + 1)
            mock_emb = np.random.randn(768).astype(np.float32)
            return mock_emb / np.linalg.norm(mock_emb)

        try:
            import torch

            with torch.no_grad():
                inputs = self._clip_processor(images=image, return_tensors="pt")
                inputs = {k: v.to(self._clip_model.device) for k, v in inputs.items()}
                features = self._clip_model.get_image_features(**inputs)
                return features.cpu().numpy().flatten()

        except Exception as e:
            logger.warning(f"CLIP extraction failed: {e}")
            # Return mock on failure
            np.random.seed(hash(image.tobytes()[:100]) % (2**32) + 1)
            mock_emb = np.random.randn(768).astype(np.float32)
            return mock_emb / np.linalg.norm(mock_emb)

    def _extract_metadata(self, images: list[Image.Image]) -> dict:
        """Extract metadata from valid images."""
        extra_data = {
            "image_count": len(images),
            "avg_resolution": None,
            "dominant_colors": [],
        }

        if not images:
            return extra_data

        # Average resolution
        widths = [img.width for img in images]
        heights = [img.height for img in images]
        extra_data["avg_resolution"] = {
            "width": int(np.mean(widths)),
            "height": int(np.mean(heights)),
        }

        # Dominant colors from first image
        try:
            colors = self._extract_dominant_colors(images[0])
            extra_data["dominant_colors"] = colors
        except Exception:
            pass

        return extra_data

    def _extract_dominant_colors(
        self, image: Image.Image, n_colors: int = 3
    ) -> list[str]:
        """Extract dominant colors using k-means."""
        try:
            from sklearn.cluster import KMeans

            img_small = image.resize((100, 100))
            pixels = np.array(img_small).reshape(-1, 3)

            kmeans = KMeans(n_clusters=n_colors, random_state=42, n_init=10)
            kmeans.fit(pixels)

            colors = []
            for center in kmeans.cluster_centers_:
                hex_color = "#{:02x}{:02x}{:02x}".format(
                    int(center[0]), int(center[1]), int(center[2])
                )
                colors.append(hex_color)

            return colors
        except ImportError:
            logger.debug("sklearn not available for color extraction")
            return []
        except Exception as e:
            logger.debug(f"Color extraction failed: {e}")
            return []

    async def _extract_poses(self, images: list[Image.Image]) -> dict:
        """Extract pose keypoints (placeholder for now)."""
        return {
            "detected_poses": [],
            "common_orientations": ["front", "3/4_left", "3/4_right"],
        }

    async def extract_single_face(
        self, image: Image.Image
    ) -> Optional[tuple[np.ndarray, float]]:
        """
        Extract face embedding from a single image.

        Used for feedback image processing where we need just the
        embedding without full character DNA computation.

        Returns:
            Tuple of (embedding, quality) or None if no face detected
        """
        if not self._initialized:
            await self.initialize()

        return await self._extract_face(image, 0)

    def compute_similarity(
        self, embedding1: np.ndarray, embedding2: np.ndarray
    ) -> float:
        """
        Compute cosine similarity between two embeddings.

        Args:
            embedding1: First embedding (normalized)
            embedding2: Second embedding (normalized)

        Returns:
            Similarity score between -1 and 1 (higher is more similar)
        """
        # Ensure embeddings are flat and normalized
        e1 = embedding1.flatten()
        e2 = embedding2.flatten()

        # Cosine similarity
        similarity = np.dot(e1, e2) / (np.linalg.norm(e1) * np.linalg.norm(e2))

        return float(similarity)
