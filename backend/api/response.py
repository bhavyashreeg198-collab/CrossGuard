"""
CrossGuard — Threat Response REST API Endpoints
Provides authenticated endpoints for active firewall management,
blocking hostile source IPs, and viewing mitigation audit trails.
"""

from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from backend.core.security import require_permission, UserModel
from backend.core.logging import log_audit_event
from backend.response.firewall import firewall_manager

router = APIRouter(prefix="/api/response", tags=["Threat Response & Mitigation"])


class BlockIpRequest(BaseModel):
    ip: str = Field(..., description="Target IPv4 or IPv6 address to block")
    reason: str = Field("Automated threat mitigation", description="Operational justification")
    duration_seconds: int = Field(900, ge=60, le=86400, description="Block duration in seconds (1 min to 24 hours)")


@router.get("/blocks")
def list_blocks(
    current_user: UserModel = Depends(require_permission("RESPONSE_EXECUTE")),
):
    """
    Returns all active host and perimeter firewall blocks.
    PROTECTED: Requires authenticated user with RESPONSE_EXECUTE permission.
    """
    return {
        "active_blocks": firewall_manager.list_blocked_ips(),
        "total": len(firewall_manager.list_blocked_ips()),
    }


@router.post("/block")
def block_ip_address(
    body: BlockIpRequest,
    current_user: UserModel = Depends(require_permission("RESPONSE_EXECUTE")),
):
    """
    Enacts an immediate firewall block against a hostile source address.
    PROTECTED: Requires authenticated user with RESPONSE_EXECUTE permission.
    """
    try:
        record = firewall_manager.block_ip(
            ip=body.ip,
            reason=body.reason,
            duration_seconds=body.duration_seconds,
            username=current_user.username,
        )

        log_audit_event(
            action="IP_BLOCK_ENACTED",
            username=current_user.username,
            user_id=current_user.id,
            resource_type="FIREWALL_RULE",
            resource_id=body.ip,
            status="SUCCESS",
            details={"ip": body.ip, "reason": body.reason, "duration": body.duration_seconds},
        )

        return {
            "status": "success",
            "message": f"Successfully blocked IP {body.ip} on firewall for {body.duration_seconds}s.",
            "rule": record,
        }
    except ValueError as ve:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve),
        )


@router.delete("/block/{ip}")
def unblock_ip_address(
    ip: str,
    current_user: UserModel = Depends(require_permission("RESPONSE_EXECUTE")),
):
    """
    Removes an active firewall block for a specified IP address.
    PROTECTED: Requires authenticated user with RESPONSE_EXECUTE permission.
    """
    success = firewall_manager.unblock_ip(ip=ip, username=current_user.username)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"IP address '{ip}' is not currently in the active block list.",
        )

    log_audit_event(
        action="IP_BLOCK_REMOVED",
        username=current_user.username,
        user_id=current_user.id,
        resource_type="FIREWALL_RULE",
        resource_id=ip,
        status="SUCCESS",
        details={"ip": ip},
    )

    return {
        "status": "success",
        "message": f"Firewall rule for IP {ip} successfully removed.",
    }

