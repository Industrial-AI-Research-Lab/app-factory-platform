"""
Auth utilities — JWT token creation/validation and password hashing.

Dependencies: PyJWT, pwdlib[bcrypt]
"""

import os
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any

import jwt
from bson import ObjectId
from pwdlib import PasswordHash
from pwdlib.hashers.bcrypt import BcryptHasher

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "dev-secret-change-me-in-production")
ALGORITHM: str = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("JWT_ACCESS_EXPIRE_MINUTES", "60"))
REFRESH_TOKEN_EXPIRE_DAYS: int = int(os.getenv("JWT_REFRESH_EXPIRE_DAYS", "30"))
_STRING_ID_TOKEN_SUFFIX = ":string-id"

# Password hasher (bcrypt via pwdlib — explicit to avoid argon2 dependency)
_hasher = PasswordHash((BcryptHasher(),))


# ---------------------------------------------------------------------------
# Password hashing
# ---------------------------------------------------------------------------

def hash_password(password: str) -> str:
    """Hash a plain-text password using bcrypt."""
    return _hasher.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plain-text password against a bcrypt hash."""
    return _hasher.verify(plain_password, hashed_password)


# ---------------------------------------------------------------------------
# JWT tokens
# ---------------------------------------------------------------------------

def _token_identity_claims(user_id: str | ObjectId, token_type: str) -> dict[str, str]:
    # Older backends must reject this type before coercing a hex string ID to ObjectId.
    if isinstance(user_id, str) and ObjectId.is_valid(user_id):
        token_type += _STRING_ID_TOKEN_SUFFIX
    return {"sub": str(user_id), "type": token_type}


def token_user_id(payload: dict, token_type: str) -> str | ObjectId | None:
    subject = payload.get("sub")
    if not isinstance(subject, str) or not subject:
        return None

    hex_subject = ObjectId.is_valid(subject)
    actual_type = payload.get("type")
    if actual_type == token_type:
        return ObjectId(subject) if hex_subject else subject
    if actual_type == token_type + _STRING_ID_TOKEN_SUFFIX and hex_subject:
        return subject
    return None


def create_access_token(
    user_id: str | ObjectId,
    tenant_id: str,
    role: str,
    extra: Optional[Dict[str, Any]] = None,
) -> str:
    """
    Create a short-lived JWT access token.

    Payload: { sub, tenant_id, role, exp, iat, type }
    """
    now = datetime.now(timezone.utc)
    payload = {
        "tenant_id": tenant_id,
        "role": role,
        "iat": now,
        "exp": now + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    }
    if extra:
        payload.update(extra)
    payload.update(_token_identity_claims(user_id, "access"))
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def create_refresh_token(user_id: str | ObjectId) -> str:
    """
    Create a long-lived JWT refresh token.

    Payload: { sub, exp, iat, type }
    """
    now = datetime.now(timezone.utc)
    payload = {
        **_token_identity_claims(user_id, "refresh"),
        "iat": now,
        "exp": now + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def create_link_token(user_id: str | ObjectId, scope: str, seconds: int) -> str:
    """
    Create a token for one URL the browser opens itself, where no Authorization header
    can go. It opens ``scope`` alone, for ``seconds``, and is neither an access nor a
    refresh token.

    Payload: { sub, scope, exp, iat, type }
    """
    now = datetime.now(timezone.utc)
    payload = {
        **_token_identity_claims(user_id, "link"),
        "scope": scope,
        "iat": now,
        "exp": now + timedelta(seconds=seconds),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def decode_token(token: str) -> Dict[str, Any]:
    """
    Decode and validate a JWT token.

    Returns the full payload dict.
    Raises jwt.ExpiredSignatureError or jwt.InvalidTokenError on failure.
    """
    return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
