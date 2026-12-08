"""
CrossGuard — Brute-Force Pattern Detection Rule (Rule D)
Identifies rapid repeated connection and authentication attempts against sensitive services.
Explicitly avoids unsupported claims: encrypted traffic (SSH/RDP) is acknowledged as cryptographically
opaque, with alerts grounded strictly in connection velocity and session reset patterns.
"""

import time
from collections import deque, defaultdict
from typing import Optional, Dict, Any, List

from backend.detection.rules.base import BaseRule
from backend.detection.models import DetectionEvent


# Standard authentication and management service ports
AUTH_SERVICES: Dict[int, str] = {
    22: "SSH",
    21: "FTP",
    23: "Telnet",
    3389: "RDP",
    5900: "VNC",
    1433: "MSSQL",
    3306: "MySQL",
    5432: "PostgreSQL",
}

# Common web authentication paths for plaintext HTTP inspection
AUTH_PATHS = ("/login", "/auth", "/signin", "/authenticate", "/api/v1/auth", "/wp-login.php")


class BruteForceDetectionRule(BaseRule):
    """
    Detects high-frequency authentication spraying and credential brute-forcing
    against remote management and database service ports or web login endpoints.
    """

    def __init__(
        self,
        rule_id: str = "RULE-BRUTE-001",
        name: str = "Credential Access: High-Frequency Authentication & Connection Burst",
        severity: str = "HIGH",
        enabled: bool = True,
        cooldown_seconds: float = 30.0,
        connection_threshold: int = 8,          # 8 attempts in window
        window_seconds: float = 10.0,
    ):
        super().__init__(
            rule_id=rule_id,
            name=name,
            detection_type="brute_force",
            description="Rapid connection and authentication attempts targeting remote access services (SSH, RDP, FTP, DB, Web Auth).",
            severity=severity,
            enabled=enabled,
            mitre_id="T1110",
            mitre_tactic="Credential Access",
            cooldown_seconds=cooldown_seconds,
            parameters={
                "connection_threshold": connection_threshold,
                "window_seconds": window_seconds,
                "monitored_ports": list(AUTH_SERVICES.keys()),
            },
        )
        # Tracking: (src_ip, dst_ip, dst_port) -> deque of (timestamp, is_syn, http_method, http_path)
        self._auth_history: Dict[str, deque] = defaultdict(deque)

    def evaluate_packet(self, packet: Dict[str, Any]) -> Optional[DetectionEvent]:
        if not self.enabled:
            return None

        src_ip = packet.get("source_ip")
        dst_ip = packet.get("dest_ip")
        dst_port = packet.get("dest_port")
        proto = packet.get("protocol", "").upper()
        tcp_flags = packet.get("tcp_flags") or ""
        http_method = packet.get("http_method")
        http_path = packet.get("http_path") or ""

        if not src_ip or not dst_ip or dst_port is None:
            return None

        # Check if packet targets an authentication service or auth endpoint
        is_monitored_port = dst_port in AUTH_SERVICES
        is_web_auth = (
            http_method in ("POST", "PUT")
            and any(p in http_path.lower() for p in AUTH_PATHS)
        )

        if not is_monitored_port and not is_web_auth:
            return None

        # In TCP, identify new connection initiations (SYN without ACK) or HTTP auth attempts
        is_syn = (proto == "TCP" and "S" in tcp_flags and "A" not in tcp_flags)
        if not is_syn and not is_web_auth:
            return None

        now = float(packet.get("epoch_timestamp", time.time()))
        window = float(self.parameters.get("window_seconds", 10.0))
        conn_thresh = int(self.parameters.get("connection_threshold", 8))

        # Check memory bounds
        if len(self._auth_history) > self.max_tracked_entities:
            self._prune_history(now, window)

        target_key = f"{src_ip}->{dst_ip}:{dst_port}"
        hist = self._auth_history[target_key]
        hist.append((now, is_syn, http_method, http_path))

        # Prune old samples
        while hist and (now - hist[0][0]) > window:
            hist.popleft()

        attempt_count = len(hist)
        if attempt_count >= conn_thresh:
            service_name = AUTH_SERVICES.get(dst_port, f"Web-Auth:{dst_port}")
            is_encrypted = dst_port in (22, 3389, 5900, 443)

            evidence_note = (
                "Encrypted protocol: inner authentication payload is cryptographically opaque. "
                "Detection is strictly based on connection attempt velocity and rapid session recycling."
                if is_encrypted
                else "Unencrypted protocol / HTTP auth endpoint: repeated authentication request pattern observed."
            )

            cooldown_key = f"brute_force:{src_ip}:{dst_ip}:{dst_port}"
            if not self.is_in_cooldown(cooldown_key, now):
                self.mark_cooldown(cooldown_key, now)

                duration = max(now - hist[0][0], 0.1)
                rate = attempt_count / duration

                return self.create_event(
                    source_ip=src_ip,
                    destination_ip=dst_ip,
                    source_port=packet.get("source_port"),
                    destination_port=dst_port,
                    protocol=proto,
                    custom_severity="HIGH" if attempt_count >= (conn_thresh * 2) else "MEDIUM",
                    custom_description=(
                        f"Brute-force connection spray detected against {service_name} ({dst_ip}:{dst_port}): "
                        f"Source {src_ip} initiated {attempt_count} rapid connection attempts within {duration:.1f}s ({rate:.1f} attempts/s). "
                        f"[{evidence_note}]"
                    ),
                    observed_features={
                        "targeted_service": service_name,
                        "attempt_count": attempt_count,
                        "attempts_per_second": round(rate, 2),
                        "time_window_seconds": round(duration, 2),
                        "is_encrypted_transport": is_encrypted,
                        "payload_transparency_note": evidence_note,
                        "http_endpoint_targeted": http_path if is_web_auth else None,
                    },
                    triggering_threshold={
                        "connection_threshold": conn_thresh,
                        "window_seconds": window,
                    },
                    evidence_references=[
                        f"service={service_name}",
                        f"attempts={attempt_count}",
                        f"rate={round(rate, 1)}_conn_per_s",
                        f"target={dst_ip}:{dst_port}",
                    ],
                    timestamp=now,
                )

        return None

    def _prune_history(self, now: float, window: float):
        stale = []
        for k, hist in self._auth_history.items():
            while hist and (now - hist[0][0]) > window:
                hist.popleft()
            if not hist:
                stale.append(k)
        for k in stale:
            self._auth_history.pop(k, None)

    def reset_state(self):
        super().reset_state()
        self._auth_history.clear()

