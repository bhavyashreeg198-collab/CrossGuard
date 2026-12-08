"""
CrossGuard — Database Layer & SQLAlchemy ORM Foundation
Configures connection pooling, declarative models, FastAPI session dependencies,
and preserves all existing SQLite data.
"""

import os
from datetime import datetime
from typing import Generator
from sqlalchemy import (
    create_engine,
    Column,
    String,
    Integer,
    Float,
    Boolean,
    Text,
    ForeignKey,
    event,
)
from sqlalchemy.orm import declarative_base, sessionmaker, relationship, Session
from sqlalchemy.engine import Engine

from backend.core.config import settings
from backend.core.config import settings
from backend.core.logging import app_logger

# Canonical resolved filesystem path to the production application database
PROD_DB_PATH = os.path.normcase(
    os.path.abspath(
        os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "crossguard.db")
    )
)

# Configure SQLAlchemy Engine
connect_args = {}
if settings.DB_URL.startswith("sqlite"):
    connect_args["check_same_thread"] = False

engine = create_engine(
    settings.DB_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
)


@event.listens_for(Engine, "connect")
def verify_test_db_safety_and_pragmas(dbapi_connection, connection_record):
    """
    Database Safety Guard and Pragma Handler:
    1. During automated testing (CROSSGUARD_TESTING=1), strictly prohibits any connection
       to the resolved filesystem path of backend/crossguard.db.
    2. Enforces PRAGMA foreign_keys=ON for all SQLite database connections.
    """
    cursor = dbapi_connection.cursor()
    try:
        if os.environ.get("CROSSGUARD_TESTING") == "1":
            try:
                rows = cursor.execute("PRAGMA database_list").fetchall()
                for _seq, _name, file_path in rows:
                    if file_path and os.path.normcase(os.path.abspath(file_path)) == PROD_DB_PATH:
                        raise RuntimeError(
                            f"DATABASE SAFETY GUARD VIOLATION: Automated testing attempted to connect to "
                            f"production database at '{file_path}'! Connection rejected."
                        )
            except Exception as e:
                if "DATABASE SAFETY GUARD VIOLATION" in str(e):
                    raise
        cursor.execute("PRAGMA foreign_keys=ON")
    finally:
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def set_database_engine(new_engine):
    """
    Rebinds the database layer and SessionLocal sessionmaker to a new engine.
    Used by the test harness for strictly isolated temporary or in-memory testing.
    """
    global engine, SessionLocal
    engine = new_engine
    SessionLocal.configure(bind=new_engine)


def get_engine():
    """Returns the currently active SQLAlchemy Engine instance."""
    return engine


# ---------------------------------------------------------------------------
# Foundation Models
# ---------------------------------------------------------------------------

