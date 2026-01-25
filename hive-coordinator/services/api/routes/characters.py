"""
Character management endpoints.

Handles character CRUD operations and DNA extraction for
training-free consistent identity generation using IP-Adapter-FaceID.
"""

import base64
import hashlib
import logging
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload

from shared.models import Character, CharacterFeedback, CharacterReference, CharacterStatus, FeedbackType
from shared.schemas import (
    CharacterCreate,
    CharacterUpdate,
    CharacterResponse,
    CharacterSummary,
    CharacterListResponse,
    CharacterCreateResponse,
    CharacterReferenceResponse,
    CharacterDNA,
    AddReferencesRequest,
    AddReferencesResponse,
    CharacterExtractionRequest,
    FeedbackCreate,
    FeedbackResponse,
    FeedbackListResponse,
    CharacterRefinementStats,
    CharacterWithRefinement,
    RefinementRequest,
    RefinementResult,
    FeedbackEmbeddingRequest,
)
from shared.schemas.character import FeedbackType as SchemaFeedbackType
from shared.nats_client import get_nats
from shared.constants import SUBJECT_EXTRACTION_PENDING, SUBJECT_FEEDBACK_EXTRACTION

from services.api.dependencies import DbSession, CurrentDeveloper

logger = logging.getLogger(__name__)

router = APIRouter()

# Constants
MIN_REFERENCE_IMAGES = 3
MAX_REFERENCE_IMAGES = 12
ESTIMATED_EXTRACTION_SECONDS = 30


@router.post("/", response_model=CharacterCreateResponse, status_code=status.HTTP_201_CREATED)
async def create_character(
    data: CharacterCreate,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """
    Create a new character from reference images.

    Initiates character DNA extraction in the background.
    Requires 3-12 reference images of the same person from different angles.
    """
    # Check name uniqueness for this developer
    result = await db.execute(
        select(Character)
        .where(Character.developer_id == developer.id)
        .where(Character.name == data.name)
    )
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Character with name '{data.name}' already exists",
        )

    # Create character record
    character = Character(
        developer_id=developer.id,
        name=data.name,
        description=data.description,
        status=CharacterStatus.PENDING.value,
        reference_count=len(data.reference_images),
    )
    db.add(character)
    await db.flush()

    # Create reference records with image hashes
    for i, image_b64 in enumerate(data.reference_images):
        try:
            image_bytes = base64.b64decode(image_b64)
            image_hash = hashlib.sha256(image_bytes).hexdigest()
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid base64 encoding for image {i}",
            )

        reference = CharacterReference(
            character_id=character.id,
            image_hash=image_hash,
            is_primary=(i == 0),
        )
        db.add(reference)

    await db.flush()

    # Publish extraction request to NATS
    nats = get_nats()
    extraction_request = CharacterExtractionRequest(
        character_id=str(character.id),
        images=data.reference_images,
        extract_poses=True,
    )
    await nats.publish_raw(SUBJECT_EXTRACTION_PENDING, extraction_request.model_dump())

    # Update status to processing
    character.status = CharacterStatus.PROCESSING.value
    await db.commit()

    logger.info(
        f"Character '{data.name}' created for developer {developer.id}. "
        f"Extraction queued with {len(data.reference_images)} images."
    )

    return CharacterCreateResponse(
        id=character.id,
        name=character.name,
        status=CharacterStatus.PROCESSING,
        reference_count=character.reference_count,
        estimated_completion_seconds=ESTIMATED_EXTRACTION_SECONDS,
    )


