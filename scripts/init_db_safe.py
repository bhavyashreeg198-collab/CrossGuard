"""
CrossGuard — Safe Database Initialization & Schema Validation Script
Safely creates missing tables without dropping or altering existing records.
Performs an automatic backup prior to schema operations.
"""

import os
import sys

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from scripts.backup_db import create_database_backup, compute_sha256, DB_PATH
from backend.core.database import init_db, SessionLocal, UserModel, EventModel, StoryModel


def safe_initialize_database():
    print("=" * 65)
    print("  CROSSGUARD SAFE DATABASE INITIALIZATION")
    print("=" * 65)

    if os.path.exists(DB_PATH):
        print(f"[*] Existing database detected at: {DB_PATH}")
        print("[*] Creating pre-initialization safety backup...")
        create_database_backup(DB_PATH)

    print("[*] Applying database schema migrations...")
    init_db()

    # Validate schema
    session = SessionLocal()
    try:
        users = session.query(UserModel).count()
        events = session.query(EventModel).count()
        stories = session.query(StoryModel).count()
        print(f"[+] Schema validation successful!")
        print(f"[*] Verified Database State: users={users}, events={events}, stories={stories}")
        print("=" * 65)
    finally:
        session.close()


if __name__ == "__main__":
    safe_initialize_database()

