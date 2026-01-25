"""
Pydantic schemas for request/response validation and NATS messages.
"""

from shared.schemas.developer import (
    DeveloperCreate,
    DeveloperResponse,
    DeveloperBalance,
)
from shared.schemas.worker import (
    WorkerRegister,
    WorkerResponse,
    WorkerEarnings,
    WorkerStatusUpdate,
    WorkerJobSummary,
    WorkerJobHistoryResponse,
    WorkerQueueResponse,
)
from shared.schemas.job import (
    JobCreate,
    JobResponse,
    JobCreateResponse,
    JobCompletion,
    JobAssignment,
)
from shared.schemas.messages import (
    JobPendingMessage,
    JobAssignedMessage,
    JobCompletionMessage,
    WorkerStatusMessage,
    # WebRTC Signaling
    WebRTCOfferMessage,
    WebRTCAnswerMessage,
    WebRTCCandidateMessage,
    WebRTCReadyMessage,
    WebRTCWorkerReadyNotification,
    # Data Channel
    ProgressMessage,
    PreviewMessage,
    ResultMessage,
    CancelMessage,
    ResultAckMessage,
)
from shared.schemas.character import (
    CharacterStatus,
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
    JobCreateWithCharacter,
    CharacterExtractionRequest,
    CharacterExtractionResult,
    # Feedback & Refinement
    FeedbackType,
    FeedbackCreate,
    FeedbackResponse,
    FeedbackListResponse,
    CharacterRefinementStats,
    CharacterWithRefinement,
    RefinementRequest,
    RefinementResult,
    FeedbackEmbeddingRequest,
    FeedbackEmbeddingResult,
)

__all__ = [
    # Developer
    "DeveloperCreate",
    "DeveloperResponse",
    "DeveloperBalance",
    # Worker
    "WorkerRegister",
    "WorkerResponse",
    "WorkerEarnings",
    "WorkerStatusUpdate",
    "WorkerJobSummary",
    "WorkerJobHistoryResponse",
    "WorkerQueueResponse",
    # Job
    "JobCreate",
    "JobResponse",
    "JobCreateResponse",
    "JobCompletion",
    "JobAssignment",
    # NATS Messages
    "JobPendingMessage",
    "JobAssignedMessage",
    "JobCompletionMessage",
    "WorkerStatusMessage",
    # WebRTC Signaling
    "WebRTCOfferMessage",
    "WebRTCAnswerMessage",
    "WebRTCCandidateMessage",
    "WebRTCReadyMessage",
    "WebRTCWorkerReadyNotification",
    # Data Channel
    "ProgressMessage",
    "PreviewMessage",
    "ResultMessage",
    "CancelMessage",
    "ResultAckMessage",
    # Character
    "CharacterStatus",
    "CharacterCreate",
    "CharacterUpdate",
    "CharacterResponse",
    "CharacterSummary",
    "CharacterListResponse",
    "CharacterCreateResponse",
    "CharacterReferenceResponse",
    "CharacterDNA",
    "AddReferencesRequest",
    "AddReferencesResponse",
    "JobCreateWithCharacter",
    "CharacterExtractionRequest",
    "CharacterExtractionResult",
    # Feedback & Refinement
    "FeedbackType",
    "FeedbackCreate",
    "FeedbackResponse",
    "FeedbackListResponse",
    "CharacterRefinementStats",
    "CharacterWithRefinement",
    "RefinementRequest",
    "RefinementResult",
    "FeedbackEmbeddingRequest",
    "FeedbackEmbeddingResult",
]
