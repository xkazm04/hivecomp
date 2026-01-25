#!/usr/bin/env python3
"""
Database initialization script.

Creates database tables and runs migrations.

Usage:
    python scripts/init_db.py
    python scripts/init_db.py --drop  # Drop all tables first
"""

import argparse
import asyncio
import sys
from pathlib import Path

# Add project root to path
PROJECT_ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(PROJECT_ROOT))


async def init_database(drop_first: bool = False):
    """Initialize the database."""
    from shared.config import get_settings
    from shared.database import engine
    from shared.models import Base

    settings = get_settings()
    print(f"Database URL: {settings.database_url[:50]}...")

    async with engine.begin() as conn:
        if drop_first:
            print("Dropping all tables...")
            await conn.run_sync(Base.metadata.drop_all)
            print("Tables dropped.")

        print("Creating tables...")
        await conn.run_sync(Base.metadata.create_all)
        print("Tables created.")

    await engine.dispose()
    print("Database initialized successfully!")


def main():
    parser = argparse.ArgumentParser(description="Initialize the database")
    parser.add_argument(
        "--drop",
        action="store_true",
        help="Drop all tables before creating",
    )
    args = parser.parse_args()

    if args.drop:
        confirm = input("This will DROP ALL TABLES. Are you sure? (yes/no): ")
        if confirm.lower() != "yes":
            print("Aborted.")
            sys.exit(1)

    asyncio.run(init_database(args.drop))


if __name__ == "__main__":
    main()
