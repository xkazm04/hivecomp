"""
Character-related Pydantic schemas.

Schemas for character management and DNA extraction for
training-free consistent identity generation.
"""

from datetime import datetime
from enum import Enum
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field


class CharacterStatus(str, Enum):
    """Character extraction status."""

    PENDING = "pending"
    PROCESSING = "processing"
    READY = "ready"
    FAILED = "failed"


# =============================================================================
# Request Schemas
# =============================================================================


class CharacterCreate(BaseModel):
    """Request to create a new character."""

    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=500)
    reference_images: list[str] = Field(
        ...,
        min_length=3,
        max_length=12,
        description="Base64-encoded reference images (3-12 required)",
    )


class CharacterUpdate(BaseModel):
    """Request to update character metadata."""

    name: Optional[str] = Field(None, min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=500)


class AddReferencesRequest(BaseModel):
    """Request to add more reference images to existing character."""

    images: list[str] = Field(
        ...,
        min_length=1,
        max_length=5,
        description="Base64-encoded images to add",
    )


# =============================================================================
# Response Schemas
# =============================================================================


class CharacterReferenceResponse(BaseModel):
    """A single reference image for a character."""

    id: UUID
    thumbnail_url: Optional[str]
    is_primary: bool
    face_quality: Optional[float]
    width: Optional[int]
    height: Optional[int]

    class Config:
        from_attributes = True


class CharacterResponse(BaseModel):
    """Full character details."""

    id: UUID
    name: str
    description: Optional[str]
    status: CharacterStatus
    quality_score: Optional[float]
    reference_count: int
    extra_data: dict
    references: list[CharacterReferenceResponse]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class CharacterSummary(BaseModel):
    """Character summary for list views."""

    id: UUID
    name: str
    description: Optional[str]
    status: CharacterStatus
    quality_score: Optional[float]
    reference_count: int
    primary_thumbnail_url: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class CharacterListResponse(BaseModel):
    """Response for listing characters."""

    characters: list[CharacterSummary]
    total: int


class CharacterCreateResponse(BaseModel):
    """Response after character creation initiated."""

    id: UUID
    name: str
    status: CharacterStatus
    reference_count: int
    estimated_completion_seconds: int


class AddReferencesResponse(BaseModel):
    """Response after adding reference images."""

    added_count: int
    new_reference_count: int
    status: CharacterStatus


# =============================================================================
# Character DNA Schema
# =============================================================================


class CharacterDNA(BaseModel):
    """
    Character DNA for generation.

    Contains the extracted embeddings that enable consistent
    identity generation using IP-Adapter-FaceID.
    """

    character_id: UUID
    version: str = "1.0"
    face_embedding: str  # Base64-encoded float32 array (512 floats = 2048 bytes)
    style_embedding: Optional[str]  # Base64-encoded float32 array (768 floats = 3072 bytes)
    pose_data: Optional[dict]
    extra_data: dict


# =============================================================================
# Job Integration
# =============================================================================


class JobCreateWithCharacter(BaseModel):
    """
    Job creation with optional character consistency.

    Extends standard job creation to support character-consistent generation.
    """

    prompt: str = Field(..., min_length=1, max_length=2000)
    model: str
    width: int = Field(512, ge=256, le=2048)
    height: int = Field(512, ge=256, le=2048)
    steps: int = Field(20, ge=1, le=150)

    # Character consistency
    character_id: Optional[UUID] = Field(
        None,
        description="Character ID for consistent identity generation",
    )
    character_weight: float = Field(
        0.8,
        ge=0.5,
        le=1.0,
        description="Character consistency strength (0.5-1.0)",
    )
    pose_reference: Optional[str] = Field(
        None,
        description="Base64-encoded image for pose reference",
    )

    # Standard generation params
    cfg_scale: float = Field(7.5, ge=1.0, le=30.0)
    sampler: str = Field("euler", description="Sampling method")
    seed: Optional[int] = Field(None, ge=0)
    negative_prompt: Optional[str] = Field(None, max_length=2000)


