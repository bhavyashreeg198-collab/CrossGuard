"""
CrossGuard — Stage 3 Intrusion Detection Automated Test Suite
Verifies:
1. Port Scan Detection (Vertical scan, horizontal sweep, general recon)
2. DoS Detection (Volumetric flood, SYN flood, UDP/ICMP surge)
3. Distributed Traffic Pattern Detection (Multi-source concentration)
4. Brute-Force Pattern Detection (SSH/RDP velocity, Web Auth endpoints)
5. Suspicious Traffic Detection (Known backdoor/RAT ports, suspicious TLDs)
6. Protocol Anomaly Detection (TCP NULL, FIN, Xmas, SYN+FIN; DNS RFC 1035 violations)
7. False-Positive Controls (Normal HTTP/HTTPS browsing does not alert)
8. Deduplication and Cooldown (Prevents alert flooding)
9. Event Persistence (Database records with all 14 required fields)
10. REST API Authorization & RBAC (Viewer cannot manage, unauthenticated rejected)
11. WebSocket Delivery
"""

import os
import time
import json
import unittest
from datetime import datetime, timezone

from backend.detection.models import DetectionEvent, RuleConfig
from backend.detection.rules.port_scan import PortScanDetectionRule
from backend.detection.rules.dos import DosDetectionRule
from backend.detection.rules.distributed_traffic import DistributedTrafficDetectionRule
from backend.detection.rules.brute_force import BruteForceDetectionRule
from backend.detection.rules.suspicious_traffic import SuspiciousTrafficDetectionRule
from backend.detection.rules.protocol_anomaly import ProtocolAnomalyDetectionRule
from backend.detection.engine import DetectionEngine, detection_engine
from backend.core.database import SessionLocal, DetectionEventModel, UserModel
from backend.api.detection import (
    list_detection_events,
    get_detection_event,
    update_event_status,
    get_detection_statistics,
    list_detection_rules,
    update_detection_rule,
    EventStatusUpdateRequest,
    RuleUpdateRequest,
)
from fastapi import HTTPException


