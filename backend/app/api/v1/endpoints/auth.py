import secrets
from datetime import datetime, timezone, timedelta
from typing import Optional
import httpx
import jwt as pyjwt
from fastapi import APIRouter, BackgroundTasks, Body, Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_, update

from app.core.database import get_db
from app.core.security import (
    get_password_hash,
    verify_password,
    create_access_token,
    get_current_user_token,
    hash_otp,
    verify_otp_hash,
)
from app.core.config import settings
from app.core.phone import sanitize_phone, validate_phone, format_phone_display
from app.core.rate_limit import rate_limit
from app.models.user import Profile, PasswordResetOTP
from app.services.email_service import email_service
from app.services.n8n_notifier import notify_website_n8n
from app.schemas.auth_schema import (
    TrialRegistrationRequest,
    LoginRequest,
    GoogleCallbackRequest,
    SupabaseSessionRequest,
    TokenResponse,
    UserProfileResponse,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    VerifyOtpRequest,
    VerifyOtpResponse,
    ResetPasswordRequest,
    ProfileUpdateRequest,
    ChangePasswordRequest,
)

router = APIRouter()

OTP_EXPIRY_MINUTES = 10
MAX_OTP_ATTEMPTS = 5


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _is_admin_email(email_clean: str) -> bool:
    return email_clean == settings.OFFICIAL_ADMIN_EMAIL.lower() or email_clean in [
        e.lower() for e in settings.ADMIN_EMAILS
    ]


def _serialize_user_dict(profile: Profile, include_admin_flag: bool = False) -> dict:
    data = {
        "id": profile.id,
        "email": profile.email,
        "full_name": profile.full_name,
        "role": profile.role,
        "phone": profile.phone or profile.whatsapp_support,
        "whatsapp_support": profile.whatsapp_support or profile.phone,
        "business_name": profile.business_name,
        "category_niche": profile.category_niche,
        "gstin_udyam": profile.gstin_udyam,
        "pickup_address": profile.pickup_address,
        "merchant_upi_id": profile.merchant_upi_id,
        "delivery_radius_km": profile.delivery_radius_km,
        "store_url": profile.store_url,
        "trial_active": profile.trial_active,
        "trial_days_left": profile.trial_days_left,
        "plan_tier": getattr(profile, "plan_tier", "trial_7d") or "trial_7d",
        "plan_billing_cycle": getattr(profile, "plan_billing_cycle", "monthly") or "monthly",
        "plan_expires_at": profile.plan_expires_at.isoformat() if getattr(profile, "plan_expires_at", None) else None,
        "avatar_url": profile.avatar_url,
    }
    if include_admin_flag:
        data["is_admin"] = profile.role == "admin" or _is_admin_email(profile.email.lower())
    return data


async def _resolve_profile_from_token(db: AsyncSession, current_token: dict) -> Optional[Profile]:
    sub = current_token.get("sub")
    if sub:
        stmt = select(Profile).where(Profile.id == str(sub))
        result = await db.execute(stmt)
        profile = result.scalar_one_or_none()
        if profile:
            return profile

    email_claim = (current_token.get("email") or "").lower().strip()
    if email_claim:
        stmt = select(Profile).where(Profile.email == email_claim)
        result = await db.execute(stmt)
        return result.scalar_one_or_none()

    return None


async def verify_supabase_access_token(sb_token: str) -> dict:
    """
    Verifies a Supabase user access token either via local SUPABASE_JWT_SECRET (when configured)
    or via Supabase Auth API GET /auth/v1/user.
    """
    if settings.SUPABASE_JWT_SECRET:
        try:
            payload = pyjwt.decode(
                sb_token,
                settings.SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                options={"verify_aud": False},
            )
        except pyjwt.PyJWTError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired Supabase session token.",
            )
        clean_email = (payload.get("email") or "").lower().strip()
        if not clean_email:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Verified session does not contain an email address.",
            )
        return {
            "id": payload.get("sub"),
            "email": clean_email,
            "user_metadata": payload.get("user_metadata") or {},
            "phone": payload.get("phone"),
        }

    supabase_url = (settings.SUPABASE_URL or "").rstrip("/")
    if not supabase_url or not settings.SUPABASE_ANON_KEY:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Supabase authentication configuration is incomplete.",
        )

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{supabase_url}/auth/v1/user",
                headers={
                    "apikey": settings.SUPABASE_ANON_KEY,
                    "Authorization": f"Bearer {sb_token}",
                },
            )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to verify Supabase session: {exc}",
        )

    if resp.status_code >= 400:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Supabase session token.",
        )

    try:
        sb_user = resp.json()
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Invalid response received from Supabase auth service.",
        )

    clean_email = (sb_user.get("email") or "").lower().strip()
    if not clean_email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Verified session does not contain an email address.",
        )

    return {
        "id": sb_user.get("id") or sb_user.get("sub"),
        "email": clean_email,
        "user_metadata": sb_user.get("user_metadata") or {},
        "phone": sb_user.get("phone"),
    }


