"""
Shared library for Hive Coordinator services.

This module contains common code shared across all microservices:
- Database models (SQLAlchemy)
- Pydantic schemas
- Client wrappers (NATS, Redis)
- Configuration
- Constants
"""

from shared.config import Settings, get_settings
from shared.database import get_db, init_db, close_db

__all__ = [
    "Settings",
    "get_settings",
    "get_db",
    "init_db",
    "close_db",
]
