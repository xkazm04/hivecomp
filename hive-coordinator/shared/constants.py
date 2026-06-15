"""
Application constants for GPU Hive Coordinator.

Centralized configuration values for easy maintenance.
"""

from typing import Literal, get_args

# =============================================================================
# Reputation System
# =============================================================================

REPUTATION_MIN = 0
REPUTATION_MAX = 1000
REPUTATION_DEFAULT = 500

REPUTATION_FAILURE_PENALTY = 25
REPUTATION_TIMEOUT_PENALTY = 15
REPUTATION_SUCCESS_BONUS = 5

REPUTATION_TIER_THRESHOLDS = {
    "newcomer": (0, 199),
    "trusted": (200, 399),
    "verified": (400, 599),
    "expert": (600, 799),
    "elite": (800, 1000),
}

REPUTATION_TIER_MULTIPLIERS = {
    "newcomer": 1.0,
    "trusted": 1.05,
    "verified": 1.10,
    "expert": 1.15,
    "elite": 1.20,
}

MIN_JOBS_FOR_TRUSTED = 10
MIN_JOBS_FOR_VERIFIED = 50
MIN_JOBS_FOR_EXPERT = 200
MIN_JOBS_FOR_ELITE = 500


# =============================================================================
# Timeouts and Intervals
# =============================================================================

HEARTBEAT_INTERVAL_SECONDS = 30
HEARTBEAT_TIMEOUT_SECONDS = 60

SESSION_TTL_SECONDS = 60
SESSION_REFRESH_SECONDS = 30

DEFAULT_JOB_TIMEOUT_SECONDS = 300
MAX_JOB_ASSIGNMENT_WAIT_SECONDS = 30


# =============================================================================
# NATS Streams and Subjects
# =============================================================================

# Stream definitions
NATS_STREAMS = {
    "JOBS": {
        "name": "JOBS",
        "subjects": ["jobs.>"],
        "retention": "limits",
        "max_msgs": 100000,
        "max_age": 86400,  # 24 hours in seconds (NATS Python client uses seconds)
        "storage": "file",
    },
    "WORKERS": {
        "name": "WORKERS",
        "subjects": ["workers.>"],
        "retention": "limits",
        "max_msgs": 50000,
        "max_age": 3600,  # 1 hour in seconds (NATS Python client uses seconds)
        "storage": "file",
    },
}

# Subject patterns
SUBJECT_JOB_PENDING = "jobs.pending.{model}"
SUBJECT_JOB_ASSIGNED = "jobs.assigned.{worker_id}"
SUBJECT_JOB_COMPLETION = "jobs.completion"
SUBJECT_JOB_PROGRESS = "jobs.progress.{job_id}"
SUBJECT_WORKER_STATUS = "workers.status.{worker_id}"
SUBJECT_DISPATCHER_SEND = "dispatcher.{dispatcher_id}.send"
SUBJECT_EXTRACTION_PENDING = "extraction.pending"
SUBJECT_FEEDBACK_EXTRACTION = "extraction.feedback"

# Consumer groups
CONSUMER_GROUP_MATCHERS = "matchers"
CONSUMER_GROUP_PAYMENT = "payment-processors"

# Aliases for backwards compatibility
STREAM_JOBS = "JOBS"
SUBJECT_JOB_PENDING_WILDCARD = "jobs.pending.*"
CONSUMER_MATCHERS = CONSUMER_GROUP_MATCHERS


# =============================================================================
# Billing and Credits
# =============================================================================

PLATFORM_FEE_PERCENT = 12.5
WORKER_SHARE_PERCENT = 100.0 - PLATFORM_FEE_PERCENT

MIN_WITHDRAWAL_CREDITS = 1000
DEFAULT_PRICE_PER_IMAGE = 10

MODEL_BASE_COSTS = {
    "sd35-medium": 8,
    "sd35-large": 15,
    "sd35-large-turbo": 12,
    "flux-schnell": 15,
    "flux-dev": 25,
}