async def verify_google_oauth_token(
    id_token: Optional[str] = None,
    access_token: Optional[str] = None,
) -> dict:
    """Verifies a Google OAuth id_token or access_token with Google's tokeninfo / userinfo endpoints."""
    if not id_token and not access_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Verified Google id_token or access_token is required.",
        )

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            if id_token:
                resp = await client.get(
                    "https://oauth2.googleapis.com/tokeninfo",
                    params={"id_token": id_token},
                )
            else:
                resp = await client.get(
                    "https://www.googleapis.com/oauth2/v3/userinfo",
                    headers={"Authorization": f"Bearer {access_token}"},
                )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to verify Google OAuth token: {exc}",
        )

    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Google OAuth token.",
        )

    try:
        claims = resp.json()
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Google OAuth verification response.",
        )

    if id_token and settings.GOOGLE_CLIENT_ID and claims.get("aud") != settings.GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google ID token audience mismatch.",
        )

    email_verified = claims.get("email_verified")
    if email_verified not in (True, "true", "True"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google account email is not verified.",
        )

    clean_email = (claims.get("email") or "").lower().strip()
    if not clean_email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Verified Google token does not contain an email address.",
        )

    return {
        "email": clean_email,
        "name": claims.get("name"),
        "avatar_url": claims.get("picture"),
        "email_verified": True,
    }


async def _verify_db_otp(
    db: AsyncSession,
    email_clean: str,
    otp_raw: str,
    purpose: str,
    consume: bool,
) -> PasswordResetOTP:
    stmt = (
        select(PasswordResetOTP)
        .where(
            PasswordResetOTP.email == email_clean,
            PasswordResetOTP.purpose == purpose,
            PasswordResetOTP.used.is_(False),
        )
        .order_by(PasswordResetOTP.created_at.desc())
        .limit(1)
    )
    result = await db.execute(stmt)
    otp_record = result.scalar_one_or_none()

    if not otp_record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active verification OTP found. Please request a new code.",
        )

    if datetime.now(timezone.utc) > _ensure_utc(otp_record.expires_at):
        otp_record.used = True
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification OTP has expired. Please request a new code.",
        )

    if otp_record.attempts >= MAX_OTP_ATTEMPTS:
        otp_record.used = True
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Maximum OTP attempts exceeded. Please request a new code.",
        )

    if not verify_otp_hash(email_clean, otp_raw, purpose, otp_record.otp_hash):
        otp_record.attempts += 1
        locked = otp_record.attempts >= MAX_OTP_ATTEMPTS
        if locked:
            otp_record.used = True
        await db.commit()
        if locked:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid OTP code. Maximum attempts exceeded; please request a new code.",
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid OTP code. Please enter the correct 6-digit code.",
        )

    if consume:
        otp_record.used = True

    return otp_record


async def check_phone_conflict(
    db: AsyncSession,
    phone_clean: str,
    exclude_profile_id: Optional[str] = None,
) -> Optional[Profile]:
    """
    Checks if a sanitized phone number is already registered to another merchant account.
    Fast path: Queries indexed phone and whatsapp_support columns in the database.
    Fallback: Evaluates legacy non-standard formatted values for full backward compatibility.
    """
    stmt = select(Profile).where(
        or_(Profile.phone == phone_clean, Profile.whatsapp_support == phone_clean)
    )
    if exclude_profile_id:
        stmt = stmt.where(Profile.id != exclude_profile_id)
    result = await db.execute(stmt)
    direct_match = result.scalar_one_or_none()
    if direct_match:
        return direct_match

    formatted = format_phone_display(phone_clean)
    if formatted and formatted != phone_clean:
        stmt_fmt = select(Profile).where(
            or_(Profile.phone == formatted, Profile.whatsapp_support == formatted)
        )
        if exclude_profile_id:
            stmt_fmt = stmt_fmt.where(Profile.id != exclude_profile_id)
        res_fmt = await db.execute(stmt_fmt)
        fmt_match = res_fmt.scalar_one_or_none()
        if fmt_match:
            return fmt_match

    stmt_scan = select(Profile).where(
        or_(Profile.phone.isnot(None), Profile.whatsapp_support.isnot(None))
    )
    if exclude_profile_id:
        stmt_scan = stmt_scan.where(Profile.id != exclude_profile_id)
    res_scan = await db.execute(stmt_scan)
    for p in res_scan.scalars().all():
        if p.phone and sanitize_phone(p.phone) == phone_clean:
            return p
        if p.whatsapp_support and sanitize_phone(p.whatsapp_support) == phone_clean:
            return p
    return None