class UserModel(Base):
    """Analyst and administrator user accounts."""
    __tablename__ = "users"

    id = Column(String(64), primary_key=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    email = Column(String(128), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    pin_hash = Column(String(255), nullable=True)
    role = Column(String(32), nullable=False, default="SOC_ANALYST")  # ADMIN, SOC_ANALYST, VIEWER
    passkey_enabled = Column(Boolean, default=True)
    security_question = Column(String(255), nullable=True)
    security_answer_hash = Column(String(255), nullable=True)
    is_first_time_login = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(String(32), nullable=False)
    last_login_at = Column(String(32), nullable=True)

    refresh_tokens = relationship("RefreshTokenModel", back_populates="user", cascade="all, delete-orphan")


class RefreshTokenModel(Base):
    """Active and revoked JWT refresh tokens with single-use rotation and family tracking."""
    __tablename__ = "refresh_tokens"

    id = Column(String(64), primary_key=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(255), unique=True, nullable=False, index=True)
    family_id = Column(String(64), nullable=True, index=True)
    replaced_by = Column(String(64), nullable=True)
    expires_at = Column(String(32), nullable=False)
    revoked = Column(Boolean, default=False)
    created_at = Column(String(32), nullable=False)

    user = relationship("UserModel", back_populates="refresh_tokens")


class AuditLogModel(Base):
    """Immutable audit log for security-critical actions."""
    __tablename__ = "audit_logs"

    id = Column(String(64), primary_key=True)
    timestamp = Column(String(32), nullable=False, index=True)
    user_id = Column(String(64), nullable=True, index=True)
    username = Column(String(64), nullable=False)
    action = Column(String(64), nullable=False)
    resource_type = Column(String(64), nullable=False)
    resource_id = Column(String(128), nullable=True)
    details = Column(Text, nullable=True)
    ip_address = Column(String(64), nullable=True)
    status = Column(String(32), nullable=False)


class SystemSettingModel(Base):
    """System configuration parameters stored in database."""
    __tablename__ = "system_settings"

    key = Column(String(64), primary_key=True)
    value = Column(Text, nullable=False)
    updated_at = Column(String(32), nullable=False)
    updated_by = Column(String(64), nullable=True)


class CaptureSessionModel(Base):
    """Network interface packet capture sessions."""
    __tablename__ = "capture_sessions"

    id = Column(String(64), primary_key=True)
    interface_name = Column(String(128), nullable=False, index=True)
    started_at = Column(String(32), nullable=False, index=True)
    stopped_at = Column(String(32), nullable=True)
    status = Column(String(32), nullable=False, default="RUNNING")  # RUNNING, PAUSED, STOPPED, ERROR
    total_packets = Column(Integer, default=0)
    total_bytes = Column(Integer, default=0)
    dropped_packets = Column(Integer, default=0)
    bpf_filter = Column(String(255), nullable=True)
    pcap_path = Column(String(255), nullable=True)

    flows = relationship("NetworkFlowModel", back_populates="session", cascade="all, delete-orphan")


class NetworkFlowModel(Base):
    """Bidirectional 5-tuple network session flows."""
    __tablename__ = "network_flows"

    id = Column(String(64), primary_key=True)
    session_id = Column(String(64), ForeignKey("capture_sessions.id", ondelete="CASCADE"), nullable=True, index=True)
    source_ip = Column(String(64), nullable=False, index=True)
    source_port = Column(Integer, nullable=False)
    dest_ip = Column(String(64), nullable=False, index=True)
    dest_port = Column(Integer, nullable=False)
    protocol = Column(String(32), nullable=False, index=True)  # TCP, UDP, ICMP
    state = Column(String(32), nullable=False, default="ESTABLISHED")
    packets_in = Column(Integer, default=0)
    packets_out = Column(Integer, default=0)
    bytes_in = Column(Integer, default=0)
    bytes_out = Column(Integer, default=0)
    first_seen = Column(String(32), nullable=False)
    last_seen = Column(String(32), nullable=False, index=True)
    duration_seconds = Column(Float, default=0.0)
    tcp_flags = Column(String(64), nullable=True)
    risk_score = Column(Integer, default=0)

    session = relationship("CaptureSessionModel", back_populates="flows")


class DetectionEventModel(Base):
    """
    Intrusion detection events generated by Stage 3 detection rules.
    Maintains complete audit trail, observed features, triggering thresholds,
    and evidence references without mutating legacy tables.
    """
    __tablename__ = "detection_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    event_id = Column(String(64), unique=True, nullable=False, index=True)
    rule_id = Column(String(64), nullable=False, index=True)
    detection_type = Column(String(64), nullable=False, index=True)
    source_ip = Column(String(64), nullable=False, index=True)
    destination_ip = Column(String(64), nullable=False, index=True)
    source_port = Column(Integer, nullable=True)
    destination_port = Column(Integer, nullable=True)
    protocol = Column(String(32), nullable=False, index=True)
    severity = Column(String(32), nullable=False, index=True)  # LOW, MEDIUM, HIGH, CRITICAL
    timestamp = Column(String(64), nullable=False, index=True)
    observed_features = Column(Text, nullable=False)           # JSON serialized features
    triggering_threshold = Column(Text, nullable=False)        # JSON serialized or formatted threshold
    evidence_references = Column(Text, nullable=False)         # JSON serialized packet/flow references
    detection_status = Column(String(32), nullable=False, default="ACTIVE", index=True)  # ACTIVE, ACKNOWLEDGED, RESOLVED, FALSE_POSITIVE
    description = Column(Text, nullable=True)
    mitre_id = Column(String(64), nullable=True)
    mitre_tactic = Column(String(64), nullable=True)



# ---------------------------------------------------------------------------
# Existing Domain Models (Preserving Existing Database Tables & Data)
# ---------------------------------------------------------------------------

class EventModel(Base):
    """Security detection events (matches existing crossguard.db schema)."""
    __tablename__ = "events"

    id = Column(String(64), primary_key=True)
    timestamp = Column(String(32), nullable=False, index=True)
    severity = Column(String(32), nullable=False, index=True)
    eventType = Column(String(128), nullable=False)
    sourceIp = Column(String(64), nullable=False, index=True)
    sourcePort = Column(Integer, nullable=True)
    sourceCountry = Column(String(64), nullable=True)
    destIp = Column(String(64), nullable=False, index=True)
    destPort = Column(Integer, nullable=True)
    destHostname = Column(String(128), nullable=True)
    protocol = Column(String(32), nullable=False, index=True)
    riskScore = Column(Integer, nullable=False, index=True)
    status = Column(String(32), nullable=False, default="active")
    description = Column(Text, nullable=False)
    mitreId = Column(String(64), nullable=True)
    mitreTactic = Column(String(64), nullable=True)
    rawPayload = Column(Text, nullable=True)
    flaggedByAi = Column(Boolean, default=False)
    anomalyScore = Column(Float, default=0.0)
    packetCount = Column(Integer, default=1)
    bytesTransferred = Column(String(32), nullable=True)
    interface = Column(String(32), nullable=True)


class StoryModel(Base):
    """Correlated attack storylines (matches existing crossguard.db schema)."""
    __tablename__ = "stories"

    id = Column(String(64), primary_key=True)
    title = Column(String(255), nullable=False)
    sourceIp = Column(String(64), nullable=False, index=True)
    sourceGeo = Column(String(128), nullable=True)
    targetAssets = Column(Text, nullable=False)  # JSON serialized
    correlatedEventsCount = Column(Integer, nullable=False)
    protocols = Column(Text, nullable=False)     # JSON serialized
    firstSeen = Column(String(32), nullable=False)
    lastSeen = Column(String(32), nullable=False)
    riskScore = Column(Integer, nullable=False, index=True)
    status = Column(String(32), nullable=False)
    summary = Column(Text, nullable=False)
    whyCorrelated = Column(Text, nullable=False) # JSON serialized
    recommendedAction = Column(Text, nullable=False)
    stages = Column(Text, nullable=False)        # JSON serialized


# ---------------------------------------------------------------------------
# Session Dependency & Initialization
# ---------------------------------------------------------------------------

def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency for obtaining a database session."""
    db = SessionLocal()
    try:
        yield db
    except Exception as e:
        db.rollback()
        app_logger.error(f"Database session rollback triggered: {e}")
        raise
    finally:
        db.close()


def init_db(target_engine=None):
    """Creates any missing tables and safely applies migrations while preserving existing data."""
    eng = target_engine or engine
    try:
        # Create tables that don't exist yet (users, refresh_tokens, audit_logs, system_settings)
        Base.metadata.create_all(bind=eng)

        # Apply non-destructive column migrations for SQLite database
        if eng.url.drivername.startswith("sqlite") or (isinstance(eng.url.database, str) and "sqlite" in str(eng.url)):
            from sqlalchemy import text
            with eng.connect() as conn:
                res = conn.execute(text("PRAGMA table_info(refresh_tokens)")).fetchall()
                col_names = {r[1] for r in res}
                if col_names:
                    if "family_id" not in col_names:
                        conn.execute(text("ALTER TABLE refresh_tokens ADD COLUMN family_id VARCHAR(64)"))
                        app_logger.info("Database migration: added 'family_id' column to 'refresh_tokens'.")
                    if "replaced_by" not in col_names:
                        conn.execute(text("ALTER TABLE refresh_tokens ADD COLUMN replaced_by VARCHAR(64)"))
                        app_logger.info("Database migration: added 'replaced_by' column to 'refresh_tokens'.")
                    conn.commit()

        app_logger.info("Database schema validated and initialized successfully.")
    except Exception as e:
        app_logger.error(f"Failed to initialize database schema: {e}")
        raise
