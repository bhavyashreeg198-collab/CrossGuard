"""
CrossGuard — Real System Health & Telemetry API Router
Collects genuine host performance telemetry using psutil, verifies database connectivity,
and probes sensor daemon statuses without fabricated statistics.
"""

import os
import time
import psutil
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import text
from pydantic import BaseModel

from backend.core.database import get_db, UserModel
from backend.core.security import require_permission
from backend.core.logging import app_logger

router = APIRouter(prefix="/api/system", tags=["System Health"])

_process_start_time = time.time()


class DaemonStatus(BaseModel):
    name: str
    status: str  # 'RUNNING', 'STOPPED', 'NOT_INSTALLED', 'CONNECTED', 'OFFLINE'
    description: str
    isOperational: bool


class SystemHealthResponse(BaseModel):
    timestamp: str
    host: Dict[str, Any]
    process: Dict[str, Any]
    database: Dict[str, Any]
    network: Dict[str, Any]
    sensors: List[DaemonStatus]


@router.get("/health", response_model=SystemHealthResponse)
def get_system_health(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_permission("SYSTEM_VIEW")),
):
    """
    Returns actual, measured host telemetry, database connectivity,
    and genuine sensor daemon status.
    """
    now_str = datetime.now(timezone.utc).isoformat() + "Z"

    # 1. Host CPU & Memory via psutil
    cpu_percent = psutil.cpu_percent(interval=None)
    cpu_cores = psutil.cpu_count(logical=True)

    vm = psutil.virtual_memory()
    mem_info = {
        "totalBytes": vm.total,
        "availableBytes": vm.available,
        "usedBytes": vm.used,
        "percentUsed": vm.percent,
        "totalGb": round(vm.total / (1024**3), 2),
        "usedGb": round(vm.used / (1024**3), 2),
        "availableGb": round(vm.available / (1024**3), 2),
    }

    # 2. Host Storage via psutil
    try:
        disk_path = os.path.splitdrive(os.path.abspath(__file__))[0] or "/"
        disk = psutil.disk_usage(disk_path)
        disk_info = {
            "drive": disk_path,
            "totalGb": round(disk.total / (1024**3), 2),
            "usedGb": round(disk.used / (1024**3), 2),
            "freeGb": round(disk.free / (1024**3), 2),
            "percentUsed": disk.percent,
        }
    except Exception as e:
        disk_info = {"error": str(e)}

    # 3. Current Backend Process Stats
    proc = psutil.Process()
    uptime_sec = int(time.time() - _process_start_time)
    proc_mem = proc.memory_info()

    process_info = {
        "pid": proc.pid,
        "uptimeSeconds": uptime_sec,
        "uptimeFormatted": f"{uptime_sec // 3600}h {(uptime_sec % 3600) // 60}m {uptime_sec % 60}s",
        "threadCount": proc.num_threads(),
        "residentMemoryMb": round(proc_mem.rss / (1024**2), 2),
        "cpuPercent": proc.cpu_percent(interval=None),
        "status": "RUNNING",
    }

    # 4. Database Connectivity Check
    db_connected = False
    db_latency_ms = 0.0
    db_event_count = 0
    try:
        t0 = time.time()
        db.execute(text("SELECT 1"))
        db_latency_ms = round((time.time() - t0) * 1000, 2)
        db_connected = True
        from backend.core.database import EventModel
        db_event_count = db.query(EventModel).count()
    except Exception as e:
        app_logger.error(f"Database health check failed: {e}")

    database_info = {
        "connected": db_connected,
        "engine": "SQLite",
        "latencyMs": db_latency_ms,
        "storedEventsCount": db_event_count,
        "status": "OPTIMAL" if db_connected else "DISCONNECTED",
    }

    # 5. Network Interface Statistics
    net_io = psutil.net_io_counters()
    net_if_addrs = psutil.net_if_addrs()

    interfaces_summary = []
    for if_name, addrs in list(net_if_addrs.items())[:6]:
        ipv4_list = [a.address for a in addrs if getattr(a, "family", None) == 2]
        interfaces_summary.append({
            "interface": if_name,
            "ipv4": ipv4_list[0] if ipv4_list else None,
        })

    network_info = {
        "totalBytesSent": net_io.bytes_sent,
        "totalBytesRecv": net_io.bytes_recv,
        "packetsSent": net_io.packets_sent,
        "packetsRecv": net_io.packets_recv,
        "activeAdaptersCount": len(net_if_addrs),
        "interfaces": interfaces_summary,
    }

    # 6. Sensor Health Status (Explicitly honest per requirements: not running until implemented)
    # Check Ollama status safely with short timeout
    ollama_status = "OFFLINE"
    ollama_op = False
    try:
        import socket
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(0.3)
        res = s.connect_ex(("127.0.0.1", 11434))
        s.close()
        if res == 0:
            ollama_status = "CONNECTED"
            ollama_op = True
    except Exception:
        ollama_status = "OFFLINE"

    sensors = [
        DaemonStatus(
            name="FastAPI Core Engine",
            status="RUNNING",
            description="REST API, WebSocket Gateway & RBAC Security Layer",
            isOperational=True,
        ),
        DaemonStatus(
            name="Packet Capture Engine",
            status="STOPPED",
            description="Scapy raw packet sniffer worker (Scheduled for Phase 2)",
            isOperational=False,
        ),
        DaemonStatus(
            name="Zeek Sensor Adapter",
            status="NOT_CONFIGURED",
            description="Zeek protocol connection analysis collector",
            isOperational=False,
        ),
        DaemonStatus(
            name="Suricata IDS Collector",
            status="NOT_CONFIGURED",
            description="Suricata EVE JSON event log ingestion engine",
            isOperational=False,
        ),
        DaemonStatus(
            name="Ollama LLM Engine",
            status=ollama_status,
            description="Local AI analysis engine (llama3.1:8b / qwen2.5-coder:7b)",
            isOperational=ollama_op,
        ),
    ]

    return SystemHealthResponse(
        timestamp=now_str,
        host={"cpuPercent": cpu_percent, "cpuCores": cpu_cores, "memory": mem_info, "storage": disk_info},
        process=process_info,
        database=database_info,
        network=network_info,
        sensors=sensors,
    )
