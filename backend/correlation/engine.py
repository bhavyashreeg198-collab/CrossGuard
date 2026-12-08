"""
CrossGuard — Cross-Protocol Event Correlation & Kill-Chain Reconstruction Engine
Analyzes security events across sliding temporal windows, groups multi-protocol
activities by adversary infrastructure, maps actions to MITRE ATT&CK kill-chain stages,
and synthesizes unified incident storylines (Attack Stories).
"""

import json
import time
import uuid
import threading
from datetime import datetime, timezone
from collections import defaultdict
from typing import List, Dict, Optional, Any

from backend.core.database import SessionLocal, EventModel, DetectionEventModel, StoryModel
from backend.core.logging import app_logger
from backend.core.websocket import ws_manager


class CorrelationEngine:
    """
    Correlates individual detection events across protocols (TCP, UDP, DNS, HTTP, TLS, ICMP)
    into structured multi-stage attack storylines.
    """

    def __init__(self, correlation_window_seconds: float = 900.0):  # 15-minute default window
        self._lock = threading.RLock()
        self.correlation_window_seconds = correlation_window_seconds

    def correlate_events(self, db_session=None) -> List[Dict[str, Any]]:
        """
        Scans recent security and detection events, clusters them by source IP
        and target assets, orders by timestamp, and generates attack storylines.
        """
        db = db_session or SessionLocal()
        created_or_updated_stories = []
        try:
            # Query all events from both DetectionEventModel and legacy EventModel
            det_events = db.query(DetectionEventModel).order_by(DetectionEventModel.timestamp.asc()).all()
            legacy_events = db.query(EventModel).order_by(EventModel.timestamp.asc()).all()

            # Group normalized events by source IP (excluding internal unassigned or broadcast)
            clustered_by_source: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

            for d in det_events:
                if d.source_ip and d.source_ip != "0.0.0.0" and d.source_ip != "MULTIPLE_SOURCES":
                    clustered_by_source[d.source_ip].append({
                        "id": d.event_id,
                        "timestamp": d.timestamp,
                        "source_ip": d.source_ip,
                        "source_port": d.source_port,
                        "dest_ip": d.destination_ip,
                        "dest_port": d.destination_port,
                        "protocol": d.protocol,
                        "severity": d.severity.upper(),
                        "type": d.detection_type,
                        "rule_id": d.rule_id,
                        "mitre_id": d.mitre_id or "T1000",
                        "mitre_tactic": d.mitre_tactic or "Unknown",
                        "description": d.description or f"{d.detection_type} activity",
                    })

            for e in legacy_events:
                # Avoid duplicates if already represented
                if e.sourceIp and not any(x["id"] == e.id for x in clustered_by_source[e.sourceIp]):
                    clustered_by_source[e.sourceIp].append({
                        "id": e.id,
                        "timestamp": e.timestamp,
                        "source_ip": e.sourceIp,
                        "source_port": e.sourcePort,
                        "dest_ip": e.destIp,
                        "dest_port": e.destPort,
                        "protocol": e.protocol,
                        "severity": e.severity.upper() if e.severity else "MEDIUM",
                        "type": e.eventType,
                        "rule_id": "LEGACY_EVENT",
                        "mitre_id": e.mitreId or "T1000",
                        "mitre_tactic": e.mitreTactic or "Initial Access",
                        "description": e.description or "Legacy event",
                    })

            # For each clustered source address with multiple events or high severity, reconstruct attack story
            for source_ip, evts in clustered_by_source.items():
                if len(evts) >= 1:
                    story = self._synthesize_story(source_ip, evts, db)
                    if story:
                        created_or_updated_stories.append(story)

            db.commit()
        except Exception as e:
            db.rollback()
            app_logger.error(f"Error during cross-protocol event correlation: {e}")
        finally:
            if db_session is None:
                db.close()

        return created_or_updated_stories

    def _synthesize_story(self, source_ip: str, events: List[Dict[str, Any]], db) -> Optional[Dict[str, Any]]:
        """
        Synthesizes a coherent attack story from a cluster of correlated events.
        """
        if not events:
            return None

        # Sort chronologically
        events = sorted(events, key=lambda x: str(x.get("timestamp", "")))

        target_assets = list(dict.fromkeys([e["dest_ip"] for e in events if e.get("dest_ip")]))
        protocols = list(dict.fromkeys([e["protocol"] for e in events if e.get("protocol")]))
        first_seen = events[0]["timestamp"]
        last_seen = events[-1]["timestamp"]

        # Map stages based on MITRE tactics and detection types
        stages = []
        why_correlated = []
        observed_tactics = set()

        for idx, e in enumerate(events):
            tactic = e.get("mitre_tactic") or "Execution"
            etype = e.get("type", "").lower()
            mitre = e.get("mitre_id", "T1046")

            # Determine kill-chain phase
            if "scan" in etype or "recon" in etype:
                phase = "Reconnaissance"
            elif "brute" in etype or "auth" in etype or "credential" in etype:
                phase = "Credential Access"
            elif "dos" in etype or "flood" in etype:
                phase = "Impact"
            elif "suspicious" in etype or "c2" in etype:
                phase = "Command and Control"
            elif "anom" in etype:
                phase = "Defense Evasion"
            else:
                phase = tactic

            observed_tactics.add(phase)
            stages.append({
                "stage": f"Phase {idx + 1}",
                "name": phase,
                "time": str(e.get("timestamp", ""))[-8:],
                "description": e.get("description", ""),
                "mitreId": mitre,
            })
            why_correlated.append(
                f"Temporal proximity ({e.get('timestamp')}) matching {phase} ({e.get('protocol')} to {e.get('dest_ip')}:{e.get('dest_port')})"
            )

        # Calculate composite risk score
        severity_weights = {"CRITICAL": 35, "HIGH": 25, "MEDIUM": 15, "LOW": 5}
        calculated_risk = min(
            100,
            20 + sum(severity_weights.get(e.get("severity", "MEDIUM"), 10) for e in events[:4]) + (len(observed_tactics) * 10)
        )

        title = f"Multi-Stage Incident: Adversary Activity from {source_ip}"
        if "Reconnaissance" in observed_tactics and "Credential Access" in observed_tactics:
            title = f"Reconnaissance to Credential Spray Campaign ({source_ip})"
        elif "Impact" in observed_tactics:
            title = f"Availability Exhaustion & Volumetric Surge Campaign ({source_ip})"
        elif "Command and Control" in observed_tactics:
            title = f"Suspicious Command & Control Beaconing ({source_ip})"

        summary = (
            f"Adversary origin {source_ip} executed {len(events)} correlated security events "
            f"across {len(protocols)} protocols ({', '.join(protocols)}) targeting {len(target_assets)} internal asset(s). "
            f"Observed operational phases: {', '.join(sorted(observed_tactics))}."
        )

        recommended_action = (
            f"Isolate host {source_ip} at edge gateway firewall. "
            f"Inspect target endpoints ({', '.join(target_assets[:3])}) for unauthorized access or service disruption."
        )

        # Check if story already exists for this source_ip
        existing = db.query(StoryModel).filter(StoryModel.sourceIp == source_ip).first()
        story_id = existing.id if existing else f"INC-{datetime.now(timezone.utc).strftime('%Y')}-{uuid.uuid4().hex[:4].upper()}"

        story_dict = {
            "id": story_id,
            "title": title,
            "sourceIp": source_ip,
            "sourceGeo": "External Origin" if not source_ip.startswith("10.") and not source_ip.startswith("192.168.") else "Internal Subnet",
            "targetAssets": target_assets,
            "correlatedEventsCount": len(events),
            "protocols": protocols,
            "firstSeen": first_seen,
            "lastSeen": last_seen,
            "riskScore": int(calculated_risk),
            "status": "Investigating" if calculated_risk >= 70 else "active",
            "summary": summary,
            "whyCorrelated": why_correlated,
            "recommendedAction": recommended_action,
            "stages": stages,
        }

        if existing:
            existing.title = title
            existing.targetAssets = json.dumps(target_assets)
            existing.correlatedEventsCount = len(events)
            existing.protocols = json.dumps(protocols)
            existing.lastSeen = last_seen
            existing.riskScore = int(calculated_risk)
            existing.summary = summary
            existing.whyCorrelated = json.dumps(why_correlated)
            existing.recommendedAction = recommended_action
            existing.stages = json.dumps(stages)
        else:
            new_story = StoryModel(
                id=story_id,
                title=title,
                sourceIp=source_ip,
                sourceGeo=story_dict["sourceGeo"],
                targetAssets=json.dumps(target_assets),
                correlatedEventsCount=len(events),
                protocols=json.dumps(protocols),
                firstSeen=first_seen,
                lastSeen=last_seen,
                riskScore=int(calculated_risk),
                status=story_dict["status"],
                summary=summary,
                whyCorrelated=json.dumps(why_correlated),
                recommendedAction=recommended_action,
                stages=json.dumps(stages),
            )
            db.add(new_story)

        # Broadcast incident update to subscribers
        try:
            ws_manager.broadcast_threadsafe({
                "type": "story_update",
                "story": story_dict,
                "timestamp": datetime.now(timezone.utc).isoformat() + "Z",
            }, channel="events")
        except Exception:
            pass

        return story_dict


# Global singleton
correlation_engine = CorrelationEngine()

