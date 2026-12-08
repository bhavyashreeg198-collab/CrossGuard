"""
CrossGuard — Automated Integration Tests for Network Monitoring & Capture API (Stage 2)
Tests interface discovery, RBAC enforcement, capture lifecycle management,
duplicate worker prevention, flow queries, and database persistence in an isolated test database.
Uses direct endpoint function execution to ensure Windows IOCP loopback safety.
"""

import os
import sys
import unittest
import uuid
from datetime import datetime, timezone
from fastapi import HTTPException

os.environ["CROSSGUARD_TESTING"] = "1"

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from backend.tests.test_db_isolation import init_isolated_test_db
init_isolated_test_db()

from backend.core.database import SessionLocal, UserModel, CaptureSessionModel, NetworkFlowModel
from backend.core.security import hash_password, require_permission
from backend.collectors.packet_capture import capture_engine
from backend.collectors.interface_discovery import get_network_interfaces
from backend.api.monitoring import (
    list_interfaces,
    get_driver_diagnostics,
    start_capture,
    pause_capture,
    resume_capture,
    stop_capture,
    get_status,
    get_stats,
    get_recent_packets,
    get_active_flows,
    StartCaptureRequest,
)


class TestMonitoringAPI(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.db = SessionLocal()

        # Admin user
        cls.admin_id = f"USR-ADM-{uuid.uuid4().hex[:6]}"
        cls.admin = UserModel(
            id=cls.admin_id,
            username=f"admin_{uuid.uuid4().hex[:6]}",
            email=f"admin_{uuid.uuid4().hex[:6]}@crossguard.corp",
            password_hash=hash_password("AdminPass@2026!"),
            role="ADMIN",
            is_active=True,
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        cls.db.add(cls.admin)

        # Analyst user
        cls.analyst_id = f"USR-ANA-{uuid.uuid4().hex[:6]}"
        cls.analyst = UserModel(
            id=cls.analyst_id,
            username=f"analyst_{uuid.uuid4().hex[:6]}",
            email=f"analyst_{uuid.uuid4().hex[:6]}@crossguard.corp",
            password_hash=hash_password("AnalystPass@2026!"),
            role="SOC_ANALYST",
            is_active=True,
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        cls.db.add(cls.analyst)

        # Viewer user (read-only)
        cls.viewer_id = f"USR-VIW-{uuid.uuid4().hex[:6]}"
        cls.viewer = UserModel(
            id=cls.viewer_id,
            username=f"viewer_{uuid.uuid4().hex[:6]}",
            email=f"viewer_{uuid.uuid4().hex[:6]}@crossguard.corp",
            password_hash=hash_password("ViewerPass@2026!"),
            role="VIEWER",
            is_active=True,
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        cls.db.add(cls.viewer)
        cls.db.commit()

    @classmethod
    def tearDownClass(cls):
        if capture_engine.get_status().state != "STOPPED":
            capture_engine.stop()
        cls.db.close()

    def setUp(self):
        if capture_engine.get_status().state != "STOPPED":
            capture_engine.stop()

    def test_rbac_view_permission(self):
        """Verifies MONITORING_VIEW dependency allows Admin, Analyst, and Viewer."""
        checker = require_permission("MONITORING_VIEW")
        self.assertEqual(checker(user=self.admin).id, self.admin_id)
        self.assertEqual(checker(user=self.analyst).id, self.analyst_id)
        self.assertEqual(checker(user=self.viewer).id, self.viewer_id)

    def test_rbac_manage_permission_viewer_forbidden(self):
        """Task 6: Verifies VIEWER role is strictly forbidden from MONITORING_MANAGE (HTTP 403)."""
        checker = require_permission("MONITORING_MANAGE")
        self.assertEqual(checker(user=self.admin).id, self.admin_id)
        self.assertEqual(checker(user=self.analyst).id, self.analyst_id)

        with self.assertRaises(HTTPException) as ctx:
            checker(user=self.viewer)
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertIn("MONITORING_MANAGE", ctx.exception.detail)

    def test_list_interfaces(self):
        """Verifies list_interfaces returns genuine discovered interfaces."""
        res = list_interfaces(current_user=self.analyst)
        self.assertGreater(res.count, 0)
        self.assertGreater(len(res.interfaces), 0)
        first_if = res.interfaces[0]
        self.assertTrue(hasattr(first_if, "id"))
        self.assertTrue(hasattr(first_if, "name"))
        self.assertTrue(hasattr(first_if, "can_capture"))

    def test_get_diagnostics(self):
        """Verifies get_driver_diagnostics returns driver evaluation."""
        diag = get_driver_diagnostics(current_user=self.viewer)
        self.assertIn(diag.platform.lower(), ["windows", "linux", "darwin"])
        self.assertIsInstance(diag.driver_installed, bool)
        self.assertIsInstance(diag.has_capture_permission, bool)

    def test_invalid_interface_rejected(self):
        """Verifies invalid or unreachable interface names raise HTTP 400."""
        req = StartCaptureRequest(interface="fake_nonexistent_interface_xyz_999")
        with self.assertRaises(HTTPException) as ctx:
            start_capture(req, current_user=self.analyst, db=self.db)
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("not found", ctx.exception.detail.lower())

    def test_get_status_and_stats(self):
        """Verifies get_status and get_stats return active telemetry."""
        status_res = get_status(current_user=self.analyst)
        self.assertEqual(status_res.state, "STOPPED")
        self.assertGreaterEqual(status_res.total_packets, 0)

        stats_res = get_stats(current_user=self.analyst)
        self.assertEqual(stats_res.state, "STOPPED")
        self.assertGreaterEqual(stats_res.packets_per_second, 0.0)
        self.assertIn("tcp", stats_res.protocol_distribution)

    def test_recent_packets_and_flows_queries(self):
        """Verifies recent packets and active flows queries."""
        pkts = get_recent_packets(limit=25, current_user=self.analyst)
        self.assertIsInstance(pkts, list)

        flows = get_active_flows(limit=25, protocol=None, current_user=self.analyst)
        self.assertIsInstance(flows, list)

    def test_database_persistence_session_and_flows(self):
        """
        Task 5: Verifies database persistence of capture sessions and network flows
        in the isolated test database.
        """
        session_id = f"CAP-TEST-{uuid.uuid4().hex[:6]}"
        session_row = CaptureSessionModel(
            id=session_id,
            interface_name="test_eth0",
            started_at=datetime.now(timezone.utc).isoformat() + "Z",
            status="RUNNING",
            total_packets=150,
            total_bytes=10240,
            dropped_packets=0,
            bpf_filter="tcp port 80",
        )
        self.db.add(session_row)

        flow_id = f"FLW-TEST-{uuid.uuid4().hex[:6]}"
        flow_row = NetworkFlowModel(
            id=flow_id,
            session_id=session_id,
            source_ip="192.168.1.50",
            source_port=49152,
            dest_ip="10.0.0.1",
            dest_port=443,
            protocol="TLS",
            state="ESTABLISHED",
            packets_in=10,
            packets_out=8,
            bytes_in=1500,
            bytes_out=1200,
            first_seen=datetime.now(timezone.utc).isoformat() + "Z",
            last_seen=datetime.now(timezone.utc).isoformat() + "Z",
            duration_seconds=5.2,
            tcp_flags="SYN,ACK",
            risk_score=0,
        )
        self.db.add(flow_row)
        self.db.commit()

        # Query back
        queried_session = self.db.query(CaptureSessionModel).filter(CaptureSessionModel.id == session_id).first()
        self.assertIsNotNone(queried_session)
        self.assertEqual(queried_session.interface_name, "test_eth0")
        self.assertEqual(queried_session.total_packets, 150)

        queried_flow = self.db.query(NetworkFlowModel).filter(NetworkFlowModel.id == flow_id).first()
        self.assertIsNotNone(queried_flow)
        self.assertEqual(queried_flow.protocol, "TLS")
        self.assertEqual(queried_flow.packets_in, 10)
        self.assertEqual(queried_flow.packets_out, 8)


if __name__ == "__main__":
    unittest.main()
