"""
CrossGuard — Detection REST API Endpoints
Provides authenticated endpoints for intrusion detection events,
rule configuration, triage status updates, and analytical statistics.
Enforces strict Role-Based Access Control (RBAC).
"""

import json
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.core.database import get_db, DetectionEventModel, EventModel
from backend.core.security import require_permission, UserModel
from backend.core.logging import app_logger, log_audit_event
from backend.detection.models import DetectionEvent, RuleConfig, DetectionStats
from backend.detection.engine import detection_engine

router = APIRouter(prefix="/api/detection", tags=["Intrusion Detection System"])


# ---------------------------------------------------------------------------
# Request & Response Schemas
# ---------------------------------------------------------------------------

class EventStatusUpdateRequest(BaseModel):
    status: str = Field(
        ...,
        description="New status: ACTIVE, ACKNOWLEDGED, RESOLVED, FALSE_POSITIVE",
    )
    notes: Optional[str] = Field(None, description="Analyst triage notes")


class RuleUpdateRequest(BaseModel):
    enabled: Optional[bool] = None
    severity: Optional[str] = None
    cooldown_seconds: Optional[float] = None
    parameters: Optional[Dict[str, Any]] = None


class PaginatedEventsResponse(BaseModel):
    items: List[Dict[str, Any]]
    total: int
    page: int
    page_size: int
    total_pages: int


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/events", response_model=PaginatedEventsResponse)
def list_detection_events(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=500),
    severity: Optional[str] = Query(None, description="Filter by severity (LOW, MEDIUM, HIGH, CRITICAL)"),
    detection_type: Optional[str] = Query(None, description="Filter by detection type (port_scan, dos, etc.)"),
    source_ip: Optional[str] = Query(None, description="Filter by source IP address"),
    destination_ip: Optional[str] = Query(None, description="Filter by destination IP address"),
    detection_status: Optional[str] = Query(None, description="Filter by status (ACTIVE, ACKNOWLEDGED, RESOLVED)"),
    current_user: UserModel = Depends(require_permission("DETECTION_VIEW")),
    db: Session = Depends(get_db),
):
    """
    Retrieves paginated intrusion detection events with multi-attribute filtering.
    PROTECTED: Requires authenticated user with DETECTION_VIEW permission.
    """
    query = db.query(DetectionEventModel)

    if isinstance(severity, str) and severity.upper() != "ALL":
        query = query.filter(DetectionEventModel.severity == severity.upper())
    if isinstance(detection_type, str) and detection_type.lower() != "all":
        query = query.filter(DetectionEventModel.detection_type == detection_type.lower())
    if isinstance(source_ip, str):
        query = query.filter(DetectionEventModel.source_ip == source_ip)
    if isinstance(destination_ip, str):
        query = query.filter(DetectionEventModel.destination_ip == destination_ip)
    if isinstance(detection_status, str) and detection_status.upper() != "ALL":
        query = query.filter(DetectionEventModel.detection_status == detection_status.upper())

    total = query.count()
    offset = (page - 1) * page_size
    records = query.order_by(DetectionEventModel.id.desc()).offset(offset).limit(page_size).all()

    items = []
    for r in records:
        try:
            obs = json.loads(r.observed_features) if r.observed_features else {}
        except Exception:
            obs = {}
        try:
            thr = json.loads(r.triggering_threshold) if r.triggering_threshold else {}
        except Exception:
            thr = {}
        try:
            evi = json.loads(r.evidence_references) if r.evidence_references else []
        except Exception:
            evi = []

        items.append({
            "id": r.event_id,
            "rule_id": r.rule_id,
            "detection_type": r.detection_type,
            "source_ip": r.source_ip,
            "destination_ip": r.destination_ip,
            "source_port": r.source_port,
            "destination_port": r.destination_port,
            "protocol": r.protocol,
            "severity": r.severity,
            "timestamp": r.timestamp,
            "observed_features": obs,
            "triggering_threshold": thr,
            "evidence_references": evi,
            "detection_status": r.detection_status,
            "description": r.description,
            "mitre_id": r.mitre_id,
            "mitre_tactic": r.mitre_tactic,
        })

    # If database is empty (e.g. freshly started memory-only capture), fall back to engine in-memory buffer
    if total == 0:
        filter_sev = severity if isinstance(severity, str) else None
        filter_type = detection_type if isinstance(detection_type, str) else None
        recent = detection_engine.get_recent_events(limit=page_size, severity=filter_sev, detection_type=filter_type)
        items = [e.model_dump() for e in recent]
        total = len(items)

    total_pages = (total + page_size - 1) // page_size if total > 0 else 1

    return PaginatedEventsResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/events/{event_id}")
