"""Add cloud worker support: worker_type, supports_encryption, encryption_mode

Revision ID: 007_cloud_workers
Revises: 006_characters
Create Date: 2026-02-09
"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '007_cloud_workers'
down_revision = '006_characters'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Workers table: add worker_type and supports_encryption
    op.add_column('workers', sa.Column(
        'worker_type', sa.String(20), nullable=False, server_default='gpu'
    ))
    op.add_column('workers', sa.Column(
        'supports_encryption', sa.Boolean(), nullable=False, server_default=sa.text('true')
    ))

    # Jobs table: add encryption_mode
    op.add_column('jobs', sa.Column(
        'encryption_mode', sa.String(20), nullable=False, server_default='e2e'
    ))

    # Jobs table: make developer_pubkey nullable
    op.alter_column('jobs', 'developer_pubkey', nullable=True)


def downgrade() -> None:
    # Revert developer_pubkey to non-nullable (set empty values first)
    op.execute("UPDATE jobs SET developer_pubkey = '' WHERE developer_pubkey IS NULL")
    op.alter_column('jobs', 'developer_pubkey', nullable=False)

    op.drop_column('jobs', 'encryption_mode')
    op.drop_column('workers', 'supports_encryption')
    op.drop_column('workers', 'worker_type')
