"""
CrossGuard — Detection Engine Data Models & Schemas
Defines core data structures for detection rules, detection events,
observed features, and rule configurations.
"""

from datetime import datetime, timezone
from typing import Optional, Dict, Any, List
from pydantic import BaseModel, Field


class DetectionEvent(BaseModel):
    """
    Standardized in-memory and API representation of an intrusion detection event.
    """
    id: str = Field(..., description="Unique event identifier, e.g. DET-2026-abc123")
    rule_id: str = Field(..., description="Unique rule identifier, e.g. RULE-SCAN-001")
    detection_type: str = Field(
        ...,
        description="Category: port_scan, dos, distributed_traffic, brute_force, suspicious_traffic, protocol_anomaly",
    )
    source_ip: str = Field(..., description="Source IP address")
    destination_ip: str = Field(..., description="Target / destination IP address")
    source_port: Optional[int] = Field(None, description="Source transport port")
    destination_port: Optional[int] = Field(None, description="Target transport port")
    protocol: str = Field(..., description="Transport or application protocol (TCP, UDP, ICMP, DNS, HTTP, TLS)")
    severity: str = Field(..., description="Severity level: LOW, MEDIUM, HIGH, CRITICAL")
    timestamp: str = Field(..., description="ISO 8601 UTC timestamp")
    observed_features: Dict[str, Any] = Field(
        default_factory=dict,
        description="Structured dictionary of metrics and features observed during detection",
    )
    triggering_threshold: Dict[str, Any] = Field(
        default_factory=dict,
        description="Rule thresholds that were exceeded to trigger this event",
    )
    evidence_references: List[str] = Field(
        default_factory=list,
        description="References to packet IDs, flow IDs, or payload excerpts supporting the alert",
    )
    detection_status: str = Field(
        "ACTIVE",
        description="Triage status: ACTIVE, ACKNOWLEDGED, RESOLVED, FALSE_POSITIVE",
    )
    description: Optional[str] = Field(None, description="Human-readable description of the alert")
    mitre_id: Optional[str] = Field(None, description="Associated MITRE ATT&CK Technique ID")
    mitre_tactic: Optional[str] = Field(None, description="Associated MITRE ATT&CK Tactic name")


class RuleConfig(BaseModel):
    """
    Configuration parameters for an intrusion detection rule.
    """
    rule_id: str
    name: str
    detection_type: str
    description: str
    severity: str
    enabled: bool = True
    mitre_id: Optional[str] = None
    mitre_tactic: Optional[str] = None
    cooldown_seconds: float = 30.0
    parameters: Dict[str, Any] = Field(default_factory=dict)


class DetectionStats(BaseModel):
    """
    Statistical aggregates of intrusion detection events.
    """
    total_events: int
    active_events: int
    acknowledged_events: int
    resolved_events: int
    by_severity: Dict[str, int]
    by_type: Dict[str, int]
    top_sources: List[Dict[str, Any]]
    top_destinations: List[Dict[str, Any]]
    recent_activity_count: int

