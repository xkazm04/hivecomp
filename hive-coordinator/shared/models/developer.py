"""
Developer/API consumer model.
"""

import uuid

from sqlalchemy import Boolean, Integer, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from shared.models.base import Base, TimestampMixin


class Developer(Base, TimestampMixin):
    """Developer/API consumer model."""

    __tablename__ = "developers"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False,
        index=True,
    )
    api_key_hash: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(
        String(255),
        nullable=True,
    )

    # Billing
    credits_balance: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    credits_reserved: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )

    # Settings
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )
    rate_limit_override: Mapped[int] = mapped_column(
        Integer,
        nullable=True,
    )

    # Stats
    total_jobs: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )
    total_spent: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )

    def __repr__(self) -> str:
        return f"<Developer {self.email}>"
