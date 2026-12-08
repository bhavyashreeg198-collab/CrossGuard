"""
CrossGuard — Suspicious Traffic Detection Rule (Rule E)
Detects communications involving known backdoor ports, Trojan/RAT default listeners,
botnet command-and-control channels, and non-standard protocol associations.
"""

import time
from typing import Optional, Dict, Any, List, Set

from backend.detection.rules.base import BaseRule
from backend.detection.models import DetectionEvent

# Registry of known suspicious / backdoor ports with threat context
SUSPICIOUS_PORTS: Dict[int, Dict[str, str]] = {
    4444: {"threat": "Metasploit Default Listener / Reverse Shell", "severity": "HIGH", "mitre": "T1059"},
    1337: {"threat": "Known Backdoor / Hacker Listener", "severity": "MEDIUM", "mitre": "T1571"},
    31337: {"threat": "Back Orifice Trojan Remote Administration", "severity": "CRITICAL", "mitre": "T1021"},
    12345: {"threat": "NetBus Trojan Remote Access Tool", "severity": "HIGH", "mitre": "T1021"},
    5555: {"threat": "Exposed Android Debug Bridge (ADB) / Worm Vector", "severity": "MEDIUM", "mitre": "T1210"},
    6667: {"threat": "IRC Botnet Command & Control Channel", "severity": "HIGH", "mitre": "T1071.001"},
    50050: {"threat": "Cobalt Strike Team Server Default Listener", "severity": "CRITICAL", "mitre": "T1071"},
    9001: {"threat": "Tor Relay / Anonymization Network Node", "severity": "LOW", "mitre": "T1090.003"},
    9050: {"threat": "Tor SOCKS Proxy Local Listener", "severity": "LOW", "mitre": "T1090.003"},
    3333: {"threat": "Stratum Cryptocurrency Mining Pool Port", "severity": "MEDIUM", "mitre": "T1496"},
    14444: {"threat": "Monero (XMR) Mining Stratum Protocol", "severity": "MEDIUM", "mitre": "T1496"},
}

SUSPICIOUS_DOMAINS_SUFFIXES: Set[str] = {
    ".onion", ".bit", ".bazar", ".cc", ".top", ".xyz", ".pw"
}


class SuspiciousTrafficDetectionRule(BaseRule):
    """
    Flags communication directed at or originating from ports, domains,
    and protocols historically associated with threat actor infrastructure.
    """

    def __init__(
        self,
        rule_id: str = "RULE-SUSP-001",
        name: str = "Command & Control: Suspicious Port & Malicious Infrastructure Traffic",
        severity: str = "HIGH",
        enabled: bool = True,
        cooldown_seconds: float = 60.0,
    ):
        super().__init__(
            rule_id=rule_id,
            name=name,
            detection_type="suspicious_traffic",
            description="Communication involving known malware listeners, RAT command ports, or C2 infrastructure indicators.",
            severity=severity,
            enabled=enabled,
            mitre_id="T1571",
            mitre_tactic="Command and Control",
            cooldown_seconds=cooldown_seconds,
            parameters={
                "monitored_suspicious_ports": list(SUSPICIOUS_PORTS.keys()),
            },
        )

    def evaluate_packet(self, packet: Dict[str, Any]) -> Optional[DetectionEvent]:
        if not self.enabled:
            return None

        src_ip = packet.get("source_ip")
        dst_ip = packet.get("dest_ip")
        src_port = packet.get("source_port")
        dst_port = packet.get("dest_port")
        proto = packet.get("protocol", "OTHER").upper()
        dns_query = packet.get("dns_query")
        tls_sni = packet.get("tls_sni")

        if not src_ip or not dst_ip:
            return None

        now = float(packet.get("epoch_timestamp", time.time()))

        # Check 1: Suspicious / Backdoor Ports
        target_port = None
        port_info = None

        if dst_port in SUSPICIOUS_PORTS:
            target_port = dst_port
            port_info = SUSPICIOUS_PORTS[dst_port]
        elif src_port in SUSPICIOUS_PORTS:
            target_port = src_port
            port_info = SUSPICIOUS_PORTS[src_port]

        if target_port and port_info:
            cooldown_key = f"susp_port:{src_ip}:{dst_ip}:{target_port}"
            if not self.is_in_cooldown(cooldown_key, now):
                self.mark_cooldown(cooldown_key, now)

                return self.create_event(
                    source_ip=src_ip,
                    destination_ip=dst_ip,
                    source_port=src_port,
                    destination_port=dst_port,
                    protocol=proto,
                    custom_severity=port_info["severity"],
                    custom_description=(
                        f"Suspicious port activity observed on port {target_port}: {port_info['threat']}. "
                        f"Traffic between {src_ip}:{src_port} and {dst_ip}:{dst_port} matches known malicious listener profiles."
                    ),
                    observed_features={
                        "flagged_port": target_port,
                        "threat_profile": port_info["threat"],
                        "direction": "OUTBOUND_SUSPICIOUS" if target_port == dst_port else "INBOUND_SUSPICIOUS",
                        "protocol": proto,
                    },
                    triggering_threshold={
                        "matched_port": target_port,
                        "profile": port_info["threat"],
                    },
                    evidence_references=[
                        f"port={target_port}",
                        f"threat={port_info['threat']}",
                        f"flow={src_ip}:{src_port}->{dst_ip}:{dst_port}",
                    ],
                    timestamp=now,
                )

        # Check 2: DNS queries to suspicious TLDs or known bad indicators
        domain_to_check = dns_query or tls_sni
        if domain_to_check:
            domain_lower = domain_to_check.lower()
            if any(domain_lower.endswith(sfx) for sfx in SUSPICIOUS_DOMAINS_SUFFIXES):
                cooldown_key = f"susp_domain:{src_ip}:{domain_lower}"
                if not self.is_in_cooldown(cooldown_key, now):
                    self.mark_cooldown(cooldown_key, now)

                    return self.create_event(
                        source_ip=src_ip,
                        destination_ip=dst_ip,
                        source_port=src_port,
                        destination_port=dst_port,
                        protocol=proto,
                        custom_severity="MEDIUM",
                        custom_description=(
                            f"Suspicious domain queried: Host {src_ip} contacted or resolved '{domain_to_check}', "
                            f"which utilizes a top-level domain frequently abused by C2 and malicious hosting infrastructure."
                        ),
                        observed_features={
                            "queried_domain": domain_to_check,
                            "domain_type": "DNS_QUERY" if dns_query else "TLS_SNI",
                        },
                        triggering_threshold={
                            "matched_tld_rule": "Abused_TLD_Watchlist",
                        },
                        evidence_references=[
                            f"domain={domain_to_check}",
                            f"source={src_ip}",
                        ],
                        timestamp=now,
                    )

        return None