async def _supabase_auth_signup(
    email_clean: str,
    password: str,
    full_name: str,
    phone_clean: str,
    store_url: Optional[str],
    role: str,
) -> tuple[Optional[str], Optional[dict]]:
    """
    Mirrors new trial user registration into permanent Supabase Auth (txqtkpxdyoatzdgkcsry)
    so accounts survive ephemeral Render container restarts and return an instant sb_session.
    """
    if not settings.SUPABASE_AUTH_MIRROR_ENABLED:
        return None, None
    supabase_url = (settings.SUPABASE_URL or "").rstrip("/")
    if not supabase_url or not settings.SUPABASE_ANON_KEY:
        return None, None

    headers = {
        "apikey": settings.SUPABASE_ANON_KEY,
        "Authorization": f"Bearer {settings.SUPABASE_ANON_KEY}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=4.5) as client:
            resp = await client.post(
                f"{supabase_url}/auth/v1/signup",
                headers=headers,
                json={
                    "email": email_clean,
                    "password": password,
                    "data": {
                        "full_name": full_name,
                        "phone": phone_clean,
                        "store_url": store_url or "",
                        "role": role,
                        "trial_active": True,
                        "trial_days_left": settings.FREE_TRIAL_DAYS,
                    },
                },
            )
            if resp.status_code in (200, 201):
                body = resp.json()
                sb_user = body.get("user") or body
                sb_uid = str(sb_user.get("id")) if sb_user.get("id") else None
                sb_sess = None
                if body.get("access_token") and body.get("refresh_token"):
                    sb_sess = {
                        "access_token": body["access_token"],
                        "refresh_token": body["refresh_token"],
                    }
                return sb_uid, sb_sess

            # If user already exists in Supabase Auth (e.g. registered before an ephemeral SQLite reset)
            if resp.status_code in (400, 422):
                err_txt = (resp.text or "").lower()
                if "already" in err_txt or "registered" in err_txt:
                    tok_resp = await client.post(
                        f"{supabase_url}/auth/v1/token?grant_type=password",
                        headers=headers,
                        json={"email": email_clean, "password": password},
                    )
                    if tok_resp.status_code == 200:
                        tok_body = tok_resp.json()
                        sb_user = tok_body.get("user") or {}
                        sb_uid = str(sb_user.get("id")) if sb_user.get("id") else None
                        sb_sess = None
                        if tok_body.get("access_token") and tok_body.get("refresh_token"):
                            sb_sess = {
                                "access_token": tok_body["access_token"],
                                "refresh_token": tok_body["refresh_token"],
                            }
                        return sb_uid, sb_sess
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="An account with this email already exists. Please Sign In.",
                    )
    except HTTPException:
        raise
    except Exception:
        pass
    return None, None


