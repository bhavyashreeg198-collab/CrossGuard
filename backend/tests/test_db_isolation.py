"""
CrossGuard — Shared Test Database Isolation Framework
Manages a temporary, fully isolated SQLite database for automated testing.
Strictly prevents any test module or transaction from connecting to backend/crossguard.db.
"""

import os
import sys
import atexit
import shutil
import tempfile
import uuid
from datetime import datetime, timezone

# Ensure test mode environment flag is set immediately
os.environ["CROSSGUARD_TESTING"] = "1"

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.core.database import (
    Base,
    UserModel,
    EventModel,
    StoryModel,
    RefreshTokenModel,
    AuditLogModel,
    SystemSettingModel,
    set_database_engine,
    init_db,
    SessionLocal,
    PROD_DB_PATH,
)
from backend.core.security import hash_password

_temp_dir = None
_test_db_path = None
_test_engine = None
_is_initialized = False

# Baseline domain test fixtures (matching approved CrossGuard testbed)
SAMPLE_EVENTS = [
    {
        "id": "EVT-8941",
        "timestamp": "2026-10-02 14:58:22",
        "severity": "critical",
        "eventType": "DNS C2 Tunneling Exfiltration",
        "sourceIp": "10.0.4.12",
        "sourcePort": 54102,
        "sourceCountry": "Internal (DMZ-Prod)",
        "destIp": "194.135.25.9",
        "destPort": 53,
        "destHostname": "ns1.dark-c2.cc",
        "protocol": "DNS",
        "riskScore": 96,
        "status": "active",
        "description": "Continuous TXT record requests carrying serialized payload chunks with high Shannon entropy (4.94).",
        "mitreId": "T1071.004",
        "mitreTactic": "Command and Control",
        "rawPayload": "0035 0100 0001 0000 0000 0000 3c61 3162 3263 3334 6465 662e 6461 726b 2d63 322e 6363 0000 1000 01",
        "flaggedByAi": True,
        "anomalyScore": 0.968,
        "packetCount": 1420,
        "bytesTransferred": "4.8 MB",
        "interface": "eth0",
    },
    {
        "id": "EVT-8940",
        "timestamp": "2026-10-02 14:55:10",
        "severity": "critical",
        "eventType": "SQL Injection / Data Exfiltration",
        "sourceIp": "194.26.29.112",
        "sourcePort": 43920,
        "sourceCountry": "Russia (RU)",
        "destIp": "10.0.2.80",
        "destPort": 443,
        "destHostname": "api.enterprise.corp",
        "protocol": "HTTP",
        "riskScore": 94,
        "status": "investigating",
        "description": "Multi-parameter boolean blind SQL injection exploit attempt on URI /api/v2/users?role=' OR 1=1--",
        "mitreId": "T1190",
        "mitreTactic": "Initial Access",
        "rawPayload": "GET /api/v2/users?role=%27%20OR%201%3D1--%20 HTTP/1.1\\r\\nHost: api.enterprise.corp\\r\\nUser-Agent: sqlmap/1.7.2#stable",
        "flaggedByAi": True,
        "anomalyScore": 0.941,
        "packetCount": 84,
        "bytesTransferred": "142 KB",
        "interface": "eth0",
    },
    {
        "id": "EVT-8939",
        "timestamp": "2026-10-02 14:51:48",
        "severity": "high",
        "eventType": "SSH Credential Brute-Force Spray",
        "sourceIp": "185.220.101.44",
        "sourcePort": 58210,
        "sourceCountry": "Germany (DE)",
        "destIp": "10.0.4.12",
        "destPort": 22,
        "destHostname": "bastion-01.corp",
        "protocol": "SSH",
        "riskScore": 86,
        "status": "investigating",
        "description": "Rapid failed password attempts for user accounts: root, admin, ubuntu, deploy from Tor exit node.",
        "mitreId": "T1110.001",
        "mitreTactic": "Credential Access",
        "rawPayload": "SSH-2.0-OpenSSH_8.2p1 Ubuntu-4ubuntu0.5\\r\\nAuth fail user: admin from 185.220.101.44 port 58210",
        "flaggedByAi": False,
        "anomalyScore": 0.812,
        "packetCount": 520,
        "bytesTransferred": "610 KB",
        "interface": "eth1",
    },
    {
        "id": "EVT-8938",
        "timestamp": "2026-10-02 14:48:32",
        "severity": "high",
        "eventType": "Lateral Movement via SMB Exec",
        "sourceIp": "10.0.4.12",
        "sourcePort": 49182,
        "sourceCountry": "Internal (DMZ-Prod)",
        "destIp": "10.0.2.5",
        "destPort": 445,
        "destHostname": "dc-primary.corp",
        "protocol": "TCP",
        "riskScore": 82,
        "status": "active",
        "description": "Access to ADMIN$ share followed by PsExec service creation request over IPC$ named pipe.",
        "mitreId": "T1021.002",
        "mitreTactic": "Lateral Movement",
        "rawPayload": "SMB2 Tree Connect Request Tree: \\\\10.0.2.5\\ADMIN$ [NTLMSSP_AUTH user: SVC_BACKUP]",
        "flaggedByAi": True,
        "anomalyScore": 0.884,
        "packetCount": 312,
        "bytesTransferred": "1.2 MB",
        "interface": "br0",
    },
    {
        "id": "EVT-8937",
        "timestamp": "2026-10-02 14:44:05",
        "severity": "medium",
        "eventType": "Distributed SYN Flood Volumetric Spike",
        "sourceIp": "45.154.255.89",
        "sourcePort": 14210,
        "sourceCountry": "Netherlands (NL)",
        "destIp": "10.0.1.1",
        "destPort": 80,
        "destHostname": "gw-ingress.corp",
        "protocol": "TCP",
        "riskScore": 68,
        "status": "mitigated",
        "description": "Sudden burst of half-open TCP SYN packets with randomized source sequence numbers and no ACK replies.",
        "mitreId": "T1498.001",
        "mitreTactic": "Impact",
        "rawPayload": "Flags [S], seq 389140221, win 1024, length 0 (SYN cookies triggered)",
        "flaggedByAi": False,
        "anomalyScore": 0.65,
        "packetCount": 18400,
        "bytesTransferred": "12.4 MB",
        "interface": "eth0",
    },
]

