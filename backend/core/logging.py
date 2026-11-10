"""
CrossGuard — Centralized Structured Logging & Audit Trail Engine
Provides JSON and formatted console logging, log rotation, and security audit logging.
"""

import os
import sys
import json
import logging
from logging.handlers import RotatingFileHandler
from datetime import datetime
from typing import Optional, Dict, Any

from backend.core.config import settings

# Dedicated loggers
app_logger = logging.getLogger("crossguard.app")
audit_logger = logging.getLogger("crossguard.audit")

_initialized = False


class StructuredFormatter(logging.Formatter):
    """Formats log records as structured text or JSON."""

    def format(self, record: logging.LogRecord) -> str:
        log_data = {
            "timestamp": datetime.utcnow().isoformat() + "Z",
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "module": record.module,
            "line": record.lineno,
        }
        if hasattr(record, "extra_data") and isinstance(record.extra_data, dict):
            # Sanitize any sensitive fields before outputting
            sanitized = {}
            for k, v in record.extra_data.items():
                if any(s in k.lower() for s in ("password", "token", "secret", "pin", "auth", "credential")):
                    sanitized[k] = "[REDACTED]"
                else:
                    sanitized[k] = v
            log_data["data"] = sanitized

        if record.exc_info:
            log_data["exception"] = self.formatException(record.exc_info)

        return json.dumps(log_data)


def setup_logging():
    """Initializes root, application, and audit logger handlers."""
    global _initialized
    if _initialized:
        return
    _initialized = True

    log_level = getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO)
    app_logger.setLevel(log_level)
    audit_logger.setLevel(logging.INFO)

    # Console Handler with clear readable formatting
    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setLevel(log_level)
    console_formatter = logging.Formatter(
        "[%(asctime)s] [%(levelname)s] [%(name)s] %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )
    console_handler.setFormatter(console_formatter)
    app_logger.addHandler(console_handler)
    audit_logger.addHandler(console_handler)

    # File Handler with rotation
    if settings.LOG_FILE:
        try:
            log_dir = os.path.dirname(os.path.abspath(settings.LOG_FILE))
            os.makedirs(log_dir, exist_ok=True)

            file_handler = RotatingFileHandler(
                settings.LOG_FILE,
                maxBytes=10 * 1024 * 1024,  # 10 MB per file
                backupCount=5,
                encoding="utf-8",
            )
            file_handler.setLevel(log_level)
            file_handler.setFormatter(StructuredFormatter())
            app_logger.addHandler(file_handler)
            audit_logger.addHandler(file_handler)
        except Exception as e:
            print(f"[WARN] Could not initialize rotating log file: {e}", file=sys.stderr)


# Run setup on import
setup_logging()


def sanitize_payload(payload: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Sanitizes sensitive keys from any audit dictionary."""
    if not payload:
        return {}
    clean = {}
    for k, v in payload.items():
        if any(s in str(k).lower() for s in ("password", "pin", "secret", "token", "hash", "answer", "key")):
            clean[k] = "[REDACTED]"
        elif isinstance(v, dict):
            clean[k] = sanitize_payload(v)
        else:
            clean[k] = v
    return clean


def log_audit_event(
    action: str,
    username: str,
    resource_type: str,
    status: str = "SUCCESS",
    resource_id: Optional[str] = None,
    user_id: Optional[str] = None,
    ip_address: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
    db_session=None,
):
    """
    Records an immutable audit event to logs and database.
    Never logs passwords, tokens, or security answers.
    """
    clean_details = sanitize_payload(details)
    event_timestamp = datetime.utcnow().isoformat() + "Z"

    record = {
        "timestamp": event_timestamp,
        "action": action,
        "username": username,
        "userId": user_id,
        "resourceType": resource_type,
        "resourceId": resource_id,
        "status": status,
        "ipAddress": ip_address,
        "details": clean_details,
    }

    # Log to audit logger
    audit_logger.info(
        f"AUDIT | {action} | user={username} | resource={resource_type}:{resource_id} | status={status} | ip={ip_address}",
        extra={"extra_data": record},
    )

    # Persist to database if a session is provided
    if db_session is not None:
        try:
            from backend.core.database import AuditLogModel
            import uuid

            audit_entry = AuditLogModel(
                id=f"AUD-{uuid.uuid4().hex[:12]}",
                timestamp=event_timestamp,
                user_id=user_id,
                username=username,
                action=action,
                resource_type=resource_type,
                resource_id=resource_id,
                details=json.dumps(clean_details) if clean_details else None,
                ip_address=ip_address,
                status=status,
            )
            db_session.add(audit_entry)
            db_session.commit()
        except Exception as e:
            app_logger.warning(f"Failed to persist audit log entry to database: {e}")