async def _supabase_auth_password_verify(
    email_clean: str,
    password: str,
) -> tuple[Optional[dict], Optional[dict]]:
    """
    Verifies {email, password} against permanent Supabase Auth when local ephemeral SQLite
    was wiped on a Render redeploy, returning (sb_user, sb_session) on valid credentials.
    """
    if not settings.SUPABASE_AUTH_MIRROR_ENABLED:
        return None, None
    if len(password.encode("utf-8")) > 72:
        return None, None
    supabase_url = (settings.SUPABASE_URL or "").rstrip("/")
    if not supabase_url or not settings.SUPABASE_ANON_KEY:
        return None, None

    headers = {
        "apikey": settings.SUPABASE_ANON_KEY,
        "Authorization": f"Bearer {settings.SUPABASE_ANON_KEY}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=4.5) as client:
            resp = await client.post(
                f"{supabase_url}/auth/v1/token?grant_type=password",
                headers=headers,
                json={"email": email_clean, "password": password},
            )
            if resp.status_code == 200:
                body = resp.json()
                sb_user = body.get("user") or {}
                sb_sess = None
                if body.get("access_token") and body.get("refresh_token"):
                    sb_sess = {
                        "access_token": body["access_token"],
                        "refresh_token": body["refresh_token"],
                    }
                return sb_user, sb_sess
    except Exception:
        pass
    return None, None


@router.post(
    "/register-trial",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("auth:register", max_requests=10, window_seconds=60))],
)
async def register_trial(
    req: TrialRegistrationRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    if req.honeypot:
        return TokenResponse(
            access_token="mock_token_bot",
            expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
            user={"email": req.email, "full_name": req.name, "role": "client", "trial_active": True},
        )

    email_clean = req.email.lower().strip()

    stmt = select(Profile).where(Profile.email == email_clean)
    result = await db.execute(stmt)
    existing = result.scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please Sign In.",
        )

    phone_clean = sanitize_phone(req.phone)
    if not phone_clean or not validate_phone(phone_clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a valid phone number (e.g. +91 98200 12345).",
        )

    phone_conflict = await check_phone_conflict(db, phone_clean)
    if phone_conflict:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This phone number is already linked to an existing account. Please sign in.",
        )

    role = "admin" if _is_admin_email(email_clean) else "client"
    clean_name = (req.name or req.full_name or "Founder").strip()

    sb_uid, sb_session = await _supabase_auth_signup(
        email_clean=email_clean,
        password=req.password,
        full_name=clean_name,
        phone_clean=phone_clean,
        store_url=req.store_url,
        role=role,
    )

    profile_kwargs = dict(
        auth_user_id=sb_uid,
        email=email_clean,
        full_name=clean_name,
        hashed_password=get_password_hash(req.password),
        phone=phone_clean,
        whatsapp_support=format_phone_display(phone_clean) or phone_clean,
        store_url=req.store_url,
        role=role,
        trial_active=True,
        trial_started_at=datetime.now(timezone.utc),
        trial_days_left=settings.FREE_TRIAL_DAYS,
        plan_tier="trial_7d",
        plan_expires_at=datetime.now(timezone.utc) + timedelta(days=settings.FREE_TRIAL_DAYS),
    )
    if sb_uid:
        profile_kwargs["id"] = sb_uid

    profile = Profile(**profile_kwargs)
    db.add(profile)
    await db.commit()
    await db.refresh(profile)

    background_tasks.add_task(
        notify_website_n8n,
        "trial_signup",
        {
            "name": profile.full_name,
            "email": profile.email,
            "phone": profile.whatsapp_support or profile.phone,
            "store_url": profile.store_url or "",
            "plan_tier": "trial_7d",
            "trial_days": settings.FREE_TRIAL_DAYS,
        },
    )

    token = create_access_token(
        subject=profile.id,
        extra_claims={"email": profile.email, "role": profile.role, "name": profile.full_name},
    )

    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        sb_session=sb_session,
        user={
            "id": profile.id,
            "email": profile.email,
            "full_name": profile.full_name,
            "role": profile.role,
            "phone": profile.phone,
            "whatsapp_support": profile.whatsapp_support,
            "store_url": profile.store_url,
            "trial_active": profile.trial_active,
            "trial_days_left": profile.trial_days_left,
            "plan_tier": profile.plan_tier,
        },
    )


@router.post(
    "/login",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit("auth:login", max_requests=10, window_seconds=60))],
)
async def login(req: LoginRequest, db: AsyncSession = Depends(get_db)):
    ident = req.email.strip()
    is_email_ident = "@" in ident
    if is_email_ident:
        stmt = select(Profile).where(Profile.email == ident.lower())
    else:
        phone_c = sanitize_phone(ident)
        if phone_c:
            formatted = format_phone_display(phone_c)
            stmt = select(Profile).where(
                or_(
                    Profile.phone == phone_c,
                    Profile.whatsapp_support == phone_c,
                    Profile.whatsapp_support == formatted,
                )
            )
        else:
            stmt = select(Profile).where(Profile.email == ident.lower())
    result = await db.execute(stmt)
    profile = result.scalar_one_or_none()
    sb_session = None

    if not profile and is_email_ident:
        # Seamless cloud rehydration: verify against permanent Supabase Auth if ephemeral SQLite reset
        email_clean = ident.lower()
        sb_user, sb_sess = await _supabase_auth_password_verify(email_clean, req.password)
        if sb_user and sb_user.get("email"):
            sb_session = sb_sess
            sb_uid = str(sb_user.get("id")) if sb_user.get("id") else None
            meta = sb_user.get("user_metadata") or {}
            raw_phone = (meta.get("phone") or sb_user.get("phone") or "").strip()
            p_clean = sanitize_phone(raw_phone) if raw_phone else None
            if p_clean and (not validate_phone(p_clean) or await check_phone_conflict(db, p_clean)):
                p_clean = None
            role = "admin" if _is_admin_email(email_clean) else "client"
            rehydrated_kwargs = dict(
                auth_user_id=sb_uid,
                email=email_clean,
                full_name=(meta.get("full_name") or meta.get("name") or email_clean.split("@")[0]).strip(),
                hashed_password=get_password_hash(req.password),
                phone=p_clean,
                whatsapp_support=format_phone_display(p_clean) if p_clean else None,
                store_url=(meta.get("store_url") or "").strip() or None,
                role=role,
                trial_active=True,
                trial_started_at=datetime.now(timezone.utc),
                trial_days_left=settings.FREE_TRIAL_DAYS,
                plan_tier="trial_7d",
                plan_expires_at=datetime.now(timezone.utc) + timedelta(days=settings.FREE_TRIAL_DAYS),
            )
            if sb_uid:
                rehydrated_kwargs["id"] = sb_uid
            profile = Profile(**rehydrated_kwargs)
            db.add(profile)
            await db.commit()
            await db.refresh(profile)

    if not profile or not verify_password(req.password, profile.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password credentials.",
        )

    token = create_access_token(
        subject=profile.id,
        extra_claims={"email": profile.email, "role": profile.role, "name": profile.full_name},
    )

    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        sb_session=sb_session,
        user=_serialize_user_dict(profile),
    )


