"""
CrossGuard — Network Intrusion Detection Engine
Orchestrates real-time packet evaluation against detection rules,
enforces deduplication, persists alerts to SQLite, and broadcasts
threat events to subscribers across WebSocket channels.
"""

import json
import time
import uuid
import threading
from collections import deque
from datetime import datetime, timezone
from typing import List, Dict, Optional, Any, Callable

from backend.core.database import SessionLocal, DetectionEventModel, EventModel
from backend.core.logging import app_logger
from backend.core.websocket import ws_manager
from backend.detection.models import DetectionEvent, RuleConfig, DetectionStats
from backend.detection.rules.base import BaseRule
from backend.detection.rules.port_scan import PortScanDetectionRule
from backend.detection.rules.dos import DosDetectionRule
from backend.detection.rules.distributed_traffic import DistributedTrafficDetectionRule
from backend.detection.rules.brute_force import BruteForceDetectionRule
from backend.detection.rules.suspicious_traffic import SuspiciousTrafficDetectionRule
from backend.detection.rules.protocol_anomaly import ProtocolAnomalyDetectionRule


class DetectionEngine:
    """
    Central Intrusion Detection Engine for CrossGuard.
    Processes packets in real-time without blocking the capture pipeline,
    manages rule lifecycles, and maintains an in-memory ring buffer of recent alerts.
    """

    def __init__(self, max_recent_events: int = 500):
        self._lock = threading.RLock()
        self.max_recent_events = max_recent_events
        self._recent_events: deque = deque(maxlen=max_recent_events)

        # Rule registry: rule_id -> BaseRule
        self.rules: Dict[str, BaseRule] = {}
        self._register_default_rules()

        # Telemetry statistics counters
        self._total_detections = 0
        self._detections_by_type: Dict[str, int] = {
            "port_scan": 0,
            "dos": 0,
            "distributed_traffic": 0,
            "brute_force": 0,
            "suspicious_traffic": 0,
            "protocol_anomaly": 0,
        }
        self._detections_by_severity: Dict[str, int] = {
            "LOW": 0,
            "MEDIUM": 0,
            "HIGH": 0,
            "CRITICAL": 0,
        }

        # Listener callbacks for tests or external consumers
        self._event_callbacks: List[Callable[[DetectionEvent], None]] = []

    def _register_default_rules(self):
        """Instantiates and registers the 6 default Stage 3 detection rules."""
        default_rules: List[BaseRule] = [
            PortScanDetectionRule(),
            DosDetectionRule(),
            DistributedTrafficDetectionRule(),
            BruteForceDetectionRule(),
            SuspiciousTrafficDetectionRule(),
            ProtocolAnomalyDetectionRule(),
        ]
        for r in default_rules:
            self.rules[r.rule_id] = r

    def register_rule(self, rule: BaseRule):
        """Adds a custom or updated rule to the engine."""
        with self._lock:
            self.rules[rule.rule_id] = rule

    def register_event_callback(self, callback: Callable[[DetectionEvent], None]):
        """Registers a listener called whenever an event is triggered."""
        with self._lock:
            if callback not in self._event_callbacks:
                self._event_callbacks.append(callback)

    def process_packet(self, packet_dict: Dict[str, Any]) -> List[DetectionEvent]:
        """
        Evaluates a dissected packet against all active detection rules.
        Fast, non-blocking, and catches exceptions so packet capture never aborts.
        """
        generated_events: List[DetectionEvent] = []

        with self._lock:
            rules_to_eval = [r for r in self.rules.values() if r.enabled]

        for rule in rules_to_eval:
            try:
                event = rule.evaluate_packet(packet_dict)
                if event:
                    self._handle_detected_event(event)
                    generated_events.append(event)
            except Exception as e:
                app_logger.debug(f"Error evaluating rule '{rule.rule_id}': {e}")

        return generated_events

    def process_flow(self, flow_dict: Dict[str, Any]) -> List[DetectionEvent]:
        """
        Evaluates a 5-tuple flow record against active rules supporting flow-level inspection.
        """
        generated_events: List[DetectionEvent] = []

        with self._lock:
            rules_to_eval = [r for r in self.rules.values() if r.enabled]

        for rule in rules_to_eval:
            try:
                event = rule.evaluate_flow(flow_dict)
                if event:
                    self._handle_detected_event(event)
                    generated_events.append(event)
            except Exception as e:
                app_logger.debug(f"Error evaluating flow on rule '{rule.rule_id}': {e}")

        return generated_events

    def _handle_detected_event(self, event: DetectionEvent):
        """
        Records the event in memory, updates metrics, persists to the database,
        and broadcasts to connected WebSocket clients.
        """
        with self._lock:
            self._total_detections += 1
            self._recent_events.append(event)

            # Update counters
            sev = event.severity.upper()
            if sev in self._detections_by_severity:
                self._detections_by_severity[sev] += 1
            else:
                self._detections_by_severity[sev] = 1

            dtype = event.detection_type
            if dtype in self._detections_by_type:
                self._detections_by_type[dtype] += 1
            else:
                self._detections_by_type[dtype] = 1

        # 1. Persist to Database asynchronously / safely
        self._persist_event_to_db(event)

        # 2. Broadcast via WebSocket (Thread-safe)
        try:
            ws_payload = {
                "type": "detection_event",
                "channel": "events",
                "event": event.model_dump(),
                "timestamp": event.timestamp,
            }
            ws_manager.broadcast_threadsafe(ws_payload, channel="events")
            ws_manager.broadcast_threadsafe(ws_payload, channel="alerts")
        except Exception as e:
            app_logger.debug(f"Error broadcasting detection event over WebSocket: {e}")

        # 3. Trigger subscriber callbacks
        for cb in self._event_callbacks:
            try:
                cb(event)
            except Exception:
                pass

        app_logger.info(
            f"INTRUSION DETECTED | [{event.severity}] {event.rule_id} ({event.detection_type}) | "
            f"{event.source_ip}:{event.source_port} -> {event.destination_ip}:{event.destination_port} | "
            f"{event.description}"
        )

    def _persist_event_to_db(self, event: DetectionEvent):
        """
        Inserts the detection event into the database safely.
        """
        db = SessionLocal()
        try:
            db_event = DetectionEventModel(
                event_id=event.id,
                rule_id=event.rule_id,
                detection_type=event.detection_type,
                source_ip=event.source_ip,
                destination_ip=event.destination_ip,
                source_port=event.source_port,
                destination_port=event.destination_port,
                protocol=event.protocol,
                severity=event.severity,
                timestamp=event.timestamp,
                observed_features=json.dumps(event.observed_features),
                triggering_threshold=json.dumps(event.triggering_threshold),
                evidence_references=json.dumps(event.evidence_references),
                detection_status=event.detection_status,
                description=event.description,
                mitre_id=event.mitre_id,
                mitre_tactic=event.mitre_tactic,
            )
            db.add(db_event)

            # Map to legacy EventModel as well for unified SOC UI display
            risk_score_map = {"CRITICAL": 95, "HIGH": 80, "MEDIUM": 50, "LOW": 20}
            legacy_event = EventModel(
                id=event.id,
                timestamp=event.timestamp,
                severity=event.severity.lower(),
                eventType=f"{event.detection_type.replace('_', ' ').title()}: {event.rule_id}",
                sourceIp=event.source_ip,
                sourcePort=event.source_port,
                destIp=event.destination_ip,
                destPort=event.destination_port,
                protocol=event.protocol,
                riskScore=risk_score_map.get(event.severity.upper(), 50),
                status="active",
                description=event.description or "Intrusion detection alert",
                mitreId=event.mitre_id,
                mitreTactic=event.mitre_tactic,
                rawPayload=json.dumps(event.observed_features),
                flaggedByAi=False,
                anomalyScore=0.0,
                packetCount=1,
                interface="active_sensor",
            )
            db.add(legacy_event)

            db.commit()
        except Exception as e:
            db.rollback()
            app_logger.error(f"Failed to persist detection event '{event.id}' to database: {e}")
        finally:
            db.close()

    def get_recent_events(
        self,
        limit: int = 50,
        severity: Optional[str] = None,
        detection_type: Optional[str] = None,
    ) -> List[DetectionEvent]:
        """Returns in-memory recent detection events with optional filtering."""
        with self._lock:
            events = list(self._recent_events)

        if isinstance(severity, str) and severity.upper() != "ALL":
            events = [e for e in events if e.severity.upper() == severity.upper()]
        if isinstance(detection_type, str) and detection_type.lower() != "all":
            events = [e for e in events if e.detection_type.lower() == detection_type.lower()]

        return sorted(events, key=lambda x: x.timestamp, reverse=True)[:limit]

    def get_rules(self) -> List[RuleConfig]:
        """Returns configurations for all registered rules."""
        with self._lock:
            return [rule.get_config() for rule in self.rules.values()]

    def update_rule(self, rule_id: str, updates: Dict[str, Any]) -> Optional[RuleConfig]:
        """Updates rule configuration parameters at runtime."""
        with self._lock:
            rule = self.rules.get(rule_id)
            if not rule:
                return None
            rule.update_config(updates)
            return rule.get_config()

    def get_stats(self) -> DetectionStats:
        """Returns aggregated intrusion detection statistics."""
        with self._lock:
            events = list(self._recent_events)
            total = self._total_detections
            by_sev = self._detections_by_severity.copy()
            by_type = self._detections_by_type.copy()

        active = sum(1 for e in events if e.detection_status == "ACTIVE")
        ack = sum(1 for e in events if e.detection_status == "ACKNOWLEDGED")
        resolved = sum(1 for e in events if e.detection_status == "RESOLVED")

        # Top sources
        source_counts: Dict[str, int] = {}
        dest_counts: Dict[str, int] = {}
        for e in events:
            source_counts[e.source_ip] = source_counts.get(e.source_ip, 0) + 1
            dest_counts[e.destination_ip] = dest_counts.get(e.destination_ip, 0) + 1

        top_sources = [
            {"ip": ip, "count": cnt}
            for ip, cnt in sorted(source_counts.items(), key=lambda x: x[1], reverse=True)[:5]
        ]
        top_destinations = [
            {"ip": ip, "count": cnt}
            for ip, cnt in sorted(dest_counts.items(), key=lambda x: x[1], reverse=True)[:5]
        ]

        return DetectionStats(
            total_events=total,
            active_events=active,
            acknowledged_events=ack,
            resolved_events=resolved,
            by_severity=by_sev,
            by_type=by_type,
            top_sources=top_sources,
            top_destinations=top_destinations,
            recent_activity_count=len(events),
        )

    def reset_state(self):
        """Resets engine in-memory state and rule tracking (used in test fixtures)."""
        with self._lock:
            self._recent_events.clear()
            self._total_detections = 0
            for k in self._detections_by_type:
                self._detections_by_type[k] = 0
            for k in self._detections_by_severity:
                self._detections_by_severity[k] = 0
            for r in self.rules.values():
                r.reset_state()


# Global detection engine singleton
detection_engine = DetectionEngine()

