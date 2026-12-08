"""
CrossGuard — Distributed Traffic Pattern Detection Rule (Rule C)
Monitors multiple distinct source addresses directing concentrated traffic
toward a single destination IP.
Distinguishes suspected distributed traffic patterns from confirmed attacks,
clearly labeling findings based strictly on observed network metrics.
"""

import time
from collections import deque, defaultdict
from typing import Optional, Dict, Any, List, Set

from backend.detection.rules.base import BaseRule
from backend.detection.models import DetectionEvent


class DistributedTrafficDetectionRule(BaseRule):
    """
    Identifies multiple concurrent source IP addresses transmitting high aggregate volumes
    toward a common destination host within a sliding time window.
    """

    def __init__(
        self,
        rule_id: str = "RULE-DDOS-001",
        name: str = "Distributed Traffic: Multi-Source Traffic Concentration",
        severity: str = "HIGH",
        enabled: bool = True,
        cooldown_seconds: float = 45.0,
        min_sources_threshold: int = 4,           # At least 4 distinct sources
        aggregate_packets_threshold: int = 100,    # Total packets to the destination
        window_seconds: float = 8.0,
    ):
        super().__init__(
            rule_id=rule_id,
            name=name,
            detection_type="distributed_traffic",
            description="Multi-source traffic concentration: multiple distinct IP addresses directing high aggregate volume toward a single destination.",
            severity=severity,
            enabled=enabled,
            mitre_id="T1498.001",
            mitre_tactic="Impact",
            cooldown_seconds=cooldown_seconds,
            parameters={
                "min_sources_threshold": min_sources_threshold,
                "aggregate_packets_threshold": aggregate_packets_threshold,
                "window_seconds": window_seconds,
            },
        )
        # Tracking: dst_ip -> deque of (timestamp, src_ip, length, proto)
        self._target_history: Dict[str, deque] = defaultdict(deque)

    def evaluate_packet(self, packet: Dict[str, Any]) -> Optional[DetectionEvent]:
        if not self.enabled:
            return None

        src_ip = packet.get("source_ip")
        dst_ip = packet.get("dest_ip")
        dst_port = packet.get("dest_port")
        proto = packet.get("protocol", "OTHER").upper()
        pkt_len = int(packet.get("length", 64))

        if not src_ip or not dst_ip or src_ip == "0.0.0.0" or dst_ip == "0.0.0.0":
            return None

        now = float(packet.get("epoch_timestamp", time.time()))
        window = float(self.parameters.get("window_seconds", 8.0))
        min_sources = int(self.parameters.get("min_sources_threshold", 4))
        agg_pkts = int(self.parameters.get("aggregate_packets_threshold", 100))

        # Check memory bounds
        if len(self._target_history) > self.max_tracked_entities:
            self._prune_history(now, window)

        hist = self._target_history[dst_ip]
        hist.append((now, src_ip, pkt_len, proto))

        # Prune old samples
        while hist and (now - hist[0][0]) > window:
            hist.popleft()

        if len(hist) < agg_pkts:
            return None

        # Count distinct sources in the current window
        sources_seen: Set[str] = {item[1] for item in hist}
        if len(sources_seen) >= min_sources:
            cooldown_key = f"distributed:{dst_ip}"
            if not self.is_in_cooldown(cooldown_key, now):
                self.mark_cooldown(cooldown_key, now)

                total_bytes = sum(item[2] for item in hist)
                duration = max(now - hist[0][0], 0.1)
                aggregate_pps = len(hist) / duration

                # Per-source breakdown for evidence
                source_counts: Dict[str, int] = defaultdict(int)
                for item in hist:
                    source_counts[item[1]] += 1
                top_sources = sorted(source_counts.items(), key=lambda x: x[1], reverse=True)[:5]

                return self.create_event(
                    source_ip="MULTIPLE_SOURCES",
                    destination_ip=dst_ip,
                    destination_port=dst_port,
                    protocol=proto,
                    custom_severity="HIGH",
                    custom_description=(
                        f"Suspected distributed traffic pattern: {len(sources_seen)} distinct source addresses "
                        f"directed {len(hist)} packets ({(total_bytes / 1024):.1f} KB, {aggregate_pps:.1f} pps) "
                        f"toward target {dst_ip} within {duration:.1f}s. "
                        f"[Note: Flagged as suspected distributed traffic concentration based on multi-source ingress; "
                        f"correlation with external C2 or botnet telemetry is required for confirmed DDoS classification]."
                    ),
                    observed_features={
                        "distinct_source_count": len(sources_seen),
                        "total_packet_count": len(hist),
                        "total_bytes": total_bytes,
                        "aggregate_pps": round(aggregate_pps, 2),
                        "time_window_seconds": round(duration, 2),
                        "top_contributing_sources": [{"ip": ip, "packets": cnt} for ip, cnt in top_sources],
                        "classification_confidence": "SUSPECTED_DISTRIBUTED_CONCENTRATION",
                    },
                    triggering_threshold={
                        "min_sources_threshold": min_sources,
                        "aggregate_packets_threshold": agg_pkts,
                        "window_seconds": window,
                    },
                    evidence_references=[
                        f"target={dst_ip}",
                        f"sources={len(sources_seen)}",
                        f"packets={len(hist)}",
                        f"top_contributor={top_sources[0][0] if top_sources else 'N/A'}",
                    ],
                    timestamp=now,
                )

        return None

    def _prune_history(self, now: float, window: float):
        stale = []
        for dst, hist in self._target_history.items():
            while hist and (now - hist[0][0]) > window:
                hist.popleft()
            if not hist:
                stale.append(dst)
        for dst in stale:
            self._target_history.pop(dst, None)

    def reset_state(self):
        super().reset_state()
        self._target_history.clear()

