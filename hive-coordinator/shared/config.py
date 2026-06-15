"""
Application configuration loaded from environment variables.
"""

from functools import lru_cache
from typing import List

from pydantic import model_validator, ConfigDict
from pydantic_settings import BaseSettings


# Default placeholder for unset secrets. Any field still equal to this in
# production environments is rejected by validate_production_secrets.
DEFAULT_SECRET_PLACEHOLDER = "change-me-in-production"


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    # Service identity
    service_name: str = "api"
    instance_id: str = ""
    environment: str = "development"  # development, staging, production
    debug: bool = False

    # Database
    database_url: str = "postgresql+asyncpg://gpuhive:gpuhive@localhost/gpuhive"

    # Redis
    redis_url: str = "redis://localhost:6379/0"

    # NATS
    nats_url: str = "nats://localhost:4222"
    nats_user: str = ""
    nats_password: str = ""

    # Security
    api_key_salt: str = DEFAULT_SECRET_PLACEHOLDER
    jwt_secret: str = DEFAULT_SECRET_PLACEHOLDER
    jwt_algorithm: str = "HS256"

    # CORS
    cors_origins: str = "*"

    # Billing
    platform_fee_percent: float = 12.5
    min_withdrawal_credits: int = 1000

    # Rate Limiting
    rate_limit_requests: int = 100
    rate_limit_window: int = 60

    # Job Settings
    job_timeout_seconds: int = 300
    max_job_retries: int = 2

    # Dispatcher Settings
    dispatcher_id: str = "dispatcher-1"
    dispatcher_ws_port: int = 8001
    dispatcher_url: str = "ws://localhost:8001"  # WebSocket URL for signaling

    # Session Settings
    session_ttl_seconds: int = 60
    heartbeat_interval_seconds: int = 30

    # Extraction Settings
    gpu_enabled: bool = True  # Use GPU for extraction if available

    @model_validator(mode="after")
    def validate_production_secrets(self) -> "Settings":
        """
        Reject default placeholder secrets when running in production.

        Compares against the resolved ``self.environment`` rather than
        ``os.getenv("ENVIRONMENT")`` — a field validator reading the OS env
        directly can disagree with the field whenever Settings is built from
        constructor args or from a .env file that diverges from the process
        environment, silently shipping default secrets to production.
        """
        if self.environment != "production":
            return self

        offending = [
            name
            for name in ("api_key_salt", "jwt_secret")
            if getattr(self, name) == DEFAULT_SECRET_PLACEHOLDER
        ]
        if offending:
            joined = ", ".join(offending)
            env_vars = ", ".join(name.upper() for name in offending)
            raise ValueError(
                f"{joined} must be set to a secure value in production. "
                f"Set the {env_vars} environment variable(s)."
            )
        return self

    @property
    def cors_origins_list(self) -> List[str]:
        """Parse CORS origins into a list."""
        if self.cors_origins == "*":
            return ["*"]
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    model_config = ConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )


@lru_cache()
def get_settings() -> Settings:
    """Get cached settings instance."""
    return Settings()
