"""Normalize developer emails to lowercase and add unique functional index

Revision ID: 009_developer_email_lowercase
Revises: 008_worker_draining
Create Date: 2026-05-19
"""
from alembic import op
import sqlalchemy as sa


revision = '009_developer_email_lowercase'
down_revision = '008_worker_draining'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Lowercase existing emails. If two rows already collide
    # (e.g. 'Alice@x' and 'alice@x'), the unique index creation below will fail
    # and an operator must reconcile the duplicate accounts manually.
    op.execute("UPDATE developers SET email = lower(email) WHERE email <> lower(email)")

    # Functional unique index so future inserts of 'Alice@x' collide with 'alice@x'
    # at the database layer even if the application forgets to normalize.
    op.create_index(
        'ix_developers_email_lower',
        'developers',
        [sa.text('lower(email)')],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index('ix_developers_email_lower', table_name='developers')
