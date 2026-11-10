"""
CrossGuard — Centralized Application Settings & Configuration
Pydantic Settings implementation loading from environment variables and .env files.
"""

import os
import secrets
from typing import List, Union, Optional
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def generate_secure_secret(length: int = 48) -> str:
    """Generates a cryptographically strong random secret for JWT signing."""
    return secrets.token_urlsafe(length)


class Settings(BaseSettings):
    # Application Metadata
    APP_NAME: str = "CrossGuard SOC Platform"
    APP_VERSION: str = "2.5.0"
    ENV: str = "development"
    DEBUG: bool = False

    # Server Bindings
    HOST: str = "0.0.0.0"
    PORT: int = 8000

    # Database
    # Default to sqlite at absolute path relative to backend root
    DB_URL: str = ""

    # Security & JWT Tokens
    # Never use hardcoded static production secrets; loaded from CROSSGUARD_JWT_SECRET
    JWT_SECRET: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # CORS Allowed Origins
    # Wildcards ('*') are strictly prohibited when credentials are enabled
    CORS_ORIGINS: Union[List[str], str] = [
        "http://localhost:8443",
        "http://127.0.0.1:8443",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    # Logging
    LOG_LEVEL: str = "INFO"
    LOG_FILE: str = "backend/logs/crossguard.log"

    model_config = SettingsConfigDict(
        env_prefix="CROSSGUARD_",
        env_file=(".env", "backend/.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: Union[str, List[str]]) -> List[str]:
        origins = []
        if isinstance(value, str):
            if value.startswith("[") and value.endswith("]"):
                import json
                try:
                    origins = json.loads(value)
                except Exception:
                    origins = [value]
            else:
                origins = [origin.strip() for origin in value.split(",") if origin.strip()]
        elif isinstance(value, list):
            origins = list(value)
        else:
            origins = []

        # Strict validation: Disallow wildcard origins when credentials are used
        for orig in origins:
            if orig == "*":
                raise ValueError(
                    "CORS wildcard '*' is prohibited when credentials are enabled. Configure explicit trusted origins."
                )
        return origins

    @field_validator("DB_URL", mode="before")
    @classmethod
    def resolve_db_url(cls, value: str) -> str:
        if value and value.strip():
            return value.strip()
        # If test mode is set with an explicit isolated test database URL:
        if os.environ.get("CROSSGUARD_TESTING") == "1":
            test_url = os.environ.get("CROSSGUARD_TEST_DB_URL")
            if test_url and test_url.strip():
                return test_url.strip()
        # Fallback to local SQLite crossguard.db in backend folder
        backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        db_path = os.path.join(backend_dir, "crossguard.db")
        return f"sqlite:///{db_path}"

    @field_validator("JWT_SECRET", mode="before")
    @classmethod
    def validate_jwt_secret(cls, value: Optional[str], info) -> str:
        env = info.data.get("ENV", "development")
        insecure_defaults = {
            "crossguard-dev-secret-key-at-least-32-chars-long-soc-platform",
            "secret",
            "changeme",
            "password",
            "admin",
            "default",
            "12345678",
        }
        val = (value or "").strip()

        if env == "production":
            if (
                not val
                or len(val) < 32
                or val.lower() in insecure_defaults
                or "dev" in val.lower()
                or "insecure" in val.lower()
            ):
                raise ValueError(
                    "Production requires a strong CROSSGUARD_JWT_SECRET environment variable "
                    "(minimum 32 characters, non-default). Run 'python -c \"import secrets; print(secrets.token_urlsafe(48))\"' "
                    "to generate a cryptographically strong secret."
                )
            return val

        # Development / test mode: if empty or insecure default, generate a secure runtime secret
        if not val or val.lower() in insecure_defaults:
            return generate_secure_secret(48)

        if len(val) < 16:
            raise ValueError("CROSSGUARD_JWT_SECRET must be at least 16 characters long.")
        return val


# Global singleton instance
settings = Settings()