@router.post(
    "/supabase-session",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit("auth:supabase_session", max_requests=20, window_seconds=60))],
)
async def supabase_session(
    req: Optional[SupabaseSessionRequest] = Body(default=None),
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    """Exchanges a verified Supabase Auth access_token for a signed backend FastAPI JWT."""
    bearer_token = ""
    if authorization and authorization.lower().startswith("bearer "):
        bearer_token = authorization[7:].strip()

    sb_token = bearer_token or ((req.access_token or "").strip() if req else "")
    if not sb_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Verified Supabase access token is required.",
        )

    sb_user = await verify_supabase_access_token(sb_token)
    email_clean = sb_user["email"].lower().strip()
    sb_id = str(sb_user["id"]) if sb_user.get("id") else None
    meta = sb_user.get("user_metadata") or {}

    profile = None
    if sb_id:
        res_id = await db.execute(select(Profile).where(Profile.auth_user_id == sb_id))
        profile = res_id.scalar_one_or_none()

    if not profile:
        res_email = await db.execute(select(Profile).where(Profile.email == email_clean))
        profile = res_email.scalar_one_or_none()

    is_admin = _is_admin_email(email_clean)
    meta_name = (meta.get("full_name") or meta.get("name") or "").strip()
    meta_avatar = (meta.get("avatar_url") or meta.get("picture") or "").strip() or None
    raw_phone = (meta.get("phone") or sb_user.get("phone") or "").strip()
    meta_phone_clean = sanitize_phone(raw_phone) if raw_phone else None
    if meta_phone_clean and not validate_phone(meta_phone_clean):
        meta_phone_clean = None

    if not profile:
        if meta_phone_clean:
            conflict = await check_phone_conflict(db, meta_phone_clean)
            if conflict:
                meta_phone_clean = None

        profile = Profile(
            auth_user_id=sb_id,
            email=email_clean,
            full_name=meta_name or email_clean.split("@")[0],
            avatar_url=meta_avatar,
            phone=meta_phone_clean,
            whatsapp_support=format_phone_display(meta_phone_clean) if meta_phone_clean else None,
            store_url=(meta.get("store_url") or "").strip() or None,
            role="admin" if is_admin else "client",
            trial_active=True,
            trial_days_left=settings.FREE_TRIAL_DAYS,
            plan_tier="trial_7d",
            plan_expires_at=datetime.now(timezone.utc) + timedelta(days=settings.FREE_TRIAL_DAYS),
        )
        db.add(profile)
        await db.commit()
        await db.refresh(profile)
    else:
        if sb_id and not profile.auth_user_id:
            existing_uid = await db.execute(
                select(Profile).where(Profile.auth_user_id == sb_id, Profile.id != profile.id)
            )
            if not existing_uid.scalar_one_or_none():
                profile.auth_user_id = sb_id
        if meta_avatar and not profile.avatar_url:
            profile.avatar_url = meta_avatar
        if meta_name and (not profile.full_name or profile.full_name == email_clean.split("@")[0]):
            profile.full_name = meta_name
        if meta_phone_clean and not profile.phone:
            conflict = await check_phone_conflict(db, meta_phone_clean, exclude_profile_id=profile.id)
            if not conflict:
                profile.phone = meta_phone_clean
                if not profile.whatsapp_support:
                    profile.whatsapp_support = format_phone_display(meta_phone_clean)
        profile.updated_at = datetime.now(timezone.utc)
        await db.commit()
        await db.refresh(profile)

    token = create_access_token(
        subject=profile.id,
        extra_claims={"email": profile.email, "role": profile.role, "name": profile.full_name},
    )

    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        user=_serialize_user_dict(profile, include_admin_flag=True),
    )


