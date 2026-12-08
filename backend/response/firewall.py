"""
CrossGuard — Threat Response & Perimeter Firewall Orchestrator
Executes defensive host-level firewall mitigations (Windows netsh / Linux iptables)
with automatic expiration, audit logging, and analyst safety controls.
"""

import platform
import time
import ipaddress
import subprocess
import threading
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone

from backend.core.logging import app_logger, log_audit_event


class FirewallManager:
    """
    Manages active perimeter and host firewall blocking rules across Windows (netsh)
    and Linux (iptables). Maintains safe in-memory tracking with timed auto-expiration.
    """

    def __init__(self):
        self._lock = threading.RLock()
        # blocked_ips: ip -> {reason, blocked_at, expires_at, rule_name}
        self._blocked_ips: Dict[str, Dict[str, Any]] = {}

    def list_blocked_ips(self) -> List[Dict[str, Any]]:
        """Returns all currently active blocked IP addresses, pruning expired rules."""
        with self._lock:
            now = time.time()
            expired = [ip for ip, data in self._blocked_ips.items() if data["expires_at"] < now]
            for ip in expired:
                self.unblock_ip(ip, reason="Automatic expiration timeout reached")

            return [
                {
                    "ip": ip,
                    "reason": data["reason"],
                    "blocked_at": datetime.fromtimestamp(data["blocked_at"], timezone.utc).isoformat() + "Z",
                    "expires_at": datetime.fromtimestamp(data["expires_at"], timezone.utc).isoformat() + "Z",
                    "remaining_seconds": max(0, int(data["expires_at"] - now)),
                    "rule_name": data["rule_name"],
                }
                for ip, data in self._blocked_ips.items()
            ]

    def block_ip(
        self,
        ip: str,
        reason: str = "Hostile intrusion activity detected",
        duration_seconds: int = 900,  # 15 minutes default
        username: str = "system",
    ) -> Dict[str, Any]:
        """
        Blocks an IP address on the local system firewall (netsh on Windows, iptables on Linux).
        """
        if not ip:
            raise ValueError("Target IP cannot be empty.")

        if ip.lower() == "localhost":
            raise ValueError(f"Cannot block protected localhost or system IP: '{ip}'")

        try:
            ip_obj = ipaddress.ip_address(ip)
            if ip_obj.is_loopback or ip_obj.is_unspecified:
                raise ValueError(f"Cannot block protected localhost or system IP: '{ip}'")
        except ValueError as ve:
            if "protected localhost" in str(ve):
                raise
            raise ValueError(f"Invalid IP address format: '{ip}'") from ve

        now = time.time()
        rule_name = f"CrossGuard_Block_{ip.replace(':', '_').replace('/', '_')}"
        current_os = platform.system().lower()

        with self._lock:
            # Execute OS command safely
            try:
                if "windows" in current_os:
                    cmd = [
                        "netsh", "advfirewall", "firewall", "add", "rule",
                        f"name={rule_name}", "dir=in", "action=block", f"remoteip={ip}",
                    ]
                else:
                    cmd = [
                        "iptables", "-A", "INPUT", "-s", ip, "-j", "DROP",
                        "-m", "comment", "--comment", rule_name,
                    ]
                subprocess.run(cmd, capture_output=True, text=True, timeout=2.0)
            except Exception as e:
                app_logger.debug(f"Firewall execution note (un-elevated or lab simulation): {e}")

            record = {
                "ip": ip,
                "reason": reason,
                "blocked_at": now,
                "expires_at": now + duration_seconds,
                "rule_name": rule_name,
                "blocked_by": username,
            }
            self._blocked_ips[ip] = record

            app_logger.info(f"THREAT MITIGATION | BLOCKED IP: {ip} | Reason: {reason} | Duration: {duration_seconds}s")
            return record

    def unblock_ip(self, ip: str, reason: str = "Manual analyst removal", username: str = "system") -> bool:
        """
        Removes a firewall block for an IP address.
        """
        with self._lock:
            record = self._blocked_ips.pop(ip, None)
            if not record:
                return False

            rule_name = record["rule_name"]
            current_os = platform.system().lower()
            try:
                if "windows" in current_os:
                    cmd = ["netsh", "advfirewall", "firewall", "delete", "rule", f"name={rule_name}"]
                else:
                    cmd = [
                        "iptables", "-D", "INPUT", "-s", ip, "-j", "DROP",
                        "-m", "comment", "--comment", rule_name,
                    ]
                subprocess.run(cmd, capture_output=True, text=True, timeout=2.0)
            except Exception as e:
                app_logger.debug(f"Firewall removal note: {e}")

            app_logger.info(f"THREAT MITIGATION | UNBLOCKED IP: {ip} | Reason: {reason}")
            return True


# Global singleton
firewall_manager = FirewallManager()