@router.get("/", response_model=CharacterListResponse)
async def list_characters(
    developer: CurrentDeveloper,
    db: DbSession,
    status_filter: Optional[str] = Query(None, alias="status"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    """
    List all characters for the current developer.

    Supports filtering by status and pagination.
    """
    # Build query
    query = select(Character).where(Character.developer_id == developer.id)

    if status_filter:
        query = query.where(Character.status == status_filter)

    # Get total count
    count_query = select(func.count(Character.id)).where(
        Character.developer_id == developer.id
    )
    if status_filter:
        count_query = count_query.where(Character.status == status_filter)

    total_result = await db.execute(count_query)
    total = total_result.scalar()

    # Get characters with pagination
    query = query.order_by(Character.created_at.desc()).offset(offset).limit(limit)
    result = await db.execute(query)
    characters = result.scalars().all()

    # Get primary thumbnails
    character_summaries = []
    for char in characters:
        # Get primary reference thumbnail
        ref_result = await db.execute(
            select(CharacterReference)
            .where(CharacterReference.character_id == char.id)
            .where(CharacterReference.is_primary == True)
        )
        primary_ref = ref_result.scalar_one_or_none()

        character_summaries.append(
            CharacterSummary(
                id=char.id,
                name=char.name,
                description=char.description,
                status=CharacterStatus(char.status),
                quality_score=char.quality_score,
                reference_count=char.reference_count,
                primary_thumbnail_url=primary_ref.thumbnail_url if primary_ref else None,
                created_at=char.created_at,
            )
        )

    return CharacterListResponse(
        characters=character_summaries,
        total=total,
    )


@router.get("/{character_id}", response_model=CharacterResponse)
async def get_character(
    character_id: UUID,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """Get full details for a specific character."""
    result = await db.execute(
        select(Character)
        .where(Character.id == character_id)
        .where(Character.developer_id == developer.id)
        .options(selectinload(Character.references))
    )
    character = result.scalar_one_or_none()

    if not character:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Character not found",
        )

    return CharacterResponse(
        id=character.id,
        name=character.name,
        description=character.description,
        status=CharacterStatus(character.status),
        quality_score=character.quality_score,
        reference_count=character.reference_count,
        extra_data=character.extra_data or {},
        references=[
            CharacterReferenceResponse(
                id=ref.id,
                thumbnail_url=ref.thumbnail_url,
                is_primary=ref.is_primary,
                face_quality=ref.face_quality,
                width=ref.width,
                height=ref.height,
            )
            for ref in character.references
        ],
        created_at=character.created_at,
        updated_at=character.updated_at,
    )


@router.patch("/{character_id}", response_model=CharacterResponse)
async def update_character(
    character_id: UUID,
    data: CharacterUpdate,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """Update character metadata (name, description)."""
    result = await db.execute(
        select(Character)
        .where(Character.id == character_id)
        .where(Character.developer_id == developer.id)
        .options(selectinload(Character.references))
    )
    character = result.scalar_one_or_none()

    if not character:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Character not found",
        )

    # Check name uniqueness if changing name
    if data.name and data.name != character.name:
        name_check = await db.execute(
            select(Character)
            .where(Character.developer_id == developer.id)
            .where(Character.name == data.name)
        )
        if name_check.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Character with name '{data.name}' already exists",
            )
        character.name = data.name

    if data.description is not None:
        character.description = data.description

    await db.commit()

    return CharacterResponse(
        id=character.id,
        name=character.name,
        description=character.description,
        status=CharacterStatus(character.status),
        quality_score=character.quality_score,
        reference_count=character.reference_count,
        extra_data=character.extra_data or {},
        references=[
            CharacterReferenceResponse(
                id=ref.id,
                thumbnail_url=ref.thumbnail_url,
                is_primary=ref.is_primary,
                face_quality=ref.face_quality,
                width=ref.width,
                height=ref.height,
            )
            for ref in character.references
        ],
        created_at=character.created_at,
        updated_at=character.updated_at,
    )


@router.delete("/{character_id}")
async def delete_character(
    character_id: UUID,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """Delete a character and all its references."""
    result = await db.execute(
        select(Character)
        .where(Character.id == character_id)
        .where(Character.developer_id == developer.id)
    )
    character = result.scalar_one_or_none()

    if not character:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Character not found",
        )

    await db.delete(character)
    await db.commit()

    logger.info(f"Character {character_id} deleted for developer {developer.id}")

    return {"success": True}


@router.get("/{character_id}/dna", response_model=CharacterDNA)
async def get_character_dna(
    character_id: UUID,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """
    Get character DNA (embeddings) for generation.

    Returns the extracted face and style embeddings in a format
    suitable for IP-Adapter-FaceID generation.
    """
    result = await db.execute(
        select(Character)
        .where(Character.id == character_id)
        .where(Character.developer_id == developer.id)
    )
    character = result.scalar_one_or_none()

    if not character:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Character not found",
        )

    if character.status != CharacterStatus.READY.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Character is not ready. Current status: {character.status}",
        )

    if not character.face_embedding:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Character DNA extraction incomplete",
        )

    # Encode embeddings as base64
    face_embedding_b64 = base64.b64encode(character.face_embedding).decode()
    style_embedding_b64 = None
    if character.style_embedding:
        style_embedding_b64 = base64.b64encode(character.style_embedding).decode()

    return CharacterDNA(
        character_id=character.id,
        version="1.0",
        face_embedding=face_embedding_b64,
        style_embedding=style_embedding_b64,
        pose_data=character.pose_data,
        extra_data=character.extra_data or {},
    )


