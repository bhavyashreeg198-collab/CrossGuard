"""
CrossGuard — Network Monitoring REST API & Real-Time Telemetry Pipeline
Provides authenticated endpoints for interface discovery, capture lifecycle management,
packet ring buffer retrieval, bidirectional flow queries, and WebSocket broadcasting.
"""

import time
from datetime import datetime, timezone
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.core.database import (
    get_db,
    CaptureSessionModel,
    NetworkFlowModel,
)
from backend.core.security import require_permission, get_current_user, UserModel
from backend.core.logging import app_logger, log_audit_event
from backend.core.websocket import ws_manager
from backend.collectors.interface_discovery import (
    get_network_interfaces,
    check_packet_capture_driver,
    resolve_and_validate_interface,
    NetworkInterfaceInfo,
    DriverDiagnosticStatus,
)
from backend.collectors.packet_capture import (
    capture_engine,
    CaptureStatus,
    CapturedPacketMetadata,
)
from backend.collectors.flow_tracker import NetworkFlowRecord

router = APIRouter(prefix="/api/monitoring", tags=["Network Monitoring & Capture"])


# ---------------------------------------------------------------------------
# Request & Response Schemas
# ---------------------------------------------------------------------------

class StartCaptureRequest(BaseModel):
    interface: str = Field(..., description="Name, identifier, or device path of the target interface.")
    bpf_filter: Optional[str] = Field(None, description="Optional Berkeley Packet Filter (e.g. 'tcp port 80').")


class InterfacesResponse(BaseModel):
    interfaces: List[NetworkInterfaceInfo]
    diagnostics: DriverDiagnosticStatus
    count: int


class MonitoringStatsResponse(BaseModel):
    state: str
    session_id: Optional[str] = None
    interface: Optional[str] = None
    uptime_seconds: float
    total_packets: int
    total_bytes: int
    dropped_packets: int
    packets_per_second: float
    bytes_per_second: float
    protocol_distribution: Dict[str, int]
    active_flows_count: int


# ---------------------------------------------------------------------------
# Throttled WebSocket Broadcast Hook
# ---------------------------------------------------------------------------

_last_broadcast_time = 0.0
_BROADCAST_INTERVAL = 0.25  # 250ms throttle to prevent overwhelming the client


def _on_packet_captured(pkt: CapturedPacketMetadata):
    """Callback triggered on each captured packet; throttles streaming updates."""
    global _last_broadcast_time
    now = time.time()
    if now - _last_broadcast_time >= _BROADCAST_INTERVAL:
        _last_broadcast_time = now
        # Broadcast recent packet update to subscribers
        ws_manager.broadcast_threadsafe(
            {
                "type": "packet",
                "timestamp": pkt.timestamp,
                "data": pkt.model_dump(),
            },
            channel="packets",
        )
        # Broadcast live counter metrics to kpi channel
        status = capture_engine.get_status()
        ws_manager.broadcast_threadsafe(
            {
                "type": "monitoring_metrics",
                "timestamp": datetime.now(timezone.utc).isoformat() + "Z",
                "data": {
                    "total_packets": status.total_packets,
                    "total_bytes": status.total_bytes,
                    "pps": status.packets_per_second,
                    "bps": status.bytes_per_second,
                    "protocols": status.protocol_distribution.model_dump(),
                    "active_flows": status.active_flows_count,
                },
            },
            channel="kpi",
        )


def _on_flow_updated(flow: NetworkFlowRecord):
    """Callback triggered on flow updates; broadcasts to 'flows' channel."""
    ws_manager.broadcast_threadsafe(
        {
            "type": "flow_update",
            "timestamp": datetime.now(timezone.utc).isoformat() + "Z",
            "data": flow.model_dump(),
        },
        channel="flows",
    )


# Attach engine callbacks once
capture_engine.register_packet_callback(_on_packet_captured)
capture_engine.register_flow_callback(_on_flow_updated)


# ---------------------------------------------------------------------------
# REST Endpoints
# ---------------------------------------------------------------------------

