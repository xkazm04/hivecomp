"""Add is_draining flag for graceful shutdown

Revision ID: 008_worker_draining
Revises: 007_cloud_workers
Create Date: 2026-05-19
"""
from alembic import op
import sqlalchemy as sa


revision = '008_worker_draining'
down_revision = '007_cloud_workers'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('workers', sa.Column(
        'is_draining', sa.Boolean(), nullable=False, server_default=sa.text('false')
    ))


def downgrade() -> None:
    op.drop_column('workers', 'is_draining')
