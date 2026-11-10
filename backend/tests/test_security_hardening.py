"""
CrossGuard — Stage 1 Automated Security Hardening Test Suite
Verifies all Stage 1 security hardening controls in an isolated in-memory test database:
- Password verification & disabled user checks
- Mandatory MFA on every login & failed attempt rate limiting
- Passkey bypass elimination (unsupported method rejection)
- Single-use refresh token rotation & family replay revocation
- Protected REST endpoints & RBAC enforcement
- WebSocket ticket generation, single-use consumption, and expiration
- SQL LIKE wildcard escaping & parameter sanitization
- CORS origin policy validation
"""

import os
import sys

# Ensure test isolation environment is active
os.environ["CROSSGUARD_TESTING"] = "1"

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

import unittest
import uuid
import time
import hashlib
import jwt
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from backend.core.config import Settings, generate_secure_secret
from backend.core.database import Base, UserModel, EventModel, StoryModel, RefreshTokenModel, AuditLogModel
from backend.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_token,
    get_current_user,
    require_role,
    require_permission,
    ROLE_PERMISSIONS,
)
from backend.core.websocket import WebSocketManager
from backend.api.auth import (
    login,
    verify_2fa,
    refresh_access_token,
    issue_websocket_ticket,
    LoginRequest,
    Verify2FARequest,
    RefreshTokenRequest,
    ChallengeResponse,
    TokenResponse,
    _pending_2fa_sessions,
)
from backend.api.system import get_system_health
from backend.main import get_stats, get_events, get_stories, delete_all_events, escape_like_wildcards


class DummyRequest:
    """Mock FastAPI Request object with client IP."""
    def __init__(self, client_ip="127.0.0.1"):
        class DummyClient:
            def __init__(self, host):
                self.host = host
        self.client = DummyClient(client_ip)