@router.post(
    "/google-callback",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit("auth:google_callback", max_requests=10, window_seconds=60))],
)
async def google_callback(
    req: GoogleCallbackRequest,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    """Handles Google OAuth token verification & exchange. Reconciles existing profile or provisions new."""
    id_token = (req.id_token or "").strip() or None
    access_token = (req.access_token or "").strip() or None
    if not access_token and authorization and authorization.lower().startswith("bearer "):
        access_token = authorization[7:].strip() or None

    claims = await verify_google_oauth_token(id_token=id_token, access_token=access_token)
    email_clean = claims["email"].lower().strip()
    if req.email and req.email.lower().strip() != email_clean:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Verified Google token email does not match request email.",
        )

    verified_name = (claims.get("name") or req.name or "").strip() or None
    verified_avatar = (claims.get("avatar_url") or req.avatar_url or "").strip() or None

    phone_clean = None
    if req.phone:
        p_clean = sanitize_phone(req.phone)
        if not p_clean or not validate_phone(p_clean):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please enter a valid phone number (e.g., +91 98200 12345).",
            )
        phone_clean = p_clean

    stmt = select(Profile).where(Profile.email == email_clean)
    result = await db.execute(stmt)
    profile = result.scalar_one_or_none()

    is_admin = _is_admin_email(email_clean)

    if not profile:
        if phone_clean:
            conflict = await check_phone_conflict(db, phone_clean)
            if conflict:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This phone number is already linked to an existing account. Please sign in.",
                )

        profile = Profile(
            email=email_clean,
            full_name=verified_name or email_clean.split("@")[0],
            avatar_url=verified_avatar,
            phone=phone_clean,
            whatsapp_support=format_phone_display(phone_clean) if phone_clean else None,
            role="admin" if is_admin else "client",
            trial_active=True,
            trial_days_left=settings.FREE_TRIAL_DAYS,
            plan_tier="trial_7d",
            plan_expires_at=datetime.now(timezone.utc) + timedelta(days=settings.FREE_TRIAL_DAYS),
        )
        db.add(profile)
        await db.commit()
        await db.refresh(profile)
    else:
        if phone_clean and not profile.phone:
            conflict = await check_phone_conflict(db, phone_clean, exclude_profile_id=profile.id)
            if conflict:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This phone number is already linked to an existing account. Please sign in.",
                )
            profile.phone = phone_clean
            if not profile.whatsapp_support:
                profile.whatsapp_support = format_phone_display(phone_clean)

        if verified_avatar and not profile.avatar_url:
            profile.avatar_url = verified_avatar
        if verified_name and (not profile.full_name or profile.full_name == email_clean.split("@")[0]):
            profile.full_name = verified_name
        profile.updated_at = datetime.now(timezone.utc)
        await db.commit()
        await db.refresh(profile)

    token = create_access_token(
        subject=profile.id,
        extra_claims={"email": profile.email, "role": profile.role, "name": profile.full_name},
    )

    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        user=_serialize_user_dict(profile, include_admin_flag=True),
    )


