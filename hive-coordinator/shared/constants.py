"""
Application constants for GPU Hive Coordinator.

Centralized configuration values for easy maintenance.
"""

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
    "sd-1.5": 5,
    "sdxl-turbo": 8,
    "sdxl-base": 10,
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

SUPPORTED_MODELS = [
    "sd-1.5",
    "sdxl-turbo",
    "sdxl-base",
    "flux-schnell",
    "flux-dev",
]
