"""
CrossGuard — Authentication & Access Control API Router
Provides endpoints for login, 2FA challenge verification, token refresh,
profile retrieval, and first-run administrator onboarding.
"""

import uuid
import hashlib
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.core.database import get_db, UserModel, RefreshTokenModel
from backend.core.websocket import ws_manager
from backend.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_token,
    get_current_user,
    ROLE_PERMISSIONS,
)
from backend.core.logging import log_audit_event, app_logger

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

# In-memory store for pending 2FA challenge sessions (short-lived)
_pending_2fa_sessions: Dict[str, Dict[str, Any]] = {}


# ---------------------------------------------------------------------------
# Request & Response Schemas
# ---------------------------------------------------------------------------

class LoginRequest(BaseModel):
    username: str = Field(..., description="Username or registered email address")
    password: str = Field(..., min_length=1, description="Account password")


class Verify2FARequest(BaseModel):
    sessionId: str = Field(..., description="Challenge session ID returned during login")
    method: str = Field(..., description="Factor type: 'pin', 'security_question', or 'passkey'")
    answer: str = Field(..., description="Verification value (PIN code, question answer, or signature)")


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(..., description="Valid JWT refresh token")


class UserProfileResponse(BaseModel):
    id: str
    username: str
    email: str
    role: str
    permissions: List[str]
    passkeyEnabled: bool
    isFirstTimeLogin: bool
    createdAt: str
    lastLoginAt: Optional[str] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    refresh_token: Optional[str] = None
    user: UserProfileResponse


class ChallengeResponse(BaseModel):
    status: str = "2fa_required"
    sessionId: str
    requiredFactors: int = 2
    availableMethods: List[str]


class SetupAdminRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=64)
    email: EmailStr
    password: str = Field(..., min_length=8, description="Strong password (min 8 chars)")
    pin: Optional[str] = Field(None, min_length=4, max_length=12, description="Secondary PIN code")
    security_question: Optional[str] = None
    security_answer: Optional[str] = None


# ---------------------------------------------------------------------------
# Helper Functions
# ---------------------------------------------------------------------------

