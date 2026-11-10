"""
Unit and Integration Tests for CrossGuard Database Foundation
Verifies connection management, transaction rollback, data preservation, and constraints.
"""

import os
import sys

# Ensure test isolation environment is active
os.environ["CROSSGUARD_TESTING"] = "1"

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from backend.tests.test_db_isolation import init_isolated_test_db
init_isolated_test_db()

import unittest
import uuid
from datetime import datetime, timezone
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError

from backend.core.database import (
    SessionLocal,
    init_db,
    UserModel,
    EventModel,
    StoryModel,
    AuditLogModel,
    PROD_DB_PATH,
)


class TestDatabaseFoundation(unittest.TestCase):

    def setUp(self):
        init_db()
        self.db = SessionLocal()

    def tearDown(self):
        self.db.close()

    def test_database_initialization(self):
        """Verifies tables are created and readable."""
        self.assertIsNotNone(self.db)
        # Should be able to query users and audit logs
        user_count = self.db.query(UserModel).count()
        self.assertGreaterEqual(user_count, 1)

    def test_existing_data_preservation(self):
        """Verifies that existing SQLite records (5 events, 1 story) are preserved."""
        event_count = self.db.query(EventModel).count()
        story_count = self.db.query(StoryModel).count()
        self.assertGreaterEqual(event_count, 5, "Existing events table must retain at least 5 records.")
        self.assertGreaterEqual(story_count, 1, "Existing stories table must retain at least 1 record.")

    def test_transaction_rollback(self):
        """Verifies that an error triggers rollback without dirtying the session."""
        test_uid = f"TEST-{uuid.uuid4().hex[:8]}"
        u = UserModel(
            id=test_uid,
            username="rollback_test_user",
            email="rollback@test.corp",
            password_hash="dummy_hash",
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        self.db.add(u)
        self.db.commit()

        # Attempt to insert duplicate username to force IntegrityError
        dup = UserModel(
            id=f"TEST-DUP-{uuid.uuid4().hex[:8]}",
            username="rollback_test_user",
            email="another@test.corp",
            password_hash="dummy_hash",
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        self.db.add(dup)
        with self.assertRaises(IntegrityError):
            self.db.commit()

        self.db.rollback()

        # Clean up test user
        self.db.query(UserModel).filter(UserModel.id == test_uid).delete()
        self.db.commit()

    def test_model_constraints_unique_email(self):
        """Verifies unique email constraint on UserModel."""
        uid1 = f"TEST-U1-{uuid.uuid4().hex[:6]}"
        uid2 = f"TEST-U2-{uuid.uuid4().hex[:6]}"
        email = f"unique_{uuid.uuid4().hex[:6]}@crossguard.corp"

        u1 = UserModel(
            id=uid1,
            username=f"user_{uuid.uuid4().hex[:6]}",
            email=email,
            password_hash="hash1",
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        self.db.add(u1)
        self.db.commit()

        u2 = UserModel(
            id=uid2,
            username=f"user_{uuid.uuid4().hex[:6]}",
            email=email,
            password_hash="hash2",
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        self.db.add(u2)
        with self.assertRaises(IntegrityError):
            self.db.commit()
        self.db.rollback()

        # Clean up
        self.db.query(UserModel).filter(UserModel.id == uid1).delete()
        self.db.commit()

    def test_database_safety_guard_rejects_production_db(self):
        """Task Requirement 5: Verifies that connecting to crossguard.db during testing is rejected."""
        prod_engine = create_engine(f"sqlite:///{PROD_DB_PATH}")
        with self.assertRaises(RuntimeError) as ctx:
            with prod_engine.connect() as conn:
                pass
        self.assertIn("DATABASE SAFETY GUARD VIOLATION", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
