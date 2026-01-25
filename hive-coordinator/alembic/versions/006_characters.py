"""Add characters and character_references tables for consistent identity generation

Revision ID: 006_characters
Revises: 005_webrtc_fields
Create Date: 2026-01-09
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision = '006_characters'
down_revision = '005_webrtc_fields'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Create characters table
    op.create_table(
        'characters',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text('gen_random_uuid()')),
        sa.Column('developer_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('developers.id', ondelete='CASCADE'), nullable=False),
        sa.Column('name', sa.String(100), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),

        # Character DNA embeddings (stored as binary)
        sa.Column('face_embedding', sa.LargeBinary(), nullable=True),  # 512 floats = 2048 bytes
        sa.Column('style_embedding', sa.LargeBinary(), nullable=True),  # 768 floats = 3072 bytes
        sa.Column('pose_data', postgresql.JSONB(), nullable=True),

        # Metadata
        sa.Column('extra_data', postgresql.JSONB(), server_default='{}', nullable=False),
        sa.Column('quality_score', sa.Float(), nullable=True),
        sa.Column('reference_count', sa.Integer(), server_default='0', nullable=False),

        # Status
        sa.Column('status', sa.String(20), server_default='pending', nullable=False),
        sa.Column('error_message', sa.Text(), nullable=True),

        # Timestamps
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),

        # Unique constraint on developer_id + name
        sa.UniqueConstraint('developer_id', 'name', name='uq_character_developer_name'),
    )

    # Create indexes for characters table
    op.create_index('idx_characters_developer', 'characters', ['developer_id'])
    op.create_index('idx_characters_status', 'characters', ['status'])

    # Create character_references table
    op.create_table(
        'character_references',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text('gen_random_uuid()')),
        sa.Column('character_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('characters.id', ondelete='CASCADE'), nullable=False),

        # Image data
        sa.Column('image_hash', sa.String(64), nullable=False),
        sa.Column('thumbnail_url', sa.String(500), nullable=True),

        # Per-image features
        sa.Column('face_embedding', sa.LargeBinary(), nullable=True),
        sa.Column('face_bbox', postgresql.JSONB(), nullable=True),
        sa.Column('face_quality', sa.Float(), nullable=True),

        # Image metadata
        sa.Column('width', sa.Integer(), nullable=True),
        sa.Column('height', sa.Integer(), nullable=True),
        sa.Column('is_primary', sa.Boolean(), server_default='false', nullable=False),

        # Timestamps
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
    )

    # Create index for character_references table
    op.create_index('idx_character_refs_character', 'character_references', ['character_id'])

    # Add character_id column to jobs table for character-consistent generation
    op.add_column('jobs', sa.Column('character_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('characters.id', ondelete='SET NULL'), nullable=True))
    op.add_column('jobs', sa.Column('character_weight', sa.Float(), server_default='0.8', nullable=True))


def downgrade() -> None:
    # Remove character columns from jobs table
    op.drop_column('jobs', 'character_weight')
    op.drop_column('jobs', 'character_id')

    # Drop indexes
    op.drop_index('idx_character_refs_character', table_name='character_references')
    op.drop_index('idx_characters_status', table_name='characters')
    op.drop_index('idx_characters_developer', table_name='characters')

    # Drop tables
    op.drop_table('character_references')
    op.drop_table('characters')
