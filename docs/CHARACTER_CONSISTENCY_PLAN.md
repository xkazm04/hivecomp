# Character Consistency Implementation Plan

## Overview

This document outlines the complete implementation plan for adding **training-free character consistency** to HiveComp, allowing developers to generate images with consistent characters across multiple generations without model fine-tuning.

## Research Summary (January 2026)

### State-of-the-Art Techniques

| Technology | Source | Key Innovation | VRAM | Speed |
|------------|--------|----------------|------|-------|
| **FLUX.2** | [Black Forest Labs](https://bfl.ai/models/flux-2) | 10 multi-reference images, 32B flow transformer | 80GB full / 18GB quantized | Medium |
| **EditID** | [arXiv 2503.12526](https://arxiv.org/abs/2503.12526) | Training-free editability on DiT | ~12GB | Fast |
| **EditIDv2** | [arXiv 2509.05659](https://arxiv.org/abs/2509.05659) | Long prompts, complex scenes | ~12GB | Fast |
| **IP-Adapter-FaceID-PlusV2** | [HuggingFace](https://huggingface.co/h94/IP-Adapter-FaceID) | InsightFace + CLIP hybrid | 6-8GB | Fast |
| **PuLID** | [arXiv](https://arxiv.org/html/2404.16022v2) | Contrastive alignment, ID loss | 12GB+ | Medium |
| **InstantID** | [GitHub](https://instantid.github.io/) | IdentityNet + landmarks | 8-10GB | Medium |

### Chosen Approach: Tiered System

```
┌─────────────────────────────────────────────────────────────────┐
│                    TIERED CHARACTER SYSTEM                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  STANDARD TIER (Most Workers)                                    │
│  ├── IP-Adapter-FaceID-PlusV2 for SDXL                          │
│  ├── InsightFace antelopev2 for face embedding                  │
│  ├── CLIP for style embedding                                    │
│  └── ControlNet OpenPose for pose control                       │
│                                                                  │
│  PREMIUM TIER (High-VRAM Workers)                               │
│  ├── FLUX.2 with multi-reference (up to 10 images)              │
│  ├── Native character consistency                                │
│  └── Higher quality, slower generation                          │
│                                                                  │
│  EDITABILITY TIER (Coming Soon)                                 │
│  ├── EditID/EditIDv2 integration                                │
│  └── Better pose/attribute control                              │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## Architecture

### System Overview

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                         CHARACTER CONSISTENCY ARCHITECTURE                    │
├──────────────────────────────────────────────────────────────────────────────┤
│                                                                               │
│   DEVELOPER DESKTOP APP (Tauri)          COORDINATOR                          │
│   ┌─────────────────────────────┐       ┌─────────────────────────────────┐  │
│   │                             │       │                                 │  │
│   │  Local Folder Access        │       │   Character Service             │  │
│   │  ┌───────────────────────┐  │       │   ┌───────────────────────────┐ │  │
│   │  │ /characters/          │  │       │   │ • Store character DNA     │ │  │
│   │  │   alice/              │  │       │   │ • Manage references       │ │  │
│   │  │     ref_001.jpg       │──┼──────►│   │ • Validate embeddings     │ │  │
│   │  │     ref_002.jpg       │  │  API  │   │ • Access control          │ │  │
│   │  │     ref_003.jpg       │  │       │   └───────────────────────────┘ │  │
│   │  │   bob/                │  │       │                                 │  │
│   │  │     ref_001.png       │  │       │   Extraction Service (GPU)      │  │
│   │  └───────────────────────┘  │       │   ┌───────────────────────────┐ │  │
│   │                             │       │   │ • InsightFace (face)      │ │  │
│   │  Character Manager UI       │       │   │ • CLIP (style)            │ │  │
│   │  ┌───────────────────────┐  │       │   │ • OpenPose (pose)         │ │  │
│   │  │ [+] Add Character     │  │       │   │ • Quality scoring         │ │  │
│   │  │                       │  │       │   └───────────────────────────┘ │  │
│   │  │ ┌─────┐ ┌─────┐      │  │       │                                 │  │
│   │  │ │Alice│ │ Bob │      │  │       └─────────────────────────────────┘  │
│   │  │ │ 5📷 │ │ 3📷 │      │  │                      │                      │
│   │  │ │ ✓   │ │ ⟳   │      │  │                      │                      │
│   │  │ └─────┘ └─────┘      │  │                      ▼                      │
│   │  │                       │  │       ┌─────────────────────────────────┐  │
│   │  │ [Generate with Alice] │  │       │   WORKER (GPU Provider)         │  │
│   │  └───────────────────────┘  │       │   ┌───────────────────────────┐ │  │
│   │                             │       │   │ IP-Adapter-FaceID-PlusV2  │ │  │
│   └─────────────────────────────┘       │   │ or FLUX.2 multi-ref       │ │  │
│                                         │   │                           │ │  │
│                                         │   │ Character DNA ──► Image   │ │  │
│                                         │   └───────────────────────────┘ │  │
│                                         └─────────────────────────────────┘  │
│                                                                               │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Character DNA Structure

```
┌─────────────────────────────────────────────────────────────────┐
│                      CHARACTER DNA (~5-10KB)                     │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  Header                                                          │
│  ├── version: "1.0"                                             │
│  ├── character_id: UUID                                         │
│  ├── created_at: timestamp                                      │
│  └── reference_count: 5                                         │
│                                                                  │
│  Face Embedding (InsightFace antelopev2)                        │
│  ├── embedding: float32[512]  (~2KB)                            │
│  ├── quality_score: 0.92                                        │
│  └── detection_confidence: 0.99                                 │
│                                                                  │
│  Style Embedding (CLIP ViT-H/14)                                │
│  ├── embedding: float32[768]  (~3KB)                            │
│  └── style_variance: 0.15                                       │
│                                                                  │
│  Reference Poses (Optional, for ControlNet)                     │
│  ├── pose_keypoints: list[float32[17,3]]                        │
│  └── common_poses: ["front", "3/4", "profile"]                  │
│                                                                  │
│  Metadata                                                        │
│  ├── dominant_colors: ["#f5d6c6", "#2c1810"]                   │
│  ├── estimated_age: "25-35"                                     │
│  ├── estimated_gender: "female"                                 │
│  └── distinctive_features: ["glasses", "freckles"]              │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## Implementation Phases

### Phase 1: Database & API Foundation (Week 1)

#### 1.1 Database Schema

```sql
-- Characters table
CREATE TABLE characters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    developer_id UUID NOT NULL REFERENCES developers(id),
    name VARCHAR(100) NOT NULL,
    description TEXT,

    -- Character DNA (stored as binary for efficiency)
    face_embedding BYTEA,           -- 512 floats = 2048 bytes
    style_embedding BYTEA,          -- 768 floats = 3072 bytes
    pose_data JSONB,                -- Optional pose keypoints

    -- Metadata
    metadata JSONB DEFAULT '{}',
    quality_score FLOAT,
    reference_count INTEGER DEFAULT 0,

    -- Status
    status VARCHAR(20) DEFAULT 'pending',  -- pending, processing, ready, failed
    error_message TEXT,

    -- Timestamps
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),

    UNIQUE(developer_id, name)
);

-- Character reference images
CREATE TABLE character_references (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    character_id UUID NOT NULL REFERENCES characters(id) ON DELETE CASCADE,

    -- Image data
    image_hash VARCHAR(64) NOT NULL,     -- SHA-256 of original
    thumbnail_url VARCHAR(500),           -- S3/R2 URL for preview

    -- Extracted features (per-image, before averaging)
    face_embedding BYTEA,
    face_bbox JSONB,                      -- {x, y, w, h}
    face_quality FLOAT,

    -- Metadata
    width INTEGER,
    height INTEGER,
    is_primary BOOLEAN DEFAULT FALSE,

    created_at TIMESTAMP DEFAULT NOW()
);

-- Index for fast lookups
CREATE INDEX idx_characters_developer ON characters(developer_id);
CREATE INDEX idx_characters_status ON characters(status);
CREATE INDEX idx_character_refs_character ON character_references(character_id);
```

#### 1.2 API Endpoints

```yaml
# Character Management API

# Create character (initiates extraction)
POST /v1/characters/
  Request:
    name: string (required)
    description: string (optional)
    reference_images: list[base64] (3-12 images, required)
  Response:
    id: uuid
    name: string
    status: "processing"
    reference_count: integer
    estimated_completion_seconds: integer

# Get character details
GET /v1/characters/{character_id}
  Response:
    id: uuid
    name: string
    description: string
    status: "pending" | "processing" | "ready" | "failed"
    quality_score: float (0-1)
    reference_count: integer
    metadata: object
    references: list[{id, thumbnail_url, is_primary}]
    created_at: timestamp

# List developer's characters
GET /v1/characters/
  Query params:
    status: string (optional filter)
    limit: integer (default 20)
    offset: integer (default 0)
  Response:
    characters: list[CharacterSummary]
    total: integer

# Update character
PATCH /v1/characters/{character_id}
  Request:
    name: string (optional)
    description: string (optional)
  Response:
    character: Character

# Add reference images to existing character
POST /v1/characters/{character_id}/references
  Request:
    images: list[base64] (1-5 images)
  Response:
    added_count: integer
    new_reference_count: integer
    status: "reprocessing"

# Remove reference image
DELETE /v1/characters/{character_id}/references/{reference_id}
  Response:
    success: boolean
    new_reference_count: integer

# Delete character
DELETE /v1/characters/{character_id}
  Response:
    success: boolean

# Get character DNA (for direct worker use)
GET /v1/characters/{character_id}/dna
  Response:
    character_id: uuid
    version: string
    face_embedding: base64 (float32 array)
    style_embedding: base64 (float32 array)
    pose_data: object (optional)
    metadata: object

# Generate with character
POST /v1/jobs/
  Request:
    prompt: string
    character_id: uuid (optional - for character consistency)
    pose_reference: base64 (optional - for pose control)
    model: string
    width: integer
    height: integer
    steps: integer
    character_weight: float (0.5-1.0, default 0.8)
    ...other params
```

#### 1.3 Pydantic Schemas

```python
# shared/schemas/character.py

from pydantic import BaseModel, Field
from typing import Optional
from uuid import UUID
from datetime import datetime
from enum import Enum

class CharacterStatus(str, Enum):
    PENDING = "pending"
    PROCESSING = "processing"
    READY = "ready"
    FAILED = "failed"

class CharacterCreate(BaseModel):
    """Request to create a new character."""
    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=500)
    reference_images: list[str] = Field(
        ...,
        min_length=3,
        max_length=12,
        description="Base64-encoded images"
    )

class CharacterReference(BaseModel):
    """A single reference image for a character."""
    id: UUID
    thumbnail_url: Optional[str]
    is_primary: bool
    face_quality: float

class CharacterResponse(BaseModel):
    """Full character details."""
    id: UUID
    name: str
    description: Optional[str]
    status: CharacterStatus
    quality_score: Optional[float]
    reference_count: int
    metadata: dict
    references: list[CharacterReference]
    created_at: datetime
    updated_at: datetime

class CharacterSummary(BaseModel):
    """Character summary for list views."""
    id: UUID
    name: str
    status: CharacterStatus
    quality_score: Optional[float]
    reference_count: int
    primary_thumbnail_url: Optional[str]
    created_at: datetime

class CharacterDNA(BaseModel):
    """Character DNA for generation."""
    character_id: UUID
    version: str = "1.0"
    face_embedding: str  # Base64-encoded float32 array
    style_embedding: str  # Base64-encoded float32 array
    pose_data: Optional[dict]
    metadata: dict

class AddReferencesRequest(BaseModel):
    """Add more reference images."""
    images: list[str] = Field(
        ...,
        min_length=1,
        max_length=5,
        description="Base64-encoded images"
    )

class JobCreateWithCharacter(BaseModel):
    """Job creation with optional character."""
    prompt: str
    model: str
    width: int = 512
    height: int = 512
    steps: int = 20

    # Character consistency
    character_id: Optional[UUID] = None
    character_weight: float = Field(0.8, ge=0.5, le=1.0)
    pose_reference: Optional[str] = None  # Base64 image for pose

    # Standard params
    cfg_scale: float = 7.5
    sampler: str = "euler"
    developer_pubkey: str
```

---

### Phase 2: Extraction Service (Week 2)

#### 2.1 Extraction Worker Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    EXTRACTION SERVICE                            │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│   NATS Subject: extraction.pending                               │
│                                                                  │
│   ┌─────────────────────────────────────────────────────────┐   │
│   │                 Extraction Worker (GPU)                  │   │
│   │                                                          │   │
│   │   1. Receive character_id + image URLs                   │   │
│   │                    ▼                                     │   │
│   │   2. Download images from S3/R2                          │   │
│   │                    ▼                                     │   │
│   │   3. Face Detection & Alignment (InsightFace)            │   │
│   │      ├── Detect faces in each image                      │   │
│   │      ├── Reject images with 0 or >1 faces               │   │
│   │      ├── Align faces to standard orientation             │   │
│   │      └── Score face quality (blur, occlusion, angle)     │   │
│   │                    ▼                                     │   │
│   │   4. Face Embedding Extraction                           │   │
│   │      ├── Extract 512-dim embedding per face              │   │
│   │      ├── Weight by quality score                         │   │
│   │      └── Average to single embedding                     │   │
│   │                    ▼                                     │   │
│   │   5. Style Embedding Extraction (CLIP)                   │   │
│   │      ├── Extract 768-dim embedding per image             │   │
│   │      └── Average across references                       │   │
│   │                    ▼                                     │   │
│   │   6. Pose Extraction (Optional)                          │   │
│   │      ├── OpenPose keypoint detection                     │   │
│   │      └── Store common poses for reference                │   │
│   │                    ▼                                     │   │
│   │   7. Generate Thumbnails                                 │   │
│   │      └── Upload to S3/R2                                 │   │
│   │                    ▼                                     │   │
│   │   8. Update Database                                     │   │
│   │      ├── Store embeddings                                │   │
│   │      ├── Update status to "ready"                        │   │
│   │      └── Set quality score                               │   │
│   │                                                          │   │
│   └─────────────────────────────────────────────────────────┘   │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

#### 2.2 Extraction Service Implementation

```python
# services/extraction/extractor.py

import numpy as np
import torch
from PIL import Image
from insightface.app import FaceAnalysis
from transformers import CLIPProcessor, CLIPModel
import cv2
from typing import Optional
import logging

logger = logging.getLogger(__name__)


class CharacterExtractor:
    """
    Extracts character DNA from reference images.

    Uses:
    - InsightFace antelopev2 for face embedding (512-dim)
    - CLIP ViT-H/14 for style embedding (768-dim)
    - OpenPose for pose keypoints (optional)
    """

    def __init__(
        self,
        device: str = "cuda",
        face_model: str = "antelopev2",
        clip_model: str = "openai/clip-vit-large-patch14",
    ):
        self.device = device

        # Initialize InsightFace
        logger.info(f"Loading InsightFace model: {face_model}")
        self.face_app = FaceAnalysis(
            name=face_model,
            root="./models",
            providers=['CUDAExecutionProvider', 'CPUExecutionProvider']
        )
        self.face_app.prepare(ctx_id=0, det_size=(640, 640))

        # Initialize CLIP
        logger.info(f"Loading CLIP model: {clip_model}")
        self.clip_model = CLIPModel.from_pretrained(clip_model).to(device)
        self.clip_processor = CLIPProcessor.from_pretrained(clip_model)
        self.clip_model.eval()

        logger.info("CharacterExtractor initialized")

    async def extract(
        self,
        images: list[Image.Image],
        extract_poses: bool = False,
    ) -> "CharacterDNAResult":
        """
        Extract character DNA from reference images.

        Args:
            images: List of PIL Images (3-12 recommended)
            extract_poses: Whether to extract pose keypoints

        Returns:
            CharacterDNAResult with embeddings and metadata
        """
        face_embeddings = []
        face_qualities = []
        style_embeddings = []
        valid_images = []
        rejected_reasons = []

        for i, image in enumerate(images):
            # Convert to CV2 format for InsightFace
            cv_image = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)

            # Detect faces
            faces = self.face_app.get(cv_image)

            if len(faces) == 0:
                rejected_reasons.append(f"Image {i}: No face detected")
                continue
            elif len(faces) > 1:
                rejected_reasons.append(f"Image {i}: Multiple faces detected ({len(faces)})")
                continue

            face = faces[0]

            # Quality checks
            quality = self._compute_face_quality(face, cv_image)
            if quality < 0.3:
                rejected_reasons.append(f"Image {i}: Low quality ({quality:.2f})")
                continue

            # Extract face embedding (512-dim)
            face_emb = face.normed_embedding
            face_embeddings.append(face_emb)
            face_qualities.append(quality)

            # Extract CLIP embedding for style
            style_emb = self._extract_clip_embedding(image)
            style_embeddings.append(style_emb)

            valid_images.append(image)

        if len(face_embeddings) < 2:
            raise ValueError(
                f"Need at least 2 valid face images. "
                f"Rejected: {rejected_reasons}"
            )

        # Weighted average of face embeddings (by quality)
        weights = np.array(face_qualities) / sum(face_qualities)
        avg_face_emb = np.average(face_embeddings, axis=0, weights=weights)
        avg_face_emb = avg_face_emb / np.linalg.norm(avg_face_emb)  # Normalize

        # Average style embeddings
        avg_style_emb = np.mean(style_embeddings, axis=0)
        avg_style_emb = avg_style_emb / np.linalg.norm(avg_style_emb)

        # Compute overall quality score
        quality_score = np.mean(face_qualities)

        # Extract metadata
        metadata = self._extract_metadata(faces[0] if faces else None, valid_images)

        # Optional pose extraction
        pose_data = None
        if extract_poses:
            pose_data = self._extract_poses(valid_images)

        return CharacterDNAResult(
            face_embedding=avg_face_emb.astype(np.float32),
            style_embedding=avg_style_emb.astype(np.float32),
            pose_data=pose_data,
            quality_score=quality_score,
            valid_image_count=len(valid_images),
            rejected_reasons=rejected_reasons,
            metadata=metadata,
        )

    def _compute_face_quality(self, face, cv_image) -> float:
        """
        Compute face quality score based on:
        - Detection confidence
        - Face size relative to image
        - Blur detection
        - Frontal-ness (yaw/pitch angles if available)
        """
        score = 1.0

        # Detection confidence
        det_score = face.det_score
        score *= det_score

        # Face size (prefer larger faces)
        bbox = face.bbox
        face_area = (bbox[2] - bbox[0]) * (bbox[3] - bbox[1])
        image_area = cv_image.shape[0] * cv_image.shape[1]
        size_ratio = face_area / image_area
        if size_ratio < 0.01:
            score *= 0.5  # Too small
        elif size_ratio > 0.5:
            score *= 0.9  # Very close up

        # Blur detection (Laplacian variance)
        face_region = cv_image[
            int(bbox[1]):int(bbox[3]),
            int(bbox[0]):int(bbox[2])
        ]
        if face_region.size > 0:
            gray = cv2.cvtColor(face_region, cv2.COLOR_BGR2GRAY)
            blur_score = cv2.Laplacian(gray, cv2.CV_64F).var()
            if blur_score < 100:
                score *= 0.6  # Blurry

        return float(score)

    @torch.no_grad()
    def _extract_clip_embedding(self, image: Image.Image) -> np.ndarray:
        """Extract CLIP image embedding."""
        inputs = self.clip_processor(images=image, return_tensors="pt")
        inputs = {k: v.to(self.device) for k, v in inputs.items()}
        features = self.clip_model.get_image_features(**inputs)
        return features.cpu().numpy().flatten()

    def _extract_metadata(self, face, images: list[Image.Image]) -> dict:
        """Extract character metadata."""
        metadata = {}

        if face is not None:
            # Age and gender from InsightFace
            if hasattr(face, 'age'):
                metadata['estimated_age'] = int(face.age)
            if hasattr(face, 'gender'):
                metadata['estimated_gender'] = 'male' if face.gender == 1 else 'female'

        # Dominant colors from images
        if images:
            colors = self._extract_dominant_colors(images[0])
            metadata['dominant_colors'] = colors

        return metadata

    def _extract_dominant_colors(self, image: Image.Image, n_colors: int = 3) -> list[str]:
        """Extract dominant colors using k-means."""
        img_small = image.resize((100, 100))
        pixels = np.array(img_small).reshape(-1, 3)

        from sklearn.cluster import KMeans
        kmeans = KMeans(n_clusters=n_colors, random_state=42, n_init=10)
        kmeans.fit(pixels)

        colors = []
        for center in kmeans.cluster_centers_:
            hex_color = '#{:02x}{:02x}{:02x}'.format(
                int(center[0]), int(center[1]), int(center[2])
            )
            colors.append(hex_color)

        return colors

    def _extract_poses(self, images: list[Image.Image]) -> dict:
        """Extract pose keypoints using OpenPose/MediaPipe."""
        # Simplified - would use actual pose detection
        return {
            "detected_poses": [],
            "common_orientations": ["front", "3/4_left", "3/4_right"]
        }


class CharacterDNAResult:
    """Result of character extraction."""

    def __init__(
        self,
        face_embedding: np.ndarray,
        style_embedding: np.ndarray,
        pose_data: Optional[dict],
        quality_score: float,
        valid_image_count: int,
        rejected_reasons: list[str],
        metadata: dict,
    ):
        self.face_embedding = face_embedding
        self.style_embedding = style_embedding
        self.pose_data = pose_data
        self.quality_score = quality_score
        self.valid_image_count = valid_image_count
        self.rejected_reasons = rejected_reasons
        self.metadata = metadata

    def to_bytes(self) -> tuple[bytes, bytes]:
        """Convert embeddings to bytes for storage."""
        face_bytes = self.face_embedding.tobytes()
        style_bytes = self.style_embedding.tobytes()
        return face_bytes, style_bytes

    @classmethod
    def from_bytes(
        cls,
        face_bytes: bytes,
        style_bytes: bytes,
    ) -> tuple[np.ndarray, np.ndarray]:
        """Load embeddings from bytes."""
        face_emb = np.frombuffer(face_bytes, dtype=np.float32)
        style_emb = np.frombuffer(style_bytes, dtype=np.float32)
        return face_emb, style_emb
```

#### 2.3 Extraction Worker Service

```python
# services/extraction/main.py

import asyncio
import logging
from uuid import UUID
import base64
from io import BytesIO
from PIL import Image

from shared.nats_client import get_nats
from shared.database import get_session
from shared.models import Character, CharacterReference, CharacterStatus
from services.extraction.extractor import CharacterExtractor

logger = logging.getLogger(__name__)


class ExtractionWorker:
    """
    Consumes extraction requests from NATS and processes them.
    """

    def __init__(self):
        self.extractor = CharacterExtractor()
        self._running = False

    async def start(self):
        """Start consuming extraction requests."""
        self._running = True

        nats = get_nats()

        # Subscribe to extraction queue
        await nats.subscribe_queue(
            subject="extraction.pending",
            queue="extraction-workers",
            callback=self._handle_extraction,
        )

        logger.info("Extraction worker started")

    async def stop(self):
        """Stop the worker."""
        self._running = False
        logger.info("Extraction worker stopped")

    async def _handle_extraction(self, msg):
        """Handle a single extraction request."""
        try:
            data = msg.data
            character_id = UUID(data['character_id'])
            image_data_list = data['images']  # List of base64 images

            logger.info(f"Processing extraction for character {character_id}")

            # Decode images
            images = []
            for img_b64 in image_data_list:
                img_bytes = base64.b64decode(img_b64)
                img = Image.open(BytesIO(img_bytes)).convert('RGB')
                images.append(img)

            # Extract character DNA
            result = await self.extractor.extract(images, extract_poses=True)

            # Convert to bytes
            face_bytes, style_bytes = result.to_bytes()

            # Update database
            async with get_session() as db:
                character = await db.get(Character, character_id)
                if character:
                    character.face_embedding = face_bytes
                    character.style_embedding = style_bytes
                    character.pose_data = result.pose_data
                    character.quality_score = result.quality_score
                    character.metadata = result.metadata
                    character.status = CharacterStatus.READY
                    character.reference_count = result.valid_image_count

                    # Store per-image data in references table
                    # (simplified - would store individual embeddings)

                    await db.commit()
                    logger.info(
                        f"Character {character_id} extraction complete. "
                        f"Quality: {result.quality_score:.2f}, "
                        f"Valid images: {result.valid_image_count}"
                    )

            # Acknowledge message
            await msg.ack()

        except Exception as e:
            logger.error(f"Extraction failed: {e}")

            # Update character status to failed
            async with get_session() as db:
                character = await db.get(Character, character_id)
                if character:
                    character.status = CharacterStatus.FAILED
                    character.error_message = str(e)
                    await db.commit()

            await msg.nak()


async def main():
    worker = ExtractionWorker()
    await worker.start()

    # Keep running
    while True:
        await asyncio.sleep(1)


if __name__ == "__main__":
    asyncio.run(main())
```

---

### Phase 3: Worker Integration (Week 3)

#### 3.1 Character-Aware Job Processing

```python
# Worker-side implementation for character consistency

import numpy as np
import torch
from diffusers import StableDiffusionXLPipeline, DDIMScheduler
from PIL import Image
from typing import Optional
import base64


class CharacterConsistentGenerator:
    """
    Generates images with character consistency using IP-Adapter-FaceID.

    Supports:
    - IP-Adapter-FaceID-PlusV2 for SDXL
    - Optional ControlNet for pose control
    """

    def __init__(
        self,
        base_model: str = "stabilityai/stable-diffusion-xl-base-1.0",
        ip_adapter_model: str = "h94/IP-Adapter-FaceID",
        device: str = "cuda",
    ):
        self.device = device

        # Load base pipeline
        self.pipe = StableDiffusionXLPipeline.from_pretrained(
            base_model,
            torch_dtype=torch.float16,
        ).to(device)

        # Load IP-Adapter FaceID
        self.pipe.load_ip_adapter(
            ip_adapter_model,
            subfolder=None,
            weight_name="ip-adapter-faceid-plusv2_sdxl.bin",
        )

        # Load CLIP encoder for PlusV2
        from transformers import CLIPVisionModelWithProjection
        self.clip_encoder = CLIPVisionModelWithProjection.from_pretrained(
            "laion/CLIP-ViT-H-14-laion2B-s32B-b79K"
        ).to(device)

        # Optional: Load ControlNet for pose
        self.controlnet = None  # Load if pose control needed

    def generate(
        self,
        prompt: str,
        face_embedding: np.ndarray,
        style_embedding: Optional[np.ndarray] = None,
        pose_image: Optional[Image.Image] = None,
        character_weight: float = 0.8,
        num_inference_steps: int = 30,
        guidance_scale: float = 7.5,
        width: int = 1024,
        height: int = 1024,
        negative_prompt: str = "blurry, low quality, bad anatomy",
    ) -> Image.Image:
        """
        Generate an image with character consistency.

        Args:
            prompt: Text prompt for generation
            face_embedding: 512-dim face embedding from InsightFace
            style_embedding: Optional 768-dim CLIP embedding for style
            pose_image: Optional image for pose reference
            character_weight: IP-Adapter strength (0.5-1.0)

        Returns:
            Generated PIL Image
        """
        # Prepare face embedding
        face_embed_tensor = torch.from_numpy(face_embedding).unsqueeze(0).to(
            device=self.device, dtype=torch.float16
        )

        # Prepare style embedding if provided (for PlusV2)
        clip_embeds = None
        if style_embedding is not None:
            clip_embeds = torch.from_numpy(style_embedding).unsqueeze(0).to(
                device=self.device, dtype=torch.float16
            )

        # Set IP-Adapter scale
        self.pipe.set_ip_adapter_scale(character_weight)

        # Prepare pose control if provided
        controlnet_conditioning = None
        if pose_image is not None and self.controlnet is not None:
            controlnet_conditioning = self._prepare_pose_control(pose_image)

        # Generate
        with torch.inference_mode():
            result = self.pipe(
                prompt=prompt,
                negative_prompt=negative_prompt,
                ip_adapter_image_embeds=[face_embed_tensor],
                num_inference_steps=num_inference_steps,
                guidance_scale=guidance_scale,
                width=width,
                height=height,
            )

        return result.images[0]

    def _prepare_pose_control(self, pose_image: Image.Image):
        """Extract pose and prepare for ControlNet."""
        # Would use OpenPose or similar
        pass


# Integration with HiveComp worker
class CharacterJobExecutor:
    """
    Executes jobs with optional character consistency.
    """

    def __init__(self):
        self.generator = CharacterConsistentGenerator()

    async def execute(
        self,
        job_data: dict,
        character_dna: Optional[dict] = None,
    ) -> bytes:
        """
        Execute a generation job.

        Args:
            job_data: Job parameters (prompt, size, etc.)
            character_dna: Optional character DNA from coordinator

        Returns:
            Generated image as bytes
        """
        if character_dna:
            # Decode embeddings
            face_emb = np.frombuffer(
                base64.b64decode(character_dna['face_embedding']),
                dtype=np.float32
            )
            style_emb = None
            if character_dna.get('style_embedding'):
                style_emb = np.frombuffer(
                    base64.b64decode(character_dna['style_embedding']),
                    dtype=np.float32
                )

            # Generate with character
            image = self.generator.generate(
                prompt=job_data['prompt'],
                face_embedding=face_emb,
                style_embedding=style_emb,
                character_weight=job_data.get('character_weight', 0.8),
                width=job_data['width'],
                height=job_data['height'],
                num_inference_steps=job_data['steps'],
            )
        else:
            # Standard generation without character
            image = self._standard_generate(job_data)

        # Convert to bytes
        from io import BytesIO
        buffer = BytesIO()
        image.save(buffer, format='PNG')
        return buffer.getvalue()
```

#### 3.2 Job Assignment with Character Support

```python
# Matcher update for character-aware job assignment

class CharacterAwareJobMatcher:
    """
    Extended job matcher that considers character requirements.
    """

    async def match_job(self, job: Job) -> Optional[Worker]:
        """
        Match job to worker, considering character support requirements.
        """
        # Get available workers
        workers = await self._get_available_workers()

        # Filter by model support
        workers = [w for w in workers if job.model in w.supported_models]

        # If job has character, filter by character support capability
        if job.character_id:
            workers = [
                w for w in workers
                if w.capabilities.get('character_consistency', False)
            ]

        if not workers:
            return None

        # Score and select best worker
        return self._select_best_worker(workers, job)
```

---

### Phase 4: Desktop App UI (Week 4)

#### 4.1 Tauri Commands for File Access

```rust
// src-tauri/src/commands/character.rs

use std::path::PathBuf;
use tauri::State;
use base64::{Engine as _, engine::general_purpose};

/// List images in a character folder
#[tauri::command]
pub async fn list_character_images(
    folder_path: String,
) -> Result<Vec<CharacterImageInfo>, String> {
    let path = PathBuf::from(&folder_path);

    if !path.exists() || !path.is_dir() {
        return Err("Folder does not exist".into());
    }

    let mut images = Vec::new();
    let valid_extensions = ["jpg", "jpeg", "png", "webp"];

    for entry in std::fs::read_dir(&path).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let file_path = entry.path();

        if let Some(ext) = file_path.extension() {
            if valid_extensions.contains(&ext.to_str().unwrap_or("").to_lowercase().as_str()) {
                let metadata = std::fs::metadata(&file_path).map_err(|e| e.to_string())?;

                images.push(CharacterImageInfo {
                    path: file_path.to_string_lossy().to_string(),
                    name: file_path.file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_default(),
                    size_bytes: metadata.len(),
                });
            }
        }
    }

    Ok(images)
}

/// Read image and convert to base64
#[tauri::command]
pub async fn read_image_base64(
    file_path: String,
) -> Result<String, String> {
    let bytes = std::fs::read(&file_path).map_err(|e| e.to_string())?;
    Ok(general_purpose::STANDARD.encode(&bytes))
}

/// Open folder picker dialog
#[tauri::command]
pub async fn pick_character_folder(
    app_handle: tauri::AppHandle,
) -> Result<Option<String>, String> {
    use tauri::api::dialog::FileDialogBuilder;

    let (tx, rx) = std::sync::mpsc::channel();

    FileDialogBuilder::new()
        .set_title("Select Character Reference Folder")
        .pick_folder(move |folder_path| {
            let _ = tx.send(folder_path.map(|p| p.to_string_lossy().to_string()));
        });

    rx.recv()
        .map_err(|e| e.to_string())
}

/// Watch folder for changes
#[tauri::command]
pub async fn watch_character_folder(
    folder_path: String,
    app_handle: tauri::AppHandle,
) -> Result<(), String> {
    use notify::{Watcher, RecursiveMode, watcher};
    use std::sync::mpsc::channel;
    use std::time::Duration;

    let (tx, rx) = channel();

    let mut watcher = watcher(tx, Duration::from_secs(2))
        .map_err(|e| e.to_string())?;

    watcher.watch(&folder_path, RecursiveMode::NonRecursive)
        .map_err(|e| e.to_string())?;

    // Spawn thread to handle events
    std::thread::spawn(move || {
        loop {
            match rx.recv() {
                Ok(event) => {
                    // Emit event to frontend
                    let _ = app_handle.emit_all("character-folder-changed", &folder_path);
                }
                Err(_) => break,
            }
        }
    });

    Ok(())
}

#[derive(serde::Serialize)]
pub struct CharacterImageInfo {
    path: String,
    name: String,
    size_bytes: u64,
}
```

#### 4.2 React Character Manager UI

```tsx
// src/features/characters/CharacterManager.tsx

import React, { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/tauri';
import { listen } from '@tauri-apps/api/event';

interface Character {
  id: string;
  name: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  qualityScore?: number;
  referenceCount: number;
  thumbnailUrl?: string;
}

interface LocalImage {
  path: string;
  name: string;
  sizeBytes: number;
  preview?: string;
}

export function CharacterManager() {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [localImages, setLocalImages] = useState<LocalImage[]>([]);
  const [selectedImages, setSelectedImages] = useState<Set<string>>(new Set());
  const [isUploading, setIsUploading] = useState(false);
  const [newCharacterName, setNewCharacterName] = useState('');

  // Load characters on mount
  useEffect(() => {
    loadCharacters();
  }, []);

  // Watch folder for changes
  useEffect(() => {
    if (selectedFolder) {
      const unlisten = listen('character-folder-changed', () => {
        loadFolderImages(selectedFolder);
      });
      return () => { unlisten.then(fn => fn()); };
    }
  }, [selectedFolder]);

  async function loadCharacters() {
    try {
      const response = await fetch('/v1/characters/', {
        headers: { 'X-API-Key': getApiKey() },
      });
      const data = await response.json();
      setCharacters(data.characters);
    } catch (error) {
      console.error('Failed to load characters:', error);
    }
  }

  async function pickFolder() {
    const folder = await invoke<string | null>('pick_character_folder');
    if (folder) {
      setSelectedFolder(folder);
      await loadFolderImages(folder);
      await invoke('watch_character_folder', { folderPath: folder });
    }
  }

  async function loadFolderImages(folder: string) {
    const images = await invoke<LocalImage[]>('list_character_images', {
      folderPath: folder,
    });

    // Load previews
    const withPreviews = await Promise.all(
      images.map(async (img) => {
        const base64 = await invoke<string>('read_image_base64', {
          filePath: img.path,
        });
        return { ...img, preview: `data:image/jpeg;base64,${base64}` };
      })
    );

    setLocalImages(withPreviews);
  }

  function toggleImageSelection(path: string) {
    const newSelection = new Set(selectedImages);
    if (newSelection.has(path)) {
      newSelection.delete(path);
    } else if (newSelection.size < 12) {
      newSelection.add(path);
    }
    setSelectedImages(newSelection);
  }

  async function createCharacter() {
    if (selectedImages.size < 3) {
      alert('Please select at least 3 images');
      return;
    }
    if (!newCharacterName.trim()) {
      alert('Please enter a character name');
      return;
    }

    setIsUploading(true);
    try {
      // Read selected images as base64
      const imageData = await Promise.all(
        Array.from(selectedImages).map(path =>
          invoke<string>('read_image_base64', { filePath: path })
        )
      );

      // Create character via API
      const response = await fetch('/v1/characters/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': getApiKey(),
        },
        body: JSON.stringify({
          name: newCharacterName,
          reference_images: imageData,
        }),
      });

      if (response.ok) {
        const character = await response.json();
        setCharacters(prev => [...prev, character]);
        setSelectedImages(new Set());
        setNewCharacterName('');
      } else {
        const error = await response.json();
        alert(`Failed to create character: ${error.detail}`);
      }
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div className="character-manager">
      {/* Header */}
      <div className="header">
        <h2>Character Manager</h2>
        <button onClick={pickFolder} className="btn-secondary">
          Select Reference Folder
        </button>
      </div>

      {/* Local Images Grid */}
      {selectedFolder && (
        <div className="local-images-section">
          <h3>Reference Images from: {selectedFolder}</h3>
          <p className="hint">
            Select 3-12 images of the same character (different angles, lighting)
          </p>

          <div className="image-grid">
            {localImages.map((img) => (
              <div
                key={img.path}
                className={`image-card ${selectedImages.has(img.path) ? 'selected' : ''}`}
                onClick={() => toggleImageSelection(img.path)}
              >
                <img src={img.preview} alt={img.name} />
                <div className="image-name">{img.name}</div>
                {selectedImages.has(img.path) && (
                  <div className="check-mark">✓</div>
                )}
              </div>
            ))}
          </div>

          {/* Create Character Form */}
          {selectedImages.size >= 3 && (
            <div className="create-character-form">
              <input
                type="text"
                placeholder="Character Name"
                value={newCharacterName}
                onChange={(e) => setNewCharacterName(e.target.value)}
              />
              <button
                onClick={createCharacter}
                disabled={isUploading}
                className="btn-primary"
              >
                {isUploading ? 'Creating...' : `Create Character (${selectedImages.size} images)`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Existing Characters */}
      <div className="characters-section">
        <h3>Your Characters</h3>
        <div className="character-grid">
          {characters.map((char) => (
            <CharacterCard
              key={char.id}
              character={char}
              onDelete={() => deleteCharacter(char.id)}
              onGenerate={() => openGenerateModal(char)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function CharacterCard({
  character,
  onDelete,
  onGenerate
}: {
  character: Character;
  onDelete: () => void;
  onGenerate: () => void;
}) {
  const statusColors = {
    pending: 'bg-yellow-500',
    processing: 'bg-blue-500',
    ready: 'bg-green-500',
    failed: 'bg-red-500',
  };

  return (
    <div className="character-card">
      <div className="thumbnail">
        {character.thumbnailUrl ? (
          <img src={character.thumbnailUrl} alt={character.name} />
        ) : (
          <div className="placeholder">👤</div>
        )}
      </div>

      <div className="info">
        <h4>{character.name}</h4>
        <div className="meta">
          <span className={`status ${statusColors[character.status]}`}>
            {character.status}
          </span>
          <span className="refs">{character.referenceCount} refs</span>
          {character.qualityScore && (
            <span className="quality">
              {Math.round(character.qualityScore * 100)}% quality
            </span>
          )}
        </div>
      </div>

      <div className="actions">
        {character.status === 'ready' && (
          <button onClick={onGenerate} className="btn-primary">
            Generate
          </button>
        )}
        <button onClick={onDelete} className="btn-danger">
          Delete
        </button>
      </div>
    </div>
  );
}
```

#### 4.3 Generate with Character Modal

```tsx
// src/features/characters/GenerateWithCharacter.tsx

import React, { useState } from 'react';

interface GenerateWithCharacterProps {
  character: Character;
  onClose: () => void;
}

export function GenerateWithCharacter({ character, onClose }: GenerateWithCharacterProps) {
  const [prompt, setPrompt] = useState('');
  const [poseImage, setPoseImage] = useState<string | null>(null);
  const [characterWeight, setCharacterWeight] = useState(0.8);
  const [isGenerating, setIsGenerating] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function handleGenerate() {
    setIsGenerating(true);
    try {
      const response = await fetch('/v1/jobs/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': getApiKey(),
        },
        body: JSON.stringify({
          prompt,
          character_id: character.id,
          character_weight: characterWeight,
          pose_reference: poseImage,
          model: 'sdxl-turbo',
          width: 1024,
          height: 1024,
          steps: 30,
        }),
      });

      const job = await response.json();
      // Poll for completion or use WebSocket
      await pollJobCompletion(job.id);

    } finally {
      setIsGenerating(false);
    }
  }

  async function handlePoseImageSelect() {
    const path = await invoke<string | null>('pick_image_file');
    if (path) {
      const base64 = await invoke<string>('read_image_base64', { filePath: path });
      setPoseImage(base64);
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal generate-modal">
        <div className="modal-header">
          <h3>Generate with {character.name}</h3>
          <button onClick={onClose} className="close-btn">×</button>
        </div>

        <div className="modal-body">
          {/* Character Preview */}
          <div className="character-preview">
            <img src={character.thumbnailUrl} alt={character.name} />
            <div className="quality-badge">
              {Math.round(character.qualityScore! * 100)}% match quality
            </div>
          </div>

          {/* Prompt Input */}
          <div className="form-group">
            <label>Prompt</label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe the scene, pose, clothing, etc."
              rows={4}
            />
            <p className="hint">
              The character's face and style will be preserved.
              Describe everything else in your prompt.
            </p>
          </div>

          {/* Pose Reference */}
          <div className="form-group">
            <label>Pose Reference (Optional)</label>
            <div className="pose-selector">
              {poseImage ? (
                <div className="pose-preview">
                  <img src={`data:image/jpeg;base64,${poseImage}`} alt="Pose" />
                  <button onClick={() => setPoseImage(null)}>Remove</button>
                </div>
              ) : (
                <button onClick={handlePoseImageSelect} className="btn-secondary">
                  Select Pose Image
                </button>
              )}
            </div>
          </div>

          {/* Character Weight Slider */}
          <div className="form-group">
            <label>
              Character Consistency: {Math.round(characterWeight * 100)}%
            </label>
            <input
              type="range"
              min="0.5"
              max="1.0"
              step="0.05"
              value={characterWeight}
              onChange={(e) => setCharacterWeight(parseFloat(e.target.value))}
            />
            <p className="hint">
              Higher = more faithful to character, Lower = more creative freedom
            </p>
          </div>

          {/* Result Preview */}
          {result && (
            <div className="result-preview">
              <img src={result} alt="Generated" />
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button
            onClick={handleGenerate}
            disabled={!prompt || isGenerating}
            className="btn-primary"
          >
            {isGenerating ? 'Generating...' : 'Generate'}
          </button>
        </div>
      </div>
    </div>
  );
}
```

---

### Phase 5: E2E Testing (Week 5)

#### 5.1 Test Plan

```python
# tests/e2e/test_character_consistency.py

import pytest
import asyncio
import httpx
import base64
from pathlib import Path
from PIL import Image
import io


class TestCharacterConsistencyE2E:
    """
    End-to-end tests for character consistency feature.
    """

    @pytest.fixture
    async def client(self):
        async with httpx.AsyncClient(base_url="http://localhost:8000/v1") as client:
            yield client

    @pytest.fixture
    async def developer(self, client):
        """Create a test developer."""
        response = await client.post("/developers/register", json={
            "email": f"test_{asyncio.get_event_loop().time()}@test.com",
            "password": "test123"
        })
        data = response.json()
        return {
            "id": data["id"],
            "api_key": data["api_key"],
        }

    @pytest.fixture
    def sample_images(self):
        """Load sample character reference images."""
        images = []
        test_images_dir = Path(__file__).parent / "fixtures" / "character_refs"

        for img_path in sorted(test_images_dir.glob("*.jpg"))[:5]:
            with open(img_path, "rb") as f:
                images.append(base64.b64encode(f.read()).decode())

        return images

    async def test_create_character_flow(self, client, developer, sample_images):
        """Test complete character creation flow."""
        headers = {"X-API-Key": developer["api_key"]}

        # 1. Create character
        response = await client.post(
            "/characters/",
            headers=headers,
            json={
                "name": "Test Character",
                "description": "A test character",
                "reference_images": sample_images,
            },
            timeout=60.0,
        )
        assert response.status_code == 200
        character = response.json()
        character_id = character["id"]

        assert character["status"] in ["pending", "processing"]
        assert character["reference_count"] == len(sample_images)

        # 2. Wait for extraction to complete
        for _ in range(30):
            await asyncio.sleep(2)
            response = await client.get(
                f"/characters/{character_id}",
                headers=headers,
            )
            status = response.json()["status"]
            if status == "ready":
                break
            elif status == "failed":
                pytest.fail(f"Character extraction failed: {response.json()}")
        else:
            pytest.fail("Character extraction timed out")

        # 3. Verify character is ready
        response = await client.get(
            f"/characters/{character_id}",
            headers=headers,
        )
        character = response.json()
        assert character["status"] == "ready"
        assert character["quality_score"] > 0.5

        # 4. Get character DNA
        response = await client.get(
            f"/characters/{character_id}/dna",
            headers=headers,
        )
        assert response.status_code == 200
        dna = response.json()

        assert "face_embedding" in dna
        assert "style_embedding" in dna

        return character_id

    async def test_generate_with_character(self, client, developer, sample_images):
        """Test generating images with character consistency."""
        headers = {"X-API-Key": developer["api_key"]}

        # Create character first
        character_id = await self.test_create_character_flow(
            client, developer, sample_images
        )

        # Add credits
        await client.post(
            "/billing/credits/add?amount=1000",
            headers=headers,
        )

        # Create job with character
        response = await client.post(
            "/jobs/",
            headers=headers,
            json={
                "prompt": "A person standing in a sunny park, smiling",
                "character_id": character_id,
                "character_weight": 0.8,
                "model": "sdxl-turbo",
                "width": 512,
                "height": 512,
                "steps": 20,
                "developer_pubkey": developer["id"],
            },
        )
        assert response.status_code == 200
        job = response.json()
        job_id = job["id"]

        # Wait for job completion
        for _ in range(60):
            await asyncio.sleep(2)
            response = await client.get(
                f"/jobs/{job_id}",
                headers=headers,
            )
            status = response.json()["status"]
            if status == "completed":
                break
            elif status == "failed":
                pytest.fail(f"Job failed: {response.json()}")
        else:
            pytest.fail("Job timed out")

        # Verify job completed
        job = response.json()
        assert job["status"] == "completed"
        assert job["character_id"] == character_id

    async def test_character_consistency_quality(self, client, developer, sample_images):
        """Test that generated images maintain character consistency."""
        headers = {"X-API-Key": developer["api_key"]}

        # Create character
        character_id = await self.test_create_character_flow(
            client, developer, sample_images
        )

        # Add credits
        await client.post(
            "/billing/credits/add?amount=5000",
            headers=headers,
        )

        # Generate multiple images with different prompts
        prompts = [
            "A person in a business suit in an office",
            "A person wearing casual clothes at the beach",
            "A person in winter clothing in the snow",
        ]

        generated_images = []
        for prompt in prompts:
            response = await client.post(
                "/jobs/",
                headers=headers,
                json={
                    "prompt": prompt,
                    "character_id": character_id,
                    "model": "sdxl-turbo",
                    "width": 512,
                    "height": 512,
                    "steps": 20,
                    "developer_pubkey": developer["id"],
                },
            )
            job_id = response.json()["id"]

            # Wait for completion
            for _ in range(60):
                await asyncio.sleep(2)
                response = await client.get(f"/jobs/{job_id}", headers=headers)
                if response.json()["status"] == "completed":
                    # Get result image (would need result delivery endpoint)
                    generated_images.append(job_id)
                    break

        assert len(generated_images) == 3

        # Optional: Use face recognition to verify consistency
        # (would compare face embeddings of generated images)

    async def test_character_crud_operations(self, client, developer, sample_images):
        """Test CRUD operations for characters."""
        headers = {"X-API-Key": developer["api_key"]}

        # Create
        response = await client.post(
            "/characters/",
            headers=headers,
            json={
                "name": "CRUD Test Character",
                "reference_images": sample_images[:3],
            },
        )
        assert response.status_code == 200
        character_id = response.json()["id"]

        # Read
        response = await client.get(
            f"/characters/{character_id}",
            headers=headers,
        )
        assert response.status_code == 200
        assert response.json()["name"] == "CRUD Test Character"

        # Update
        response = await client.patch(
            f"/characters/{character_id}",
            headers=headers,
            json={"name": "Updated Character Name"},
        )
        assert response.status_code == 200
        assert response.json()["name"] == "Updated Character Name"

        # List
        response = await client.get("/characters/", headers=headers)
        assert response.status_code == 200
        assert any(c["id"] == character_id for c in response.json()["characters"])

        # Delete
        response = await client.delete(
            f"/characters/{character_id}",
            headers=headers,
        )
        assert response.status_code == 200

        # Verify deleted
        response = await client.get(
            f"/characters/{character_id}",
            headers=headers,
        )
        assert response.status_code == 404

    async def test_add_references_to_character(self, client, developer, sample_images):
        """Test adding more reference images to existing character."""
        headers = {"X-API-Key": developer["api_key"]}

        # Create with minimum images
        response = await client.post(
            "/characters/",
            headers=headers,
            json={
                "name": "Expandable Character",
                "reference_images": sample_images[:3],
            },
        )
        character_id = response.json()["id"]

        # Wait for initial extraction
        await asyncio.sleep(10)

        # Add more references
        response = await client.post(
            f"/characters/{character_id}/references",
            headers=headers,
            json={"images": sample_images[3:5]},
        )
        assert response.status_code == 200
        assert response.json()["new_reference_count"] == 5


class TestExtractionService:
    """Tests for the extraction service."""

    async def test_face_detection_quality(self):
        """Test face detection with various image qualities."""
        from services.extraction.extractor import CharacterExtractor

        extractor = CharacterExtractor()

        # Test with good quality image
        good_image = Image.open("tests/fixtures/high_quality_face.jpg")
        result = await extractor.extract([good_image])
        assert result.quality_score > 0.8

        # Test with blurry image
        blurry_image = Image.open("tests/fixtures/blurry_face.jpg")
        with pytest.raises(ValueError, match="Low quality"):
            await extractor.extract([blurry_image])

    async def test_multi_face_rejection(self):
        """Test that images with multiple faces are rejected."""
        from services.extraction.extractor import CharacterExtractor

        extractor = CharacterExtractor()

        multi_face_image = Image.open("tests/fixtures/group_photo.jpg")
        with pytest.raises(ValueError, match="Multiple faces"):
            await extractor.extract([multi_face_image])

    async def test_embedding_consistency(self):
        """Test that same person gets similar embeddings."""
        from services.extraction.extractor import CharacterExtractor
        import numpy as np

        extractor = CharacterExtractor()

        # Extract from two sets of images of same person
        images1 = [Image.open(f"tests/fixtures/person_a_{i}.jpg") for i in range(3)]
        images2 = [Image.open(f"tests/fixtures/person_a_{i}.jpg") for i in range(3, 6)]

        result1 = await extractor.extract(images1)
        result2 = await extractor.extract(images2)

        # Cosine similarity should be high
        similarity = np.dot(result1.face_embedding, result2.face_embedding)
        assert similarity > 0.8
```

#### 5.2 Test Fixtures Setup

```python
# tests/fixtures/generate_test_fixtures.py

"""
Script to generate test fixtures for character consistency testing.
Uses existing face datasets or generated images.
"""

import os
from pathlib import Path
import requests
import zipfile

FIXTURES_DIR = Path(__file__).parent

def download_test_faces():
    """Download sample face images for testing."""
    # Use LFW dataset subset or similar
    # In production, would use properly licensed test images

    output_dir = FIXTURES_DIR / "character_refs"
    output_dir.mkdir(exist_ok=True)

    # Placeholder - would download actual test images
    print(f"Test fixtures directory: {output_dir}")
    print("Please add 5-10 reference images of the same person")

if __name__ == "__main__":
    download_test_faces()
```

---

## Summary

### Implementation Timeline

| Week | Phase | Deliverables |
|------|-------|--------------|
| 1 | Database & API | Schema, endpoints, Pydantic models |
| 2 | Extraction Service | InsightFace + CLIP integration, worker |
| 3 | Worker Integration | IP-Adapter-FaceID generation |
| 4 | Desktop App UI | Tauri commands, React UI |
| 5 | E2E Testing | Test suite, fixtures, CI integration |

### Key Files to Create

**Coordinator:**
- `shared/models/character.py` - Character SQLAlchemy model
- `shared/schemas/character.py` - Pydantic schemas
- `services/api/routes/characters.py` - REST endpoints
- `services/extraction/extractor.py` - Character DNA extraction
- `services/extraction/main.py` - Extraction worker service
- `alembic/versions/XXX_add_characters.py` - Migration

**Worker (Tauri):**
- `src-tauri/src/commands/character.rs` - File access commands
- `src/features/characters/CharacterManager.tsx` - UI component
- `src/features/characters/GenerateWithCharacter.tsx` - Generation modal

**Tests:**
- `tests/e2e/test_character_consistency.py` - E2E tests
- `tests/fixtures/` - Test images and data

### Dependencies to Add

**Coordinator (Python):**
```
insightface>=0.7.3
onnxruntime-gpu>=1.16.0
transformers>=4.35.0
scikit-learn>=1.3.0
Pillow>=10.0.0
```

**Worker (Rust/Python inference):**
```
diffusers>=0.25.0
ip-adapter @ git+https://github.com/tencent-ailab/IP-Adapter.git
```

---

## Sources

- [IP-Adapter FaceID - Hugging Face](https://huggingface.co/h94/IP-Adapter-FaceID)
- [FLUX.2 - Black Forest Labs](https://bfl.ai/models/flux-2)
- [EditID Paper - arXiv](https://arxiv.org/abs/2503.12526)
- [EditIDv2 Paper - arXiv](https://arxiv.org/abs/2509.05659)
- [PuLID Paper - arXiv](https://arxiv.org/html/2404.16022v2)
- [InstantID vs PuLID vs FaceID Comparison](https://apatero.com/blog/instantid-vs-pulid-vs-faceid-ultimate-face-swap-comparison-2025)
- [InsightFace GitHub](https://github.com/deepinsight/insightface)
- [ComfyUI IPAdapter Plus](https://github.com/cubiq/ComfyUI_IPAdapter_plus)
- [Diffusers IP-Adapter Documentation](https://huggingface.co/docs/diffusers/en/using-diffusers/ip_adapter)