def _build_user_profile(user: UserModel) -> UserProfileResponse:
    user_role = (user.role or "").upper()
    perms = sorted(list(ROLE_PERMISSIONS.get(user_role, set())))
    return UserProfileResponse(
        id=user.id,
        username=user.username,
        email=user.email,
        role=user.role,
        permissions=perms,
        passkeyEnabled=bool(user.passkey_enabled),
        isFirstTimeLogin=bool(user.is_first_time_login),
        createdAt=user.created_at,
        lastLoginAt=user.last_login_at,
    )


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/login", response_model=Any)
def login(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    Primary analyst authentication endpoint.
    Verifies credentials and returns either a 2FA challenge or an authenticated token pair.
    """
    client_ip = request.client.host if request.client else "unknown"

    # Lookup user by username or email
    user = (
        db.query(UserModel)
        .filter(
            (UserModel.username == payload.username) | (UserModel.email == payload.username)
        )
        .first()
    )

    if not user or not verify_password(payload.password, user.password_hash):
        log_audit_event(
            action="LOGIN_FAILED",
            username=payload.username,
            resource_type="USER_AUTH",
            status="FAILED",
            ip_address=client_ip,
            details={"reason": "Invalid credentials provided."},
            db_session=db,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        log_audit_event(
            action="LOGIN_DENIED",
            username=user.username,
            user_id=user.id,
            resource_type="USER_AUTH",
            status="DENIED",
            ip_address=client_ip,
            details={"reason": "Account is deactivated."},
            db_session=db,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Please contact your SOC administrator.",
        )

    # Check if 2FA verification is required
    # Every account with MFA enrolled (PIN or security question) requires MFA on EVERY login
    has_mfa_enrolled = bool(user.pin_hash or user.security_answer_hash)

    if has_mfa_enrolled:
        session_id = f"sess-{uuid.uuid4().hex}"
        available_methods = []
        if user.pin_hash:
            available_methods.append("pin")
        if user.security_answer_hash:
            available_methods.append("security_question")

        _pending_2fa_sessions[session_id] = {
            "user_id": user.id,
            "created_at": datetime.now(timezone.utc).timestamp(),
            "failed_attempts": 0,
        }

        return ChallengeResponse(
            sessionId=session_id,
            requiredFactors=2,
            availableMethods=available_methods,
        )

    # Issue tokens directly only if no secondary factor is enrolled
    return _complete_login(user, client_ip, db, factor_used="password")


@router.post("/verify-2fa", response_model=TokenResponse)
def verify_2fa(
    payload: Verify2FARequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    Verifies the secondary authentication factor (PIN or security question).
    Rejects unsupported passkey attempts and enforces rate limiting on failed attempts.
    """
    client_ip = request.client.host if request.client else "unknown"

    session_info = _pending_2fa_sessions.get(payload.sessionId)
    if not session_info:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired challenge session. Please restart authentication.",
        )

    # Challenge expires after 5 minutes (300 seconds)
    if datetime.now(timezone.utc).timestamp() - session_info["created_at"] > 300:
        _pending_2fa_sessions.pop(payload.sessionId, None)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="2FA session expired. Please restart login.",
        )

    user = db.query(UserModel).filter(UserModel.id == session_info["user_id"]).first()
    if not user:
        _pending_2fa_sessions.pop(payload.sessionId, None)
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    # Task 1: Explicitly reject unverified passkey authentication attempts
    if payload.method == "passkey":
        log_audit_event(
            action="2FA_PASSKEY_REJECTED",
            username=user.username,
            user_id=user.id,
            resource_type="USER_AUTH",
            status="REJECTED",
            ip_address=client_ip,
            details={"reason": "WebAuthn cryptographic verification is currently unsupported."},
            db_session=db,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Passkey authentication is unsupported. Please authenticate using PIN or security question.",
        )

    # Validate secondary factor against enrolled credential
    valid = False
    if payload.method == "pin" and user.pin_hash:
        valid = verify_password(payload.answer, user.pin_hash)
    elif payload.method == "security_question" and user.security_answer_hash:
        valid = verify_password(payload.answer.strip().lower(), user.security_answer_hash)

    if not valid:
        # Task 2: Apply rate limits to failed MFA attempts (max 3 failed attempts)
        session_info["failed_attempts"] = session_info.get("failed_attempts", 0) + 1
        failed_count = session_info["failed_attempts"]

        if failed_count >= 3:
            _pending_2fa_sessions.pop(payload.sessionId, None)
            log_audit_event(
                action="MFA_RATE_LIMIT_EXCEEDED",
                username=user.username,
                user_id=user.id,
                resource_type="USER_AUTH",
                status="BLOCKED",
                ip_address=client_ip,
                details={"reason": "Maximum failed MFA verification attempts reached."},
                db_session=db,
            )
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many failed MFA verification attempts. Challenge session invalidated. Please restart login.",
            )

        log_audit_event(
            action="2FA_VERIFICATION_FAILED",
            username=user.username,
            user_id=user.id,
            resource_type="USER_AUTH",
            status="FAILED",
            ip_address=client_ip,
            details={"method": payload.method, "failed_attempts": failed_count},
            db_session=db,
        )
        attempts_left = 3 - failed_count
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Verification failed for method '{payload.method}'. {attempts_left} attempt(s) remaining.",
        )

    # Cleanup session and mark first-time login complete
    _pending_2fa_sessions.pop(payload.sessionId, None)
    if user.is_first_time_login:
        user.is_first_time_login = False
        db.commit()

    return _complete_login(user, client_ip, db, factor_used=payload.method)