@router.get("/interfaces", response_model=InterfacesResponse)
def list_interfaces(
    current_user: UserModel = Depends(require_permission("MONITORING_VIEW")),
):
    """
    Enumerates all real host network interfaces with IPv4/IPv6, MAC,
    operational state, loopback flag, and capture readiness.
    """
    ifaces = get_network_interfaces()
    diag = check_packet_capture_driver()
    return InterfacesResponse(
        interfaces=ifaces,
        diagnostics=diag,
        count=len(ifaces),
    )


@router.get("/diagnostics", response_model=DriverDiagnosticStatus)
def get_driver_diagnostics(
    current_user: UserModel = Depends(require_permission("MONITORING_VIEW")),
):
    """
    Returns packet capture driver availability, permission evaluation,
    and platform remediation steps (Windows Npcap / Linux libpcap).
    """
    return check_packet_capture_driver()


@router.post("/start", response_model=CaptureStatus)
def start_capture(
    request: StartCaptureRequest,
    current_user: UserModel = Depends(require_permission("MONITORING_MANAGE")),
    db: Session = Depends(get_db),
):
    """
    Starts real packet capture on the selected local interface.
    Prevents duplicate capture workers and persists session metadata.
    """
    try:
        status_res = capture_engine.start(request.interface, bpf_filter=request.bpf_filter)

        # Persist session in database
        session_row = CaptureSessionModel(
            id=status_res.session_id,
            interface_name=status_res.interface_name or request.interface,
            started_at=status_res.started_at or datetime.now(timezone.utc).isoformat() + "Z",
            status="RUNNING",
            total_packets=0,
            total_bytes=0,
            dropped_packets=0,
            bpf_filter=request.bpf_filter,
        )
        db.add(session_row)
        db.commit()

        log_audit_event(
            action="CAPTURE_STARTED",
            username=current_user.username,
            resource_type="NETWORK_INTERFACE",
            resource_id=request.interface,
            status="SUCCESS",
            details={
                "session_id": status_res.session_id,
                "interface": request.interface,
                "bpf_filter": request.bpf_filter,
            },
            db_session=db,
        )

        ws_manager.broadcast_threadsafe(
            {"type": "capture_status", "state": status_res.state, "session_id": status_res.session_id},
            channel="status",
        )

        return status_res

    except PermissionError as pe:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(pe),
        )
    except ValueError as ve:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve),
        )
    except RuntimeError as re:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(re),
        )


@router.post("/pause", response_model=CaptureStatus)
def pause_capture(
    current_user: UserModel = Depends(require_permission("MONITORING_MANAGE")),
    db: Session = Depends(get_db),
):
    """Pauses traffic capture without terminating the worker thread."""
    try:
        status_res = capture_engine.pause()

        if status_res.session_id:
            row = db.query(CaptureSessionModel).filter(CaptureSessionModel.id == status_res.session_id).first()
            if row:
                row.status = "PAUSED"
                db.commit()

        log_audit_event(
            action="CAPTURE_PAUSED",
            username=current_user.username,
            resource_type="CAPTURE_SESSION",
            resource_id=status_res.session_id,
            status="SUCCESS",
            db_session=db,
        )

        ws_manager.broadcast_threadsafe(
            {"type": "capture_status", "state": "PAUSED", "session_id": status_res.session_id},
            channel="status",
        )

        return status_res

    except RuntimeError as re:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(re))


@router.post("/resume", response_model=CaptureStatus)
def resume_capture(
    current_user: UserModel = Depends(require_permission("MONITORING_MANAGE")),
    db: Session = Depends(get_db),
):
    """Resumes packet ingestion on the paused interface."""
    try:
        status_res = capture_engine.resume()

        if status_res.session_id:
            row = db.query(CaptureSessionModel).filter(CaptureSessionModel.id == status_res.session_id).first()
            if row:
                row.status = "RUNNING"
                db.commit()

        log_audit_event(
            action="CAPTURE_RESUMED",
            username=current_user.username,
            resource_type="CAPTURE_SESSION",
            resource_id=status_res.session_id,
            status="SUCCESS",
            db_session=db,
        )

        ws_manager.broadcast_threadsafe(
            {"type": "capture_status", "state": "RUNNING", "session_id": status_res.session_id},
            channel="status",
        )

        return status_res

    except RuntimeError as re:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(re))