@router.post("/{character_id}/references", response_model=AddReferencesResponse)
async def add_references(
    character_id: UUID,
    data: AddReferencesRequest,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """
    Add more reference images to an existing character.

    Triggers re-extraction to update the character DNA.
    """
    result = await db.execute(
        select(Character)
        .where(Character.id == character_id)
        .where(Character.developer_id == developer.id)
    )
    character = result.scalar_one_or_none()

    if not character:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Character not found",
        )

    # Check if adding would exceed max
    new_count = character.reference_count + len(data.images)
    if new_count > MAX_REFERENCE_IMAGES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot exceed {MAX_REFERENCE_IMAGES} reference images",
        )

    # Add new references
    for image_b64 in data.images:
        try:
            image_bytes = base64.b64decode(image_b64)
            image_hash = hashlib.sha256(image_bytes).hexdigest()
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid base64 encoding",
            )

        reference = CharacterReference(
            character_id=character.id,
            image_hash=image_hash,
        )
        db.add(reference)

    character.reference_count = new_count
    character.status = CharacterStatus.PROCESSING.value
    await db.flush()

    # Get all images for re-extraction
    refs_result = await db.execute(
        select(CharacterReference).where(CharacterReference.character_id == character.id)
    )
    all_refs = refs_result.scalars().all()

    # Publish re-extraction request
    nats = get_nats()
    extraction_request = CharacterExtractionRequest(
        character_id=str(character.id),
        images=data.images,  # Only send new images, extraction service will merge
        extract_poses=True,
    )
    await nats.publish_raw(SUBJECT_EXTRACTION_PENDING, extraction_request.model_dump())

    await db.commit()

    logger.info(
        f"Added {len(data.images)} references to character {character_id}. "
        f"Re-extraction queued."
    )

    return AddReferencesResponse(
        added_count=len(data.images),
        new_reference_count=new_count,
        status=CharacterStatus.PROCESSING,
    )


@router.delete("/{character_id}/references/{reference_id}")
async def delete_reference(
    character_id: UUID,
    reference_id: UUID,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """
    Remove a reference image from a character.

    Triggers re-extraction if enough references remain.
    """
    # Verify character ownership
    char_result = await db.execute(
        select(Character)
        .where(Character.id == character_id)
        .where(Character.developer_id == developer.id)
    )
    character = char_result.scalar_one_or_none()

    if not character:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Character not found",
        )

    # Check if reference exists
    ref_result = await db.execute(
        select(CharacterReference)
        .where(CharacterReference.id == reference_id)
        .where(CharacterReference.character_id == character_id)
    )
    reference = ref_result.scalar_one_or_none()

    if not reference:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reference not found",
        )

    # Check minimum references
    if character.reference_count <= MIN_REFERENCE_IMAGES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot have fewer than {MIN_REFERENCE_IMAGES} references",
        )

    await db.delete(reference)
    character.reference_count -= 1
    character.status = CharacterStatus.PROCESSING.value

    # Trigger re-extraction
    nats = get_nats()
    extraction_request = CharacterExtractionRequest(
        character_id=str(character.id),
        images=[],  # Empty - extraction service will reload from database
        extract_poses=True,
    )
    await nats.publish_raw(SUBJECT_EXTRACTION_PENDING, extraction_request.model_dump())

    await db.commit()

    logger.info(
        f"Removed reference {reference_id} from character {character_id}. "
        f"Re-extraction queued."
    )

    return {
        "success": True,
        "new_reference_count": character.reference_count,
    }