# =============================================================================
# NATS Messages
# =============================================================================


class CharacterExtractionRequest(BaseModel):
    """NATS message for character extraction request."""

    character_id: str
    images: list[str]  # Base64-encoded images
    extract_poses: bool = False


class CharacterExtractionResult(BaseModel):
    """NATS message for character extraction completion."""

    character_id: str
    success: bool
    quality_score: Optional[float] = None
    valid_image_count: Optional[int] = None
    error_message: Optional[str] = None


# =============================================================================
# Feedback & Iterative Refinement Schemas
# =============================================================================


class FeedbackType(str, Enum):
    """Type of feedback on a generated image."""

    APPROVED = "approved"
    REJECTED = "rejected"


class FeedbackCreate(BaseModel):
    """Request to submit feedback on a generated image."""

    job_id: UUID = Field(
        ...,
        description="ID of the job that generated this image",
    )
    feedback_type: FeedbackType = Field(
        ...,
        description="Whether the image is approved or rejected",
    )
    image_hash: str = Field(
        ...,
        min_length=16,
        max_length=128,
        description="Hash of the generated image for verification",
    )
    image_data: Optional[str] = Field(
        None,
        description="Base64-encoded image data (required for approved feedback)",
    )


class FeedbackResponse(BaseModel):
    """Response after submitting feedback."""

    id: UUID
    character_id: UUID
    job_id: Optional[UUID]
    feedback_type: FeedbackType
    similarity_score: Optional[float]
    used_for_refinement: bool
    created_at: datetime

    class Config:
        from_attributes = True


class CharacterRefinementStats(BaseModel):
    """Refinement statistics for a character."""

    refinement_count: int = Field(
        ...,
        description="Number of times DNA has been refined",
    )
    approved_count: int = Field(
        ...,
        description="Total approved images",
    )
    rejected_count: int = Field(
        ...,
        description="Total rejected images",
    )
    generation_count: int = Field(
        ...,
        description="Total jobs generated with this character",
    )
    dna_version: int = Field(
        ...,
        description="Current DNA version",
    )
    refinement_score: Optional[float] = Field(
        None,
        description="Quality trend (avg similarity of approved images)",
    )
    last_refined_at: Optional[datetime] = Field(
        None,
        description="Last refinement timestamp",
    )
    approval_rate: Optional[float] = Field(
        None,
        description="Approval rate (approved / total feedback)",
    )


class CharacterWithRefinement(BaseModel):
    """Character details with refinement stats."""

    id: UUID
    name: str
    description: Optional[str]
    status: CharacterStatus
    quality_score: Optional[float]
    reference_count: int
    extra_data: dict
    references: list[CharacterReferenceResponse]
    refinement: CharacterRefinementStats
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class FeedbackListResponse(BaseModel):
    """Response for listing character feedback."""

    feedback: list[FeedbackResponse]
    total: int


class RefinementRequest(BaseModel):
    """Request to manually trigger refinement from pending feedback."""

    min_similarity: float = Field(
        0.7,
        ge=0.5,
        le=1.0,
        description="Minimum similarity score for feedback to be used",
    )
    max_feedback_count: int = Field(
        10,
        ge=1,
        le=50,
        description="Maximum number of feedback items to process",
    )


class RefinementResult(BaseModel):
    """Result of a refinement operation."""

    success: bool
    feedback_processed: int
    new_dna_version: int
    new_refinement_score: Optional[float]
    message: str


# =============================================================================
# NATS Messages for Feedback Processing
# =============================================================================


class FeedbackEmbeddingRequest(BaseModel):
    """NATS message for extracting embedding from approved feedback image."""

    feedback_id: str
    character_id: str
    image_data: str  # Base64-encoded image


class FeedbackEmbeddingResult(BaseModel):
    """NATS message for feedback embedding extraction completion."""

    feedback_id: str
    character_id: str
    success: bool
    embedding: Optional[str] = None  # Base64-encoded embedding
    similarity_score: Optional[float] = None
    error_message: Optional[str] = None
