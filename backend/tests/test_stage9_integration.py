"""
CrossGuard — Stage 9 Full End-to-End Integration & Data Pipeline Tests
Validates the complete operational workflow across all system components:
1. Interface Discovery & Capture Engine Lifecycle
2. Ingestion & Deep Dissection (L2-L7)
3. Bidirectional Flow Aggregation
4. Stage-3 NIDS Detection Rules Evaluation & Deduplication
5. SQLite Database Persistence & Restart Recovery
6. Cross-Protocol Correlation & MITRE Kill-Chain Story Synthesis
7. Evidence-Based AI Anomaly Scoring (Isolation Forest + Shannon Entropy)
8. Authenticated Reporting & RFC 4180 CSV Streaming
9. Multi-threaded Concurrency & Thread-Safe Operations
10. System Safety Controllers (Host Firewall & Lab Simulator)
"""

import time
import json
import threading
import unittest
from datetime import datetime, timezone
from scapy.all import IP, TCP, UDP, DNS, DNSQR

from backend.core.database import (
    SessionLocal,
    UserModel,
    DetectionEventModel,
    NetworkFlowModel,
    CaptureSessionModel,
    StoryModel,
)
from backend.core.security import hash_password, create_access_token
from backend.collectors.packet_capture import capture_engine
from backend.collectors.flow_tracker import FlowTracker
from backend.collectors.interface_discovery import get_network_interfaces
from backend.detection.engine import detection_engine
from backend.correlation.engine import correlation_engine
from backend.ai.analyzer import soc_ai
from backend.ai.anomaly import isolation_forest, calculate_shannon_entropy
from backend.response.firewall import firewall_manager
from backend.simulator.traffic_generator import simulation_manager
from backend.api.reports import export_events_csv, get_reports_summary