# =============================================================================
# Feedback & Iterative Refinement Endpoints
# =============================================================================


@router.post("/{character_id}/feedback", response_model=FeedbackResponse, status_code=status.HTTP_201_CREATED)
async def submit_feedback(
    character_id: UUID,
    data: FeedbackCreate,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """
    Submit feedback on a generated image for iterative refinement.

    Approved images will have their embeddings extracted and blended
    with the character DNA to improve future generations.
    """
    # Verify character ownership
    result = await db.execute(
        select(Character)
        .where(Character.id == character_id)
        .where(Character.developer_id == developer.id)
    )
    character = result.scalar_one_or_none()

    if not character:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Character not found",
        )

    # For approved feedback, image data is required for extraction
    if data.feedback_type == SchemaFeedbackType.APPROVED and not data.image_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image data is required for approved feedback",
        )

    # Create feedback record
    feedback = CharacterFeedback(
        character_id=character_id,
        job_id=data.job_id,
        feedback_type=data.feedback_type.value,
        image_hash=data.image_hash,
        dna_version_at_generation=character.dna_version,
    )
    db.add(feedback)

    # Update character counters
    if data.feedback_type == SchemaFeedbackType.APPROVED:
        character.approved_count += 1
    else:
        character.rejected_count += 1

    await db.flush()

    # For approved images, queue embedding extraction
    if data.feedback_type == SchemaFeedbackType.APPROVED and data.image_data:
        nats = get_nats()
        extraction_request = FeedbackEmbeddingRequest(
            feedback_id=str(feedback.id),
            character_id=str(character_id),
            image_data=data.image_data,
        )
        await nats.publish_raw(SUBJECT_FEEDBACK_EXTRACTION, extraction_request.model_dump())

    await db.commit()

    logger.info(
        f"Feedback submitted for character {character_id}: {data.feedback_type.value}"
    )

    return FeedbackResponse(
        id=feedback.id,
        character_id=character_id,
        job_id=data.job_id,
        feedback_type=SchemaFeedbackType(feedback.feedback_type),
        similarity_score=feedback.similarity_score,
        used_for_refinement=feedback.used_for_refinement,
        created_at=feedback.created_at,
    )


@router.get("/{character_id}/feedback", response_model=FeedbackListResponse)
async def list_feedback(
    character_id: UUID,
    developer: CurrentDeveloper,
    db: DbSession,
    feedback_type: Optional[str] = Query(None),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    """List feedback for a character with optional filtering."""
    # Verify character ownership
    char_result = await db.execute(
        select(Character)
        .where(Character.id == character_id)
        .where(Character.developer_id == developer.id)
    )
    if not char_result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Character not found",
        )

    # Build query
    query = select(CharacterFeedback).where(CharacterFeedback.character_id == character_id)
    count_query = select(func.count(CharacterFeedback.id)).where(
        CharacterFeedback.character_id == character_id
    )

    if feedback_type:
        query = query.where(CharacterFeedback.feedback_type == feedback_type)
        count_query = count_query.where(CharacterFeedback.feedback_type == feedback_type)

    # Get total
    total_result = await db.execute(count_query)
    total = total_result.scalar()

    # Get feedback with pagination
    query = query.order_by(CharacterFeedback.created_at.desc()).offset(offset).limit(limit)
    result = await db.execute(query)
    feedback_items = result.scalars().all()

    return FeedbackListResponse(
        feedback=[
            FeedbackResponse(
                id=f.id,
                character_id=f.character_id,
                job_id=f.job_id,
                feedback_type=SchemaFeedbackType(f.feedback_type),
                similarity_score=f.similarity_score,
                used_for_refinement=f.used_for_refinement,
                created_at=f.created_at,
            )
            for f in feedback_items
        ],
        total=total,
    )


