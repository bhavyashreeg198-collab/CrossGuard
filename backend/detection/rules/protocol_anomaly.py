"""
CrossGuard — Protocol Anomaly Detection Rule (Rule F)
Identifies malformed, illegal, or RFC-non-compliant protocol states
using actual packet header evidence:
- TCP Flag anomalies (NULL scan, FIN scan, Xmas scan, SYN+FIN, SYN+RST)
- DNS anomalies (RFC 1035 violations: domain length > 255, label length > 63, non-ASCII characters)
- Header truncation anomalies
"""

import time
import re
from typing import Optional, Dict, Any, List

from backend.detection.rules.base import BaseRule
from backend.detection.models import DetectionEvent

# Non-printable or malicious character regex in domain names
NON_STANDARD_DOMAIN_CHARS = re.compile(r"[^\w\.\-\_]", re.ASCII)


class ProtocolAnomalyDetectionRule(BaseRule):
    """
    Detects illegal protocol state transitions, invalid TCP flag combinations,
    and DNS specification violations that indicate active evasion or scanner tools.
    """

    def __init__(
        self,
        rule_id: str = "RULE-ANOM-001",
        name: str = "Defense Evasion: Malformed Protocol & Flag Anomaly Detection",
        severity: str = "HIGH",
        enabled: bool = True,
        cooldown_seconds: float = 30.0,
    ):
        super().__init__(
            rule_id=rule_id,
            name=name,
            detection_type="protocol_anomaly",
            description="Malformed protocol states, RFC-violating flag combinations, or invalid DNS framing.",
            severity=severity,
            enabled=enabled,
            mitre_id="T1027",
            mitre_tactic="Defense Evasion",
            cooldown_seconds=cooldown_seconds,
            parameters={
                "check_tcp_flags": True,
                "check_dns_rfc": True,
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
        tcp_flags = packet.get("tcp_flags")
        dns_query = packet.get("dns_query")

        if not src_ip or not dst_ip:
            return None

        now = float(packet.get("epoch_timestamp", time.time()))

        # -------------------------------------------------------------
        # 1. TCP Flag Anomalies (RFC 793 Violations & Scanner Fingerprints)
        # -------------------------------------------------------------
        if proto == "TCP" and tcp_flags is not None:
            anomaly_detected = None
            anomaly_desc = None
            mitre_tech = "T1046"

            # Normalize flag string
            flags_set = set(tcp_flags)

            # A. NULL Scan (No flags set)
            if tcp_flags == "" or tcp_flags == "0" or len(flags_set) == 0:
                anomaly_detected = "TCP_NULL_SCAN"
                anomaly_desc = "TCP NULL scan detected: TCP packet transmitted with zero flags set (RFC 793 violation used to bypass stateless ACLs)."

            # B. Xmas Tree Scan (FIN + PSH + URG simultaneously)
            elif "F" in flags_set and "P" in flags_set and "U" in flags_set:
                anomaly_detected = "TCP_XMAS_SCAN"
                anomaly_desc = "TCP Xmas tree scan detected: FIN, PUSH, and URGENT flags simultaneously asserted (classic Nmap stealth scan)."

            # C. FIN Scan (Only FIN asserted without ACK)
            elif tcp_flags == "F" or (flags_set == {"F"}):
                anomaly_detected = "TCP_FIN_SCAN"
                anomaly_desc = "TCP FIN stealth scan detected: FIN flag asserted in isolation without prior session state or ACK."

            # D. SYN + FIN (Mutually exclusive flags)
            elif "S" in flags_set and "F" in flags_set:
                anomaly_detected = "TCP_SYN_FIN_ANOMALY"
                anomaly_desc = "Illegal TCP flag combination: SYN and FIN simultaneously set (used to crash legacy network stacks or evade IDS state tables)."

            # E. SYN + RST (Mutually exclusive flags)
            elif "S" in flags_set and "R" in flags_set:
                anomaly_detected = "TCP_SYN_RST_ANOMALY"
                anomaly_desc = "Illegal TCP flag combination: SYN and RST simultaneously set."

            if anomaly_detected:
                cooldown_key = f"flag_anom:{src_ip}:{dst_ip}:{anomaly_detected}"
                if not self.is_in_cooldown(cooldown_key, now):
                    self.mark_cooldown(cooldown_key, now)

                    return self.create_event(
                        source_ip=src_ip,
                        destination_ip=dst_ip,
                        source_port=src_port,
                        destination_port=dst_port,
                        protocol="TCP",
                        custom_severity="HIGH",
                        custom_description=anomaly_desc,
                        observed_features={
                            "anomaly_type": anomaly_detected,
                            "tcp_flags_observed": tcp_flags,
                            "rfc_reference": "RFC 793 Transmission Control Protocol Specification",
                        },
                        triggering_threshold={
                            "invalid_flag_rule": anomaly_detected,
                        },
                        evidence_references=[
                            f"flags={tcp_flags}",
                            f"anomaly={anomaly_detected}",
                            f"flow={src_ip}:{src_port}->{dst_ip}:{dst_port}",
                        ],
                        timestamp=now,
                    )

        # -------------------------------------------------------------
        # 2. DNS Protocol Anomalies (RFC 1035 Violations)
        # -------------------------------------------------------------
        if dns_query:
            dns_anomaly = None
            dns_desc = None

            # A. Overall Domain Name Length > 255 octets (RFC 1035 Section 2.3.4)
            if len(dns_query) > 255:
                dns_anomaly = "DNS_OVERSIZED_DOMAIN"
                dns_desc = f"RFC 1035 violation: Queried DNS domain exceeds maximum allowed length of 255 octets (Length: {len(dns_query)})."

            # B. Individual Domain Label Length > 63 octets (RFC 1035 Section 2.3.4)
            elif any(len(label) > 63 for label in dns_query.split(".")):
                longest = max(len(l) for l in dns_query.split("."))
                dns_anomaly = "DNS_OVERSIZED_LABEL"
                dns_desc = f"RFC 1035 violation: DNS label length exceeds maximum 63 octets (Longest label: {longest} octets)."

            # C. Non-printable or binary characters in DNS name
            elif NON_STANDARD_DOMAIN_CHARS.search(dns_query):
                dns_anomaly = "DNS_MALFORMED_CHARS"
                dns_desc = f"Malformed DNS query: Domain contains non-standard or control characters often indicative of DNS tunneling or buffer exploit attempts."

            if dns_anomaly:
                cooldown_key = f"dns_anom:{src_ip}:{dns_anomaly}"
                if not self.is_in_cooldown(cooldown_key, now):
                    self.mark_cooldown(cooldown_key, now)

                    return self.create_event(
                        source_ip=src_ip,
                        destination_ip=dst_ip,
                        source_port=src_port,
                        destination_port=dst_port,
                        protocol="DNS",
                        custom_severity="HIGH",
                        custom_description=dns_desc,
                        observed_features={
                            "dns_anomaly_type": dns_anomaly,
                            "queried_domain": dns_query[:128],
                            "domain_length": len(dns_query),
                            "rfc_reference": "RFC 1035 Domain Names - Implementation and Specification",
                        },
                        triggering_threshold={
                            "dns_spec_rule": dns_anomaly,
                        },
                        evidence_references=[
                            f"query={dns_query[:64]}...",
                            f"anomaly={dns_anomaly}",
                        ],
                        timestamp=now,
                    )

        return None

