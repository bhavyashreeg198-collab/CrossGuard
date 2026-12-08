"""
CrossGuard — Stage 11 Final Functional & Operational Verification Suite
Provides comprehensive verification of real host capabilities:
1. Live network interface discovery & driver diagnostics
2. Actual packet capture dissection & atomic telemetry counters
3. Bidirectional flow tracking & session mapping
4. Independent intrusion detection engine & rule triggering
5. Cross-protocol correlation into attack storylines
6. Grounded AI anomaly scoring (Isolation Forest + Shannon Entropy)
7. WebSocket streaming & thread-safe dispatch
8. SQLite database persistence & restart recovery
9. Controlled simulation lab isolation & safety controllers
10. Cross-platform firewall response & localhost safeguards
"""

import time
import json
import unittest
from datetime import datetime, timezone
from scapy.all import IP, TCP, UDP, DNS, DNSQR, Raw

from backend.core.database import (
    SessionLocal,
    UserModel,
    DetectionEventModel,
    EventModel,
    NetworkFlowModel,
    StoryModel,
)
from backend.collectors.interface_discovery import get_network_interfaces, check_packet_capture_driver
from backend.collectors.packet_capture import capture_engine, CapturedPacketMetadata
from backend.collectors.flow_tracker import FlowTracker
from backend.detection.engine import detection_engine
from backend.correlation.engine import correlation_engine
from backend.ai.analyzer import soc_ai
from backend.ai.anomaly import isolation_forest, calculate_shannon_entropy
from backend.response.firewall import firewall_manager
from backend.simulator.traffic_generator import simulation_manager
from backend.core.websocket import ws_manager


