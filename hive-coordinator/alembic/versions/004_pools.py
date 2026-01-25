"""Add pool tables

Revision ID: 004
Revises: 003
Create Date: 2024-12-13

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '004'
down_revision: Union[str, None] = '003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create enums
    poolstatus = postgresql.ENUM(
        'active', 'paused', 'closed', 'archived',
        name='poolstatus',
        create_type=False,
    )
    poolstatus.create(op.get_bind(), checkfirst=True)

    poolvisibility = postgresql.ENUM(
        'public', 'private', 'hidden',
        name='poolvisibility',
        create_type=False,
    )
    poolvisibility.create(op.get_bind(), checkfirst=True)

    poolrole = postgresql.ENUM(
        'owner', 'admin', 'member',
        name='poolrole',
        create_type=False,
    )
    poolrole.create(op.get_bind(), checkfirst=True)

    joinrequeststatus = postgresql.ENUM(
        'pending', 'approved', 'rejected', 'cancelled', 'expired',
        name='joinrequeststatus',
        create_type=False,
    )
    joinrequeststatus.create(op.get_bind(), checkfirst=True)

    # Create pools table
    op.create_table(
        'pools',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('name', sa.String(100), unique=True, nullable=False, index=True),
        sa.Column('description', sa.Text(), nullable=False, default=''),
        sa.Column('avatar_url', sa.String(500), nullable=True),
        sa.Column('status', postgresql.ENUM(
            'active', 'paused', 'closed', 'archived',
            name='poolstatus',
            create_type=False,
        ), nullable=False, default='active'),
        sa.Column('visibility', postgresql.ENUM(
            'public', 'private', 'hidden',
            name='poolvisibility',
            create_type=False,
        ), nullable=False, default='public'),
        sa.Column('owner_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('workers.id', ondelete='SET NULL'),
                  nullable=True, index=True),
        sa.Column('is_verified', sa.Boolean(), nullable=False, default=False),
        sa.Column('tags', postgresql.ARRAY(sa.String()), nullable=False, default=[]),
        sa.Column('config', postgresql.JSON(), nullable=False),
        sa.Column('total_jobs', sa.Integer(), nullable=False, default=0),
        sa.Column('total_credits', sa.Integer(), nullable=False, default=0),
        sa.Column('reputation_score', sa.Integer(), nullable=False, default=500),
        sa.Column('member_count', sa.Integer(), nullable=False, default=0),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )

    # Create pool_members table
    op.create_table(
        'pool_members',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('pool_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('pools.id', ondelete='CASCADE'),
                  nullable=False, index=True),
        sa.Column('worker_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('workers.id', ondelete='CASCADE'),
                  nullable=False, index=True),
        sa.Column('role', postgresql.ENUM(
            'owner', 'admin', 'member',
            name='poolrole',
            create_type=False,
        ), nullable=False, default='member'),
        sa.Column('display_name', sa.String(100), nullable=False, default=''),
        sa.Column('joined_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('last_active_at', sa.DateTime(), nullable=True),
        sa.Column('total_compute_seconds', sa.Integer(), nullable=False, default=0),
        sa.Column('total_jobs', sa.Integer(), nullable=False, default=0),
        sa.Column('successful_jobs', sa.Integer(), nullable=False, default=0),
        sa.Column('failed_jobs', sa.Integer(), nullable=False, default=0),
        sa.Column('total_credits_earned', sa.Integer(), nullable=False, default=0),
        sa.Column('pending_credits', sa.Integer(), nullable=False, default=0),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )

    # Add unique constraint on worker_id + pool_id
    op.create_unique_constraint(
        'uq_pool_member',
        'pool_members',
        ['pool_id', 'worker_id']
    )

    # Create pool_join_requests table
    op.create_table(
        'pool_join_requests',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('pool_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('pools.id', ondelete='CASCADE'),
                  nullable=False, index=True),
        sa.Column('worker_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('workers.id', ondelete='CASCADE'),
                  nullable=False, index=True),
        sa.Column('message', sa.Text(), nullable=True),
        sa.Column('status', postgresql.ENUM(
            'pending', 'approved', 'rejected', 'cancelled', 'expired',
            name='joinrequeststatus',
            create_type=False,
        ), nullable=False, default='pending'),
        sa.Column('response_message', sa.Text(), nullable=True),
        sa.Column('responded_at', sa.DateTime(), nullable=True),
        sa.Column('responded_by', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )

    # Create pool_invitations table
    op.create_table(
        'pool_invitations',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('pool_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('pools.id', ondelete='CASCADE'),
                  nullable=False, index=True),
        sa.Column('invitee_worker_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('workers.id', ondelete='CASCADE'),
                  nullable=True),
        sa.Column('invitee_email', sa.String(255), nullable=True),
        sa.Column('inviter_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('workers.id', ondelete='SET NULL'),
                  nullable=True),
        sa.Column('role', postgresql.ENUM(
            'owner', 'admin', 'member',
            name='poolrole',
            create_type=False,
        ), nullable=False, default='member'),
        sa.Column('message', sa.Text(), nullable=True),
        sa.Column('expires_at', sa.DateTime(), nullable=False),
        sa.Column('is_used', sa.Boolean(), nullable=False, default=False),
        sa.Column('used_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )

    # Add indexes for common queries
    op.create_index('ix_pools_status_visibility', 'pools', ['status', 'visibility'])
    op.create_index('ix_pool_members_role', 'pool_members', ['role'])
    op.create_index('ix_pool_join_requests_status', 'pool_join_requests', ['status'])


def downgrade() -> None:
    op.drop_index('ix_pool_join_requests_status')
    op.drop_index('ix_pool_members_role')
    op.drop_index('ix_pools_status_visibility')

    op.drop_table('pool_invitations')
    op.drop_table('pool_join_requests')
    op.drop_table('pool_members')
    op.drop_table('pools')

    op.execute('DROP TYPE IF EXISTS joinrequeststatus')
    op.execute('DROP TYPE IF EXISTS poolrole')
    op.execute('DROP TYPE IF EXISTS poolvisibility')
    op.execute('DROP TYPE IF EXISTS poolstatus')
