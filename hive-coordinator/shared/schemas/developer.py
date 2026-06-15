"""
Developer-related Pydantic schemas.
"""

from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, EmailStr, field_validator


class DeveloperCreate(BaseModel):
    """Schema for developer registration."""

    email: EmailStr
    name: Optional[str] = None

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        # Emails are case-insensitive in practice; normalize so 'Alice@x' and
        # 'alice@x' resolve to the same developer row.
        return v.lower()


class DeveloperResponse(BaseModel):
    """Schema for developer profile response."""

    id: UUID
    email: str
    name: Optional[str]
    credits_balance: int
    credits_reserved: int
    is_active: bool
    total_jobs: int
    total_spent: int
    created_at: datetime

    class Config:
        from_attributes = True


class DeveloperBalance(BaseModel):
    """Schema for developer balance response."""

    credits_balance: int
    credits_reserved: int
    credits_available: int
    total_spent: int
    total_jobs: int