@router.get("/me", response_model=UserProfileResponse)
async def get_current_user_profile(
    current_token: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    profile = await _resolve_profile_from_token(db, current_token)
    if not profile and settings.SUPABASE_AUTH_MIRROR_ENABLED:
        email_claim = (current_token.get("email") or "").lower().strip()
        sub = str(current_token.get("sub") or "").strip()
        if email_claim and sub:
            role = "admin" if _is_admin_email(email_claim) else str(current_token.get("role") or "client")
            try:
                profile = Profile(
                    id=sub,
                    email=email_claim,
                    full_name=str(current_token.get("name") or email_claim.split("@")[0]),
                    role=role,
                    trial_active=True,
                    trial_started_at=datetime.now(timezone.utc),
                    trial_days_left=settings.FREE_TRIAL_DAYS,
                    plan_tier="trial_7d",
                    plan_expires_at=datetime.now(timezone.utc) + timedelta(days=settings.FREE_TRIAL_DAYS),
                )
                db.add(profile)
                await db.commit()
                await db.refresh(profile)
            except Exception:
                await db.rollback()
                profile = await _resolve_profile_from_token(db, current_token)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found.")
    return profile


@router.get("/profile", response_model=UserProfileResponse)
async def get_profile(
    current_token: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    """Alias for /me endpoint to retrieve current merchant profile."""
    return await get_current_user_profile(current_token=current_token, db=db)


@router.post(
    "/forgot-password",
    response_model=ForgotPasswordResponse,
    dependencies=[Depends(rate_limit("auth:forgot_password", max_requests=5, window_seconds=60))],
)
async def forgot_password(
    req: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    """Initiates password reset OTP flow without enumerating accounts or leaking OTP codes."""
    email_clean = req.email.lower().strip()

    stmt = select(Profile).where(Profile.email == email_clean)
    result = await db.execute(stmt)
    profile = result.scalar_one_or_none()

    if profile:
        await db.execute(
            update(PasswordResetOTP)
            .where(
                PasswordResetOTP.email == email_clean,
                PasswordResetOTP.purpose == "password_reset",
                PasswordResetOTP.used.is_(False),
            )
            .values(used=True)
        )

        otp_code = f"{100000 + secrets.randbelow(900000)}"
        expiry = datetime.now(timezone.utc) + timedelta(minutes=OTP_EXPIRY_MINUTES)
        otp_row = PasswordResetOTP(
            email=email_clean,
            purpose="password_reset",
            otp_hash=hash_otp(email_clean, otp_code, "password_reset"),
            attempts=0,
            used=False,
            expires_at=expiry,
        )
        db.add(otp_row)
        await db.commit()

        background_tasks.add_task(
            email_service.send_otp_email,
            to_email=email_clean,
            otp_code=otp_code,
            action="Password Reset",
        )

    return ForgotPasswordResponse(
        success=True,
        message=f"If an account exists for {email_clean}, a verification code has been dispatched.",
        email=email_clean,
        expires_in_minutes=OTP_EXPIRY_MINUTES,
    )


@router.post(
    "/verify-otp",
    response_model=VerifyOtpResponse,
    dependencies=[Depends(rate_limit("auth:verify_otp", max_requests=10, window_seconds=60))],
)
async def verify_otp(req: VerifyOtpRequest, db: AsyncSession = Depends(get_db)):
    """Validates the 6-digit verification OTP against persisted reset requests."""
    email_clean = req.email.lower().strip()
    await _verify_db_otp(
        db=db,
        email_clean=email_clean,
        otp_raw=req.otp,
        purpose="password_reset",
        consume=False,
    )
    return VerifyOtpResponse(
        success=True,
        valid=True,
        message="OTP verified successfully. You may now create your new password.",
    )


@router.post(
    "/reset-password",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit("auth:reset_password", max_requests=5, window_seconds=60))],
)
async def reset_password(req: ResetPasswordRequest, db: AsyncSession = Depends(get_db)):
    """Verifies persisted OTP, consumes it, and updates an existing user's password."""
    email_clean = req.email.lower().strip()

    await _verify_db_otp(
        db=db,
        email_clean=email_clean,
        otp_raw=req.otp,
        purpose="password_reset",
        consume=True,
    )

    stmt = select(Profile).where(Profile.email == email_clean)
    result = await db.execute(stmt)
    profile = result.scalar_one_or_none()
    if not profile:
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset session.",
        )

    profile.hashed_password = get_password_hash(req.new_password)
    profile.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(profile)

    token = create_access_token(
        subject=profile.id,
        extra_claims={"email": profile.email, "role": profile.role, "name": profile.full_name},
    )

    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        user={
            "id": profile.id,
            "email": profile.email,
            "full_name": profile.full_name,
            "role": profile.role,
            "business_name": profile.business_name,
            "trial_active": profile.trial_active,
            "trial_days_left": profile.trial_days_left,
        },
    )


