"""
Security utilities for API key and token management.

Uses SHA256 for API key/token hashing since these are already
high-entropy secrets (not user passwords that need bcrypt's
intentional slowness to resist brute-force attacks).
"""

import secrets
import base64
import hashlib
import hmac

from shared.constants import (
    API_KEY_PREFIX,
    WORKER_TOKEN_PREFIX,
    SIGNALING_TOKEN_PREFIX,
    TOKEN_BYTES,
    SIGNALING_TOKEN_BYTES,
)
from shared.config import get_settings


def _hash_with_sha256(value: str) -> str:
    """Hash a value with SHA256, returning hex digest."""
    return hashlib.sha256(value.encode()).hexdigest()


def generate_api_key() -> tuple[str, str]:
    """
    Generate a new API key for a developer.

    Returns:
        Tuple of (plain_key, hashed_key)
    """
    raw_bytes = secrets.token_bytes(TOKEN_BYTES)
    key = API_KEY_PREFIX + base64.urlsafe_b64encode(raw_bytes).decode().rstrip("=")
    hashed = _hash_with_sha256(key)
    return key, hashed


def generate_worker_token() -> tuple[str, str]:
    """
    Generate a new authentication token for a worker.

    Returns:
        Tuple of (plain_token, hashed_token)
    """
    raw_bytes = secrets.token_bytes(TOKEN_BYTES)
    token = WORKER_TOKEN_PREFIX + base64.urlsafe_b64encode(raw_bytes).decode().rstrip("=")
    hashed = _hash_with_sha256(token)
    return token, hashed


def verify_api_key(plain_key: str, hashed_key: str) -> bool:
    """Verify an API key against its hash."""
    try:
        return secrets.compare_digest(_hash_with_sha256(plain_key), hashed_key)
    except Exception:
        return False


def verify_worker_token(plain_token: str, hashed_token: str) -> bool:
    """Verify a worker token against its hash."""
    try:
        return secrets.compare_digest(_hash_with_sha256(plain_token), hashed_token)
    except Exception:
        return False


def hash_secret(secret: str) -> str:
    """Hash a secret string."""
    return _hash_with_sha256(secret)


def generate_signaling_token(job_id: str) -> str:
    """
    Generate a signaling token for WebRTC connection establishment.

    The token is tied to a specific job_id via HMAC, ensuring that
    only the developer who created the job can connect to the
    signaling WebSocket.

    Args:
        job_id: The job ID to generate a token for

    Returns:
        The signaling token (prefixed with 'sig_')
    """
    settings = get_settings()

    # Generate random bytes
    random_bytes = secrets.token_bytes(SIGNALING_TOKEN_BYTES)

    # Create HMAC signature tying token to job_id
    secret_key = (settings.api_key_salt or "default-salt").encode()
    message = f"{job_id}:{base64.urlsafe_b64encode(random_bytes).decode()}".encode()
    signature = hmac.new(secret_key, message, hashlib.sha256).digest()[:8]

    # Combine random bytes and signature
    combined = random_bytes + signature
    token = SIGNALING_TOKEN_PREFIX + base64.urlsafe_b64encode(combined).decode().rstrip("=")

    return token


def verify_signaling_token(token: str, job_id: str) -> bool:
    """
    Verify a signaling token for a specific job.

    Args:
        token: The signaling token to verify
        job_id: The job ID the token should be valid for

    Returns:
        True if the token is valid, False otherwise
    """
    try:
        if not token.startswith(SIGNALING_TOKEN_PREFIX):
            return False

        settings = get_settings()

        # Decode token
        encoded = token[len(SIGNALING_TOKEN_PREFIX):]
        # Add padding back
        padding = 4 - len(encoded) % 4
        if padding != 4:
            encoded += "=" * padding

        combined = base64.urlsafe_b64decode(encoded)

        # Split into random bytes and signature
        random_bytes = combined[:SIGNALING_TOKEN_BYTES]
        provided_signature = combined[SIGNALING_TOKEN_BYTES:]

        # Recompute expected signature
        secret_key = (settings.api_key_salt or "default-salt").encode()
        message = f"{job_id}:{base64.urlsafe_b64encode(random_bytes).decode()}".encode()
        expected_signature = hmac.new(secret_key, message, hashlib.sha256).digest()[:8]

        # Constant-time comparison
        return secrets.compare_digest(provided_signature, expected_signature)

    except Exception:
        return False
