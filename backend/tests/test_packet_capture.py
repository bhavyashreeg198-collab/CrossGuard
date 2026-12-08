"""
CrossGuard — Unit Tests for Packet Capture, Dissection & Flow Tracking (Stage 2)
Tests packet dissection, TLS SNI extraction, DNS metadata, TCP/UDP/ICMP parsing,
bidirectional flow tracking, and flow expiration using synthetic packet fixtures.
"""

import os
import sys
import time
import unittest

os.environ["CROSSGUARD_TESTING"] = "1"

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from scapy.all import IP, IPv6, TCP, UDP, ICMP, DNS, DNSQR, Raw

from backend.collectors.interface_discovery import (
    get_network_interfaces,
    check_packet_capture_driver,
    resolve_and_validate_interface,
)
from backend.collectors.flow_tracker import FlowTracker
from backend.collectors.packet_capture import (
    PacketCaptureEngine,
    extract_tls_sni,
    extract_http_metadata,
)


class TestPacketCaptureEngine(unittest.TestCase):

    def setUp(self):
        self.engine = PacketCaptureEngine(max_recent_packets=10)

    def test_tcp_packet_dissection(self):
        """Verifies TCP layer dissection, ports, flags, and counter increments."""
        pkt = IP(src="192.168.1.50", dst="10.0.0.1")/TCP(sport=51234, dport=80, flags="S")
        self.engine._process_scapy_packet(pkt)

        status = self.engine.get_status()
        self.assertEqual(status.total_packets, 1)
        self.assertEqual(status.protocol_distribution.tcp, 1)

        recent = self.engine.get_recent_packets(limit=1)
        self.assertEqual(len(recent), 1)
        p = recent[0]
        self.assertEqual(p.protocol, "TCP")
        self.assertEqual(p.source_ip, "192.168.1.50")
        self.assertEqual(p.source_port, 51234)
        self.assertEqual(p.dest_ip, "10.0.0.1")
        self.assertEqual(p.dest_port, 80)
        self.assertIn("S", p.tcp_flags)

    def test_udp_packet_dissection(self):
        """Verifies UDP layer dissection and port mappings."""
        pkt = IP(src="10.0.0.5", dst="10.0.0.1")/UDP(sport=12345, dport=54321)/Raw(load=b"HELO")
        self.engine._process_scapy_packet(pkt)

        status = self.engine.get_status()
        self.assertEqual(status.total_packets, 1)
        self.assertEqual(status.protocol_distribution.udp, 1)

        recent = self.engine.get_recent_packets()
        self.assertEqual(recent[0].protocol, "UDP")
        self.assertEqual(recent[0].dest_port, 54321)

    def test_dns_metadata_extraction(self):
        """Verifies DNS query domain and QTYPE dissection."""
        pkt = (
            IP(src="10.0.1.20", dst="8.8.8.8")
            / UDP(sport=61000, dport=53)
            / DNS(rd=1, qd=DNSQR(qname="portal.enterprise.corp", qtype="A"))
        )
        self.engine._process_scapy_packet(pkt)

        status = self.engine.get_status()
        self.assertEqual(status.protocol_distribution.dns, 1)

        recent = self.engine.get_recent_packets()
        p = recent[0]
        self.assertEqual(p.protocol, "DNS")
        self.assertEqual(p.dns_query, "portal.enterprise.corp")
        self.assertIn("portal.enterprise.corp", p.summary)

    def test_icmp_packet_dissection(self):
        """Verifies ICMP echo packet dissection."""
        pkt = IP(src="10.0.0.1", dst="10.0.0.2")/ICMP(type=8, code=0)
        self.engine._process_scapy_packet(pkt)

        status = self.engine.get_status()
        self.assertEqual(status.protocol_distribution.icmp, 1)
        recent = self.engine.get_recent_packets()
        self.assertEqual(recent[0].protocol, "ICMP")

    def test_tls_sni_extraction(self):
        """Verifies extraction of Server Name Indication from TLS ClientHello."""
        host = b"secure-banking.corp"
        sni_ext = (
            b"\x00\x00"
            + (len(host) + 5).to_bytes(2, "big")
            + (len(host) + 3).to_bytes(2, "big")
            + b"\x00"
            + len(host).to_bytes(2, "big")
            + host
        )
        extensions = (len(sni_ext)).to_bytes(2, "big") + sni_ext
        ch_body = b"\x03\x03" + b"\xee" * 32 + b"\x00" + b"\x00\x02\x00\x2f" + b"\x01\x00" + extensions
        tls_record = (
            b"\x16\x03\x01"
            + (len(ch_body) + 4).to_bytes(2, "big")
            + b"\x01\x00"
            + len(ch_body).to_bytes(2, "big")
            + ch_body
        )

        extracted = extract_tls_sni(tls_record)
        self.assertEqual(extracted, "secure-banking.corp")

        # Ingest as Scapy TCP payload on port 443
        pkt = IP(src="10.0.1.15", dst="104.21.45.1")/TCP(sport=52111, dport=443)/Raw(load=tls_record)
        self.engine._process_scapy_packet(pkt)

        status = self.engine.get_status()
        self.assertEqual(status.protocol_distribution.tls, 1)
        recent = self.engine.get_recent_packets()
        self.assertEqual(recent[0].protocol, "TLS")
        self.assertEqual(recent[0].tls_sni, "secure-banking.corp")

    def test_http_metadata_extraction(self):
        """Verifies HTTP method and URI extraction for plaintext HTTP."""
        raw_http = b"GET /api/v1/telemetry?sensor=primary HTTP/1.1\r\nHost: api.corp\r\n\r\n"
        method, path = extract_http_metadata(raw_http)
        self.assertEqual(method, "GET")
        self.assertEqual(path, "/api/v1/telemetry?sensor=primary")

        pkt = IP(src="10.0.1.2", dst="10.0.2.1")/TCP(sport=48123, dport=80)/Raw(load=raw_http)
        self.engine._process_scapy_packet(pkt)

        status = self.engine.get_status()
        self.assertEqual(status.protocol_distribution.http, 1)
        recent = self.engine.get_recent_packets()
        self.assertEqual(recent[0].protocol, "HTTP")
        self.assertEqual(recent[0].http_method, "GET")

    def test_ring_buffer_capacity(self):
        """Verifies ring buffer bounds respect max_recent_packets."""
        for i in range(25):
            pkt = IP(src=f"10.0.0.{i}", dst="10.0.0.1")/ICMP()
            self.engine._process_scapy_packet(pkt)

        recent = self.engine.get_recent_packets(limit=50)
        self.assertEqual(len(recent), 10, "Ring buffer must not exceed maxlen (10).")
        self.assertEqual(self.engine.get_status().total_packets, 25)


