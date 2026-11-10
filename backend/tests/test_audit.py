"""
Unit and Integration Tests for Structured Logging and Audit Trail
Verifies audit event creation, database persistence, and credential sanitization.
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
import json
from backend.core.database import SessionLocal, AuditLogModel
from backend.core.logging import log_audit_event, sanitize_payload


class TestAuditLogging(unittest.TestCase):

    def setUp(self):
        self.db = SessionLocal()

    def tearDown(self):
        self.db.close()

    def test_sanitize_payload_removes_secrets(self):
        """Verifies passwords, pins, tokens, and secrets are redacted."""
        payload = {
            "username": "soc_lead",
            "password": "SuperSecretPassword123!",
            "pin": "894102",
            "api_token": "eyJhbGciOi...",
            "target_ip": "10.0.1.5",
            "security_answer": "eBPF",
            "nested": {
                "user_secret": "raw_secret_value",
                "normal_field": "visible_data",
            },
        }
        sanitized = sanitize_payload(payload)

        self.assertEqual(sanitized["username"], "soc_lead")
        self.assertEqual(sanitized["target_ip"], "10.0.1.5")
        self.assertEqual(sanitized["password"], "[REDACTED]")
        self.assertEqual(sanitized["pin"], "[REDACTED]")
        self.assertEqual(sanitized["api_token"], "[REDACTED]")
        self.assertEqual(sanitized["security_answer"], "[REDACTED]")
        self.assertEqual(sanitized["nested"]["user_secret"], "[REDACTED]")
        self.assertEqual(sanitized["nested"]["normal_field"], "visible_data")

    def test_log_audit_event_persists_to_database(self):
        """Verifies log_audit_event creates a searchable audit_logs row."""
        action_name = "TEST_FIREWALL_BLOCK"
        user_name = "analyst_tester"
        target_res = "194.26.29.112"

        log_audit_event(
            action=action_name,
            username=user_name,
            resource_type="FIREWALL",
            resource_id=target_res,
            status="SUCCESS",
            ip_address="192.168.1.100",
            details={"duration_minutes": 60, "password_should_be_redacted": "secret"},
            db_session=self.db,
        )

        # Query the newly written audit log
        entry = (
            self.db.query(AuditLogModel)
            .filter(AuditLogModel.action == action_name, AuditLogModel.username == user_name)
            .order_by(AuditLogModel.timestamp.desc())
            .first()
        )

        self.assertIsNotNone(entry)
        self.assertEqual(entry.action, action_name)
        self.assertEqual(entry.resource_type, "FIREWALL")
        self.assertEqual(entry.resource_id, target_res)
        self.assertEqual(entry.status, "SUCCESS")

        # Verify details were sanitized in the database
        details_obj = json.loads(entry.details)
        self.assertEqual(details_obj["password_should_be_redacted"], "[REDACTED]")

        # Clean up test audit entry
        self.db.delete(entry)
        self.db.commit()


if __name__ == "__main__":
    unittest.main()