def get_detection_event(
    event_id: str,
    current_user: UserModel = Depends(require_permission("DETECTION_VIEW")),
    db: Session = Depends(get_db),
):
    """
    Retrieves full details and forensic evidence for a specific intrusion detection event.
    PROTECTED: Requires authenticated user with DETECTION_VIEW permission.
    """
    record = db.query(DetectionEventModel).filter(DetectionEventModel.event_id == event_id).first()
    if not record:
        # Check in-memory ring buffer
        for e in detection_engine.get_recent_events(limit=500):
            if e.id == event_id:
                return e.model_dump()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Detection event with ID '{event_id}' was not found.",
        )

    try:
        obs = json.loads(record.observed_features) if record.observed_features else {}
    except Exception:
        obs = {}
    try:
        thr = json.loads(record.triggering_threshold) if record.triggering_threshold else {}
    except Exception:
        thr = {}
    try:
        evi = json.loads(record.evidence_references) if record.evidence_references else []
    except Exception:
        evi = []

    return {
        "id": record.event_id,
        "rule_id": record.rule_id,
        "detection_type": record.detection_type,
        "source_ip": record.source_ip,
        "destination_ip": record.destination_ip,
        "source_port": record.source_port,
        "destination_port": record.destination_port,
        "protocol": record.protocol,
        "severity": record.severity,
        "timestamp": record.timestamp,
        "observed_features": obs,
        "triggering_threshold": thr,
        "evidence_references": evi,
        "detection_status": record.detection_status,
        "description": record.description,
        "mitre_id": record.mitre_id,
        "mitre_tactic": record.mitre_tactic,
    }


@router.patch("/events/{event_id}/status")
def update_event_status(
    event_id: str,
    body: EventStatusUpdateRequest,
    current_user: UserModel = Depends(require_permission("DETECTION_MANAGE")),
    db: Session = Depends(get_db),
):
    """
    Updates the triage status of an intrusion detection event (e.g. ACKNOWLEDGED, RESOLVED).
    PROTECTED: Requires authenticated user with DETECTION_MANAGE permission (Admin or Analyst).
    """
    allowed_statuses = {"ACTIVE", "ACKNOWLEDGED", "RESOLVED", "FALSE_POSITIVE"}
    new_status = body.status.upper()
    if new_status not in allowed_statuses:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid status '{body.status}'. Allowed values: {', '.join(allowed_statuses)}.",
        )

    record = db.query(DetectionEventModel).filter(DetectionEventModel.event_id == event_id).first()
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Detection event with ID '{event_id}' was not found.",
        )

    old_status = record.detection_status
    record.detection_status = new_status

    # Also sync with legacy EventModel if exists
    legacy = db.query(EventModel).filter(EventModel.id == event_id).first()
    if legacy:
        legacy.status = new_status.lower()

    db.commit()

    log_audit_event(
        action="DETECTION_EVENT_TRIAGED",
        user_id=current_user.id,
        username=current_user.username,
        resource_type="DETECTION_EVENT",
        resource_id=event_id,
        status="SUCCESS",
        details={"status": new_status, "previous_status": old_status, "notes": body.notes or ""},
    )

    return {
        "event_id": event_id,
        "previous_status": old_status,
        "current_status": new_status,
        "updated_by": current_user.username,
    }


@router.get("/stats", response_model=DetectionStats)
def get_detection_statistics(
    current_user: UserModel = Depends(require_permission("DETECTION_VIEW")),
    db: Session = Depends(get_db),
):
    """
    Returns aggregated intrusion detection metrics and threat breakdown statistics.
    PROTECTED: Requires authenticated user with DETECTION_VIEW permission.
    """
    return detection_engine.get_stats()


@router.get("/rules", response_model=List[RuleConfig])
def list_detection_rules(
    current_user: UserModel = Depends(require_permission("DETECTION_VIEW")),
):
    """
    Lists all configured intrusion detection rules and active thresholds.
    PROTECTED: Requires authenticated user with DETECTION_VIEW permission.
    """
    return detection_engine.get_rules()


@router.patch("/rules/{rule_id}", response_model=RuleConfig)
def update_detection_rule(
    rule_id: str,
    updates: RuleUpdateRequest,
    current_user: UserModel = Depends(require_permission("DETECTION_MANAGE")),
):
    """
    Updates configuration, severity, cooldown, or enabled state for a detection rule.
    PROTECTED: Requires authenticated user with DETECTION_MANAGE permission (Admin or Analyst).
    """
    update_dict = updates.model_dump(exclude_unset=True)
    updated_rule = detection_engine.update_rule(rule_id, update_dict)
    if not updated_rule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Detection rule with ID '{rule_id}' was not found.",
        )

    log_audit_event(
        action="DETECTION_RULE_CONFIGURED",
        user_id=current_user.id,
        username=current_user.username,
        resource_type="DETECTION_RULE",
        resource_id=rule_id,
        status="SUCCESS",
        details={"updates": update_dict},
    )

    return updated_rule

