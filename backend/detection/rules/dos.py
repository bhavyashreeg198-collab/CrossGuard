"""
CrossGuard — Denial of Service (DoS) Detection Rule (Rule B)
Monitors packet rates, byte rates, and connection frequency directed toward a destination.
Detects volumetric floods, TCP SYN floods, UDP floods, and ICMP floods.
Applies deduplication, rate smoothing, and cooldown controls.
"""

import time
from collections import deque, defaultdict
from typing import Optional, Dict, Any, List

from backend.detection.rules.base import BaseRule
from backend.detection.models import DetectionEvent


class DosDetectionRule(BaseRule):
    """
    Identifies single-source or concentrated traffic directed toward a target host
    at rates exceeding normal operational thresholds.
    """

    def __init__(
        self,
        rule_id: str = "RULE-DOS-001",
        name: str = "Denial of Service: Volumetric & State Exhaustion Flood Detection",
        severity: str = "HIGH",
        enabled: bool = True,
        cooldown_seconds: float = 30.0,
        packet_rate_threshold: int = 80,         # packets per second directed at target
        byte_rate_threshold: int = 500_000,       # bytes per second (500 KB/s)
        window_seconds: float = 3.0,
        syn_ratio_threshold: float = 0.80,        # >80% SYN flags indicating SYN flood
    ):
        super().__init__(
            rule_id=rule_id,
            name=name,
            detection_type="dos",
            description="Abnormally high packet arrival rate or bandwidth surge targeting a network endpoint.",
            severity=severity,
            enabled=enabled,
            mitre_id="T1498",
            mitre_tactic="Impact",
            cooldown_seconds=cooldown_seconds,
            parameters={
                "packet_rate_threshold": packet_rate_threshold,
                "byte_rate_threshold": byte_rate_threshold,
                "window_seconds": window_seconds,
                "syn_ratio_threshold": syn_ratio_threshold,
            },
        )
        # Tracking: (src_ip, dst_ip) -> deque of (timestamp, length, proto, is_syn)
        self._traffic_history: Dict[str, deque] = defaultdict(deque)

    def evaluate_packet(self, packet: Dict[str, Any]) -> Optional[DetectionEvent]:
        if not self.enabled:
            return None

        src_ip = packet.get("source_ip")
        dst_ip = packet.get("dest_ip")
        dst_port = packet.get("dest_port")
        proto = packet.get("protocol", "OTHER").upper()
        pkt_len = int(packet.get("length", 64))
        tcp_flags = packet.get("tcp_flags") or ""

        if not src_ip or not dst_ip or src_ip == "0.0.0.0" or dst_ip == "0.0.0.0":
            return None

        now = float(packet.get("epoch_timestamp", time.time()))
        window = float(self.parameters.get("window_seconds", 3.0))
        pkt_thresh = int(self.parameters.get("packet_rate_threshold", 80))
        byte_thresh = int(self.parameters.get("byte_rate_threshold", 500_000))
        syn_ratio = float(self.parameters.get("syn_ratio_threshold", 0.80))

        # Check memory bounds
        if len(self._traffic_history) > self.max_tracked_entities:
            self._prune_history(now, window)

        pair_key = f"{src_ip}->{dst_ip}"
        is_syn = (proto == "TCP" and "S" in tcp_flags and "A" not in tcp_flags)

        hist = self._traffic_history[pair_key]
        hist.append((now, pkt_len, proto, is_syn))

        # Prune old samples
        while hist and (now - hist[0][0]) > window:
            hist.popleft()

        duration = max(now - hist[0][0], 0.1) if len(hist) > 1 else window
        count = len(hist)
        pps = count / duration

        # Require a minimum sample count (at least 10 packets) before evaluating flood conditions
        min_packets = max(10, min(pkt_thresh, 15))
        if count >= min_packets and count >= (pkt_thresh * min(window, duration)):
            total_bytes = sum(item[1] for item in hist)
            bps = (total_bytes * 8) / duration
            syn_count = sum(1 for item in hist if item[3])
            icmp_count = sum(1 for item in hist if item[2] == "ICMP")
            udp_count = sum(1 for item in hist if item[2] == "UDP")

            flood_type = "Volumetric Packet Surge"
            severity = "HIGH"
            rule_tactic = "Impact"

            if (syn_count / count) >= syn_ratio and syn_count >= 8:
                flood_type = "TCP SYN Flood State Exhaustion"
                severity = "CRITICAL"
            elif (udp_count / count) >= 0.85 and udp_count >= 8:
                flood_type = "UDP Volumetric Flood"
                severity = "HIGH"
            elif (icmp_count / count) >= 0.85 and icmp_count >= 8:
                flood_type = "ICMP Ping Flood"
                severity = "HIGH"
            elif bps >= (byte_thresh * 8):
                flood_type = "Bandwidth Saturation Flood"
                severity = "CRITICAL"

            cooldown_key = f"dos:{src_ip}:{dst_ip}"
            if not self.is_in_cooldown(cooldown_key, now):
                self.mark_cooldown(cooldown_key, now)
                return self.create_event(
                    source_ip=src_ip,
                    destination_ip=dst_ip,
                    destination_port=dst_port,
                    protocol=proto,
                    custom_severity=severity,
                    custom_description=(
                        f"{flood_type} detected: Source {src_ip} generated {count} packets "
                        f"({pps:.1f} pps, {(total_bytes / 1024):.1f} KB) directed at {dst_ip} within {duration:.1f}s."
                    ),
                    observed_features={
                        "attack_subclass": flood_type,
                        "packet_count": count,
                        "packets_per_second": round(pps, 2),
                        "total_bytes": total_bytes,
                        "bits_per_second": round(bps, 2),
                        "syn_packets": syn_count,
                        "udp_packets": udp_count,
                        "icmp_packets": icmp_count,
                        "duration_seconds": round(duration, 2),
                    },
                    triggering_threshold={
                        "packet_rate_threshold": pkt_thresh,
                        "byte_rate_threshold": byte_thresh,
                        "window_seconds": window,
                    },
                    evidence_references=[
                        f"pps={round(pps, 1)}",
                        f"pkts={count}",
                        f"bytes={total_bytes}",
                        f"flood_type={flood_type}",
                    ],
                    timestamp=now,
                )

        return None

    def _prune_history(self, now: float, window: float):
        stale = []
        for k, hist in self._traffic_history.items():
            while hist and (now - hist[0][0]) > window:
                hist.popleft()
            if not hist:
                stale.append(k)
        for k in stale:
            self._traffic_history.pop(k, None)

    def reset_state(self):
        super().reset_state()
        self._traffic_history.clear()

