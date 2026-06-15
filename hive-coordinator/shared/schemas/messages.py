"""
NATS message schemas for inter-service communication.
"""

from datetime import datetime
from typing import List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel


class JobPendingMessage(BaseModel):
    """
    Message published when a new job is created.

    Subject: jobs.pending.{model}
    """

    job_id: str
    developer_id: str
    model: str
    width: int
    height: int
    steps: int
    cfg_scale: float
    sampler: str
    is_nsfw: bool
    developer_pubkey: Optional[str] = None
    payload_url: Optional[str]
    callback_url: Optional[str]
    estimated_credits: int
    encryption_mode: str = "e2e"
    created_at: datetime


class JobAssignedMessage(BaseModel):
    """
    Message published when a job is assigned to a worker.

    Subject: jobs.assigned.{worker_id}
    """

    job_id: str
    worker_id: str
    model: str
    width: int
    height: int
    steps: int
    cfg_scale: float
    sampler: str
    developer_pubkey: Optional[str] = None
    payload_url: str
    result_url: str
    timeout_seconds: int
    encryption_mode: str = "e2e"
    assigned_at: datetime


class JobCompletionMessage(BaseModel):
    """
    Message published when a job completes (success or failure).

    Subject: jobs.completion
    """

    job_id: str
    worker_id: str
    developer_id: str
    success: bool
    result_hash: Optional[str] = None
    generation_time_ms: Optional[int] = None
    error_message: Optional[str] = None
    completed_at: datetime
    reporter: str  # "worker" or "developer"


class WorkerStatusMessage(BaseModel):
    """
    Message published for worker status updates.

    Subject: workers.status.{worker_id}
    """

    worker_id: str
    dispatcher_id: str
    is_online: bool
    is_available: bool
    supported_models: List[str]
    current_job_id: Optional[str] = None
    timestamp: datetime


class DispatcherSendMessage(BaseModel):
    """
    Message to send a payload to a specific worker via their dispatcher.

    Subject: dispatcher.{dispatcher_id}.send
    """

    worker_id: str
    message_type: str  # "job_assigned", "job_cancelled", etc.
    payload: dict


# =============================================================================
# WebRTC Signaling Messages
# =============================================================================


class WebRTCOfferMessage(BaseModel):
    """SDP offer from developer to worker."""

    type: Literal["offer"] = "offer"
    job_id: str
    sdp: str


class WebRTCAnswerMessage(BaseModel):
    """SDP answer from worker to developer."""

    type: Literal["answer"] = "answer"
    job_id: str
    sdp: str


class WebRTCCandidateMessage(BaseModel):
    """ICE candidate exchange between developer and worker."""

    type: Literal["ice_candidate"] = "ice_candidate"
    job_id: str
    candidate: str
    sdp_mid: Optional[str] = None
    sdp_mline_index: Optional[int] = None


class WebRTCReadyMessage(BaseModel):
    """Worker ready for WebRTC connection."""

    type: Literal["webrtc_ready"] = "webrtc_ready"
    job_id: str


class WebRTCWorkerReadyNotification(BaseModel):
    """Notification to developer that worker is ready for WebRTC."""

    type: Literal["worker_ready"] = "worker_ready"
    job_id: str
    worker_id: str


# =============================================================================
# Data Channel Messages (for documentation and validation)
# =============================================================================


class ProgressMessage(BaseModel):
    """Progress update from worker via data channel."""

    type: Literal["progress"] = "progress"
    job_id: str
    percent: int  # 0-100
    step: int
    total_steps: int
    stage: str  # "loading", "generating", "decoding"


class PreviewMessage(BaseModel):
    """Preview frame from worker via data channel."""

    type: Literal["preview"] = "preview"
    job_id: str
    step: int
    image_data: str  # Base64 JPEG
    width: int
    height: int


class ResultMessage(BaseModel):
    """Final result from worker via data channel."""

    type: Literal["result"] = "result"
    job_id: str
    success: bool
    image_data: Optional[str] = None  # Base64 PNG
    error: Optional[str] = None
    generation_time_ms: int
    result_hash: str  # SHA-256 for billing verification


class CancelMessage(BaseModel):
    """Cancellation from developer via data channel."""

    type: Literal["cancel"] = "cancel"
    job_id: str
    reason: Optional[str] = None


class ResultAckMessage(BaseModel):
    """Acknowledgment from developer after receiving result."""

    type: Literal["ack"] = "ack"
    job_id: str
    result_hash: str  # Hash to confirm receipt