@router.put("/profile", response_model=UserProfileResponse)
async def update_profile(
    req: ProfileUpdateRequest,
    current_token: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    """Updates user merchant details (Business Name, Category/Niche, GSTIN, WhatsApp Support, Pickup Address, UPI ID, Delivery Radius)."""
    profile = await _resolve_profile_from_token(db, current_token)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found.")

    if req.full_name is not None:
        profile.full_name = req.full_name.strip()

    if req.phone is not None:
        raw_phone = req.phone.strip()
        if raw_phone:
            p_clean = sanitize_phone(raw_phone)
            if not p_clean or not validate_phone(p_clean):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Please enter a valid phone number (e.g., +91 98200 12345).",
                )
            conflict = await check_phone_conflict(db, p_clean, exclude_profile_id=profile.id)
            if conflict:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This phone number is already linked to an existing account. Please sign in.",
                )
            profile.phone = p_clean
            if req.whatsapp_support is None:
                profile.whatsapp_support = format_phone_display(p_clean)
        else:
            profile.phone = None

    if req.store_url is not None:
        profile.store_url = req.store_url.strip()
    if req.business_name is not None:
        profile.business_name = req.business_name.strip()
    if req.category_niche is not None:
        profile.category_niche = req.category_niche.strip()
    if req.gstin_udyam is not None:
        profile.gstin_udyam = req.gstin_udyam.strip().upper()

    if req.whatsapp_support is not None:
        raw_wa = req.whatsapp_support.strip()
        if raw_wa:
            wa_clean = sanitize_phone(raw_wa)
            if not wa_clean or not validate_phone(wa_clean):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Please enter a valid phone number (e.g., +91 98200 12345).",
                )
            conflict = await check_phone_conflict(db, wa_clean, exclude_profile_id=profile.id)
            if conflict:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This phone number is already linked to an existing account. Please sign in.",
                )
            profile.whatsapp_support = format_phone_display(wa_clean)
            if req.phone is None:
                profile.phone = wa_clean
        else:
            profile.whatsapp_support = None

    if req.pickup_address is not None:
        profile.pickup_address = req.pickup_address.strip()
    if req.merchant_upi_id is not None:
        profile.merchant_upi_id = req.merchant_upi_id.strip()
    if req.delivery_radius_km is not None:
        profile.delivery_radius_km = req.delivery_radius_km
    if req.avatar_url is not None:
        profile.avatar_url = req.avatar_url.strip()

    profile.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(profile)
    return profile


@router.post(
    "/request-change-password-otp",
    dependencies=[Depends(rate_limit("auth:change_password_otp", max_requests=5, window_seconds=60))],
)
async def request_change_password_otp(
    current_token: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    """Generates and dispatches a 6-digit OTP to the authenticated user's email for password change."""
    profile = await _resolve_profile_from_token(db, current_token)
    if not profile or not profile.email:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User email not found for OTP dispatch.",
        )

    prof_email = profile.email.lower().strip()
    await db.execute(
        update(PasswordResetOTP)
        .where(
            PasswordResetOTP.email == prof_email,
            PasswordResetOTP.purpose == "change_password",
            PasswordResetOTP.used.is_(False),
        )
        .values(used=True)
    )

    otp_code = f"{100000 + secrets.randbelow(900000)}"
    expiry = datetime.now(timezone.utc) + timedelta(minutes=OTP_EXPIRY_MINUTES)
    otp_row = PasswordResetOTP(
        email=prof_email,
        purpose="change_password",
        otp_hash=hash_otp(prof_email, otp_code, "change_password"),
        attempts=0,
        used=False,
        expires_at=expiry,
    )
    db.add(otp_row)
    await db.commit()

    dispatched = bool(
        await email_service.send_otp_email(
            to_email=profile.email,
            otp_code=otp_code,
            action="Password Change",
        )
    )

    return {
        "success": True,
        "message": f"Security verification code dispatched to {profile.email}",
        "email": profile.email,
        "dispatched": dispatched,
        "expires_in_minutes": OTP_EXPIRY_MINUTES,
    }


@router.post(
    "/change-password",
    dependencies=[Depends(rate_limit("auth:change-password", max_requests=10, window_seconds=60))],
)
async def change_password(
    req: ChangePasswordRequest,
    current_token: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    """Allows an authenticated merchant to change or update their password securely."""
    profile = await _resolve_profile_from_token(db, current_token)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found.")

    if req.otp:
        prof_email = (profile.email or "").lower().strip()
        await _verify_db_otp(
            db=db,
            email_clean=prof_email,
            otp_raw=req.otp,
            purpose="change_password",
            consume=True,
        )
    elif profile.hashed_password and req.current_password:
        if not verify_password(req.current_password, profile.hashed_password):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password does not match. Please verify and try again.",
            )
    elif profile.hashed_password and not req.current_password and not req.otp:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide either your current password or an email OTP code to verify this change.",
        )

    profile.hashed_password = get_password_hash(req.new_password)
    profile.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(profile)

    return {
        "success": True,
        "message": "Password changed successfully.",
    }