@router.post("/stop", response_model=CaptureStatus)
def stop_capture(
    current_user: UserModel = Depends(require_permission("MONITORING_MANAGE")),
    db: Session = Depends(get_db),
):
    """
    Stops packet capture and flushes final statistics and active network flows
    to the database.
    """
    status_res = capture_engine.stop()

    if status_res.session_id:
        row = db.query(CaptureSessionModel).filter(CaptureSessionModel.id == status_res.session_id).first()
        if row:
            row.status = "STOPPED"
            row.stopped_at = datetime.now(timezone.utc).isoformat() + "Z"
            row.total_packets = status_res.total_packets
            row.total_bytes = status_res.total_bytes
            row.dropped_packets = status_res.dropped_packets

        # Flush active flows to network_flows table
        active_flows = capture_engine.flow_tracker.get_active_flows(limit=500)
        for f in active_flows:
            existing = db.query(NetworkFlowModel).filter(NetworkFlowModel.id == f.id).first()
            if not existing:
                flow_row = NetworkFlowModel(
                    id=f.id,
                    session_id=status_res.session_id,
                    source_ip=f.source_ip,
                    source_port=f.source_port,
                    dest_ip=f.dest_ip,
                    dest_port=f.dest_port,
                    protocol=f.protocol,
                    state=f.state,
                    packets_in=f.packets_in,
                    packets_out=f.packets_out,
                    bytes_in=f.bytes_in,
                    bytes_out=f.bytes_out,
                    first_seen=f.first_seen,
                    last_seen=f.last_seen,
                    duration_seconds=f.duration_seconds,
                    tcp_flags=f.tcp_flags,
                    risk_score=f.risk_score,
                )
                db.add(flow_row)
        try:
            db.commit()
        except Exception as e:
            db.rollback()
            app_logger.error(f"Failed to persist network flows upon capture stop: {e}")

        log_audit_event(
            action="CAPTURE_STOPPED",
            username=current_user.username,
            resource_type="CAPTURE_SESSION",
            resource_id=status_res.session_id,
            status="SUCCESS",
            details={
                "total_packets": status_res.total_packets,
                "total_bytes": status_res.total_bytes,
                "active_flows_persisted": len(active_flows),
            },
            db_session=db,
        )

    ws_manager.broadcast_threadsafe(
        {"type": "capture_status", "state": "STOPPED", "session_id": status_res.session_id},
        channel="status",
    )

    return status_res


@router.get("/status", response_model=CaptureStatus)
def get_status(
    current_user: UserModel = Depends(require_permission("MONITORING_VIEW")),
):
    """Returns current capture state, throughput metrics, and protocol counts."""
    return capture_engine.get_status()


@router.get("/stats", response_model=MonitoringStatsResponse)
def get_stats(
    current_user: UserModel = Depends(require_permission("MONITORING_VIEW")),
):
    """Detailed telemetry counters and bandwidth measurements."""
    s = capture_engine.get_status()
    return MonitoringStatsResponse(
        state=s.state,
        session_id=s.session_id,
        interface=s.interface_name,
        uptime_seconds=s.uptime_seconds,
        total_packets=s.total_packets,
        total_bytes=s.total_bytes,
        dropped_packets=s.dropped_packets,
        packets_per_second=s.packets_per_second,
        bytes_per_second=s.bytes_per_second,
        protocol_distribution=s.protocol_distribution.model_dump(),
        active_flows_count=s.active_flows_count,
    )


@router.get("/packets/recent", response_model=List[CapturedPacketMetadata])
def get_recent_packets(
    limit: int = Query(50, ge=1, le=500),
    current_user: UserModel = Depends(require_permission("MONITORING_VIEW")),
):
    """Returns recent captured packets from the in-memory ring buffer."""
    return capture_engine.get_recent_packets(limit=limit)


@router.get("/flows", response_model=List[NetworkFlowRecord])
def get_active_flows(
    limit: int = Query(50, ge=1, le=500),
    protocol: Optional[str] = Query(None),
    current_user: UserModel = Depends(require_permission("MONITORING_VIEW")),
):
    """Returns currently tracked bidirectional network flows."""
    flows = capture_engine.flow_tracker.get_active_flows(limit=limit)
    if protocol:
        p_clean = protocol.upper().strip()
        flows = [f for f in flows if f.protocol == p_clean]
    return flows