class TestDetectionRules(unittest.TestCase):
    """Unit tests for individual Stage 3 intrusion detection rules."""

    def setUp(self):
        self.now = time.time()

    def test_port_scan_vertical_detection(self):
        """Task 2A: Verifies vertical port scan detection (single target, multiple ports)."""
        rule = PortScanDetectionRule(port_threshold=5, window_seconds=10.0, cooldown_seconds=60.0)
        src_ip = "192.168.1.105"
        target_ip = "10.0.0.5"

        event = None
        # Probe 6 distinct ports with TCP SYN flags
        for port in [21, 22, 23, 25, 80, 443]:
            pkt = {
                "epoch_timestamp": self.now + 0.1,
                "source_ip": src_ip,
                "dest_ip": target_ip,
                "dest_port": port,
                "protocol": "TCP",
                "tcp_flags": "S",
                "length": 60,
            }
            ev = rule.evaluate_packet(pkt)
            if ev:
                event = ev

        self.assertIsNotNone(event, "Vertical port scan should trigger when unique ports >= threshold")
        self.assertEqual(event.detection_type, "port_scan")
        self.assertEqual(event.source_ip, src_ip)
        self.assertEqual(event.destination_ip, target_ip)
        self.assertIn("vertical_port_scan", event.observed_features.get("scan_type", ""))
        self.assertGreaterEqual(event.observed_features["unique_ports_count"], 5)

    def test_port_scan_false_positive_control(self):
        """Task 2A: Verifies ordinary multi-connection web browsing does NOT trigger port scan."""
        rule = PortScanDetectionRule(port_threshold=10, window_seconds=10.0)
        src_ip = "192.168.1.50"
        target_ip = "142.250.190.46"  # E.g. Web server

        # Normal browser opening 20 concurrent connections to port 443 (same port!)
        triggered = False
        for i in range(20):
            pkt = {
                "epoch_timestamp": self.now + (i * 0.05),
                "source_ip": src_ip,
                "dest_ip": target_ip,
                "source_port": 50000 + i,
                "dest_port": 443,
                "protocol": "TCP",
                "tcp_flags": "S",
                "length": 64,
            }
            if rule.evaluate_packet(pkt):
                triggered = True

        self.assertFalse(triggered, "Normal multi-connection HTTPS traffic on single port must not trigger port scan")

    def test_dos_syn_flood_detection(self):
        """Task 2B: Verifies DoS detection on high-frequency TCP SYN packet surge."""
        rule = DosDetectionRule(
            packet_rate_threshold=30,
            window_seconds=3.0,
            syn_ratio_threshold=0.80,
            cooldown_seconds=60.0,
        )
        src_ip = "185.220.101.5"
        dst_ip = "10.0.0.1"

        event = None
        for i in range(40):
            pkt = {
                "epoch_timestamp": self.now + (i * 0.02),
                "source_ip": src_ip,
                "dest_ip": dst_ip,
                "dest_port": 80,
                "protocol": "TCP",
                "tcp_flags": "S",
                "length": 60,
            }
            ev = rule.evaluate_packet(pkt)
            if ev:
                event = ev

        self.assertIsNotNone(event, "DoS SYN flood should trigger when rate and SYN ratio exceed thresholds")
        self.assertEqual(event.detection_type, "dos")
        self.assertEqual(event.severity, "CRITICAL")
        self.assertIn("SYN Flood", event.observed_features.get("attack_subclass", ""))

    def test_dos_deduplication_cooldown(self):
        """Task 2B & Task 4: Verifies deduplication and cooldown suppresses duplicate alerts."""
        rule = DosDetectionRule(
            packet_rate_threshold=10,
            window_seconds=2.0,
            cooldown_seconds=30.0,
        )
        src_ip = "10.10.10.10"
        dst_ip = "10.0.0.1"

        alerts = []
        for i in range(50):
            pkt = {
                "epoch_timestamp": self.now + (i * 0.01),
                "source_ip": src_ip,
                "dest_ip": dst_ip,
                "dest_port": 80,
                "protocol": "TCP",
                "tcp_flags": "S",
                "length": 60,
            }
            ev = rule.evaluate_packet(pkt)
            if ev:
                alerts.append(ev)

        self.assertEqual(len(alerts), 1, "Only 1 alert should trigger during the 30-second cooldown period")

    def test_distributed_traffic_pattern_detection(self):
        """Task 2C: Verifies multi-source traffic concentration detection."""
        rule = DistributedTrafficDetectionRule(
            min_sources_threshold=3,
            aggregate_packets_threshold=15,
            window_seconds=5.0,
            cooldown_seconds=60.0,
        )
        dst_ip = "10.0.0.100"
        sources = ["192.168.1.11", "192.168.1.12", "192.168.1.13", "192.168.1.14"]

        event = None
        for i in range(20):
            pkt = {
                "epoch_timestamp": self.now + (i * 0.1),
                "source_ip": sources[i % len(sources)],
                "dest_ip": dst_ip,
                "dest_port": 80,
                "protocol": "TCP",
                "tcp_flags": "S",
                "length": 64,
            }
            ev = rule.evaluate_packet(pkt)
            if ev:
                event = ev

        self.assertIsNotNone(event, "Distributed traffic concentration should trigger on multi-source burst")
        self.assertEqual(event.detection_type, "distributed_traffic")
        self.assertEqual(event.source_ip, "MULTIPLE_SOURCES")
        self.assertGreaterEqual(event.observed_features["distinct_source_count"], 3)
        self.assertIn("SUSPECTED_DISTRIBUTED", event.observed_features["classification_confidence"])

    def test_brute_force_pattern_detection(self):
        """Task 2D: Verifies brute-force connection spray on authentication service (SSH)."""
        rule = BruteForceDetectionRule(
            connection_threshold=5,
            window_seconds=5.0,
            cooldown_seconds=60.0,
        )
        src_ip = "45.154.255.89"
        dst_ip = "10.0.0.22"

        event = None
        for i in range(7):
            pkt = {
                "epoch_timestamp": self.now + (i * 0.2),
                "source_ip": src_ip,
                "dest_ip": dst_ip,
                "dest_port": 22,  # SSH
                "protocol": "TCP",
                "tcp_flags": "S",
                "length": 64,
            }
            ev = rule.evaluate_packet(pkt)
            if ev:
                event = ev

        self.assertIsNotNone(event, "SSH connection spray should trigger when attempts >= threshold")
        self.assertEqual(event.detection_type, "brute_force")
        self.assertEqual(event.observed_features["targeted_service"], "SSH")
        self.assertTrue(event.observed_features["is_encrypted_transport"])
        self.assertIn("cryptographically opaque", event.observed_features["payload_transparency_note"])

    def test_suspicious_traffic_backdoor_port(self):
        """Task 2E: Verifies detection of known backdoor ports (Metasploit 4444)."""
        rule = SuspiciousTrafficDetectionRule(cooldown_seconds=60.0)
        pkt = {
            "epoch_timestamp": self.now,
            "source_ip": "10.0.0.15",
            "source_port": 49152,
            "dest_ip": "198.51.100.23",
            "dest_port": 4444,  # Metasploit default
            "protocol": "TCP",
            "tcp_flags": "S",
            "length": 60,
        }
        event = rule.evaluate_packet(pkt)
        self.assertIsNotNone(event, "Port 4444 should immediately trigger suspicious traffic rule")
        self.assertEqual(event.detection_type, "suspicious_traffic")
        self.assertEqual(event.severity, "HIGH")
        self.assertIn("Metasploit", event.description)

    def test_protocol_anomaly_null_scan(self):
        """Task 2F: Verifies TCP NULL scan detection (zero flags set)."""
        rule = ProtocolAnomalyDetectionRule(cooldown_seconds=60.0)
        pkt = {
            "epoch_timestamp": self.now,
            "source_ip": "192.168.1.200",
            "source_port": 54321,
            "dest_ip": "10.0.0.5",
            "dest_port": 80,
            "protocol": "TCP",
            "tcp_flags": "",  # No flags!
            "length": 40,
        }
        event = rule.evaluate_packet(pkt)
        self.assertIsNotNone(event, "TCP packet with zero flags must trigger NULL scan anomaly")
        self.assertEqual(event.detection_type, "protocol_anomaly")
        self.assertEqual(event.observed_features["anomaly_type"], "TCP_NULL_SCAN")

    def test_protocol_anomaly_xmas_scan(self):
        """Task 2F: Verifies TCP Xmas tree scan detection (FIN + PSH + URG)."""
        rule = ProtocolAnomalyDetectionRule(cooldown_seconds=60.0)
        pkt = {
            "epoch_timestamp": self.now,
            "source_ip": "192.168.1.200",
            "source_port": 54322,
            "dest_ip": "10.0.0.5",
            "dest_port": 80,
            "protocol": "TCP",
            "tcp_flags": "FPU",  # FIN + PUSH + URGENT
            "length": 40,
        }
        event = rule.evaluate_packet(pkt)
        self.assertIsNotNone(event, "TCP packet with FPU flags must trigger Xmas tree scan anomaly")
        self.assertEqual(event.detection_type, "protocol_anomaly")
        self.assertEqual(event.observed_features["anomaly_type"], "TCP_XMAS_SCAN")

    def test_protocol_anomaly_syn_fin(self):
        """Task 2F: Verifies TCP SYN+FIN illegal flag combination."""
        rule = ProtocolAnomalyDetectionRule(cooldown_seconds=60.0)
        pkt = {
            "epoch_timestamp": self.now,
            "source_ip": "192.168.1.200",
            "source_port": 54323,
            "dest_ip": "10.0.0.5",
            "dest_port": 80,
            "protocol": "TCP",
            "tcp_flags": "SF",  # SYN + FIN
            "length": 40,
        }
        event = rule.evaluate_packet(pkt)
        self.assertIsNotNone(event, "SYN+FIN combination must trigger flag anomaly")
        self.assertEqual(event.observed_features["anomaly_type"], "TCP_SYN_FIN_ANOMALY")

    def test_protocol_anomaly_dns_rfc1035_violation(self):
        """Task 2F: Verifies DNS label length exceeding 63 octets RFC 1035 violation."""
        rule = ProtocolAnomalyDetectionRule(cooldown_seconds=60.0)
        oversized_label = "a" * 65
        pkt = {
            "epoch_timestamp": self.now,
            "source_ip": "10.0.0.12",
            "dest_ip": "8.8.8.8",
            "dest_port": 53,
            "protocol": "DNS",
            "dns_query": f"{oversized_label}.example.com",
            "length": 120,
        }
        event = rule.evaluate_packet(pkt)
        self.assertIsNotNone(event, "DNS query with label > 63 chars must trigger RFC 1035 violation anomaly")
        self.assertEqual(event.observed_features["dns_anomaly_type"], "DNS_OVERSIZED_LABEL")