REFERENCE_RESOLUTION = 512 * 512
REFERENCE_STEPS = 20
MIN_JOB_COST = 1


# =============================================================================
# Job Matching
# =============================================================================

MAX_JOB_RETRIES = 2
JOB_QUEUE_BATCH_SIZE = 10
JOB_NAK_DELAY_SECONDS = 5


# =============================================================================
# Rate Limiting
# =============================================================================

DEFAULT_RATE_LIMIT_REQUESTS = 100
DEFAULT_RATE_LIMIT_WINDOW_SECONDS = 60


# =============================================================================
# API Keys and Tokens
# =============================================================================

API_KEY_PREFIX = "sk_live_"
WORKER_TOKEN_PREFIX = "wt_"
SIGNALING_TOKEN_PREFIX = "sig_"
TOKEN_BYTES = 32


# =============================================================================
# WebRTC Signaling
# =============================================================================

SIGNALING_SESSION_TTL_SECONDS = 300  # 5 minutes
SIGNALING_TOKEN_BYTES = 24


# =============================================================================
# Pagination
# =============================================================================

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100
MIN_PAGE_SIZE = 1


# =============================================================================
# Supported Models
# =============================================================================

# The Literal alias is the single source of truth — it doubles as the OpenAPI
# enum constraint in JobCreate. The list form is derived for runtime use
# (membership checks, NATS subject construction).
SupportedModel = Literal[
    "sd35-medium",
    "sd35-large",
    "sd35-large-turbo",
    "flux-schnell",
    "flux-dev",
]
SUPPORTED_MODELS = list(get_args(SupportedModel))


# =============================================================================
# Samplers
# =============================================================================

# Mirrors hive/src-tauri/src/jobs/validation.rs::VALID_SAMPLERS.
SamplerName = Literal[
    "euler",
    "euler_a",
    "heun",
    "dpm2",
    "dpm++2s_a",
    "dpm++2m",
    "dpm++2mv2",
    "lcm",
]
VALID_SAMPLERS = list(get_args(SamplerName))


# =============================================================================
# Encryption Modes
# =============================================================================

ENCRYPTION_E2E = "e2e"
ENCRYPTION_TRANSPORT_ONLY = "transport_only"
EncryptionMode = Literal["e2e", "transport_only"]
VALID_ENCRYPTION_MODES = list(get_args(EncryptionMode))


# =============================================================================
# Worker Types
# =============================================================================

WORKER_TYPE_GPU = "gpu"
WORKER_TYPE_SERVERLESS = "serverless"
WORKER_TYPE_CLOUD_GPU = "cloud_gpu"
VALID_WORKER_TYPES = [WORKER_TYPE_GPU, WORKER_TYPE_SERVERLESS, WORKER_TYPE_CLOUD_GPU]


# =============================================================================
# Serverless Configuration
# =============================================================================

SERVERLESS_MODEL_MAP = {
    "flux-schnell": "fal-ai/flux/schnell",
}
SERVERLESS_SUPPORTED_MODELS = list(SERVERLESS_MODEL_MAP.keys())
SERVERLESS_COST_MARKUP_PERCENT = 20.0


# =============================================================================
# Auto-Scaling Defaults
# =============================================================================

AUTOSCALER_DEFAULT_POLL_INTERVAL = 30  # seconds
AUTOSCALER_DEFAULT_SCALE_UP_THRESHOLD = 5  # pending jobs per model
AUTOSCALER_DEFAULT_SCALE_DOWN_IDLE = 5  # minutes
AUTOSCALER_DEFAULT_COOLDOWN = 300  # seconds between scaling actions
AUTOSCALER_DEFAULT_MAX_WORKERS = 3
AUTOSCALER_DEFAULT_MIN_WORKERS = 0
AUTOSCALER_DEFAULT_MAX_HOURLY_SPEND = 10.0  # USD
AUTOSCALER_DEFAULT_MAX_DAILY_SPEND = 100.0  # USD
