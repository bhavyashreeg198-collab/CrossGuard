"""
Unit and Integration Tests for Role-Based Access Control (RBAC)
Verifies permissions for ADMIN, SOC_ANALYST, and VIEWER roles.
"""

import os
import sys

# Ensure test isolation environment is active
os.environ["CROSSGUARD_TESTING"] = "1"

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

import unittest
from fastapi import HTTPException

from backend.core.database import UserModel
from backend.core.security import require_role, require_permission, ROLE_PERMISSIONS


class TestRBAC(unittest.TestCase):

    def setUp(self):
        self.admin = UserModel(id="U-ADMIN", username="admin_user", role="ADMIN", is_active=True)
        self.analyst = UserModel(id="U-ANALYST", username="analyst_user", role="SOC_ANALYST", is_active=True)
        self.viewer = UserModel(id="U-VIEWER", username="viewer_user", role="VIEWER", is_active=True)

    def test_admin_permissions(self):
        """Admin must have full permissions across all operations."""
        admin_perms = ROLE_PERMISSIONS["ADMIN"]
        self.assertIn("EVENTS_DELETE", admin_perms)
        self.assertIn("RULES_MANAGE", admin_perms)
        self.assertIn("SETTINGS_MANAGE", admin_perms)
        self.assertIn("USERS_MANAGE", admin_perms)
        self.assertIn("RESPONSE_EXECUTE", admin_perms)

        # Testing dependency check
        checker = require_permission("EVENTS_DELETE")
        result = checker(user=self.admin)
        self.assertEqual(result.id, "U-ADMIN")

    def test_analyst_permissions_and_restrictions(self):
        """Analyst can manage rules and investigations, but CANNOT delete events or manage users."""
        analyst_perms = ROLE_PERMISSIONS["SOC_ANALYST"]
        self.assertIn("EVENTS_VIEW", analyst_perms)
        self.assertIn("RULES_MANAGE", analyst_perms)
        self.assertIn("INVESTIGATIONS_MANAGE", analyst_perms)
        self.assertNotIn("EVENTS_DELETE", analyst_perms)
        self.assertNotIn("USERS_MANAGE", analyst_perms)

        # Allowed action
        checker_rules = require_permission("RULES_MANAGE")
        self.assertEqual(checker_rules(user=self.analyst).id, "U-ANALYST")

        # Forbidden action raises HTTP 403
        checker_delete = require_permission("EVENTS_DELETE")
        with self.assertRaises(HTTPException) as ctx:
            checker_delete(user=self.analyst)
        self.assertEqual(ctx.exception.status_code, 403)

    def test_viewer_restrictions(self):
        """Viewer can only view dashboard, events, and reports."""
        viewer_perms = ROLE_PERMISSIONS["VIEWER"]
        self.assertIn("EVENTS_VIEW", viewer_perms)
        self.assertIn("DASHBOARD_VIEW", viewer_perms)
        self.assertNotIn("RULES_MANAGE", viewer_perms)
        self.assertNotIn("RESPONSE_EXECUTE", viewer_perms)
        self.assertNotIn("EVENTS_DELETE", viewer_perms)

        checker_resp = require_permission("RESPONSE_EXECUTE")
        with self.assertRaises(HTTPException) as ctx:
            checker_resp(user=self.viewer)
        self.assertEqual(ctx.exception.status_code, 403)

    def test_require_role_factory(self):
        """Verifies require_role enforces specific roles."""
        admin_only = require_role("ADMIN")
        self.assertEqual(admin_only(user=self.admin).role, "ADMIN")

        with self.assertRaises(HTTPException) as ctx:
            admin_only(user=self.analyst)
        self.assertEqual(ctx.exception.status_code, 403)


if __name__ == "__main__":
    unittest.main()
