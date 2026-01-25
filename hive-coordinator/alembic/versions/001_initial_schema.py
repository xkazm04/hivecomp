"""Initial schema

Revision ID: 001
Revises:
Create Date: 2024-01-15

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '001'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create developers table
    op.create_table(
        'developers',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('email', sa.String(255), unique=True, nullable=False, index=True),
        sa.Column('name', sa.String(255), nullable=False),
        sa.Column('api_key_hash', sa.String(255), nullable=False),
        sa.Column('is_active', sa.Boolean(), default=True),
        sa.Column('credits_balance', sa.Integer(), default=0),
        sa.Column('credits_reserved', sa.Integer(), default=0),
        sa.Column('total_spent', sa.Integer(), default=0),
        sa.Column('total_jobs', sa.Integer(), default=0),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), onupdate=sa.func.now()),
    )

    # Create workers table
    op.create_table(
        'workers',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('name', sa.String(255), nullable=False),
        sa.Column('email', sa.String(255), unique=True, nullable=False, index=True),
        sa.Column('token_hash', sa.String(255), nullable=False),
        sa.Column('gpu_model', sa.String(255)),
        sa.Column('vram_mb', sa.Integer()),
        sa.Column('supported_models', postgresql.ARRAY(sa.String()), default=[]),
        sa.Column('is_active', sa.Boolean(), default=True),
        sa.Column('is_online', sa.Boolean(), default=False),
        sa.Column('is_available', sa.Boolean(), default=True),
        sa.Column('total_jobs', sa.Integer(), default=0),
        sa.Column('successful_jobs', sa.Integer(), default=0),
        sa.Column('failed_jobs', sa.Integer(), default=0),
        sa.Column('total_earned', sa.Integer(), default=0),
        sa.Column('pending_payout', sa.Integer(), default=0),
        sa.Column('reputation_score', sa.Float(), default=1.0),
        sa.Column('avg_generation_time', sa.Float()),
        sa.Column('last_seen', sa.DateTime(timezone=True)),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), onupdate=sa.func.now()),
    )

    # Create jobs table
    op.create_table(
        'jobs',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('developer_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('developers.id'), nullable=False, index=True),
        sa.Column('worker_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('workers.id'), index=True),
        sa.Column('model', sa.String(50), nullable=False),
        sa.Column('width', sa.Integer(), nullable=False),
        sa.Column('height', sa.Integer(), nullable=False),
        sa.Column('steps', sa.Integer(), nullable=False),
        sa.Column('developer_pubkey', sa.Text()),
        sa.Column('status', sa.Enum('PENDING', 'ASSIGNED', 'ACCEPTED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED', name='jobstatus'), default='PENDING', index=True),
        sa.Column('credits_charged', sa.Integer(), nullable=False),
        sa.Column('credits_to_worker', sa.Integer()),
        sa.Column('platform_fee', sa.Integer()),
        sa.Column('priority', sa.Integer(), default=0),
        sa.Column('error_message', sa.Text()),
        sa.Column('result_url', sa.Text()),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column('assigned_at', sa.DateTime(timezone=True)),
        sa.Column('started_at', sa.DateTime(timezone=True)),
        sa.Column('completed_at', sa.DateTime(timezone=True)),
        sa.Column('expires_at', sa.DateTime(timezone=True)),
    )

    # Create transactions table
    op.create_table(
        'transactions',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('developer_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('developers.id'), index=True),
        sa.Column('worker_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('workers.id'), index=True),
        sa.Column('job_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('jobs.id'), index=True),
        sa.Column('type', sa.Enum('CREDIT_ADD', 'CREDIT_SPEND', 'CREDIT_REFUND', 'WORKER_EARNING', 'WORKER_PAYOUT', name='transactiontype'), nullable=False),
        sa.Column('amount', sa.Integer(), nullable=False),
        sa.Column('balance_after', sa.Integer()),
        sa.Column('description', sa.Text()),
        sa.Column('external_ref', sa.String(255)),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    # Create indexes for common queries
    op.create_index('ix_jobs_status_created', 'jobs', ['status', 'created_at'])
    op.create_index('ix_workers_online_available', 'workers', ['is_online', 'is_available'])


def downgrade() -> None:
    op.drop_index('ix_workers_online_available')
    op.drop_index('ix_jobs_status_created')
    op.drop_table('transactions')
    op.drop_table('jobs')
    op.drop_table('workers')
    op.drop_table('developers')
    op.execute('DROP TYPE IF EXISTS jobstatus')
    op.execute('DROP TYPE IF EXISTS transactiontype')
