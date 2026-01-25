"""Add achievements tables

Revision ID: 003
Revises: 002
Create Date: 2024-12-13

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '003'
down_revision: Union[str, None] = '002'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create achievement category enum
    achievement_category = postgresql.ENUM(
        'jobs', 'uptime', 'speed', 'quality', 'special',
        name='achievementcategory',
        create_type=False,
    )
    achievement_category.create(op.get_bind(), checkfirst=True)

    # Create achievement tier enum
    achievement_tier = postgresql.ENUM(
        'bronze', 'silver', 'gold', 'platinum', 'diamond',
        name='achievementtier',
        create_type=False,
    )
    achievement_tier.create(op.get_bind(), checkfirst=True)

    # Create achievement_definitions table
    op.create_table(
        'achievement_definitions',
        sa.Column('id', sa.String(64), primary_key=True),
        sa.Column('name', sa.String(100), nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('category', postgresql.ENUM(
            'jobs', 'uptime', 'speed', 'quality', 'special',
            name='achievementcategory',
            create_type=False,
        ), nullable=False),
        sa.Column('tier', postgresql.ENUM(
            'bronze', 'silver', 'gold', 'platinum', 'diamond',
            name='achievementtier',
            create_type=False,
        ), nullable=False),
        sa.Column('icon', sa.String(50), nullable=False, default='trophy'),
        sa.Column('stat_field', sa.String(100), nullable=False),
        sa.Column('requirement', sa.Float(), nullable=False),
        sa.Column('points', sa.Integer(), nullable=False, default=50),
        sa.Column('is_active', sa.Boolean(), nullable=False, default=True),
        sa.Column('display_order', sa.Integer(), nullable=False, default=0),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )

    # Create worker_achievements table
    op.create_table(
        'worker_achievements',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('worker_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('workers.id', ondelete='CASCADE'),
                  nullable=False, index=True),
        sa.Column('achievement_id', sa.String(64),
                  sa.ForeignKey('achievement_definitions.id', ondelete='CASCADE'),
                  nullable=False, index=True),
        sa.Column('current_value', sa.Float(), nullable=False, default=0.0),
        sa.Column('unlocked', sa.Boolean(), nullable=False, default=False),
        sa.Column('unlocked_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )

    # Add unique constraint on worker_id + achievement_id
    op.create_unique_constraint(
        'uq_worker_achievement',
        'worker_achievements',
        ['worker_id', 'achievement_id']
    )

    # Seed default achievement definitions
    op.execute("""
        INSERT INTO achievement_definitions (id, name, description, category, tier, icon, stat_field, requirement, points, is_active, display_order, created_at, updated_at)
        VALUES
        -- Job milestones
        ('jobs_100', 'First Century', 'Complete 100 jobs', 'jobs', 'bronze', 'trophy', 'total_jobs_completed', 100, 50, true, 1, NOW(), NOW()),
        ('jobs_500', 'Half Thousand', 'Complete 500 jobs', 'jobs', 'silver', 'trophy', 'total_jobs_completed', 500, 100, true, 2, NOW(), NOW()),
        ('jobs_1000', 'Thousand Strong', 'Complete 1,000 jobs', 'jobs', 'gold', 'trophy', 'total_jobs_completed', 1000, 200, true, 3, NOW(), NOW()),
        ('jobs_5000', 'Powerhouse', 'Complete 5,000 jobs', 'jobs', 'platinum', 'trophy', 'total_jobs_completed', 5000, 500, true, 4, NOW(), NOW()),
        ('jobs_10000', 'Legend', 'Complete 10,000 jobs', 'jobs', 'diamond', 'star', 'total_jobs_completed', 10000, 1000, true, 5, NOW(), NOW()),

        -- Uptime achievements
        ('uptime_90', 'Reliable', 'Maintain 90%% uptime', 'uptime', 'bronze', 'clock', 'uptime_percent', 90, 50, true, 10, NOW(), NOW()),
        ('uptime_95', 'Dependable', 'Maintain 95%% uptime', 'uptime', 'silver', 'clock', 'uptime_percent', 95, 100, true, 11, NOW(), NOW()),
        ('uptime_99', 'Always On', 'Maintain 99%% uptime', 'uptime', 'gold', 'clock', 'uptime_percent', 99, 200, true, 12, NOW(), NOW()),
        ('uptime_999', 'Iron Clad', 'Maintain 99.9%% uptime', 'uptime', 'platinum', 'shield', 'uptime_percent', 99.9, 500, true, 13, NOW(), NOW()),

        -- Quality achievements
        ('quality_95', 'Quality First', 'Maintain 95%% success rate', 'quality', 'bronze', 'check-circle', 'success_rate', 95, 50, true, 20, NOW(), NOW()),
        ('quality_99', 'Near Perfect', 'Maintain 99%% success rate', 'quality', 'silver', 'check-circle', 'success_rate', 99, 100, true, 21, NOW(), NOW()),
        ('quality_999', 'Flawless', 'Maintain 99.9%% success rate', 'quality', 'gold', 'award', 'success_rate', 99.9, 300, true, 22, NOW(), NOW()),

        -- Rating achievements
        ('rating_45', 'Well Rated', 'Maintain 4.5+ average rating', 'quality', 'silver', 'star', 'average_rating', 4.5, 100, true, 25, NOW(), NOW()),
        ('rating_49', 'Top Performer', 'Maintain 4.9+ average rating', 'quality', 'platinum', 'star', 'average_rating', 4.9, 300, true, 26, NOW(), NOW()),

        -- Special achievements
        ('early_adopter', 'Early Adopter', 'Joined during beta period', 'special', 'gold', 'rocket', 'member_since', 1, 200, true, 30, NOW(), NOW()),
        ('streak_7', 'Week Warrior', 'Complete jobs 7 days in a row', 'special', 'bronze', 'flame', 'current_streak', 7, 50, true, 31, NOW(), NOW()),
        ('streak_30', 'Month Master', 'Complete jobs 30 days in a row', 'special', 'silver', 'flame', 'current_streak', 30, 150, true, 32, NOW(), NOW()),
        ('streak_100', 'Centurion', 'Complete jobs 100 days in a row', 'special', 'platinum', 'flame', 'current_streak', 100, 500, true, 33, NOW(), NOW());
    """)


def downgrade() -> None:
    op.drop_table('worker_achievements')
    op.drop_table('achievement_definitions')
    op.execute('DROP TYPE IF EXISTS achievementtier')
    op.execute('DROP TYPE IF EXISTS achievementcategory')
