"""
CrossGuard — Real-Time Packet Capture Engine
Orchestrates live network traffic capture using Scapy across TCP, UDP, DNS,
HTTP, TLS metadata, and ICMP protocols.
Provides non-blocking threaded lifecycle management (start, pause, resume, stop, status),
atomic counters, recent packet ring buffering, and bidirectional flow integration.
"""

import os
import time
import uuid
import threading
from collections import deque
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple, Callable, Any, Deque
from pydantic import BaseModel, Field

try:
    from scapy.all import sniff, IP, IPv6, TCP, UDP, ICMP, DNS, DNSQR, Raw, conf
    SCAPY_AVAILABLE = True
except Exception:
    SCAPY_AVAILABLE = False
    conf = None

from backend.core.logging import app_logger
from backend.collectors.interface_discovery import (
    NetworkInterfaceInfo,
    resolve_and_validate_interface,
    check_packet_capture_driver,
)
from backend.collectors.flow_tracker import FlowTracker, NetworkFlowRecord


# ---------------------------------------------------------------------------
# Data Models
# ---------------------------------------------------------------------------

class CapturedPacketMetadata(BaseModel):
    """Normalized metadata for an individual captured network packet."""
    id: str
    timestamp: str
    epoch_timestamp: float
    direction: str = "INGRESS"  # INGRESS, EGRESS, LOCAL
    source_ip: str
    source_port: Optional[int] = None
    dest_ip: str
    dest_port: Optional[int] = None
    protocol: str  # TCP, UDP, ICMP, DNS, HTTP, TLS
    length: int
    tcp_flags: Optional[str] = None
    dns_query: Optional[str] = None
    dns_qtype: Optional[str] = None
    tls_sni: Optional[str] = None
    http_method: Optional[str] = None
    http_path: Optional[str] = None
    summary: str


class ProtocolDistribution(BaseModel):
    """Aggregate packet count by protocol."""
    tcp: int = 0
    udp: int = 0
    icmp: int = 0
    dns: int = 0
    http: int = 0
    tls: int = 0
    other: int = 0


class CaptureStatus(BaseModel):
    """Current state and operational metrics of the packet capture engine."""
    state: str  # STOPPED, STARTING, RUNNING, PAUSED, ERROR
    session_id: Optional[str] = None
    interface_name: Optional[str] = None
    interface_description: Optional[str] = None
    started_at: Optional[str] = None
    uptime_seconds: float = 0.0
    total_packets: int = 0
    total_bytes: int = 0
    dropped_packets: int = 0
    packets_per_second: float = 0.0
    bytes_per_second: float = 0.0
    protocol_distribution: ProtocolDistribution = Field(default_factory=ProtocolDistribution)
    active_flows_count: int = 0
    error_message: Optional[str] = None


# ---------------------------------------------------------------------------
# Helper Parsers
# ---------------------------------------------------------------------------

def extract_tls_sni(payload: bytes) -> Optional[str]:
    """
    Safely extracts the Server Name Indication (SNI) from TLS ClientHello packets
    without decrypting payload content.
    """
    if len(payload) < 9 or payload[0] != 0x16 or payload[5] != 0x01:
        return None
    try:
        # Skip Record header (5 bytes), Handshake header (4 bytes), Version (2 bytes), Random (32 bytes)
        pos = 9 + 34
        if pos >= len(payload):
            return None
        session_id_len = payload[pos]
        pos += 1 + session_id_len
        if pos + 2 > len(payload):
            return None
        cipher_len = int.from_bytes(payload[pos:pos + 2], "big")
        pos += 2 + cipher_len
        if pos + 1 > len(payload):
            return None
        comp_len = payload[pos]
        pos += 1 + comp_len
        if pos + 2 > len(payload):
            return None
        ext_len = int.from_bytes(payload[pos:pos + 2], "big")
        pos += 2
        end_ext = min(pos + ext_len, len(payload))
        while pos + 4 <= end_ext:
            ext_type = int.from_bytes(payload[pos:pos + 2], "big")
            ext_data_len = int.from_bytes(payload[pos + 2:pos + 4], "big")
            pos += 4
            if ext_type == 0:  # Server Name Indication
                if pos + 5 <= len(payload):
                    sni_len = int.from_bytes(payload[pos + 3:pos + 5], "big")
                    return payload[pos + 5:pos + 5 + sni_len].decode("utf-8", errors="ignore")
            pos += ext_data_len
    except Exception:
        pass
    return None