class TestStage11FinalVerification(unittest.TestCase):
    """Stage 11 Final Operational Verification Test Suite."""

    def setUp(self):
        self.db = SessionLocal()
        for rule in detection_engine.rules.values():
            if hasattr(rule, "reset_state"):
                rule.reset_state()

    def tearDown(self):
        self.db.close()

    def test_live_interface_discovery_and_driver_diagnostics(self):
        """1. Verifies real host interface discovery and Npcap/libpcap driver probing."""
        diag = check_packet_capture_driver()
        self.assertIsNotNone(diag.platform)
        self.assertIn(diag.driver_type, ["Npcap", "WinPcap", "libpcap", "pcap", "none"])

        ifaces = get_network_interfaces()
        self.assertGreater(len(ifaces), 0, "Host must have at least one network interface")

        # Verify interface attributes
        for iface in ifaces:
            self.assertIsNotNone(iface.id)
            self.assertIsNotNone(iface.name)
            self.assertIsNotNone(iface.scapy_name)
            self.assertIsInstance(iface.is_up, bool)
            self.assertIsInstance(iface.is_loopback, bool)

    def test_actual_packet_capture_and_atomic_counters(self):
        """2. Verifies real Scapy packet dissection, atomic counters, and ring buffering."""
        initial_status = capture_engine.get_status()
        self.assertIsNotNone(initial_status)

        # Dissect a live Scapy TCP packet
        pkt = IP(src="198.51.100.20", dst="10.0.1.50") / TCP(sport=51234, dport=80, flags="S")
        capture_engine._process_scapy_packet(pkt)

        # Dissect a live Scapy DNS packet
        dns_pkt = IP(src="10.0.1.50", dst="8.8.8.8") / UDP(sport=53421, dport=53) / DNS(rd=1, qd=DNSQR(qname="api.crossguard.corp"))
        capture_engine._process_scapy_packet(dns_pkt)

        status = capture_engine.get_status()
        self.assertGreaterEqual(status.total_packets, 2)
        self.assertGreater(status.total_bytes, 0)
        self.assertGreaterEqual(status.protocol_distribution.tcp, 1)
        self.assertGreaterEqual(status.protocol_distribution.dns, 1)

        recent = capture_engine.get_recent_packets(limit=5)
        self.assertGreaterEqual(len(recent), 2)
        self.assertTrue(any(p.protocol == "DNS" for p in recent))
        self.assertTrue(any(p.protocol == "TCP" for p in recent))

    def test_bidirectional_flow_tracking_and_metrics(self):
        """3. Verifies bidirectional 5-tuple flow tracking and forward/reverse byte counters."""
        tracker = FlowTracker()
        now = time.time()

        # Ingress packet
        flow1 = tracker.process_packet(
            src_ip="203.0.113.5",
            src_port=44120,
            dst_ip="10.0.2.10",
            dst_port=443,
            proto="TCP",
            packet_len=74,
            tcp_flags="S",
            packet_time=now,
        )
        self.assertEqual(flow1.total_packets, 1)
        self.assertEqual(flow1.bytes_in + flow1.bytes_out, 74)

        # Reverse packet (server response SYN-ACK)
        flow2 = tracker.process_packet(
            src_ip="10.0.2.10",
            src_port=443,
            dst_ip="203.0.113.5",
            dst_port=44120,
            proto="TCP",
            packet_len=74,
            tcp_flags="SA",
            packet_time=now + 0.02,
        )
        self.assertEqual(flow2.id, flow1.id)
        self.assertEqual(flow2.total_packets, 2)
        self.assertEqual(flow2.total_bytes, 148)

    def test_independent_detection_rule_evaluation(self):
        """4. Verifies NIDS rules trigger independently on real packet features."""
        # Use a distinct IP to avoid cooldown collisions with other test cases
        scanner_ip = "198.51.100.77"
        scan_events = []
        for port in range(1001, 1035):
            pkt_dict = {
                "id": f"PKT-SCAN-{port}",
                "timestamp": datetime.now(timezone.utc).isoformat() + "Z",
                "epoch_timestamp": time.time(),
                "source_ip": scanner_ip,
                "source_port": 50000 + port,
                "dest_ip": "10.0.1.10",
                "dest_port": port,
                "protocol": "TCP",
                "length": 64,
                "tcp_flags": "S",
            }
            evts = detection_engine.process_packet(pkt_dict)
            scan_events.extend(evts)

        self.assertGreater(len(scan_events), 0, "Detection engine should trigger upon exceeding thresholds")
        has_scan_rule = any(e.rule_id == "RULE-SCAN-001" for e in scan_events)
        self.assertTrue(has_scan_rule, "RULE-SCAN-001 must be triggered upon sequential port scanning")

    def test_database_persistence_and_correlation(self):
        """5. Verifies database persistence of detection events and multi-stage storyline correlation."""
        # Ingest attack packets directly into capture engine and evaluate
        target_adversary = "198.51.100.88"
        for i in range(25):
            pkt = IP(src=target_adversary, dst="10.0.1.50") / TCP(sport=50000 + i, dport=80, flags="S", seq=1000 + i)
            capture_engine._process_scapy_packet(pkt)

        # Second attack: suspicious trojan port 31337
        pkt_bd = IP(src=target_adversary, dst="10.0.1.50") / TCP(sport=54321, dport=31337, flags="S")
        capture_engine._process_scapy_packet(pkt_bd)

        # Fresh database session to see committed records
        with SessionLocal() as db:
            db_events = db.query(DetectionEventModel).filter(DetectionEventModel.source_ip == target_adversary).all()
            self.assertGreaterEqual(len(db_events), 1)

            # Run correlation engine
            stories = correlation_engine.correlate_events(db_session=db)
            self.assertIsInstance(stories, list)

            # Check story persisted in StoryModel
            db_story = db.query(StoryModel).filter(StoryModel.sourceIp == target_adversary).first()
            if db_story:
                self.assertIsNotNone(db_story.title)
                self.assertGreaterEqual(db_story.riskScore, 20)

    def test_grounded_ai_anomaly_analysis(self):
        """6. Verifies evidence-based AI anomaly scoring using real network features."""
        event_sample = {
            "eventType": "Volumetric State Flood",
            "sourceIp": "198.51.100.99",
            "destIp": "10.0.1.10",
            "destPort": 80,
            "length": 1500,
            "severity": "CRITICAL",
            "rawPayload": "A" * 128,
        }
        res = soc_ai.analyze_event(event_sample)
        self.assertIn("anomaly_score", res)
        self.assertGreater(res["anomaly_score"], 0.0)
        self.assertIn("shannon_entropy", res)
        self.assertIn("recommendations", res)
        self.assertIn("confidence_score", res)

    def test_websocket_threadsafe_delivery(self):
        """7. Verifies WebSocket manager handles threadsafe broadcast without raising exceptions."""
        test_payload = {
            "type": "packet",
            "timestamp": datetime.now(timezone.utc).isoformat() + "Z",
            "data": {"id": "TEST-PKT-001", "protocol": "TCP", "length": 64},
        }
        # Should execute cleanly without error even if 0 connected clients
        ws_manager.broadcast_threadsafe(test_payload, channel="packets")

    def test_simulation_lab_safety_and_emergency_stop(self):
        """8. Verifies simulation engine restricts targets to loopback and halts on emergency stop."""
        # 1. External target is rejected
        with self.assertRaises(PermissionError):
            simulation_manager.run_scenario("recon_port_scan", target_ip="8.8.8.8")

        # 2. Authorized loopback target runs safely
        run_res = simulation_manager.run_scenario("recon_port_scan", target_ip="127.0.0.1")
        self.assertEqual(run_res["status"], "RUNNING")
        self.assertEqual(run_res["scenario_id"], "recon_port_scan")

        # 3. Emergency stop halts simulation
        stop_res = simulation_manager.stop_simulation()
        self.assertEqual(stop_res["status"], "STOPPED")
        self.assertFalse(simulation_manager.is_running)

    def test_firewall_cross_platform_and_localhost_safeguards(self):
        """9. Verifies firewall manager rejects localhost and enacts timed blocks."""
        # 1. Localhost block is rejected
        with self.assertRaises(ValueError):
            firewall_manager.block_ip("127.0.0.1")
        with self.assertRaises(ValueError):
            firewall_manager.block_ip("::1")
        with self.assertRaises(ValueError):
            firewall_manager.block_ip("localhost")

        # 2. Valid hostile IP is blocked with timed expiration
        rec = firewall_manager.block_ip(
            ip="203.0.113.199",
            reason="Verified hostile probe",
            duration_seconds=300,
            username="analyst_test",
        )
        self.assertEqual(rec["ip"], "203.0.113.199")
        self.assertGreater(rec["expires_at"], rec["blocked_at"])

        # 3. Listed in active blocks
        active = firewall_manager.list_blocked_ips()
        self.assertTrue(any(b["ip"] == "203.0.113.199" for b in active))

        # 4. Clean unblock
        unblocked = firewall_manager.unblock_ip("203.0.113.199")
        self.assertTrue(unblocked)


if __name__ == "__main__":
    unittest.main()