@router.get("/{character_id}/refinement", response_model=CharacterRefinementStats)
async def get_refinement_stats(
    character_id: UUID,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """Get refinement statistics for a character."""
    result = await db.execute(
        select(Character)
        .where(Character.id == character_id)
        .where(Character.developer_id == developer.id)
    )
    character = result.scalar_one_or_none()

    if not character:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Character not found",
        )

    # Calculate approval rate
    total_feedback = character.approved_count + character.rejected_count
    approval_rate = None
    if total_feedback > 0:
        approval_rate = character.approved_count / total_feedback

    return CharacterRefinementStats(
        refinement_count=character.refinement_count,
        approved_count=character.approved_count,
        rejected_count=character.rejected_count,
        generation_count=character.generation_count,
        dna_version=character.dna_version,
        refinement_score=character.refinement_score,
        last_refined_at=character.last_refined_at,
        approval_rate=approval_rate,
    )


@router.post("/{character_id}/refinement", response_model=RefinementResult)
async def trigger_refinement(
    character_id: UUID,
    data: RefinementRequest,
    developer: CurrentDeveloper,
    db: DbSession,
):
    """
    Manually trigger DNA refinement from pending approved feedback.

    Uses approved feedback with extracted embeddings to blend into
    the character DNA using exponential moving average.
    """
    from datetime import datetime

    result = await db.execute(
        select(Character)
        .where(Character.id == character_id)
        .where(Character.developer_id == developer.id)
    )
    character = result.scalar_one_or_none()

    if not character:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Character not found",
        )

    if character.status != CharacterStatus.READY.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Character must be ready for refinement. Current status: {character.status}",
        )

    if not character.face_embedding:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Character has no base DNA to refine",
        )

    # Get pending approved feedback with embeddings
    feedback_result = await db.execute(
        select(CharacterFeedback)
        .where(CharacterFeedback.character_id == character_id)
        .where(CharacterFeedback.feedback_type == FeedbackType.APPROVED.value)
        .where(CharacterFeedback.used_for_refinement == False)
        .where(CharacterFeedback.extracted_embedding.isnot(None))
        .where(
            (CharacterFeedback.similarity_score >= data.min_similarity)
            | (CharacterFeedback.similarity_score.is_(None))
        )
        .order_by(CharacterFeedback.created_at.asc())
        .limit(data.max_feedback_count)
    )
    feedback_items = feedback_result.scalars().all()

    if not feedback_items:
        return RefinementResult(
            success=False,
            feedback_processed=0,
            new_dna_version=character.dna_version,
            new_refinement_score=character.refinement_score,
            message="No eligible feedback found for refinement",
        )

    # Blend embeddings using exponential moving average
    # new_dna = 0.9 * old_dna + 0.1 * approved_embedding
    import numpy as np

    current_embedding = np.frombuffer(character.face_embedding, dtype=np.float32)
    alpha = 0.1  # Weight for each new approved embedding

    similarity_scores = []
    for feedback in feedback_items:
        feedback_embedding = np.frombuffer(feedback.extracted_embedding, dtype=np.float32)

        # Blend: current = (1 - alpha) * current + alpha * feedback
        current_embedding = (1 - alpha) * current_embedding + alpha * feedback_embedding

        # Normalize to maintain unit length
        current_embedding = current_embedding / np.linalg.norm(current_embedding)

        # Mark as used
        feedback.used_for_refinement = True

        if feedback.similarity_score:
            similarity_scores.append(feedback.similarity_score)

    # Update character DNA
    character.face_embedding = current_embedding.tobytes()
    character.dna_version += 1
    character.refinement_count += 1
    character.last_refined_at = datetime.utcnow()

    # Update refinement score (rolling average of similarity scores)
    if similarity_scores:
        new_avg = sum(similarity_scores) / len(similarity_scores)
        if character.refinement_score:
            character.refinement_score = 0.7 * character.refinement_score + 0.3 * new_avg
        else:
            character.refinement_score = new_avg

    await db.commit()

    logger.info(
        f"Character {character_id} refined with {len(feedback_items)} feedback items. "
        f"New DNA version: {character.dna_version}"
    )

    return RefinementResult(
        success=True,
        feedback_processed=len(feedback_items),
        new_dna_version=character.dna_version,
        new_refinement_score=character.refinement_score,
        message=f"Successfully refined DNA with {len(feedback_items)} approved images",
    )
