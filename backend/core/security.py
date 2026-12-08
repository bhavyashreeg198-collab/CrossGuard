"""
CrossGuard — Core Security, Password Hashing, JWT Tokens & RBAC
Provides bcrypt password hashing, cryptographically signed JWT generation,
token validation, and backend role-based access control dependencies.
"""

import bcrypt
import jwt
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional, List, Dict, Set
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.core.database import get_db, UserModel
from backend.core.logging import app_logger

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


# ---------------------------------------------------------------------------
# Password Hashing & Verification (Bcrypt)
# ---------------------------------------------------------------------------

def hash_password(password: str) -> str:
    """Securely hashes a plaintext password using bcrypt with work factor 12."""
    if not password:
        raise ValueError("Password cannot be empty.")
    # Bcrypt maximum password length is 72 bytes
    pwd_bytes = password.encode("utf-8")[:72]
    salt = bcrypt.gensalt(rounds=12)
    hashed = bcrypt.hashpw(pwd_bytes, salt)
    return hashed.decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies a plaintext password against a bcrypt hash in constant time."""
    if not plain_password or not hashed_password:
        return False
    try:
        pwd_bytes = plain_password.encode("utf-8")[:72]
        hash_bytes = hashed_password.encode("utf-8")
        return bcrypt.checkpw(pwd_bytes, hash_bytes)
    except Exception as e:
        app_logger.warning(f"Error during password verification: {e}")
        return False


# ---------------------------------------------------------------------------
# JWT Token Operations (PyJWT)
# ---------------------------------------------------------------------------

def create_access_token(data: Dict, expires_delta: Optional[timedelta] = None) -> str:
    """Creates a cryptographically signed JWT access token."""
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)

    to_encode.update({
        "exp": int(expire.timestamp()),
        "iat": int(now.timestamp()),
        "jti": uuid.uuid4().hex,
        "type": "access",
    })
    return jwt.encode(to_encode, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def create_refresh_token(data: Dict, expires_delta: Optional[timedelta] = None) -> str:
    """Creates a cryptographically signed JWT refresh token with unique JTI nonce."""
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)

    to_encode.update({
        "exp": int(expire.timestamp()),
        "iat": int(now.timestamp()),
        "jti": uuid.uuid4().hex,
        "type": "refresh",
    })
    return jwt.encode(to_encode, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_token(token: str) -> Dict:
    """Decodes and validates a JWT token signature and expiration."""
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["exp", "sub", "type"]},
        )
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has expired. Please authenticate again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except jwt.InvalidTokenError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid authentication token: {str(e)}",
            headers={"WWW-Authenticate": "Bearer"},
        )


# ---------------------------------------------------------------------------
# Role-Based Access Control (RBAC) Permissions Matrix
# ---------------------------------------------------------------------------

ROLE_PERMISSIONS: Dict[str, Set[str]] = {
    "ADMIN": {
        "DASHBOARD_VIEW",
        "EVENTS_VIEW",
        "EVENTS_DELETE",
        "RULES_MANAGE",
        "INVESTIGATIONS_MANAGE",
        "REPORTS_VIEW",
        "RESPONSE_EXECUTE",
        "SETTINGS_MANAGE",
        "USERS_MANAGE",
        "SIMULATOR_EXECUTE",
        "SYSTEM_VIEW",
        "MONITORING_VIEW",
        "MONITORING_MANAGE",
        "DETECTION_VIEW",
        "DETECTION_MANAGE",
    },
    "SOC_ANALYST": {
        "DASHBOARD_VIEW",
        "EVENTS_VIEW",
        "RULES_MANAGE",
        "INVESTIGATIONS_MANAGE",
        "REPORTS_VIEW",
        "RESPONSE_EXECUTE",
        "SIMULATOR_EXECUTE",
        "SYSTEM_VIEW",
        "MONITORING_VIEW",
        "MONITORING_MANAGE",
        "DETECTION_VIEW",
        "DETECTION_MANAGE",
    },
    "VIEWER": {
        "DASHBOARD_VIEW",
        "EVENTS_VIEW",
        "REPORTS_VIEW",
        "SYSTEM_VIEW",
        "MONITORING_VIEW",
        "DETECTION_VIEW",
    },
}


# ---------------------------------------------------------------------------
# FastAPI Authentication & Authorization Dependencies
# ---------------------------------------------------------------------------

def get_current_user(
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> UserModel:
    """
    Validates JWT access token and retrieves active user record from database.
    Rejects missing or invalid tokens with HTTP 401.
    """
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Missing Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_token(token)
    if payload.get("type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type. Access token required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed token: missing subject identifier.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account associated with token was not found.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated. Contact an administrator.",
        )

    return user


def require_role(*allowed_roles: str):
    """Factory creating an authorization dependency restricting endpoints by user role."""
    normalized_allowed = {r.upper() for r in allowed_roles}

    def role_checker(user: UserModel = Depends(get_current_user)) -> UserModel:
        user_role = (user.role or "").upper()
        if user_role not in normalized_allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required role in {list(normalized_allowed)}, current role: '{user.role}'.",
            )
        return user

    return role_checker


def require_permission(permission: str):
    """Factory creating an authorization dependency restricting endpoints by specific permission."""
    def permission_checker(user: UserModel = Depends(get_current_user)) -> UserModel:
        user_role = (user.role or "").upper()
        user_permissions = ROLE_PERMISSIONS.get(user_role, set())
        if permission not in user_permissions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Missing permission: '{permission}'.",
            )
        return user

    return permission_checker