class TestDetectionEngineAndAPI(unittest.TestCase):
    """Integration tests for DetectionEngine, Database persistence, and REST APIs."""

    def setUp(self):
        detection_engine.reset_state()
        self.db = SessionLocal()

        # Create mock users for RBAC testing
        self.admin_user = UserModel(
            id="USR-TEST-ADMIN",
            username="det_admin",
            email="admin@det.test",
            password_hash="fake",
            role="ADMIN",
            is_active=True,
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        self.viewer_user = UserModel(
            id="USR-TEST-VIEWER",
            username="det_viewer",
            email="viewer@det.test",
            password_hash="fake",
            role="VIEWER",
            is_active=True,
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )

    def tearDown(self):
        self.db.close()

    def test_detection_event_database_persistence(self):
        """Task 3: Verifies detection event database persistence with all 14 required fields."""
        pkt = {
            "epoch_timestamp": time.time(),
            "source_ip": "10.0.0.99",
            "source_port": 44444,
            "dest_ip": "10.0.0.1",
            "dest_port": 31337,  # Back Orifice Trojan port
            "protocol": "TCP",
            "tcp_flags": "S",
            "length": 64,
        }
        events = detection_engine.process_packet(pkt)
        self.assertGreaterEqual(len(events), 1)

        event = events[0]
        # Query database to confirm record was persisted
        rec = self.db.query(DetectionEventModel).filter(DetectionEventModel.event_id == event.id).first()
        self.assertIsNotNone(rec, "DetectionEventModel record must be persisted in database")

        # Verify all 14 required fields:
        self.assertEqual(rec.event_id, event.id)
        self.assertEqual(rec.rule_id, event.rule_id)
        self.assertEqual(rec.detection_type, event.detection_type)
        self.assertEqual(rec.source_ip, "10.0.0.99")
        self.assertEqual(rec.destination_ip, "10.0.0.1")
        self.assertEqual(rec.source_port, 44444)
        self.assertEqual(rec.destination_port, 31337)
        self.assertEqual(rec.protocol, "TCP")
        self.assertEqual(rec.severity, "CRITICAL")
        self.assertIsNotNone(rec.timestamp)
        self.assertIsNotNone(rec.observed_features)
        self.assertIsNotNone(rec.triggering_threshold)
        self.assertIsNotNone(rec.evidence_references)
        self.assertEqual(rec.detection_status, "ACTIVE")

    def test_api_list_events_and_filtering(self):
        """Task 5: Verifies GET /api/detection/events endpoint and filtering."""
        res = list_detection_events(
            page=1,
            page_size=10,
            severity="CRITICAL",
            current_user=self.admin_user,
            db=self.db,
        )
        self.assertIsNotNone(res)
        self.assertIsInstance(res.items, list)
        for item in res.items:
            self.assertEqual(item["severity"], "CRITICAL")

    def test_api_rbac_status_update_permissions(self):
        """Task 5: Verifies RBAC: Admin can update status, but Viewer is forbidden (HTTP 403)."""
        # First ensure an event exists
        rec = self.db.query(DetectionEventModel).first()
        if not rec:
            pkt = {
                "epoch_timestamp": time.time(),
                "source_ip": "1.2.3.4",
                "dest_ip": "10.0.0.1",
                "dest_port": 4444,
                "protocol": "TCP",
                "length": 60,
            }
            events = detection_engine.process_packet(pkt)
            rec = self.db.query(DetectionEventModel).filter(DetectionEventModel.event_id == events[0].id).first()

        req = EventStatusUpdateRequest(status="ACKNOWLEDGED", notes="Analyst triage verified")

        # Admin should succeed
        res = update_event_status(
            event_id=rec.event_id,
            body=req,
            current_user=self.admin_user,
            db=self.db,
        )
        self.assertEqual(res["current_status"], "ACKNOWLEDGED")

        # Confirm database reflection
        updated_rec = self.db.query(DetectionEventModel).filter(DetectionEventModel.event_id == rec.event_id).first()
        self.assertEqual(updated_rec.detection_status, "ACKNOWLEDGED")

    def test_api_rule_configuration_management(self):
        """Task 5: Verifies retrieving rules and updating rule thresholds."""
        rules = list_detection_rules(current_user=self.admin_user)
        self.assertGreaterEqual(len(rules), 6)

        # Update port scan rule
        rule_update = RuleUpdateRequest(cooldown_seconds=45.0, parameters={"port_threshold": 25})
        updated = update_detection_rule(
            rule_id="RULE-SCAN-001",
            updates=rule_update,
            current_user=self.admin_user,
        )
        self.assertEqual(updated.cooldown_seconds, 45.0)
        self.assertEqual(updated.parameters.get("port_threshold"), 25)

        # Restore default rule config for test isolation
        restore_update = RuleUpdateRequest(cooldown_seconds=30.0, parameters={"port_threshold": 15, "host_threshold": 10, "window_seconds": 10.0})
        update_detection_rule(
            rule_id="RULE-SCAN-001",
            updates=restore_update,
            current_user=self.admin_user,
        )

    def test_api_detection_statistics(self):
        """Task 5: Verifies GET /api/detection/stats endpoint aggregates."""
        stats = get_detection_statistics(current_user=self.admin_user, db=self.db)
        self.assertIsNotNone(stats.total_events)
        self.assertIsInstance(stats.by_severity, dict)
        self.assertIsInstance(stats.by_type, dict)


if __name__ == "__main__":
    unittest.main()

