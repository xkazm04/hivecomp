"""
Extraction Service - Consumes character extraction requests from NATS.

Processes reference images to extract face and style embeddings,
then updates the character record in the database.
"""

import asyncio
import base64
import logging
import signal
from io import BytesIO
from uuid import UUID

from PIL import Image

from shared.config import get_settings
from shared.database import init_db, close_db, get_session
from shared.nats_client import init_nats, close_nats, get_nats
from shared.redis_client import init_redis, close_redis
from shared.constants import SUBJECT_EXTRACTION_PENDING, SUBJECT_FEEDBACK_EXTRACTION
from shared.models import Character, CharacterFeedback, CharacterReference
from shared.models.character import CharacterStatus

from services.extraction.extractor import CharacterExtractor

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

settings = get_settings()


class ExtractionWorker:
    """
    Consumes extraction requests from NATS and processes them.
    """

    def __init__(self):
        self.extractor = CharacterExtractor(
            device="cuda" if settings.gpu_enabled else "cpu"
        )
        self._running = False
        self._extraction_subscription = None
        self._feedback_subscription = None

    async def start(self) -> None:
        """Start consuming extraction requests."""
        logger.info("Starting extraction worker...")

        # Initialize extractor models
        await self.extractor.initialize()

        self._running = True
        nats = get_nats()

        # Subscribe to character extraction queue
        self._extraction_subscription = await nats.subscribe_raw(
            subject=SUBJECT_EXTRACTION_PENDING,
            callback=self._handle_extraction,
            queue="extraction-workers",
        )

        # Subscribe to feedback embedding extraction queue
        self._feedback_subscription = await nats.subscribe_raw(
            subject=SUBJECT_FEEDBACK_EXTRACTION,
            callback=self._handle_feedback_extraction,
            queue="extraction-workers",
        )

        logger.info("Extraction worker started, listening for extraction and feedback requests")

    async def stop(self) -> None:
        """Stop the worker."""
        self._running = False

        if self._extraction_subscription:
            try:
                await self._extraction_subscription.unsubscribe()
            except Exception as e:
                logger.warning(f"Error unsubscribing from extraction: {e}")

        if self._feedback_subscription:
            try:
                await self._feedback_subscription.unsubscribe()
            except Exception as e:
                logger.warning(f"Error unsubscribing from feedback: {e}")

        logger.info("Extraction worker stopped")

    async def _handle_extraction(self, msg) -> None:
        """Handle a single extraction request."""
        character_id = None

        try:
            # Parse message
            import json
            data = json.loads(msg.data.decode())
            character_id = UUID(data["character_id"])
            image_data_list = data.get("images", [])

            logger.info(
                f"Processing extraction for character {character_id} "
                f"({len(image_data_list)} images)"
            )

            if not image_data_list:
                # No new images, might be a re-extraction
                # Load existing images from database (placeholder)
                logger.warning(f"No images provided for character {character_id}")
                await self._mark_failed(character_id, "No images provided")
                return

            # Decode images
            images = []
            for i, img_b64 in enumerate(image_data_list):
                try:
                    img_bytes = base64.b64decode(img_b64)
                    img = Image.open(BytesIO(img_bytes)).convert("RGB")
                    images.append(img)
                except Exception as e:
                    logger.warning(f"Failed to decode image {i}: {e}")

            if len(images) < 3:
                await self._mark_failed(
                    character_id,
                    f"Only {len(images)} valid images (minimum 3 required)"
                )
                return

            # Extract character DNA
            result = await self.extractor.extract(images, extract_poses=True)

            # Update database
            async with get_session() as db:
                from sqlalchemy import select
                stmt = select(Character).where(Character.id == character_id)
                db_result = await db.execute(stmt)
                character = db_result.scalar_one_or_none()

                if not character:
                    logger.error(f"Character {character_id} not found in database")
                    return

                # Update character with extracted data
                character.face_embedding = result.face_embedding_bytes()
                character.style_embedding = result.style_embedding_bytes()
                character.pose_data = result.pose_data
                character.quality_score = result.quality_score
                character.extra_data = result.extra_data
                character.reference_count = result.valid_image_count
                character.status = CharacterStatus.READY.value
                character.error_message = None

                await db.commit()

                logger.info(
                    f"Character {character_id} extraction complete. "
                    f"Quality: {result.quality_score:.2f}, "
                    f"Valid images: {result.valid_image_count}"
                )

        except ValueError as e:
            logger.warning(f"Extraction failed for {character_id}: {e}")
            if character_id:
                await self._mark_failed(character_id, str(e))

        except Exception as e:
            logger.error(f"Extraction error for {character_id}: {e}", exc_info=True)
            if character_id:
                await self._mark_failed(character_id, f"Extraction error: {str(e)}")

    async def _mark_failed(self, character_id: UUID, error_message: str) -> None:
        """Mark a character extraction as failed."""
        try:
            async with get_session() as db:
                from sqlalchemy import select
                stmt = select(Character).where(Character.id == character_id)
                result = await db.execute(stmt)
                character = result.scalar_one_or_none()

                if character:
                    character.status = CharacterStatus.FAILED.value
                    character.error_message = error_message
                    await db.commit()
                    logger.info(f"Character {character_id} marked as failed: {error_message}")

        except Exception as e:
            logger.error(f"Failed to mark character {character_id} as failed: {e}")

    async def _handle_feedback_extraction(self, msg) -> None:
        """
        Handle feedback embedding extraction request.

        Extracts face embedding from an approved feedback image and
        computes similarity to the character's base DNA.
        """
        feedback_id = None
        character_id = None

        try:
            import json
            import numpy as np

            data = json.loads(msg.data.decode())
            feedback_id = UUID(data["feedback_id"])
            character_id = UUID(data["character_id"])
            image_data = data.get("image_data")

            logger.info(
                f"Processing feedback extraction: feedback={feedback_id}, "
                f"character={character_id}"
            )

            if not image_data:
                logger.warning(f"No image data for feedback {feedback_id}")
                return

            # Decode image
            try:
                img_bytes = base64.b64decode(image_data)
                img = Image.open(BytesIO(img_bytes)).convert("RGB")
            except Exception as e:
                logger.warning(f"Failed to decode feedback image: {e}")
                return

            # Extract face embedding
            face_result = await self.extractor.extract_single_face(img)

            if face_result is None:
                logger.warning(f"No face detected in feedback image {feedback_id}")
                await self._update_feedback_error(feedback_id, "No face detected")
                return

            face_embedding, quality = face_result

            # Get character's base embedding for similarity computation
            async with get_session() as db:
                from sqlalchemy import select

                # Get character
                char_stmt = select(Character).where(Character.id == character_id)
                char_result = await db.execute(char_stmt)
                character = char_result.scalar_one_or_none()

                if not character or not character.face_embedding:
                    logger.warning(f"Character {character_id} not found or has no DNA")
                    return

                # Compute similarity
                base_embedding = np.frombuffer(character.face_embedding, dtype=np.float32)
                similarity = self.extractor.compute_similarity(base_embedding, face_embedding)

                # Get feedback record
                fb_stmt = select(CharacterFeedback).where(CharacterFeedback.id == feedback_id)
                fb_result = await db.execute(fb_stmt)
                feedback = fb_result.scalar_one_or_none()

                if not feedback:
                    logger.warning(f"Feedback {feedback_id} not found")
                    return

                # Update feedback with extracted embedding and similarity
                feedback.extracted_embedding = face_embedding.astype(np.float32).tobytes()
                feedback.similarity_score = similarity

                await db.commit()

                logger.info(
                    f"Feedback {feedback_id} extraction complete. "
                    f"Similarity: {similarity:.3f}, Quality: {quality:.3f}"
                )

        except Exception as e:
            logger.error(
                f"Feedback extraction error (feedback={feedback_id}): {e}",
                exc_info=True
            )

    async def _update_feedback_error(self, feedback_id: UUID, error_msg: str) -> None:
        """Mark a feedback extraction as having no valid face."""
        try:
            async with get_session() as db:
                from sqlalchemy import select

                stmt = select(CharacterFeedback).where(CharacterFeedback.id == feedback_id)
                result = await db.execute(stmt)
                feedback = result.scalar_one_or_none()

                if feedback:
                    # Set similarity to 0 to indicate extraction failure
                    feedback.similarity_score = 0.0
                    await db.commit()

        except Exception as e:
            logger.error(f"Failed to update feedback {feedback_id} error: {e}")


async def main():
    """Main entry point for extraction service."""
    logger.info("Starting Extraction Service...")

    # Initialize connections
    await init_db()
    logger.info("Database connected")

    await init_redis()
    logger.info("Redis connected")

    await init_nats()
    logger.info("NATS connected")

    # Create and start worker
    worker = ExtractionWorker()
    await worker.start()

    # Setup shutdown handler
    shutdown_event = asyncio.Event()

    def signal_handler():
        logger.info("Shutdown signal received")
        shutdown_event.set()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            loop.add_signal_handler(sig, signal_handler)
        except NotImplementedError:
            # Windows doesn't support add_signal_handler
            pass

    # Wait for shutdown
    try:
        await shutdown_event.wait()
    except KeyboardInterrupt:
        pass

    # Cleanup
    logger.info("Shutting down extraction service...")
    await worker.stop()
    await close_nats()
    await close_redis()
    await close_db()
    logger.info("Extraction service shutdown complete")


if __name__ == "__main__":
    asyncio.run(main())
