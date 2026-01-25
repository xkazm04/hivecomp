"""Add reputation tiers support

Revision ID: 002
Revises: 001
Create Date: 2024-12-13

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '002'
down_revision: Union[str, None] = '001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Convert reputation_score from Float (0.0-1.0) to Integer (0-1000)
    # First, create a temporary column
    op.add_column('workers', sa.Column('reputation_score_new', sa.Integer(), nullable=True))

    # Migrate data: convert 0.0-1.0 to 0-1000 scale
    # Old 1.0 (default) maps to 500 (trusted tier)
    op.execute("""
        UPDATE workers
        SET reputation_score_new = CASE
            WHEN reputation_score IS NULL THEN 500
            WHEN reputation_score >= 1.0 THEN 500
            ELSE LEAST(1000, GREATEST(0, CAST(reputation_score * 1000 AS INTEGER)))
        END
    """)

    # Drop old column and rename new one
    op.drop_column('workers', 'reputation_score')
    op.alter_column('workers', 'reputation_score_new',
                    new_column_name='reputation_score',
                    nullable=False,
                    server_default='500')


def downgrade() -> None:
    # Convert back to Float (0.0-1.0)
    op.add_column('workers', sa.Column('reputation_score_old', sa.Float(), nullable=True))

    # Migrate data back: convert 0-1000 to 0.0-1.0 scale
    op.execute("""
        UPDATE workers
        SET reputation_score_old = CAST(reputation_score AS FLOAT) / 1000.0
    """)

    op.drop_column('workers', 'reputation_score')
    op.alter_column('workers', 'reputation_score_old',
                    new_column_name='reputation_score',
                    nullable=False,
                    server_default='1.0')