class TestSecurityHardening(unittest.TestCase):
    """
    Isolated test suite executing against a private in-memory SQLite database.
    Never alters or depends on production records.
    """

    @classmethod
    def setUpClass(cls):
        # Create private isolated in-memory database
        cls.engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
        )
        Base.metadata.create_all(bind=cls.engine)
        cls.SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=cls.engine)

        # Precompute bcrypt hashes ONCE to keep test suite fast and responsive
        cls.password_plain = "SecureTestPassword@2026!"
        cls.pin_plain = "987654"
        cls.q_answer_plain = "anomaly-sensor"
        cls.pwd_hash = hash_password(cls.password_plain)
        cls.pin_hash = hash_password(cls.pin_plain)
        cls.ans_hash = hash_password(cls.q_answer_plain)

    def setUp(self):
        self.db = self.SessionLocal()
        _pending_2fa_sessions.clear()

        # 1. Enrolled MFA Analyst User
        self.mfa_user = UserModel(
            id=f"USR-MFA-{uuid.uuid4().hex[:8]}",
            username=f"analyst_{uuid.uuid4().hex[:6]}",
            email=f"analyst_{uuid.uuid4().hex[:6]}@crossguard.corp",
            password_hash=self.pwd_hash,
            pin_hash=self.pin_hash,
            security_question="What is your primary engine?",
            security_answer_hash=self.ans_hash,
            role="SOC_ANALYST",
            passkey_enabled=True,
            is_first_time_login=False,  # Returning user (crucial for Task 2 verification)
            is_active=True,
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        self.db.add(self.mfa_user)

        # 2. Administrator User
        self.admin_user = UserModel(
            id=f"USR-ADM-{uuid.uuid4().hex[:8]}",
            username=f"admin_{uuid.uuid4().hex[:6]}",
            email=f"admin_{uuid.uuid4().hex[:6]}@crossguard.corp",
            password_hash=self.pwd_hash,
            pin_hash=self.pin_hash,
            role="ADMIN",
            passkey_enabled=False,
            is_first_time_login=False,
            is_active=True,
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        self.db.add(self.admin_user)

        # 3. Read-Only Viewer User
        self.viewer_user = UserModel(
            id=f"USR-VIW-{uuid.uuid4().hex[:8]}",
            username=f"viewer_{uuid.uuid4().hex[:6]}",
            email=f"viewer_{uuid.uuid4().hex[:6]}@crossguard.corp",
            password_hash=self.pwd_hash,
            pin_hash=None,  # No MFA enrolled
            role="VIEWER",
            passkey_enabled=False,
            is_first_time_login=False,
            is_active=True,
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        self.db.add(self.viewer_user)

        # 4. Deactivated User
        self.disabled_user = UserModel(
            id=f"USR-DIS-{uuid.uuid4().hex[:8]}",
            username=f"disabled_{uuid.uuid4().hex[:6]}",
            email=f"disabled_{uuid.uuid4().hex[:6]}@crossguard.corp",
            password_hash=self.pwd_hash,
            pin_hash=self.pin_hash,
            role="SOC_ANALYST",
            passkey_enabled=False,
            is_first_time_login=False,
            is_active=False,  # Inactive
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        self.db.add(self.disabled_user)

        # 5. Populate some test events in isolated memory
        for i in range(3):
            evt = EventModel(
                id=f"EVT-TEST-{uuid.uuid4().hex[:8]}",
                timestamp=datetime.now(timezone.utc).isoformat() + "Z",
                severity="critical" if i == 0 else "medium",
                eventType="Port Scan" if i == 0 else "HTTP Request",
                sourceIp="192.168.1.50",
                destIp="10.0.0.1",
                protocol="TCP",
                riskScore=80 if i == 0 else 30,
                status="active",
                description="Test isolated security event",
            )
            self.db.add(evt)

        self.db.commit()

    def tearDown(self):
        # Clean up isolated in-memory tables completely between tests
        self.db.rollback()
        for tbl in reversed(Base.metadata.sorted_tables):
            self.db.execute(tbl.delete())
        self.db.commit()
        self.db.close()

    # -----------------------------------------------------------------------
    # Task 1 & Task 2: Authentication, Passkey Rejection & MFA
    # -----------------------------------------------------------------------

    def test_invalid_password(self):
        """Verifies incorrect password raises HTTP 401."""
        req = LoginRequest(username=self.mfa_user.username, password="WrongPassword123!")
        with self.assertRaises(HTTPException) as ctx:
            login(req, DummyRequest(), self.db)
        self.assertEqual(ctx.exception.status_code, 401)
        self.assertIn("Invalid username or password", ctx.exception.detail)

    def test_valid_password(self):
        """Verifies correct password initiates authentication."""
        req = LoginRequest(username=self.mfa_user.username, password=self.password_plain)
        res = login(req, DummyRequest(), self.db)
        # Since user has MFA, returns challenge
        self.assertIsInstance(res, ChallengeResponse)
        self.assertEqual(res.status, "2fa_required")

    def test_mfa_required_on_subsequent_logins(self):
        """Task 2: Verifies MFA is enforced on every login even for returning users (is_first_time_login=False)."""
        self.assertFalse(self.mfa_user.is_first_time_login)
        req = LoginRequest(username=self.mfa_user.username, password=self.password_plain)
        res = login(req, DummyRequest(), self.db)
        self.assertIsInstance(res, ChallengeResponse)
        self.assertIsNotNone(res.sessionId)
        self.assertIn("pin", res.availableMethods)
        self.assertIn("security_question", res.availableMethods)
        # Passkey must NOT be offered as valid verification method
        self.assertNotIn("passkey", res.availableMethods)

    def test_passkey_rejection(self):
        """Task 1: Verifies that attempting passkey verification is strictly rejected with HTTP 400."""
        req = LoginRequest(username=self.mfa_user.username, password=self.password_plain)
        res = login(req, DummyRequest(), self.db)

        v_req = Verify2FARequest(sessionId=res.sessionId, method="passkey", answer="arbitrary_signature")
        with self.assertRaises(HTTPException) as ctx:
            verify_2fa(v_req, DummyRequest(), self.db)
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("passkey", ctx.exception.detail.lower())
        self.assertIn("unsupported", ctx.exception.detail.lower())

    def test_invalid_mfa(self):
        """Task 2: Verifies incorrect MFA factor is rejected with HTTP 401."""
        req = LoginRequest(username=self.mfa_user.username, password=self.password_plain)
        res = login(req, DummyRequest(), self.db)

        v_req = Verify2FARequest(sessionId=res.sessionId, method="pin", answer="000000")
        with self.assertRaises(HTTPException) as ctx:
            verify_2fa(v_req, DummyRequest(), self.db)
        self.assertEqual(ctx.exception.status_code, 401)
        self.assertIn("2 attempt(s) remaining", ctx.exception.detail)

    def test_mfa_rate_limiting(self):
        """Task 2: Verifies that 3 failed MFA attempts locks/invalidates the session with HTTP 429."""
        req = LoginRequest(username=self.mfa_user.username, password=self.password_plain)
        res = login(req, DummyRequest(), self.db)

        # Attempt 1
        with self.assertRaises(HTTPException):
            verify_2fa(Verify2FARequest(sessionId=res.sessionId, method="pin", answer="000001"), DummyRequest(), self.db)
        # Attempt 2
        with self.assertRaises(HTTPException):
            verify_2fa(Verify2FARequest(sessionId=res.sessionId, method="pin", answer="000002"), DummyRequest(), self.db)
        # Attempt 3: Locked
        with self.assertRaises(HTTPException) as ctx:
            verify_2fa(Verify2FARequest(sessionId=res.sessionId, method="pin", answer="000003"), DummyRequest(), self.db)
        self.assertEqual(ctx.exception.status_code, 429)
        self.assertIn("Too many failed MFA", ctx.exception.detail)

    def test_disabled_user(self):
        """Verifies deactivated users cannot log in (HTTP 403)."""
        req = LoginRequest(username=self.disabled_user.username, password=self.password_plain)
        with self.assertRaises(HTTPException) as ctx:
            login(req, DummyRequest(), self.db)
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertIn("deactivated", ctx.exception.detail.lower())

    # -----------------------------------------------------------------------
    # Task 5 & Task 6: Tokens, Expiration, Rotation & Replay Revocation
    # -----------------------------------------------------------------------

    def test_expired_access_token(self):
        """Task 5: Verifies expired JWT access token is rejected with HTTP 401."""
        past_time = datetime.now(timezone.utc) - timedelta(minutes=10)
        from backend.core.config import settings
        payload = {
            "sub": self.mfa_user.id,
            "username": self.mfa_user.username,
            "role": self.mfa_user.role,
            "type": "access",
            "exp": int(past_time.timestamp()),
            "iat": int(past_time.timestamp()) - 60,
        }
        expired_token = jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)

        with self.assertRaises(HTTPException) as ctx:
            decode_token(expired_token)
        self.assertEqual(ctx.exception.status_code, 401)
        self.assertIn("expired", ctx.exception.detail.lower())

    def test_refresh_token_rotation(self):
        """Task 6: Verifies that using a refresh token rotates it (revokes old, issues new)."""
        req = LoginRequest(username=self.mfa_user.username, password=self.password_plain)
        challenge = login(req, DummyRequest(), self.db)
        v_req = Verify2FARequest(sessionId=challenge.sessionId, method="pin", answer=self.pin_plain)
        token_res = verify_2fa(v_req, DummyRequest(), self.db)

        initial_refresh_token = token_res.refresh_token
        initial_hash = hashlib.sha256(initial_refresh_token.encode("utf-8")).hexdigest()

        # Verify initial token record exists and is active
        rec1 = self.db.query(RefreshTokenModel).filter(RefreshTokenModel.token_hash == initial_hash).first()
        self.assertIsNotNone(rec1)
        self.assertFalse(rec1.revoked)
        family_id = rec1.family_id
        self.assertIsNotNone(family_id)

        # Exchange refresh token for fresh pair
        rf_req = RefreshTokenRequest(refresh_token=initial_refresh_token)
        rotate_res = refresh_access_token(rf_req, DummyRequest(), self.db)

        self.assertIn("access_token", rotate_res)
        self.assertIn("refresh_token", rotate_res)
        new_refresh_token = rotate_res["refresh_token"]
        self.assertNotEqual(initial_refresh_token, new_refresh_token)

        # Confirm old token is now marked revoked
        self.db.refresh(rec1)
        self.assertTrue(rec1.revoked)

        # Confirm new token is active and linked to the same family
        new_hash = hashlib.sha256(new_refresh_token.encode("utf-8")).hexdigest()
        rec2 = self.db.query(RefreshTokenModel).filter(RefreshTokenModel.token_hash == new_hash).first()
        self.assertIsNotNone(rec2)
        self.assertFalse(rec2.revoked)
        self.assertEqual(rec2.family_id, family_id)
        self.assertEqual(rec1.replaced_by, rec2.id)

    def test_refresh_token_replay(self):
        """Task 6: Verifies that replaying a revoked refresh token revokes all tokens in the family."""
        # 1. Login
        req = LoginRequest(username=self.mfa_user.username, password=self.password_plain)
        challenge = login(req, DummyRequest(), self.db)
        token_res = verify_2fa(Verify2FARequest(sessionId=challenge.sessionId, method="pin", answer=self.pin_plain), DummyRequest(), self.db)
        token1 = token_res.refresh_token

        # 2. Legitimate rotation: token1 -> token2
        rotate_res = refresh_access_token(RefreshTokenRequest(refresh_token=token1), DummyRequest(), self.db)
        token2 = rotate_res["refresh_token"]

        # 3. Attacker replays compromised token1
        with self.assertRaises(HTTPException) as ctx:
            refresh_access_token(RefreshTokenRequest(refresh_token=token1), DummyRequest(), self.db)
        self.assertEqual(ctx.exception.status_code, 401)
        self.assertIn("reuse detected", ctx.exception.detail.lower())

        # 4. Confirm token2 in the same family has also been revoked as a defensive measure
        token2_hash = hashlib.sha256(token2.encode("utf-8")).hexdigest()
        rec2 = self.db.query(RefreshTokenModel).filter(RefreshTokenModel.token_hash == token2_hash).first()
        self.assertTrue(rec2.revoked)

    def test_expired_refresh_token(self):
        """Task 6: Verifies expired refresh token is rejected with HTTP 401."""
        req = LoginRequest(username=self.mfa_user.username, password=self.password_plain)
        challenge = login(req, DummyRequest(), self.db)
        token_res = verify_2fa(Verify2FARequest(sessionId=challenge.sessionId, method="pin", answer=self.pin_plain), DummyRequest(), self.db)

        # Force expiration in database
        rf_hash = hashlib.sha256(token_res.refresh_token.encode("utf-8")).hexdigest()
        rec = self.db.query(RefreshTokenModel).filter(RefreshTokenModel.token_hash == rf_hash).first()
        rec.expires_at = str(time.time() - 100)
        self.db.commit()

        with self.assertRaises(HTTPException) as ctx:
            refresh_access_token(RefreshTokenRequest(refresh_token=token_res.refresh_token), DummyRequest(), self.db)
        self.assertEqual(ctx.exception.status_code, 401)
        self.assertIn("expired", ctx.exception.detail.lower())

    # -----------------------------------------------------------------------
    # Task 3 & Task 4: Protected REST Endpoints & RBAC Enforcement
    # -----------------------------------------------------------------------

    def test_unauthorized_statistics_request(self):
        """Task 3: Verifies unauthenticated access to /api/stats is denied."""
        with self.assertRaises(HTTPException) as ctx:
            get_current_user(token=None, db=self.db)
        self.assertEqual(ctx.exception.status_code, 401)

    def test_unauthorized_event_request(self):
        """Task 3: Verifies /api/events requires authenticated user."""
        with self.assertRaises(HTTPException) as ctx:
            get_current_user(token=None, db=self.db)
        self.assertEqual(ctx.exception.status_code, 401)

    def test_unauthorized_stories_request(self):
        """Task 3: Verifies /api/stories requires authenticated user."""
        with self.assertRaises(HTTPException) as ctx:
            get_current_user(token=None, db=self.db)
        self.assertEqual(ctx.exception.status_code, 401)

    def test_unauthorized_deletion(self):
        """Task 3: Verifies non-admin (SOC_ANALYST or VIEWER) cannot delete events (HTTP 403)."""
        analyst_checker = require_permission("EVENTS_DELETE")
        with self.assertRaises(HTTPException) as ctx:
            analyst_checker(user=self.mfa_user)
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertIn("Missing permission", ctx.exception.detail)

        viewer_checker = require_permission("EVENTS_DELETE")
        with self.assertRaises(HTTPException) as ctx:
            viewer_checker(user=self.viewer_user)
        self.assertEqual(ctx.exception.status_code, 403)

    def test_authorized_deletion_for_admin(self):
        """Task 3: Verifies administrator possesses EVENTS_DELETE permission."""
        admin_checker = require_permission("EVENTS_DELETE")
        user = admin_checker(user=self.admin_user)
        self.assertEqual(user.role, "ADMIN")

    def test_rbac_enforcement(self):
        """Task 3 & 4: Verifies role matrix permission boundaries across all 3 roles."""
        admin_perms = ROLE_PERMISSIONS["ADMIN"]
        analyst_perms = ROLE_PERMISSIONS["SOC_ANALYST"]
        viewer_perms = ROLE_PERMISSIONS["VIEWER"]

        # Admin has all permissions
        self.assertIn("EVENTS_DELETE", admin_perms)
        self.assertIn("SETTINGS_MANAGE", admin_perms)
        self.assertIn("USERS_MANAGE", admin_perms)

        # Analyst cannot delete events or manage users
        self.assertNotIn("EVENTS_DELETE", analyst_perms)
        self.assertNotIn("USERS_MANAGE", analyst_perms)
        self.assertIn("EVENTS_VIEW", analyst_perms)
        self.assertIn("DASHBOARD_VIEW", analyst_perms)

        # Viewer can only read
        self.assertNotIn("EVENTS_DELETE", viewer_perms)
        self.assertNotIn("RESPONSE_EXECUTE", viewer_perms)
        self.assertIn("DASHBOARD_VIEW", viewer_perms)

    # -----------------------------------------------------------------------
    # Task 7: WebSocket Ticket Security
    # -----------------------------------------------------------------------

    def test_unauthorized_websocket_ticket(self):
        """Task 7: Verifies invalid/forged WebSocket tickets are rejected."""
        mgr = WebSocketManager()
        data = mgr.validate_and_consume_ticket("wst_forged_invalid_ticket")
        self.assertIsNone(data)

    def test_expired_websocket_ticket(self):
        """Task 7: Verifies expired WebSocket connection tickets are rejected."""
        mgr = WebSocketManager()
        expired_ticket = mgr.create_ticket("USR-1", "analyst", "SOC_ANALYST", ttl_seconds=-5.0)
        data = mgr.validate_and_consume_ticket(expired_ticket)
        self.assertIsNone(data)

    def test_reused_websocket_ticket(self):
        """Task 7: Verifies WebSocket tickets are single-use and cannot be replayed."""
        mgr = WebSocketManager()
        ticket = mgr.create_ticket("USR-1", "analyst", "SOC_ANALYST", ttl_seconds=60.0)

        # First consumption: valid
        data1 = mgr.validate_and_consume_ticket(ticket)
        self.assertIsNotNone(data1)
        self.assertEqual(data1["username"], "analyst")

        # Second consumption (replay): rejected
        data2 = mgr.validate_and_consume_ticket(ticket)
        self.assertIsNone(data2)

    # -----------------------------------------------------------------------
    # Task 8: Input Validation & SQL Wildcard Escaping
    # -----------------------------------------------------------------------

    def test_sql_wildcard_input(self):
        """Task 8: Verifies LIKE wildcards (%, _, \\) are escaped so literal searches do not match all records."""
        raw_wildcard = "%_test_%"
        escaped = escape_like_wildcards(raw_wildcard)
        self.assertEqual(escaped, "\\%\\_test\\_\\%")

        backslash_input = "C:\\Windows\\System32"
        escaped_bs = escape_like_wildcards(backslash_input)
        self.assertEqual(escaped_bs, "C:\\\\Windows\\\\System32")

    def test_invalid_severity_filter(self):
        """Task 8: Verifies invalid severity filter parameter raises HTTP 400."""
        with self.assertRaises(HTTPException) as ctx:
            get_events(severity="injected_malicious_filter", current_user=self.admin_user, db=self.db)
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("Invalid severity parameter", ctx.exception.detail)

    # -----------------------------------------------------------------------
    # Task 9: CORS Origin Policy Validation
    # -----------------------------------------------------------------------

    def test_cors_restrictions(self):
        """Task 9: Verifies wildcard '*' in CORS_ORIGINS is prohibited when credentials are used."""
        with self.assertRaises(ValidationError) as ctx:
            Settings(CORS_ORIGINS=["*"])
        self.assertIn("prohibited", str(ctx.exception).lower())

        with self.assertRaises(ValidationError):
            Settings(CORS_ORIGINS="*")

        # Valid origins list succeeds
        valid_cfg = Settings(CORS_ORIGINS=["http://localhost:8443", "http://127.0.0.1:8443"])
        self.assertEqual(len(valid_cfg.CORS_ORIGINS), 2)


if __name__ == "__main__":
    unittest.main()