class TestFlowTracker(unittest.TestCase):

    def setUp(self):
        self.tracker = FlowTracker(idle_timeout_seconds=2.0, active_timeout_seconds=5.0, max_flows=5)

    def test_bidirectional_flow_aggregation(self):
        """Verifies reverse-direction packets map to the same flow ID and increment directional counts."""
        # Forward: Client -> Server
        f1 = self.tracker.process_packet("192.168.1.10", 49152, "10.0.0.5", 80, "TCP", 100, tcp_flags="S")
        self.assertEqual(f1.packets_in, 1)
        self.assertEqual(f1.packets_out, 0)
        self.assertEqual(f1.bytes_in, 100)

        # Reverse: Server -> Client
        f2 = self.tracker.process_packet("10.0.0.5", 80, "192.168.1.10", 49152, "TCP", 250, tcp_flags="SA")
        self.assertEqual(f1.id, f2.id, "Reverse direction must map to the same flow.")
        self.assertEqual(f2.packets_in, 1)
        self.assertEqual(f2.packets_out, 1)
        self.assertEqual(f2.bytes_in, 100)
        self.assertEqual(f2.bytes_out, 250)
        self.assertEqual(f2.total_packets, 2)
        self.assertEqual(f2.total_bytes, 350)
        self.assertEqual(f2.state, "ESTABLISHED")

    def test_flow_idle_expiration(self):
        """Verifies idle flows are swept after idle_timeout."""
        t0 = 1000.0
        self.tracker.process_packet("10.0.0.1", 1111, "10.0.0.2", 2222, "UDP", 50, packet_time=t0)
        self.assertEqual(self.tracker.get_flow_count(), 1)

        # Before timeout: not expired
        expired = self.tracker.expire_flows(current_time=t0 + 1.0)
        self.assertEqual(len(expired), 0)
        self.assertEqual(self.tracker.get_flow_count(), 1)

        # After timeout: swept
        expired = self.tracker.expire_flows(current_time=t0 + 2.5)
        self.assertEqual(len(expired), 1)
        self.assertEqual(self.tracker.get_flow_count(), 0)

    def test_memory_limit_eviction(self):
        """Verifies that exceeding max_flows evicts the oldest flow safely."""
        for i in range(5):
            self.tracker.process_packet(f"10.0.0.{i}", 1000 + i, "10.0.1.1", 80, "TCP", 64, packet_time=100.0 + i)

        self.assertEqual(self.tracker.get_flow_count(), 5)

        # Ingest 6th distinct flow -> triggers eviction of oldest
        self.tracker.process_packet("10.0.0.99", 9999, "10.0.1.1", 80, "TCP", 64, packet_time=200.0)
        self.assertEqual(self.tracker.get_flow_count(), 5)


class TestInterfaceDiscovery(unittest.TestCase):

    def test_interface_enumeration(self):
        """Verifies real host network interface discovery."""
        ifaces = get_network_interfaces()
        self.assertGreater(len(ifaces), 0, "Host must contain at least one network interface.")

        loopback_found = any(i.is_loopback for i in ifaces)
        self.assertTrue(loopback_found, "Loopback interface must be discovered.")

    def test_driver_diagnostics_structure(self):
        """Verifies diagnostic status returns valid platform fields."""
        diag = check_packet_capture_driver()
        self.assertIn(diag.platform.lower(), ["windows", "linux", "darwin"])
        self.assertIsInstance(diag.driver_installed, bool)
        self.assertIsInstance(diag.has_capture_permission, bool)

    def test_resolve_and_validate_interface(self):
        """Verifies valid interface resolves and invalid raises ValueError."""
        ifaces = get_network_interfaces()
        first_if = ifaces[0]
        resolved = resolve_and_validate_interface(first_if.name)
        self.assertEqual(resolved.id, first_if.id)

        with self.assertRaises(ValueError):
            resolve_and_validate_interface("non_existent_ghost_interface_999")


if __name__ == "__main__":
    unittest.main()