def _complete_login(
    user: UserModel,
    client_ip: str,
    db: Session,
    factor_used: str = "password",
    family_id: Optional[str] = None,
) -> TokenResponse:
    """Helper completing authentication, updating timestamps, issuing tokens, and logging audit."""
    now_str = datetime.now(timezone.utc).isoformat() + "Z"
    user.last_login_at = now_str

    access_token = create_access_token({
        "sub": user.id,
        "username": user.username,
        "role": user.role,
    })

    refresh_token = create_refresh_token({
        "sub": user.id,
        "username": user.username,
    })

    # Task 6: Refresh token family tracking for single-use rotation and replay detection
    assigned_family = family_id or f"FAM-{uuid.uuid4().hex[:12]}"
    rf_hash = hashlib.sha256(refresh_token.encode("utf-8")).hexdigest()
    rf_entry = RefreshTokenModel(
        id=f"RT-{uuid.uuid4().hex[:12]}",
        user_id=user.id,
        token_hash=rf_hash,
        family_id=assigned_family,
        expires_at=str(datetime.now(timezone.utc).timestamp() + settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400),
        revoked=False,
        created_at=now_str,
    )
    db.add(rf_entry)
    db.commit()

    log_audit_event(
        action="LOGIN_SUCCESS",
        username=user.username,
        user_id=user.id,
        resource_type="USER_AUTH",
        status="SUCCESS",
        ip_address=client_ip,
        details={"factors": factor_used, "role": user.role, "familyId": assigned_family},
        db_session=db,
    )

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        refresh_token=refresh_token,
        user=_build_user_profile(user),
    )


@router.get("/me", response_model=UserProfileResponse)
def get_current_user_profile(
    current_user: UserModel = Depends(get_current_user),
):
    """Returns the profile and permissions of the currently authenticated analyst."""
    return _build_user_profile(current_user)


