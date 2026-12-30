import hmac
import hashlib
from datetime import datetime, timedelta, timezone
from typing import Optional, Any
import jwt
import bcrypt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from app.core.config import settings

security_bearer = HTTPBearer(auto_error=False)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    if plain_password is None or not hashed_password:
        return False
    plain_bytes = plain_password.encode("utf-8")
    if len(plain_bytes) > 72:
        return False
    try:
        return bcrypt.checkpw(plain_bytes, hashed_password.encode("utf-8"))
    except Exception:
        return False

def get_password_hash(password: str) -> str:
    password_bytes = password.encode("utf-8")
    if len(password_bytes) > 72:
        raise ValueError("Password must not exceed 72 bytes.")
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password_bytes, salt).decode("utf-8")

def create_access_token(subject: str | Any, expires_delta: Optional[timedelta] = None, extra_claims: Optional[dict] = None) -> str:
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    
    to_encode = {"exp": expire, "iat": now, "sub": str(subject)}
    if extra_claims:
        to_encode.update(extra_claims)
        
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return encoded_jwt

def decode_access_token(token: str) -> Optional[dict]:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        return payload
    except jwt.PyJWTError:
        return None

def hash_otp(email: str, otp: str, purpose: str = "password_reset") -> str:
    normalized_email = (email or "").strip().lower()
    normalized_otp = (otp or "").strip()
    normalized_purpose = (purpose or "password_reset").strip().lower()
    msg = f"{normalized_email}:{normalized_purpose}:{normalized_otp}".encode("utf-8")
    return hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        msg=msg,
        digestmod=hashlib.sha256,
    ).hexdigest()

def verify_otp_hash(email: str, otp: str, purpose: str, expected_hash: str) -> bool:
    if not expected_hash:
        return False
    calculated = hash_otp(email=email, otp=otp, purpose=purpose)
    return hmac.compare_digest(calculated, expected_hash)

def verify_meta_signature(
    payload_bytes: bytes,
    hub_signature_header: Optional[str],
    secret: Optional[str] = None,
) -> bool:
    """Verifies X-Hub-Signature-256 for Meta WhatsApp and Instagram webhooks."""
    app_secret = secret if secret is not None else settings.META_APP_SECRET
    is_dev_env = (settings.ENVIRONMENT or "").lower() in {"development", "dev", "test"}
    is_mock_secret = (
        not app_secret
        or app_secret == "mock_meta_app_secret_abc123"
        or app_secret.startswith("mock_")
    )

    if hub_signature_header:
        if not hub_signature_header.startswith("sha256="):
            return False
        expected_sig = hub_signature_header[len("sha256="):]
        if not expected_sig or not app_secret:
            return False
        calculated_sig = hmac.new(
            app_secret.encode("utf-8"),
            msg=payload_bytes,
            digestmod=hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(calculated_sig, expected_sig)

    return bool(is_dev_env and is_mock_secret)

def verify_razorpay_signature(payload_bytes: bytes, signature_header: Optional[str], secret: Optional[str] = None) -> bool:
    """Verifies X-Razorpay-Signature for incoming Razorpay payment webhooks."""
    webhook_secret = secret if secret is not None else getattr(settings, "RAZORPAY_KEY_SECRET", "")
    is_dev_env = (settings.ENVIRONMENT or "").lower() in {"development", "dev", "test"}
    is_mock_secret = (not webhook_secret) or webhook_secret.startswith("mock_")

    if signature_header:
        if not webhook_secret:
            return False
        calculated_sig = hmac.new(
            webhook_secret.encode("utf-8"),
            msg=payload_bytes,
            digestmod=hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(calculated_sig, signature_header)

    return bool(is_dev_env and is_mock_secret)

async def get_current_user_token(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer)) -> dict:
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication bearer token required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    payload = decode_access_token(credentials.credentials)
    if not payload or not payload.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired, or malformed authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return payload

get_current_user = get_current_user_token

async def require_admin(payload: dict = Depends(get_current_user_token)) -> dict:
    email = (payload.get("email") or payload.get("sub") or "").lower()
    role = payload.get("role", "")
    
    is_admin = (
        email == settings.OFFICIAL_ADMIN_EMAIL.lower() 
        or email in [e.lower() for e in settings.ADMIN_EMAILS]
        or role == "admin"
    )
    
    if not is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access Denied: Private Executive Portal strictly restricted to authorized agency administrators."
        )
    return payload
