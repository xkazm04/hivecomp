"""
Character model for storing character DNA and references.

Characters enable training-free consistent identity generation using
IP-Adapter-FaceID and similar technologies.

Includes iterative refinement support where users can approve/reject
generated images to improve the character embedding over time.
"""

import uuid
from datetime import datetime
from enum import Enum

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, LargeBinary, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from shared.models.base import Base, TimestampMixin


class CharacterStatus(str, Enum):
    """Character extraction status."""

    PENDING = "pending"
    PROCESSING = "processing"
    READY = "ready"
    FAILED = "failed"


class FeedbackType(str, Enum):
    """Type of feedback on a generated image."""

    APPROVED = "approved"
    REJECTED = "rejected"


class Character(Base, TimestampMixin):
    """
    Character model for consistent identity generation.

    Stores extracted face/style embeddings (Character DNA) that enable
    generating images with the same character across different scenes.
    """

    __tablename__ = "characters"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    developer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("developers.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )
    description: Mapped[str] = mapped_column(
        Text,
        nullable=True,
    )

    # Character DNA - stored as binary for efficiency
    # InsightFace face embedding: 512 floats = 2048 bytes
    face_embedding: Mapped[bytes] = mapped_column(
        LargeBinary,
        nullable=True,
    )
    # CLIP style embedding: 768 floats = 3072 bytes
    style_embedding: Mapped[bytes] = mapped_column(
        LargeBinary,
        nullable=True,
    )
    # Optional pose keypoints and common orientations
    pose_data: Mapped[dict] = mapped_column(
        JSONB,
        nullable=True,
    )

    # Metadata extracted during processing
    extra_data: Mapped[dict] = mapped_column(
        JSONB,
        default=dict,
        nullable=False,
    )

    # Quality metrics
    quality_score: Mapped[float] = mapped_column(
        Float,
        nullable=True,
    )
    reference_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )

    # Status
    status: Mapped[str] = mapped_column(
        String(20),
        default=CharacterStatus.PENDING.value,
        nullable=False,
        index=True,
    )
    error_message: Mapped[str] = mapped_column(
        Text,
        nullable=True,
    )

    # === Iterative Refinement Tracking ===
    # Number of times embedding has been refined from user feedback
    refinement_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    # Total approved images used for refinement
    approved_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    # Total rejected images (for analytics)
    rejected_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    # Total jobs generated with this character
    generation_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    # Last refinement timestamp
    last_refined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    # Refinement quality trend (average similarity of approved images)
    refinement_score: Mapped[float] = mapped_column(
        Float,
        nullable=True,
    )
    # DNA version for tracking changes (increments on each refinement)
    dna_version: Mapped[int] = mapped_column(
        Integer,
        default=1,
        nullable=False,
    )

    # Relationships
    references: Mapped[list["CharacterReference"]] = relationship(
        "CharacterReference",
        back_populates="character",
        cascade="all, delete-orphan",
    )
    feedback: Mapped[list["CharacterFeedback"]] = relationship(
        "CharacterFeedback",
        back_populates="character",
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:
        return f"<Character {self.name} ({self.status})>"


class CharacterReference(Base, TimestampMixin):
    """
    Individual reference image for a character.

    Stores per-image extracted features before they are averaged
    into the final Character DNA.
    """

    __tablename__ = "character_references"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    character_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("characters.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Image identification
    image_hash: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
    )
    thumbnail_url: Mapped[str] = mapped_column(
        String(500),
        nullable=True,
    )

    # Per-image extracted features
    face_embedding: Mapped[bytes] = mapped_column(
        LargeBinary,
        nullable=True,
    )
    face_bbox: Mapped[dict] = mapped_column(
        JSONB,
        nullable=True,
    )
    face_quality: Mapped[float] = mapped_column(
        Float,
        nullable=True,
    )

    # Image metadata
    width: Mapped[int] = mapped_column(
        Integer,
        nullable=True,
    )
    height: Mapped[int] = mapped_column(
        Integer,
        nullable=True,
    )
    is_primary: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )

    # Relationship
    character: Mapped["Character"] = relationship(
        "Character",
        back_populates="references",
    )

    def __repr__(self) -> str:
        return f"<CharacterReference {self.id} for character {self.character_id}>"


class CharacterFeedback(Base, TimestampMixin):
    """
    Feedback on generated images for iterative character refinement.

    When a developer approves a generated image, the embedding is extracted
    and blended with the character's DNA to improve future generations.
    """

    __tablename__ = "character_feedback"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    character_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("characters.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("jobs.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    # Feedback type
    feedback_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        index=True,
    )

    # Generated image reference
    image_hash: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
    )
    image_url: Mapped[str] = mapped_column(
        String(500),
        nullable=True,
    )

    # Extracted embedding from approved image (for blending)
    extracted_embedding: Mapped[bytes] = mapped_column(
        LargeBinary,
        nullable=True,
    )

    # Quality metrics
    similarity_score: Mapped[float] = mapped_column(
        Float,
        nullable=True,
    )

    # Whether this feedback was used in refinement
    used_for_refinement: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )
    # DNA version at time of generation
    dna_version_at_generation: Mapped[int] = mapped_column(
        Integer,
        nullable=True,
    )

    # Relationship
    character: Mapped["Character"] = relationship(
        "Character",
        back_populates="feedback",
    )

    def __repr__(self) -> str:
        return f"<CharacterFeedback {self.id} ({self.feedback_type}) for character {self.character_id}>"