@router.post("/refresh", response_model=Dict[str, Any])
def refresh_access_token(
    payload: RefreshTokenRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    Exchanges a valid refresh token for a fresh access token and rotates the refresh token.
    Enforces single-use rotation and detects token reuse (replay attacks).
    """
    client_ip = request.client.host if request.client else "unknown"
    decoded = decode_token(payload.refresh_token)
    if decoded.get("type") != "refresh":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type: refresh token required.",
        )

    user_id = decoded.get("sub")
    rf_hash = hashlib.sha256(payload.refresh_token.encode("utf-8")).hexdigest()

    token_record = (
        db.query(RefreshTokenModel)
        .filter(RefreshTokenModel.token_hash == rf_hash)
        .first()
    )

    if not token_record:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token was not found or is invalid.",
        )

    # Task 6: Replay / Reuse Detection
    if token_record.revoked:
        # Revoke the ENTIRE token family immediately
        affected_family = token_record.family_id
        if affected_family:
            db.query(RefreshTokenModel).filter(
                RefreshTokenModel.family_id == affected_family
            ).update({"revoked": True})
            db.commit()

        log_audit_event(
            action="REFRESH_TOKEN_REUSE_DETECTED",
            username=decoded.get("username", "unknown"),
            user_id=user_id,
            resource_type="USER_AUTH",
            status="SECURITY_ALERT",
            ip_address=client_ip,
            details={"familyId": affected_family, "revokedTokenId": token_record.id},
            db_session=db,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token reuse detected. All sessions in this token family have been revoked for security.",
        )

    # Enforce expiration
    try:
        exp_time = float(token_record.expires_at)
        if datetime.now(timezone.utc).timestamp() > exp_time:
            token_record.revoked = True
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Refresh token has expired. Please authenticate again.",
            )
    except (ValueError, TypeError):
        pass

    user = db.query(UserModel).filter(UserModel.id == user_id, UserModel.is_active == True).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or deactivated.",
        )

    # Rotate refresh token: Invalidate the used token
    token_record.revoked = True

    # Generate new refresh token and link it to the same family
    new_refresh_token = create_refresh_token({
        "sub": user.id,
        "username": user.username,
    })
    new_rf_hash = hashlib.sha256(new_refresh_token.encode("utf-8")).hexdigest()
    now_str = datetime.now(timezone.utc).isoformat() + "Z"

    new_token_record = RefreshTokenModel(
        id=f"RT-{uuid.uuid4().hex[:12]}",
        user_id=user.id,
        token_hash=new_rf_hash,
        family_id=token_record.family_id,
        expires_at=str(datetime.now(timezone.utc).timestamp() + settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400),
        revoked=False,
        created_at=now_str,
    )
    token_record.replaced_by = new_token_record.id
    db.add(new_token_record)
    db.commit()

    # Issue fresh access token
    new_access_token = create_access_token({
        "sub": user.id,
        "username": user.username,
        "role": user.role,
    })

    log_audit_event(
        action="REFRESH_TOKEN_ROTATED",
        username=user.username,
        user_id=user.id,
        resource_type="USER_AUTH",
        status="SUCCESS",
        ip_address=client_ip,
        details={"familyId": token_record.family_id, "previousTokenId": token_record.id},
        db_session=db,
    )

    return {
        "access_token": new_access_token,
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "refresh_token": new_refresh_token,
    }


@router.post("/ws-ticket", response_model=Dict[str, Any])
def issue_websocket_ticket(
    request: Request,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Issues a short-lived, single-use ticket for authenticating WebSocket connections.
    Avoids transmitting long-lived JWT access tokens in WebSocket connection URLs.
    """
    client_ip = request.client.host if request.client else "unknown"
    ticket = ws_manager.create_ticket(
        user_id=current_user.id,
        username=current_user.username,
        role=current_user.role,
        ttl_seconds=60.0,
    )

    log_audit_event(
        action="WS_TICKET_ISSUED",
        username=current_user.username,
        user_id=current_user.id,
        resource_type="WEBSOCKET",
        status="SUCCESS",
        ip_address=client_ip,
        db_session=db,
    )

    return {
        "ticket": ticket,
        "expires_in": 60,
        "token_type": "websocket_ticket",
    }


@router.post("/logout")
def logout(
    request: Request,
    current_user: UserModel = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revokes active refresh tokens for the current user and invalidates session."""
    client_ip = request.client.host if request.client else "unknown"

    # Revoke all active refresh tokens for this user
    db.query(RefreshTokenModel).filter(
        RefreshTokenModel.user_id == current_user.id,
        RefreshTokenModel.revoked == False,
    ).update({"revoked": True})
    db.commit()

    log_audit_event(
        action="LOGOUT",
        username=current_user.username,
        user_id=current_user.id,
        resource_type="USER_AUTH",
        status="SUCCESS",
        ip_address=client_ip,
        db_session=db,
    )
    return {"status": "success", "message": "Logged out successfully."}


@router.post("/setup-initial-admin", response_model=TokenResponse)
def setup_initial_admin(
    payload: SetupAdminRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    First-run setup endpoint: creates the initial Administrator account.
    Only allowed if NO users exist in the database.
    """
    client_ip = request.client.host if request.client else "unknown"
    existing_user_count = db.query(UserModel).count()

    if existing_user_count > 0:
        log_audit_event(
            action="INITIAL_SETUP_BLOCKED",
            username=payload.username,
            resource_type="SETUP",
            status="DENIED",
            ip_address=client_ip,
            details={"reason": "Initial setup already completed; database contains users."},
            db_session=db,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform initialization already complete. Contact an existing administrator.",
        )

    now_str = datetime.now(timezone.utc).isoformat() + "Z"

    admin_user = UserModel(
        id=f"USR-{uuid.uuid4().hex[:8]}",
        username=payload.username,
        email=payload.email,
        password_hash=hash_password(payload.password),
        pin_hash=hash_password(payload.pin) if payload.pin else None,
        role="ADMIN",
        passkey_enabled=True,
        security_question=payload.security_question,
        security_answer_hash=(
            hash_password(payload.security_answer.strip().lower())
            if payload.security_answer
            else None
        ),
        is_first_time_login=False,
        is_active=True,
        created_at=now_str,
    )
    db.add(admin_user)
    db.commit()
    db.refresh(admin_user)

    log_audit_event(
        action="INITIAL_ADMIN_CREATED",
        username=admin_user.username,
        user_id=admin_user.id,
        resource_type="USER",
        status="SUCCESS",
        ip_address=client_ip,
        details={"email": admin_user.email, "role": admin_user.role},
        db_session=db,
    )

    return _complete_login(admin_user, client_ip, db, factor_used="initial_setup")
