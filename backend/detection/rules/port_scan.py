"""
CrossGuard — Port Scan Detection Rule (Rule A)
Tracks unique destination ports contacted by a source IP within sliding time windows.
Identifies vertical sweeps, horizontal sweeps, and stealth probing.
Avoids false alarms from ordinary web browsing and client connection pools.
"""

import time
from collections import deque, defaultdict
from typing import Optional, Dict, Any, List, Set, Tuple

from backend.detection.rules.base import BaseRule
from backend.detection.models import DetectionEvent


class PortScanDetectionRule(BaseRule):
    """
    Detects port reconnaissance activities:
    - Vertical Port Scan: A single source probing >= threshold distinct ports on a single target IP.
    - Horizontal Port Sweep: A single source probing the same port across >= threshold distinct target IPs.
    - Distributed / Fast Sweep: A single source contacting >= threshold distinct ports across any destinations.
    """

    def __init__(
        self,
        rule_id: str = "RULE-SCAN-001",
        name: str = "Reconnaissance: Port Probing & Sweep Detection",
        severity: str = "MEDIUM",
        enabled: bool = True,
        cooldown_seconds: float = 30.0,
        port_threshold: int = 15,
        host_threshold: int = 10,
        window_seconds: float = 10.0,
    ):
        super().__init__(
            rule_id=rule_id,
            name=name,
            detection_type="port_scan",
            description="Rapid connection attempts across multiple ports or hosts indicative of network reconnaissance.",
            severity=severity,
            enabled=enabled,
            mitre_id="T1046",
            mitre_tactic="Reconnaissance",
            cooldown_seconds=cooldown_seconds,
            parameters={
                "port_threshold": port_threshold,
                "host_threshold": host_threshold,
                "window_seconds": window_seconds,
            },
        )
        # Tracking structure: src_ip -> deque of (timestamp, dst_ip, dst_port, tcp_flags)
        self._history: Dict[str, deque] = defaultdict(deque)

    def evaluate_packet(self, packet: Dict[str, Any]) -> Optional[DetectionEvent]:
        if not self.enabled:
            return None

        proto = packet.get("protocol", "").upper()
        if proto not in ("TCP", "UDP"):
            return None

        src_ip = packet.get("source_ip")
        dst_ip = packet.get("dest_ip")
        dst_port = packet.get("dest_port")
        tcp_flags = packet.get("tcp_flags") or ""

        if not src_ip or not dst_ip or dst_port is None:
            return None

        # For TCP, scanning recon predominantly uses SYN, NULL, FIN, or Xmas probes.
        # Ignore pure ACK responses or established stream data packets unless SYN/FIN/RST is present
        if proto == "TCP":
            # If it's a standard data packet with only ACK/PSH (and not SYN or probe), skip adding to scan window
            if tcp_flags in ("A", "PA", "AP", "FA"):
                return None

        now = float(packet.get("epoch_timestamp", time.time()))
        window = float(self.parameters.get("window_seconds", 10.0))
        port_thresh = int(self.parameters.get("port_threshold", 15))
        host_thresh = int(self.parameters.get("host_threshold", 10))

        # Check memory bounds
        if len(self._history) > self.max_tracked_entities:
            self._prune_history(now, window)

        hist = self._history[src_ip]
        hist.append((now, dst_ip, dst_port, tcp_flags))

        # Prune old entries for this src_ip
        while hist and (now - hist[0][0]) > window:
            hist.popleft()

        if not hist:
            return None

        # Analyze current window
        unique_ports: Set[int] = set()
        ports_per_target: Dict[str, Set[int]] = defaultdict(set)
        targets_per_port: Dict[int, Set[str]] = defaultdict(set)

        for _, t_dst, t_port, _ in hist:
            unique_ports.add(t_port)
            ports_per_target[t_dst].add(t_port)
            targets_per_port[t_port].add(t_dst)

        # Check 1: Vertical Port Scan (single target, multiple ports)
        for target, target_ports in ports_per_target.items():
            if len(target_ports) >= port_thresh:
                cooldown_key = f"vertical_scan:{src_ip}:{target}"
                if not self.is_in_cooldown(cooldown_key, now):
                    self.mark_cooldown(cooldown_key, now)
                    return self.create_event(
                        source_ip=src_ip,
                        destination_ip=target,
                        destination_port=dst_port,
                        protocol=proto,
                        custom_description=(
                            f"Vertical port scan detected: Source {src_ip} probed {len(target_ports)} "
                            f"unique ports on target {target} within {window}s."
                        ),
                        custom_severity="HIGH" if len(target_ports) >= (port_thresh * 2) else "MEDIUM",
                        observed_features={
                            "scan_type": "vertical_port_scan",
                            "unique_ports_count": len(target_ports),
                            "sample_ports": sorted(list(target_ports))[:10],
                            "time_window_seconds": window,
                            "probe_protocol": proto,
                        },
                        triggering_threshold={
                            "port_threshold": port_thresh,
                            "window_seconds": window,
                        },
                        evidence_references=[
                            f"pkt_count={len(hist)}",
                            f"ports_sampled={sorted(list(target_ports))[:5]}",
                            f"target={target}",
                        ],
                        timestamp=now,
                    )

        # Check 2: Horizontal Port Sweep (same port probed across multiple targets)
        for port, targets in targets_per_port.items():
            if len(targets) >= host_thresh:
                cooldown_key = f"horizontal_sweep:{src_ip}:{port}"
                if not self.is_in_cooldown(cooldown_key, now):
                    self.mark_cooldown(cooldown_key, now)
                    return self.create_event(
                        source_ip=src_ip,
                        destination_ip=dst_ip,
                        destination_port=port,
                        protocol=proto,
                        custom_description=(
                            f"Horizontal port sweep detected: Source {src_ip} probed port {port} "
                            f"across {len(targets)} unique target hosts within {window}s."
                        ),
                        custom_severity="HIGH" if len(targets) >= (host_thresh * 2) else "MEDIUM",
                        observed_features={
                            "scan_type": "horizontal_port_sweep",
                            "target_hosts_count": len(targets),
                            "sample_hosts": list(targets)[:10],
                            "scanned_port": port,
                            "time_window_seconds": window,
                        },
                        triggering_threshold={
                            "host_threshold": host_thresh,
                            "window_seconds": window,
                        },
                        evidence_references=[
                            f"scanned_port={port}",
                            f"hosts_contacted={len(targets)}",
                        ],
                        timestamp=now,
                    )

        # Check 3: General Network Port Sweep (diverse ports across multiple target hosts)
        if len(unique_ports) >= port_thresh and len(ports_per_target) > 1:
            cooldown_key = f"general_scan:{src_ip}"
            if not self.is_in_cooldown(cooldown_key, now):
                self.mark_cooldown(cooldown_key, now)
                return self.create_event(
                    source_ip=src_ip,
                    destination_ip=dst_ip,
                    destination_port=dst_port,
                    protocol=proto,
                    custom_description=(
                        f"Distributed port reconnaissance: Source {src_ip} contacted {len(unique_ports)} "
                        f"distinct ports across the network within {window}s."
                    ),
                    custom_severity="MEDIUM",
                    observed_features={
                        "scan_type": "network_port_sweep",
                        "unique_ports_count": len(unique_ports),
                        "time_window_seconds": window,
                    },
                    triggering_threshold={
                        "port_threshold": port_thresh,
                        "window_seconds": window,
                    },
                    evidence_references=[
                        f"unique_ports={len(unique_ports)}",
                    ],
                    timestamp=now,
                )

        return None

    def _prune_history(self, now: float, window: float):
        """Prunes stale history entries to prevent unbounded RAM growth."""
        stale_ips = []
        for s_ip, hist in self._history.items():
            while hist and (now - hist[0][0]) > window:
                hist.popleft()
            if not hist:
                stale_ips.append(s_ip)
        for s_ip in stale_ips:
            self._history.pop(s_ip, None)

    def reset_state(self):
        super().reset_state()
        self._history.clear()

