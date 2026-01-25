"""Add WebRTC delivery tracking fields to jobs table

Revision ID: 005_webrtc_fields
Revises: 004_pools
Create Date: 2026-01-08
"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '005_webrtc_fields'
down_revision = '004_pools'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add WebRTC delivery tracking columns to jobs table
    op.add_column('jobs', sa.Column('delivery_method', sa.String(20), server_default='coordinator', nullable=True))
    op.add_column('jobs', sa.Column('worker_confirmed', sa.Boolean(), server_default='false', nullable=True))
    op.add_column('jobs', sa.Column('worker_result_hash', sa.String(80), nullable=True))
    op.add_column('jobs', sa.Column('developer_confirmed', sa.Boolean(), server_default='false', nullable=True))
    op.add_column('jobs', sa.Column('developer_result_hash', sa.String(80), nullable=True))


def downgrade() -> None:
    op.drop_column('jobs', 'developer_result_hash')
    op.drop_column('jobs', 'developer_confirmed')
    op.drop_column('jobs', 'worker_result_hash')
    op.drop_column('jobs', 'worker_confirmed')
    op.drop_column('jobs', 'delivery_method')
