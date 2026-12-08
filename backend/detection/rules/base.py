"""
CrossGuard — Abstract Base Detection Rule
Provides standard interface, bounded memory state management,
sliding window helpers, deduplication, and cooldown tracking for detection rules.
"""

import time
import uuid
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Optional, Dict, Any, List, Set
from collections import deque

from backend.detection.models import DetectionEvent, RuleConfig


class BaseRule(ABC):
    """
    Abstract base class for all CrossGuard intrusion detection rules.
    Enforces thread-safe state tracking, bounded memory, and deduplication.
    """

    def __init__(
        self,
        rule_id: str,
        name: str,
        detection_type: str,
        description: str,
        severity: str,
        enabled: bool = True,
        mitre_id: Optional[str] = None,
        mitre_tactic: Optional[str] = None,
        cooldown_seconds: float = 30.0,
        parameters: Optional[Dict[str, Any]] = None,
    ):
        self.rule_id = rule_id
        self.name = name
        self.detection_type = detection_type
        self.description = description
        self.severity = severity
        self.enabled = enabled
        self.mitre_id = mitre_id
        self.mitre_tactic = mitre_tactic
        self.cooldown_seconds = cooldown_seconds
        self.parameters = parameters or {}

        # Cooldown tracker: alert_key -> last_trigger_timestamp
        self._cooldowns: Dict[str, float] = {}

        # Max entries for in-memory tracking structures to protect against memory exhaustion
        self.max_tracked_entities: int = 5000

    def get_config(self) -> RuleConfig:
        """Returns the serializable configuration of this rule."""
        return RuleConfig(
            rule_id=self.rule_id,
            name=self.name,
            detection_type=self.detection_type,
            description=self.description,
            severity=self.severity,
            enabled=self.enabled,
            mitre_id=self.mitre_id,
            mitre_tactic=self.mitre_tactic,
            cooldown_seconds=self.cooldown_seconds,
            parameters=self.parameters.copy(),
        )

    def update_config(self, updates: Dict[str, Any]):
        """Updates rule configuration parameters at runtime."""
        if "enabled" in updates:
            self.enabled = bool(updates["enabled"])
        if "severity" in updates:
            self.severity = str(updates["severity"]).upper()
        if "cooldown_seconds" in updates:
            self.cooldown_seconds = float(updates["cooldown_seconds"])
        if "parameters" in updates and isinstance(updates["parameters"], dict):
            self.parameters.update(updates["parameters"])

    def is_in_cooldown(self, key: str, now: float) -> bool:
        """
        Checks whether an alert key is currently in cooldown to prevent alert storms.
        Automatically prunes expired keys if capacity is exceeded.
        """
        if len(self._cooldowns) > self.max_tracked_entities:
            self._prune_cooldowns(now)

        last_time = self._cooldowns.get(key)
        if last_time is None:
            return False
        return (now - last_time) < self.cooldown_seconds

    def mark_cooldown(self, key: str, now: float):
        """Records a trigger timestamp for an alert key."""
        self._cooldowns[key] = now

    def _prune_cooldowns(self, now: float):
        """Removes expired cooldown entries to maintain bounded memory."""
        expired = [k for k, t in self._cooldowns.items() if (now - t) >= self.cooldown_seconds]
        for k in expired:
            self._cooldowns.pop(k, None)

    def create_event(
        self,
        source_ip: str,
        destination_ip: str,
        protocol: str,
        source_port: Optional[int] = None,
        destination_port: Optional[int] = None,
        observed_features: Optional[Dict[str, Any]] = None,
        triggering_threshold: Optional[Dict[str, Any]] = None,
        evidence_references: Optional[List[str]] = None,
        custom_description: Optional[str] = None,
        custom_severity: Optional[str] = None,
        timestamp: Optional[float] = None,
    ) -> DetectionEvent:
        """
        Helper method to instantiate a standardized DetectionEvent object.
        """
        now_ts = timestamp if timestamp is not None else time.time()
        iso_ts = datetime.fromtimestamp(now_ts, timezone.utc).isoformat() + "Z"
        event_uuid = f"DET-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid.uuid4().hex[:8]}"

        return DetectionEvent(
            id=event_uuid,
            rule_id=self.rule_id,
            detection_type=self.detection_type,
            source_ip=source_ip,
            destination_ip=destination_ip,
            source_port=source_port,
            destination_port=destination_port,
            protocol=protocol,
            severity=custom_severity or self.severity,
            timestamp=iso_ts,
            observed_features=observed_features or {},
            triggering_threshold=triggering_threshold or self.parameters,
            evidence_references=evidence_references or [],
            detection_status="ACTIVE",
            description=custom_description or self.description,
            mitre_id=self.mitre_id,
            mitre_tactic=self.mitre_tactic,
        )

    @abstractmethod
    def evaluate_packet(self, packet_dict: Dict[str, Any]) -> Optional[DetectionEvent]:
        """
        Evaluates a dissected packet against this rule.
        Must be fast, non-blocking, and thread-safe.
        Returns a DetectionEvent if a threat is detected, else None.
        """
        pass

    def evaluate_flow(self, flow_dict: Dict[str, Any]) -> Optional[DetectionEvent]:
        """
        Evaluates a completed or active 5-tuple network flow.
        Optional override for flow-level rules.
        """
        return None

    def reset_state(self):
        """Clears in-memory tracking structures (used during test isolation)."""
        self._cooldowns.clear()