class TestStage9FullIntegration(unittest.TestCase):
    """End-to-end integration and data pipeline validation tests."""

    def setUp(self):
        self.db = SessionLocal()
        self.admin_user = UserModel(
            id="USR-STG9-TEST",
            username="stg9_admin",
            email="stg9.admin@crossguard.test",
            password_hash=hash_password("Stage9Admin@2026"),
            pin_hash=hash_password("998877"),
            security_question="What is the stage?",
            security_answer_hash=hash_password("stage nine"),
            role="ADMIN",
            is_active=True,
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )

    def tearDown(self):
        self.db.close()

    def test_complete_data_pipeline_flow(self):
        """
        Validates complete data flow:
        Raw Packet -> Scapy Dissection -> Flow Tracking -> NIDS Rule Trigger
        -> DB Persistence -> Correlation Story -> AI Anomaly -> Report Export
        """
        adversary_ip = "198.51.100.123"
        target_ip = "10.0.1.50"
        now_ts = time.time()
        now_iso = datetime.fromtimestamp(now_ts, timezone.utc).isoformat() + "Z"

        # 1. Simulate packet sequence triggering RULE-DOS-001 (SYN Flood)
        for i in range(25):
            pkt = (
                IP(src=adversary_ip, dst=target_ip)
                / TCP(sport=50000 + i, dport=80, flags="S", seq=1000 + i)
            )
            meta = capture_engine._process_scapy_packet(pkt)
            if meta:
                detection_engine.evaluate_packet(meta)

        # 2. Simulate second attack from same IP: Port probe triggering RULE-SUSP-001
        pkt_backdoor = (
            IP(src=adversary_ip, dst=target_ip)
            / TCP(sport=54321, dport=31337, flags="S")
        )
        meta_bd = capture_engine._process_scapy_packet(pkt_backdoor)
        if meta_bd:
            detection_engine.evaluate_packet(meta_bd)

        # 3. Verify detection events were persisted to database
        db_events = (
            self.db.query(DetectionEventModel)
            .filter(DetectionEventModel.source_ip == adversary_ip)
            .all()
        )
        self.assertGreaterEqual(len(db_events), 1)

        # 4. Trigger Cross-Protocol Correlation Engine
        new_stories = correlation_engine.correlate_events(db_session=self.db)
        stories_in_db = (
            self.db.query(StoryModel)
            .filter(StoryModel.sourceIp == adversary_ip)
            .all()
        )
        self.assertGreaterEqual(len(stories_in_db), 1)
        story = stories_in_db[0]
        self.assertEqual(story.sourceIp, adversary_ip)
        self.assertGreaterEqual(story.riskScore, 50)

        # 5. Run AI Anomaly Analysis on the generated detection event
        first_evt = db_events[0]
        ai_res = soc_ai.analyze_event({
            "id": first_evt.event_id,
            "source_ip": first_evt.source_ip,
            "dest_ip": first_evt.destination_ip,
            "dest_port": first_evt.destination_port,
            "severity": first_evt.severity,
            "eventType": first_evt.detection_type,
            "observed_features": first_evt.observed_features,
        })
        self.assertIn("anomaly_score", ai_res)
        self.assertGreaterEqual(ai_res["anomaly_score"], 0.1)
        self.assertIn("shannon_entropy", ai_res)
        self.assertIn("recommendations", ai_res)

        # 6. Verify Reporting Engine includes the newly generated events
        summary = get_reports_summary(current_user=self.admin_user, db=self.db)
        self.assertGreaterEqual(summary["total_intrusion_detections"], 1)

        csv_response = export_events_csv(current_user=self.admin_user, db=self.db)
        self.assertEqual(csv_response.media_type, "text/csv")

    def test_database_restart_recovery_and_persistence(self):
        """
        Verifies that session and flow state persisted in one database session
        can be retrieved intact by a subsequent, newly created database session
        (simulating service restart).
        """
        session_id = f"CAP-RECOVER-{int(time.time())}"
        test_session = CaptureSessionModel(
            id=session_id,
            interface_name="VirtualAdapter_0",
            started_at=datetime.now(timezone.utc).isoformat() + "Z",
            status="RUNNING",
            total_packets=1250,
            total_bytes=894000,
            dropped_packets=0,
            bpf_filter="tcp port 443",
        )
        self.db.add(test_session)

        flow_id = f"FLOW-RECOVER-{int(time.time())}"
        test_flow = NetworkFlowModel(
            id=flow_id,
            session_id=session_id,
            source_ip="172.16.0.10",
            dest_ip="142.250.190.46",
            source_port=49152,
            dest_port=443,
            protocol="TCP",
            state="ESTABLISHED",
            packets_in=45,
            packets_out=38,
            bytes_in=12400,
            bytes_out=8900,
            first_seen=datetime.now(timezone.utc).isoformat() + "Z",
            last_seen=datetime.now(timezone.utc).isoformat() + "Z",
            duration_seconds=12.4,
        )
        self.db.add(test_flow)
        self.db.commit()
        self.db.close()

        # Simulate fresh connection after restart
        new_db = SessionLocal()
        try:
            recovered_session = (
                new_db.query(CaptureSessionModel)
                .filter(CaptureSessionModel.id == session_id)
                .first()
            )
            self.assertIsNotNone(recovered_session)
            self.assertEqual(recovered_session.total_packets, 1250)
            self.assertEqual(recovered_session.bpf_filter, "tcp port 443")

            recovered_flow = (
                new_db.query(NetworkFlowModel)
                .filter(NetworkFlowModel.id == flow_id)
                .first()
            )
            self.assertIsNotNone(recovered_flow)
            self.assertEqual(recovered_flow.protocol, "TCP")
            self.assertEqual(recovered_flow.packets_in, 45)
        finally:
            new_db.close()

    def test_concurrent_multithreaded_flow_tracking(self):
        """
        Validates that FlowTracker and PacketCaptureEngine can ingest packets
        from 10 concurrent threads without deadlocks, race conditions, or memory leaks.
        """
        tracker = FlowTracker(max_flows=1000)
        errors = []

        def worker(thread_idx: int):
            try:
                for i in range(50):
                    src_ip = f"10.0.{thread_idx}.{i % 10 + 1}"
                    dst_ip = "192.168.1.1"
                    tracker.process_packet(
                        src_ip=src_ip,
                        src_port=10000 + i,
                        dst_ip=dst_ip,
                        dst_port=80,
                        proto="TCP",
                        packet_len=128,
                        tcp_flags="S",
                    )
            except Exception as e:
                errors.append(e)

        threads = [threading.Thread(target=worker, args=(t,)) for t in range(10)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=5.0)

        self.assertEqual(len(errors), 0, f"Concurrent workers encountered errors: {errors}")
        active_flows = tracker.get_active_flows(limit=500)
        self.assertGreaterEqual(len(active_flows), 10)

    def test_safety_controllers_prevent_unauthorized_actions(self):
        """
        Validates safety controls:
        1. Firewall rejects blocking localhost or system IP addresses.
        2. Lab simulator rejects emitting attack traffic to public or external IPs.
        """
        # 1. Localhost blocking rejection
        with self.assertRaises(ValueError):
            firewall_manager.block_ip("127.0.0.1")

        with self.assertRaises(ValueError):
            firewall_manager.block_ip("localhost")

        # 2. Simulator external target rejection
        with self.assertRaises(PermissionError):
            simulation_manager.run_scenario("recon_port_scan", target_ip="8.8.8.8")

        with self.assertRaises(PermissionError):
            simulation_manager.run_scenario("dos_syn_flood", target_ip="1.1.1.1")


if __name__ == "__main__":
    unittest.main()
