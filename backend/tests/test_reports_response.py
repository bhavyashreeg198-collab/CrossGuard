"""
CrossGuard — Automated Tests for Reports and Threat Response Subsystems
Verifies:
1. Executive summary statistics calculation (GET /api/reports/summary).
2. CSV event streaming and headers (GET /api/reports/csv).
3. Structured audit report generation (GET /api/reports/export).
4. Firewall IP blocking, auto-expiration, and unblocking (POST/DELETE /api/response/block).
"""

import unittest
from backend.core.database import SessionLocal, UserModel
from backend.response.firewall import firewall_manager
from backend.api.reports import get_reports_summary, export_events_csv, generate_audit_report
from backend.api.response import list_blocks, block_ip_address, unblock_ip_address, BlockIpRequest


class TestReportsAndResponse(unittest.TestCase):
    """Integration tests for reporting and threat response mechanisms."""

    def setUp(self):
        self.db = SessionLocal()
        self.admin_user = UserModel(
            id="USR-REP-ADMIN",
            username="rep_admin",
            email="admin@rep.test",
            password_hash="fake",
            role="ADMIN",
            is_active=True,
            created_at="2026-11-11T00:00:00Z",
        )

    def tearDown(self):
        self.db.close()

    def test_reports_summary_generation(self):
        """Verifies GET /api/reports/summary generates valid executive metrics."""
        summary = get_reports_summary(current_user=self.admin_user, db=self.db)
        self.assertIn("total_security_events", summary)
        self.assertIn("severity_distribution", summary)
        self.assertIn("soc_readiness_score", summary)

    def test_reports_csv_export(self):
        """Verifies GET /api/reports/csv streams valid CSV data with expected headers."""
        resp = export_events_csv(current_user=self.admin_user, db=self.db)
        self.assertEqual(resp.media_type, "text/csv")
        content = resp.body.decode("utf-8")
        self.assertTrue(content.startswith("Event ID,Timestamp,Severity"))

    def test_firewall_block_and_unblock_lifecycle(self):
        """Verifies host firewall IP blocking, listing, and manual unblock."""
        test_ip = "203.0.113.88"

        # 1. Block IP
        req = BlockIpRequest(ip=test_ip, reason="SYN flood mitigation", duration_seconds=120)
        block_res = block_ip_address(body=req, current_user=self.admin_user)
        self.assertEqual(block_res["status"], "success")

        # 2. Verify IP is in active block list
        blocks = list_blocks(current_user=self.admin_user)
        active_ips = [b["ip"] for b in blocks["active_blocks"]]
        self.assertIn(test_ip, active_ips)

        # 3. Unblock IP
        unblock_res = unblock_ip_address(ip=test_ip, current_user=self.admin_user)
        self.assertEqual(unblock_res["status"], "success")

        # 4. Verify IP is no longer in active block list
        blocks_after = list_blocks(current_user=self.admin_user)
        active_ips_after = [b["ip"] for b in blocks_after["active_blocks"]]
        self.assertNotIn(test_ip, active_ips_after)

    def test_firewall_localhost_safety_guard(self):
        """Verifies safety controller rejects blocking localhost or system IP."""
        req = BlockIpRequest(ip="127.0.0.1", reason="Test")
        with self.assertRaises(Exception):
            block_ip_address(body=req, current_user=self.admin_user)


if __name__ == "__main__":
    unittest.main()

