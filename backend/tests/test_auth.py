"""
Unit and Integration Tests for CrossGuard Authentication & Tokens
Verifies password hashing, login, token generation, expiration, and protected endpoints.
"""

import os
import sys

# Ensure test isolation environment is active
os.environ["CROSSGUARD_TESTING"] = "1"

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from backend.tests.test_db_isolation import init_isolated_test_db
init_isolated_test_db()

import unittest
import uuid
import jwt
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException

from backend.core.database import SessionLocal, UserModel
from backend.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_token,
    get_current_user,
)
from backend.core.config import settings
from backend.api.auth import (
    login,
    verify_2fa,
    refresh_access_token,
    LoginRequest,
    Verify2FARequest,
    RefreshTokenRequest,
    get_current_user_profile,
    ChallengeResponse,
    TokenResponse,
)


class DummyRequest:
    def __init__(self, client_ip="127.0.0.1"):
        class DummyClient:
            def __init__(self, host):
                self.host = host
        self.client = DummyClient(client_ip)


class TestAuthentication(unittest.TestCase):

    def setUp(self):
        self.db = SessionLocal()
        self.test_username = f"auth_tester_{uuid.uuid4().hex[:6]}"
        self.test_email = f"{self.test_username}@crossguard.corp"
        self.test_password = "ComplexSecurePassword@2026"
        self.test_pin = "789123"

        self.user = UserModel(
            id=f"USR-{uuid.uuid4().hex[:8]}",
            username=self.test_username,
            email=self.test_email,
            password_hash=hash_password(self.test_password),
            pin_hash=hash_password(self.test_pin),
            role="SOC_ANALYST",
            passkey_enabled=True,
            is_first_time_login=False,
            is_active=True,
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )
        self.db.add(self.user)
        self.db.commit()

    def tearDown(self):
        self.db.query(UserModel).filter(UserModel.id == self.user.id).delete()
        self.db.commit()
        self.db.close()

    def test_bcrypt_hashing_and_verification(self):
        """Verifies password hashing is non-reversible and matches plaintext."""
        pwd = "TestBcryptWorkFactor12!"
        h = hash_password(pwd)
        self.assertNotEqual(pwd, h)
        self.assertTrue(h.startswith("$2b$"))
        self.assertTrue(verify_password(pwd, h))
        self.assertFalse(verify_password("WrongPassword!", h))

    def test_mfa_required_on_login(self):
        """Verifies that an account with MFA enrolled receives a 2FA challenge on login."""
        req = LoginRequest(username=self.test_username, password=self.test_password)
        res = login(req, DummyRequest(), self.db)
        self.assertIsInstance(res, ChallengeResponse)
        self.assertEqual(res.status, "2fa_required")
        self.assertIsNotNone(res.sessionId)
        self.assertIn("pin", res.availableMethods)

    def test_valid_mfa_verification(self):
        """Verifies successful secondary verification issues token response."""
        req = LoginRequest(username=self.test_username, password=self.test_password)
        challenge = login(req, DummyRequest(), self.db)
        self.assertIsInstance(challenge, ChallengeResponse)

        v_req = Verify2FARequest(sessionId=challenge.sessionId, method="pin", answer=self.test_pin)
        token_res = verify_2fa(v_req, DummyRequest(), self.db)
        self.assertIsInstance(token_res, TokenResponse)
        self.assertIsNotNone(token_res.access_token)
        self.assertIsNotNone(token_res.refresh_token)
        self.assertEqual(token_res.user.username, self.test_username)
        # Verify password hash is NOT in the profile response
        self.assertFalse(hasattr(token_res.user, "password_hash"))
        self.assertFalse(hasattr(token_res.user, "passwordHash"))

    def test_passkey_rejection(self):
        """Task 1: Verifies unsupported passkey authentication is rejected with HTTP 400."""
        req = LoginRequest(username=self.test_username, password=self.test_password)
        challenge = login(req, DummyRequest(), self.db)

        v_req = Verify2FARequest(sessionId=challenge.sessionId, method="passkey", answer="arbitrary_payload")
        with self.assertRaises(HTTPException) as ctx:
            verify_2fa(v_req, DummyRequest(), self.db)
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("passkey", ctx.exception.detail.lower())

    def test_mfa_rate_limiting(self):
        """Task 2: Verifies rate limiting on failed MFA attempts locks the session after 3 failures."""
        req = LoginRequest(username=self.test_username, password=self.test_password)
        challenge = login(req, DummyRequest(), self.db)

        # Attempt 1 (failure)
        with self.assertRaises(HTTPException) as ctx1:
            verify_2fa(Verify2FARequest(sessionId=challenge.sessionId, method="pin", answer="000000"), DummyRequest(), self.db)
        self.assertEqual(ctx1.exception.status_code, 401)
        self.assertIn("2 attempt(s) remaining", ctx1.exception.detail)

        # Attempt 2 (failure)
        with self.assertRaises(HTTPException) as ctx2:
            verify_2fa(Verify2FARequest(sessionId=challenge.sessionId, method="pin", answer="000000"), DummyRequest(), self.db)
        self.assertEqual(ctx2.exception.status_code, 401)
        self.assertIn("1 attempt(s) remaining", ctx2.exception.detail)

        # Attempt 3 (rate limit locked)
        with self.assertRaises(HTTPException) as ctx3:
            verify_2fa(Verify2FARequest(sessionId=challenge.sessionId, method="pin", answer="000000"), DummyRequest(), self.db)
        self.assertEqual(ctx3.exception.status_code, 429)

    def test_invalid_password(self):
        """Verifies incorrect password raises HTTP 401."""
        req = LoginRequest(username=self.test_username, password="WrongPassword123")
        with self.assertRaises(HTTPException) as ctx:
            login(req, DummyRequest(), self.db)
        self.assertEqual(ctx.exception.status_code, 401)

    def test_unknown_user(self):
        """Verifies non-existent user raises HTTP 401."""
        req = LoginRequest(username="non_existent_ghost_user", password="SomePassword123")
        with self.assertRaises(HTTPException) as ctx:
            login(req, DummyRequest(), self.db)
        self.assertEqual(ctx.exception.status_code, 401)

    def test_expired_token(self):
        """Verifies expired JWT access token is rejected."""
        # Create an already-expired token
        past_time = datetime.now(timezone.utc) - timedelta(minutes=10)
        payload = {
            "sub": self.user.id,
            "username": self.user.username,
            "role": self.user.role,
            "type": "access",
            "exp": int(past_time.timestamp()),
            "iat": int(past_time.timestamp()) - 60,
        }
        expired_tok = jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)

        with self.assertRaises(HTTPException) as ctx:
            decode_token(expired_tok)
        self.assertEqual(ctx.exception.status_code, 401)
        self.assertIn("expired", ctx.exception.detail.lower())

    def test_invalid_token_signature(self):
        """Verifies token signed with wrong key is rejected."""
        bad_token = jwt.encode(
            {"sub": self.user.id, "type": "access", "exp": 9999999999},
            "completely-wrong-secret-key-12345678",
            algorithm="HS256",
        )
        with self.assertRaises(HTTPException) as ctx:
            decode_token(bad_token)
        self.assertEqual(ctx.exception.status_code, 401)

    def test_protected_endpoint_without_token(self):
        """Verifies missing token raises HTTP 401."""
        with self.assertRaises(HTTPException) as ctx:
            get_current_user(token=None, db=self.db)
        self.assertEqual(ctx.exception.status_code, 401)

    def test_protected_endpoint_with_valid_token(self):
        """Verifies valid token retrieves user profile."""
        tok = create_access_token({"sub": self.user.id, "username": self.user.username, "role": self.user.role})
        current_u = get_current_user(token=tok, db=self.db)
        self.assertEqual(current_u.id, self.user.id)
        profile = get_current_user_profile(current_u)
        self.assertEqual(profile.username, self.test_username)


if __name__ == "__main__":
    unittest.main()