def extract_http_metadata(payload: bytes) -> Tuple[Optional[str], Optional[str]]:
    """
    Extracts HTTP method and path for unencrypted HTTP Layer-7 requests.
    """
    methods = (b"GET ", b"POST ", b"PUT ", b"DELETE ", b"HEAD ", b"OPTIONS ", b"PATCH ")
    for m in methods:
        if payload.startswith(m):
            try:
                line = payload.split(b"\r\n", 1)[0].decode("utf-8", errors="ignore")
                parts = line.split(" ")
                if len(parts) >= 2:
                    return parts[0], parts[1][:128]
            except Exception:
                pass
            break
    return None, None


# ---------------------------------------------------------------------------
# Packet Capture Engine
# ---------------------------------------------------------------------------

class PacketCaptureEngine:
    """
    Core engine managing packet capture threads, parsing network layers,
    tracking connection flows, and streaming telemetry to subscribers.
    """

    def __init__(self, max_recent_packets: int = 500):
        self.max_recent_packets = max_recent_packets
        self._lock = threading.Lock()

        # Engine State
        self._state: str = "STOPPED"
        self._active_interface: Optional[NetworkInterfaceInfo] = None
        self._active_session_id: Optional[str] = None
        self._started_at_ts: Optional[float] = None
        self._started_at_iso: Optional[str] = None
        self._last_error: Optional[str] = None
        self._bpf_filter: Optional[str] = None

        # Threading signals
        self._stop_event = threading.Event()
        self._pause_event = threading.Event()
        self._worker_thread: Optional[threading.Thread] = None

        # Flow tracker
        self.flow_tracker = FlowTracker(
            idle_timeout_seconds=60.0,
            active_timeout_seconds=300.0,
            max_flows=10000,
        )

        # Ring buffer for recent packets
        self._recent_packets: Deque[CapturedPacketMetadata] = deque(maxlen=max_recent_packets)

        # Atomic counters
        self._total_packets: int = 0
        self._total_bytes: int = 0
        self._dropped_packets: int = 0
        self._proto_tcp: int = 0
        self._proto_udp: int = 0
        self._proto_icmp: int = 0
        self._proto_dns: int = 0
        self._proto_http: int = 0
        self._proto_tls: int = 0
        self._proto_other: int = 0

        # Rate tracking
        self._last_rate_calc_time: float = time.time()
        self._last_rate_packets: int = 0
        self._last_rate_bytes: int = 0
        self._current_pps: float = 0.0
        self._current_bps: float = 0.0

        # Subscriber callbacks
        self._packet_callbacks: List[Callable[[CapturedPacketMetadata], None]] = []
        self._flow_callbacks: List[Callable[[NetworkFlowRecord], None]] = []

    def register_packet_callback(self, callback: Callable[[CapturedPacketMetadata], None]):
        """Registers a listener called on every processed packet."""
        if callback not in self._packet_callbacks:
            self._packet_callbacks.append(callback)

    def register_flow_callback(self, callback: Callable[[NetworkFlowRecord], None]):
        """Registers a listener called when a flow is created or updated."""
        if callback not in self._flow_callbacks:
            self._flow_callbacks.append(callback)

    def start(self, interface_identifier: str, bpf_filter: Optional[str] = None) -> CaptureStatus:
        """
        Starts the packet capture engine on the selected interface.
        Guarantees that duplicate capture workers cannot be launched.
        """
        with self._lock:
            if self._state in ("RUNNING", "PAUSED", "STARTING"):
                raise RuntimeError(
                    f"Capture engine is already active on interface '{self._active_interface.name if self._active_interface else 'unknown'}'."
                )

            # Resolve and validate interface
            iface_info = resolve_and_validate_interface(interface_identifier)
            diag = check_packet_capture_driver()

            # Verify driver and permissions
            if not diag.driver_installed:
                raise PermissionError(diag.status_summary)

            self._active_interface = iface_info
            self._bpf_filter = bpf_filter
            self._active_session_id = f"CAP-{uuid.uuid4().hex[:8]}"
            now = time.time()
            self._started_at_ts = now
            self._started_at_iso = datetime.fromtimestamp(now, timezone.utc).isoformat() + "Z"
            self._last_error = None

            # Reset counters
            self._total_packets = 0
            self._total_bytes = 0
            self._dropped_packets = 0
            self._proto_tcp = 0
            self._proto_udp = 0
            self._proto_icmp = 0
            self._proto_dns = 0
            self._proto_http = 0
            self._proto_tls = 0
            self._proto_other = 0
            self._recent_packets.clear()
            self.flow_tracker.clear()

            self._stop_event.clear()
            self._pause_event.clear()
            self._state = "STARTING"

        # Spawn background capture worker
        self._worker_thread = threading.Thread(
            target=self._capture_worker,
            args=(self._active_interface.scapy_name, self._bpf_filter),
            name=f"CaptureWorker-{self._active_session_id}",
            daemon=True,
        )
        self._worker_thread.start()

        # Brief spin to ensure thread launched cleanly
        time.sleep(0.05)
        with self._lock:
            if self._state == "STARTING":
                self._state = "RUNNING"
            return self._get_status_unlocked()

    def pause(self) -> CaptureStatus:
        """Pauses packet ingestion without stopping the capture worker."""
        with self._lock:
            if self._state != "RUNNING":
                raise RuntimeError(f"Cannot pause capture: engine is currently in '{self._state}' state.")
            self._pause_event.set()
            self._state = "PAUSED"
            app_logger.info("Packet capture engine PAUSED.")
            return self._get_status_unlocked()

    def resume(self) -> CaptureStatus:
        """Resumes packet ingestion on the paused interface."""
        with self._lock:
            if self._state != "PAUSED":
                raise RuntimeError(f"Cannot resume capture: engine is in '{self._state}' state, not PAUSED.")
            self._pause_event.clear()
            self._state = "RUNNING"
            app_logger.info("Packet capture engine RESUMED.")
            return self._get_status_unlocked()

    def stop(self) -> CaptureStatus:
        """Stops the capture worker cleanly and flushes final telemetry."""
        worker = None
        with self._lock:
            if self._state == "STOPPED":
                return self._get_status_unlocked()

            self._stop_event.set()
            self._pause_event.clear()
            worker = self._worker_thread

        if worker and worker.is_alive():
            worker.join(timeout=3.0)

        with self._lock:
            self._state = "STOPPED"
            self._worker_thread = None
            app_logger.info(
                f"Packet capture engine STOPPED. Total: {self._total_packets} packets, {self._total_bytes} bytes."
            )
            return self._get_status_unlocked()

    def get_status(self) -> CaptureStatus:
        """Returns a thread-safe snapshot of the current capture status and counters."""
        with self._lock:
            return self._get_status_unlocked()

    def _get_status_unlocked(self) -> CaptureStatus:
        now = time.time()
        uptime = round(now - self._started_at_ts, 2) if self._started_at_ts and self._state != "STOPPED" else 0.0

        # Periodic rate calculation (every 1 second)
        delta_time = now - self._last_rate_calc_time
        if delta_time >= 1.0:
            self._current_pps = round((self._total_packets - self._last_rate_packets) / delta_time, 1)
            self._current_bps = round((self._total_bytes - self._last_rate_bytes) / delta_time, 1)
            self._last_rate_calc_time = now
            self._last_rate_packets = self._total_packets
            self._last_rate_bytes = self._total_bytes

        return CaptureStatus(
            state=self._state,
            session_id=self._active_session_id,
            interface_name=self._active_interface.name if self._active_interface else None,
            interface_description=self._active_interface.description if self._active_interface else None,
            started_at=self._started_at_iso,
            uptime_seconds=uptime,
            total_packets=self._total_packets,
            total_bytes=self._total_bytes,
            dropped_packets=self._dropped_packets,
            packets_per_second=max(0.0, self._current_pps),
            bytes_per_second=max(0.0, self._current_bps),
            protocol_distribution=ProtocolDistribution(
                tcp=self._proto_tcp,
                udp=self._proto_udp,
                icmp=self._proto_icmp,
                dns=self._proto_dns,
                http=self._proto_http,
                tls=self._proto_tls,
                other=self._proto_other,
            ),
            active_flows_count=self.flow_tracker.get_flow_count(),
            error_message=self._last_error,
        )

    def get_recent_packets(self, limit: int = 100) -> List[CapturedPacketMetadata]:
        """Returns the most recent captured packet records in reverse chronological order."""
        with self._lock:
            items = list(self._recent_packets)
            items.reverse()
            return items[:limit]

    def _capture_worker(self, scapy_iface: str, bpf_filter: Optional[str]):
        """
        Background worker executing Scapy packet sniffing.
        Catches and reports permission issues, driver errors, or interface disappearances.
        """
        app_logger.info(f"Packet capture worker thread initiated on interface: {scapy_iface}")
        try:
            while not self._stop_event.is_set():
                if self._pause_event.is_set():
                    time.sleep(0.1)
                    continue

                # Run short sniffing interval so loop can evaluate stop and pause signals
                sniff(
                    iface=scapy_iface,
                    filter=bpf_filter if bpf_filter else None,
                    prn=self._process_scapy_packet,
                    stop_filter=lambda p: self._stop_event.is_set() or self._pause_event.is_set(),
                    store=False,
                    timeout=1.0,
                )

        except PermissionError as pe:
            err_msg = f"Capture permission denied on '{scapy_iface}': {pe}"
            app_logger.error(err_msg)
            with self._lock:
                self._state = "ERROR"
                self._last_error = err_msg
        except OSError as oe:
            # Common on Windows when Npcap is in Admin-only mode
            err_msg = f"OS capture error on '{scapy_iface}': {oe}"
            app_logger.error(err_msg)
            with self._lock:
                self._state = "ERROR"
                self._last_error = (
                    "Capture failed: Administrator privileges or 'npcap-users' group membership "
                    "are required to capture packets using Npcap in Admin-only Mode."
                )
        except Exception as ex:
            err_msg = f"Unexpected capture exception on '{scapy_iface}': {ex}"
            app_logger.error(err_msg)
            with self._lock:
                self._state = "ERROR"
                self._last_error = err_msg
        finally:
            app_logger.info(f"Packet capture worker thread terminated for interface: {scapy_iface}")

    def ingest_simulated_packet(self, pkt):
        """
        Ingests a Scapy packet generated by the authorized SimulationLabManager
        when raw-socket sniffing is unavailable (e.g. unprivileged containers).
        Runs full Scapy dissection, flow tracking, NIDS evaluation, and WebSocket dispatch.
        """
        with self._lock:
            if not self._active_session_id:
                self._active_session_id = "SIM-LAB"
            if not self._started_at_ts:
                self._started_at_ts = time.time()
                self._started_at_iso = datetime.now(timezone.utc).isoformat() + "Z"
        self._dissect_and_dispatch(pkt)

    def _process_scapy_packet(self, pkt):
        """
        Dissects a raw Scapy packet into normalized metadata, updates counters,
        passes data to the flow tracker, and dispatches callbacks.
        """
        if self._pause_event.is_set() or self._stop_event.is_set():
            return
        self._dissect_and_dispatch(pkt)

    def _dissect_and_dispatch(self, pkt):
        """Shared packet dissection, flow aggregation, and NIDS/WebSocket dispatch."""

        try:
            pkt_time = float(getattr(pkt, "time", time.time()))
            pkt_iso = datetime.fromtimestamp(pkt_time, timezone.utc).isoformat() + "Z"
            pkt_len = len(pkt)

            src_ip = "0.0.0.0"
            dst_ip = "0.0.0.0"
            proto = "OTHER"
            src_port = None
            dst_port = None
            tcp_flags = None
            dns_query = None
            dns_qtype = None
            tls_sni = None
            http_method = None
            http_path = None

            # Layer 3: IPv4 / IPv6
            if IP in pkt:
                src_ip = pkt[IP].src
                dst_ip = pkt[IP].dst
            elif IPv6 in pkt:
                src_ip = pkt[IPv6].src
                dst_ip = pkt[IPv6].dst

            # Layer 4 & Layer 7 Dissection
            raw_payload = b""
            if Raw in pkt:
                raw_payload = bytes(pkt[Raw].load)

            if TCP in pkt:
                proto = "TCP"
                src_port = int(pkt[TCP].sport)
                dst_port = int(pkt[TCP].dport)
                tcp_flags = pkt[TCP].sprintf("%TCP.flags%")

                # Check TLS
                if src_port == 443 or dst_port == 443:
                    sni = extract_tls_sni(raw_payload)
                    if sni:
                        proto = "TLS"
                        tls_sni = sni
                    else:
                        proto = "TLS" if raw_payload and raw_payload.startswith(b"\x16\x03") else "TCP"

                # Check HTTP
                if proto == "TCP" and (src_port in (80, 8080, 3000, 5000) or dst_port in (80, 8080, 3000, 5000)):
                    m, p = extract_http_metadata(raw_payload)
                    if m:
                        proto = "HTTP"
                        http_method = m
                        http_path = p

            elif UDP in pkt:
                proto = "UDP"
                src_port = int(pkt[UDP].sport)
                dst_port = int(pkt[UDP].dport)

                # Check DNS
                if DNS in pkt and getattr(pkt[DNS], "qd", None):
                    proto = "DNS"
                    qname = getattr(pkt[DNS].qd, "qname", b"")
                    if isinstance(qname, bytes):
                        dns_query = qname.decode("utf-8", errors="ignore").rstrip(".")
                    dns_qtype = str(getattr(pkt[DNS].qd, "qtype", ""))

            elif ICMP in pkt:
                proto = "ICMP"

            # Determine direction relative to local host interfaces
            direction = "INGRESS"
            if self._active_interface:
                if src_ip in self._active_interface.ipv4_addresses or src_ip in self._active_interface.ipv6_addresses:
                    direction = "EGRESS"
                elif dst_ip in self._active_interface.ipv4_addresses or dst_ip in self._active_interface.ipv6_addresses:
                    direction = "INGRESS"
                elif src_ip.startswith("127.") or src_ip == "::1":
                    direction = "LOCAL"

            # Summary formulation
            summary = f"{proto} {src_ip}:{src_port} -> {dst_ip}:{dst_port}" if src_port else f"{proto} {src_ip} -> {dst_ip}"
            if dns_query:
                summary += f" [DNS Query: {dns_query}]"
            elif tls_sni:
                summary += f" [TLS SNI: {tls_sni}]"
            elif http_method:
                summary += f" [{http_method} {http_path}]"

            pkt_meta = CapturedPacketMetadata(
                id=f"PKT-{uuid.uuid4().hex[:8]}",
                timestamp=pkt_iso,
                epoch_timestamp=pkt_time,
                direction=direction,
                source_ip=src_ip,
                source_port=src_port,
                dest_ip=dst_ip,
                dest_port=dst_port,
                protocol=proto,
                length=pkt_len,
                tcp_flags=tcp_flags,
                dns_query=dns_query,
                dns_qtype=dns_qtype,
                tls_sni=tls_sni,
                http_method=http_method,
                http_path=http_path,
                summary=summary,
            )

            # Update atomic counters and ring buffer
            with self._lock:
                self._total_packets += 1
                self._total_bytes += pkt_len
                if proto == "TCP":
                    self._proto_tcp += 1
                elif proto == "UDP":
                    self._proto_udp += 1
                elif proto == "ICMP":
                    self._proto_icmp += 1
                elif proto == "DNS":
                    self._proto_dns += 1
                elif proto == "HTTP":
                    self._proto_http += 1
                elif proto == "TLS":
                    self._proto_tls += 1
                else:
                    self._proto_other += 1

                self._recent_packets.append(pkt_meta)

            # Update flow tracker (5-tuple bidirectional aggregation)
            if src_port is not None and dst_port is not None:
                flow = self.flow_tracker.process_packet(
                    src_ip=src_ip,
                    src_port=src_port,
                    dst_ip=dst_ip,
                    dst_port=dst_port,
                    proto=proto,
                    packet_len=pkt_len,
                    tcp_flags=tcp_flags,
                    session_id=self._active_session_id,
                    packet_time=pkt_time,
                )
                for f_cb in self._flow_callbacks:
                    try:
                        f_cb(flow)
                    except Exception:
                        pass

            # Dispatch packet callbacks
            for p_cb in self._packet_callbacks:
                try:
                    p_cb(pkt_meta)
                except Exception:
                    pass

        except Exception as e:
            app_logger.debug(f"Error parsing captured packet: {e}")
            with self._lock:
                self._dropped_packets += 1


# Global capture engine singleton
capture_engine = PacketCaptureEngine()


def _dispatch_to_detection_engine(pkt_meta: CapturedPacketMetadata):
    """Bridges captured packets directly to the Stage 3 intrusion detection engine."""
    try:
        from backend.detection.engine import detection_engine
        detection_engine.process_packet(pkt_meta.model_dump())
    except Exception as e:
        app_logger.debug(f"Detection engine dispatch error: {e}")


def _dispatch_flow_to_detection_engine(flow: NetworkFlowRecord):
    """Bridges updated flows directly to the Stage 3 intrusion detection engine."""
    try:
        from backend.detection.engine import detection_engine
        detection_engine.process_flow(flow.model_dump())
    except Exception as e:
        app_logger.debug(f"Detection engine flow dispatch error: {e}")


capture_engine.register_packet_callback(_dispatch_to_detection_engine)
capture_engine.register_flow_callback(_dispatch_flow_to_detection_engine)