SAMPLE_STORY = {
    "id": "INC-2026-0841",
    "title": "Operation SilentHydra: Multi-Protocol Infiltration to DNS Exfiltration",
    "sourceIp": "185.220.101.44",
    "sourceGeo": "Tor Exit Node / Germany (DE)",
    "targetAssets": '["10.0.4.12 (Bastion)", "10.0.2.5 (Domain Controller)"]',
    "correlatedEventsCount": 24,
    "protocols": '["TCP", "SSH", "DNS", "HTTP"]',
    "firstSeen": "2026-10-02 14:15:32",
    "lastSeen": "2026-10-02 14:58:22",
    "riskScore": 96,
    "status": "Investigating",
    "summary": "Attacker performed external stealth port scan, succeeded in SSH credential spray against perimeter bastion host, escalated privileges, pivoted internally via SMB, and is actively exfiltrating proprietary records via encrypted DNS tunneling.",
    "whyCorrelated": '["Identical attacker origin IP across initial sweep and SSH brute force", "Post-auth SSH session spawned SMB access", "DNS queries with abnormal entropy initiated immediately"]',
    "recommendedAction": "Immediately isolate 10.0.4.12, revoke active Kerberos tokens for SVC_BACKUP, and null-route dark-c2.cc.",
    "stages": '[{"id": "STG-1", "stageNumber": 1, "title": "Perimeter Reconnaissance & Port Enumeration"}]',
}

SAMPLE_ADMIN_USER = {
    "id": "USR-TEST-ADM01",
    "username": "test_admin",
    "email": "admin@crossguard.test",
    "password_plain": "TestAdminPassword@2026!",
    "pin_plain": "123456",
    "role": "ADMIN",
    "passkey_enabled": True,
    "security_question": "What is your primary SOC detection engine?",
    "security_answer_plain": "crossguard-engine",
    "is_first_time_login": False,
    "is_active": True,
}


def init_isolated_test_db(force_reinit: bool = False):
    """
    Creates an isolated temporary SQLite database, binds the application database layer
    to it, seeds baseline verification data, and registers automated cleanup.
    """
    global _temp_dir, _test_db_path, _test_engine, _is_initialized

    os.environ["CROSSGUARD_TESTING"] = "1"

    if _is_initialized and not force_reinit:
        return _test_engine

    # Create private temporary directory
    _temp_dir = tempfile.mkdtemp(prefix="crossguard_isolated_test_")
    _test_db_path = os.path.join(_temp_dir, "test_crossguard.db")
    test_db_url = f"sqlite:///{_test_db_path}"

    os.environ["CROSSGUARD_TEST_DB_URL"] = test_db_url

    # Create test engine
    _test_engine = create_engine(
        test_db_url,
        connect_args={"check_same_thread": False},
        pool_pre_ping=True,
    )

    # Rebind application database layer and SessionLocal
    set_database_engine(_test_engine)

    # Initialize schema
    init_db(target_engine=_test_engine)

    # Seed baseline fixtures
    session_factory = sessionmaker(autocommit=False, autoflush=False, bind=_test_engine)
    db = session_factory()
    try:
        # 1. Seed events
        for evt_data in SAMPLE_EVENTS:
            db.add(EventModel(**evt_data))

        # 2. Seed story
        db.add(StoryModel(**SAMPLE_STORY))

        # 3. Seed admin user
        pwd_hash = hash_password(SAMPLE_ADMIN_USER["password_plain"])
        pin_hash = hash_password(SAMPLE_ADMIN_USER["pin_plain"])
        ans_hash = hash_password(SAMPLE_ADMIN_USER["security_answer_plain"])
        admin_u = UserModel(
            id=SAMPLE_ADMIN_USER["id"],
            username=SAMPLE_ADMIN_USER["username"],
            email=SAMPLE_ADMIN_USER["email"],
            password_hash=pwd_hash,
            pin_hash=pin_hash,
            role=SAMPLE_ADMIN_USER["role"],
            passkey_enabled=SAMPLE_ADMIN_USER["passkey_enabled"],
            security_question=SAMPLE_ADMIN_USER["security_question"],
            security_answer_hash=ans_hash,
            is_first_time_login=SAMPLE_ADMIN_USER["is_first_time_login"],
            is_active=SAMPLE_ADMIN_USER["is_active"],
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        db.add(admin_u)

        db.commit()
    finally:
        db.close()

    _is_initialized = True
    return _test_engine


def cleanup_isolated_test_db():
    """Tears down the isolated test database and deletes the temporary directory."""
    global _temp_dir, _test_db_path, _test_engine, _is_initialized

    if _test_engine is not None:
        try:
            _test_engine.dispose()
        except Exception:
            pass
        _test_engine = None

    if _temp_dir is not None and os.path.exists(_temp_dir):
        try:
            shutil.rmtree(_temp_dir, ignore_errors=True)
        except Exception:
            pass
        _temp_dir = None
        _test_db_path = None

    _is_initialized = False


# Register automated cleanup upon process termination
atexit.register(cleanup_isolated_test_db)

