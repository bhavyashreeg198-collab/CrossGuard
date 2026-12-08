"""
CrossGuard — AI Security Analysis REST Endpoints
Provides authenticated endpoints for contextual event analysis,
anomaly scoring, and natural language SOC querying.
"""

from typing import Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from backend.core.security import require_permission, UserModel
from backend.ai.analyzer import soc_ai

router = APIRouter(prefix="/api/ai", tags=["AI & Threat Analysis"])


class AnalyzeEventRequest(BaseModel):
    event: Dict[str, Any] = Field(..., description="Security event or packet metadata dictionary")


class QueryAiRequest(BaseModel):
    query: str = Field(..., description="Natural language question regarding SOC telemetry or events")


@router.get("/status")
def get_ai_status(
    current_user: UserModel = Depends(require_permission("DASHBOARD_VIEW")),
):
    """
    Returns the operational status of the AI subsystem and local Ollama model connection.
    PROTECTED: Requires authenticated user with DASHBOARD_VIEW permission.
    """
    return soc_ai.check_ollama_status()


@router.post("/analyze-event")
def analyze_security_event(
    body: AnalyzeEventRequest,
    current_user: UserModel = Depends(require_permission("EVENTS_VIEW")),
):
    """
    Conducts forensic analysis, calculates anomaly score and Shannon entropy,
    and returns contextual playbooks for the provided event.
    PROTECTED: Requires authenticated user with EVENTS_VIEW permission.
    """
    return soc_ai.analyze_event(body.event)


@router.post("/query")
def query_soc_assistant(
    body: QueryAiRequest,
    current_user: UserModel = Depends(require_permission("DASHBOARD_VIEW")),
):
    """
    Evaluates a natural-language query regarding current platform telemetry, threats, and events.
    PROTECTED: Requires authenticated user with DASHBOARD_VIEW permission.
    """
    if not body.query or not body.query.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Query string cannot be empty.",
        )
    return soc_ai.answer_soc_query(body.query.strip())

