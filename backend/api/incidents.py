"""
CrossGuard — Incidents & Attack Storylines API
Provides endpoints for retrieving, managing, and triggering
cross-protocol event correlation and multi-stage attack reconstruction.
"""

import json
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.core.database import get_db, StoryModel
from backend.core.security import require_permission, UserModel
from backend.core.logging import app_logger, log_audit_event
from backend.correlation.engine import correlation_engine

router = APIRouter(prefix="/api", tags=["Incidents & Correlation"])


class StoryStatusUpdateRequest(BaseModel):
    status: str = Field(..., description="Status: Investigating, Mitigated, Resolved, False Positive")
    notes: Optional[str] = Field(None, description="Analyst investigation notes")


@router.get("/stories")
def list_stories(
    current_user: UserModel = Depends(require_permission("DASHBOARD_VIEW")),
    db: Session = Depends(get_db),
):
    """
    Returns all correlated attack storylines synthesized by the correlation engine.
    PROTECTED: Requires authenticated user with DASHBOARD_VIEW permission.
    """
    rows = db.query(StoryModel).order_by(StoryModel.riskScore.desc()).all()
    stories = []
    for r in rows:
        def safe_json(val, default):
            if isinstance(val, (list, dict)):
                return val
            try:
                return json.loads(val) if val else default
            except Exception:
                return default

        stories.append({
            "id": r.id,
            "title": r.title,
            "sourceIp": r.sourceIp,
            "sourceGeo": r.sourceGeo,
            "targetAssets": safe_json(r.targetAssets, []),
            "correlatedEventsCount": r.correlatedEventsCount,
            "protocols": safe_json(r.protocols, []),
            "firstSeen": r.firstSeen,
            "lastSeen": r.lastSeen,
            "riskScore": r.riskScore,
            "status": r.status,
            "summary": r.summary,
            "whyCorrelated": safe_json(r.whyCorrelated, []),
            "recommendedAction": r.recommendedAction,
            "stages": safe_json(r.stages, []),
        })
    return stories


@router.get("/stories/{story_id}")
def get_story_details(
    story_id: str,
    current_user: UserModel = Depends(require_permission("DASHBOARD_VIEW")),
    db: Session = Depends(get_db),
):
    """
    Retrieves full details, stage timeline, and target assets for an attack storyline.
    PROTECTED: Requires authenticated user with DASHBOARD_VIEW permission.
    """
    story = db.query(StoryModel).filter(StoryModel.id == story_id).first()
    if not story:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Story with ID '{story_id}' was not found.",
        )

    def safe_json(val, default):
        if isinstance(val, (list, dict)):
            return val
        try:
            return json.loads(val) if val else default
        except Exception:
            return default

    return {
        "id": story.id,
        "title": story.title,
        "sourceIp": story.sourceIp,
        "sourceGeo": story.sourceGeo,
        "targetAssets": safe_json(story.targetAssets, []),
        "correlatedEventsCount": story.correlatedEventsCount,
        "protocols": safe_json(story.protocols, []),
        "firstSeen": story.firstSeen,
        "lastSeen": story.lastSeen,
        "riskScore": story.riskScore,
        "status": story.status,
        "summary": story.summary,
        "whyCorrelated": safe_json(story.whyCorrelated, []),
        "recommendedAction": story.recommendedAction,
        "stages": safe_json(story.stages, []),
    }


@router.post("/correlation/correlate-now")
def run_correlation(
    current_user: UserModel = Depends(require_permission("RULES_MANAGE")),
    db: Session = Depends(get_db),
):
    """
    Triggers an immediate correlation pass over all recent security events.
    PROTECTED: Requires authenticated user with RULES_MANAGE permission.
    """
    stories = correlation_engine.correlate_events(db_session=db)
    return {
        "status": "success",
        "correlated_stories_count": len(stories),
        "stories": stories,
    }


@router.patch("/stories/{story_id}/status")
def update_story_status(
    story_id: str,
    body: StoryStatusUpdateRequest,
    current_user: UserModel = Depends(require_permission("INVESTIGATIONS_MANAGE")),
    db: Session = Depends(get_db),
):
    """
    Updates the lifecycle status of an attack story.
    PROTECTED: Requires authenticated user with INVESTIGATIONS_MANAGE permission.
    """
    story = db.query(StoryModel).filter(StoryModel.id == story_id).first()
    if not story:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Story with ID '{story_id}' was not found.",
        )

    old_status = story.status
    story.status = body.status
    db.commit()

    log_audit_event(
        action="INCIDENT_STATUS_UPDATED",
        username=current_user.username,
        user_id=current_user.id,
        resource_type="STORY",
        resource_id=story_id,
        status="SUCCESS",
        details={"previous_status": old_status, "new_status": body.status, "notes": body.notes or ""},
    )

    return {
        "story_id": story_id,
        "previous_status": old_status,
        "current_status": body.status,
        "updated_by": current_user.username,
    }

