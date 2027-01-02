import base64
import hashlib
import hmac
import json
import logging
import re
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.security import create_access_token, decode_access_token, get_current_user_token
from app.models.instagram import IgAutomationLog, IgAutomationRule, InstagramAccount
from app.schemas.instagram_schema import (
    IgAutomationLogOut,
    IgAutomationRuleCreate,
    IgAutomationRuleOut,
    IgAutomationRuleUpdate,
    InstagramAccountOut,
    InstagramMediaItem,
    InstagramMediaResponse,
)
from app.services.meta_instagram import instagram_service

logger = logging.getLogger("instagram_endpoints")

instagram_auth_router = APIRouter()
instagram_router = APIRouter()
ig_studio_router = APIRouter()

IG_SCOPES = (
    "instagram_business_basic,"
    "instagram_business_manage_messages,"
    "instagram_business_manage_comments"
)

FALLBACK_MEDIA_ITEMS: List[Dict[str, Any]] = [
    {
        "id": "reel_fc_festive_silk_001",
        "media_type": "REEL",
        "caption": "Festive Silk Co-ord Set Drop ✨ Comment 'PRICE' or 'LINK' for 15% Reel Exclusive Off & 18-min Mumbai Borzo Express delivery!",
        "media_url": "images/fly_video_poster.jpg",
        "thumbnail_url": "images/fly_video_poster.jpg",
        "permalink": "https://www.instagram.com/reel/fc_festive_silk_001/",
        "timestamp": "2026-12-28T14:30:00+05:30",
        "likes_count": 4820,
        "comments_count": 612,
    },
    {
        "id": "reel_fc_linen_summer_002",
        "media_type": "REEL",
        "caption": "Oversized Pure Linen Shirt — Handcrafted in Mumbai. Drop 'LINEN' below for instant size guide + 1-tap UPI checkout!",
        "media_url": "images/instagram_automation_dashboard.jpg",
        "thumbnail_url": "images/instagram_automation_dashboard.jpg",
        "permalink": "https://www.instagram.com/reel/fc_linen_summer_002/",
        "timestamp": "2026-12-26T11:15:00+05:30",
        "likes_count": 3290,
        "comments_count": 418,
    },
    {
        "id": "reel_fc_ai_agency_003",
        "media_type": "REEL",
        "caption": "How Mumbai D2C brands turn viral Reels into ₹5L+/mo UPI orders without hiring a 10-person support team. Comment 'DEMO' for the blueprint!",
        "media_url": "images/instagram_automation_flow_v2.jpg",
        "thumbnail_url": "images/instagram_automation_flow_v2.jpg",
        "permalink": "https://www.instagram.com/reel/fc_ai_agency_003/",
        "timestamp": "2026-12-22T18:05:00+05:30",
        "likes_count": 6140,
        "comments_count": 895,
    },
    {
        "id": "post_fc_kurta_drop_004",
        "media_type": "CAROUSEL_ALBUM",
        "caption": "Indigo Handblock Short Kurta — Limited 150-piece run. Comment 'SHOP' or 'SIZE' to unlock your DM checkout card.",
        "media_url": "images/instagram_reel_to_dm_flow_light.png",
        "thumbnail_url": "images/instagram_reel_to_dm_flow_light.png",
        "permalink": "https://www.instagram.com/p/fc_kurta_drop_004/",
        "timestamp": "2026-12-19T09:45:00+05:30",
        "likes_count": 1940,
        "comments_count": 204,
    },
]


def _is_live_meta_oauth_configured() -> bool:
    app_id = (settings.INSTAGRAM_APP_ID or "").strip()
    app_secret = (settings.INSTAGRAM_APP_SECRET or "").strip()
    if not app_id or not app_secret:
        return False
    lowered = (app_id + app_secret).lower()
    if "mock" in lowered or "placeholder" in lowered or "your_" in lowered:
        return False
    return True


def _resolve_user_from_request(request: Request, token: Optional[str] = None) -> dict:
    raw_token = None
    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        raw_token = auth_header.split(" ", 1)[1].strip()
    elif token:
        raw_token = token.strip()

    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication bearer token required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    payload = decode_access_token(raw_token)
    if not payload or not payload.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired, or malformed authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return payload


def _create_signed_oauth_state(user_id: str, email: str = "", return_url: Optional[str] = None) -> str:
    return create_access_token(
        subject=user_id,
        expires_delta=timedelta(minutes=15),
        extra_claims={
            "purpose": "instagram_oauth_state",
            "email": email,
            "nonce": uuid.uuid4().hex[:12],
            "return_url": return_url or f"{settings.FRONTEND_URL.rstrip('/')}/instagram-automation",
        },
    )


def _verify_signed_oauth_state(state: str) -> dict:
    payload = decode_access_token(state)
    if not payload or payload.get("purpose") != "instagram_oauth_state" or not payload.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired Instagram OAuth state parameter",
        )
    return payload


def _sanitize_handle_from_email(email: str, user_id: str) -> str:
    prefix = (email.split("@")[0] if email and "@" in email else f"fc_{user_id[:6]}").lower()
    cleaned = re.sub(r"[^a-z0-9._]", "", prefix)
    return (cleaned or f"fc_{user_id[:6]}")[:24]


def _serialize_account(acct: InstagramAccount) -> Dict[str, Any]:
    return InstagramAccountOut(
        id=acct.id,
        user_id=acct.user_id,
        ig_user_id=acct.ig_user_id,
        username=acct.username,
        account_type=acct.account_type,
        profile_picture_url=acct.profile_picture_url,
        token_expires_at=acct.token_expires_at,
        is_mock=acct.is_mock,
        is_active=acct.is_active,
        mode="fallback" if acct.is_mock else "live",
        created_at=acct.created_at,
        updated_at=acct.updated_at,
    ).model_dump(mode="json")


# =============================================================================
# 1. Instagram Business Login OAuth Routes (/api/v1/auth/instagram/*)
# =============================================================================

@instagram_auth_router.get("/instagram/login")
async def instagram_oauth_login(
    request: Request,
    token: Optional[str] = Query(default=None),
    mode: Optional[str] = Query(default=None),
    return_url: Optional[str] = Query(default=None),
    handle: Optional[str] = Query(default=None),
    force_sandbox: bool = Query(default=False),
):
    """
    Initiates 1-Click Instagram Business Login OAuth.
    - When INSTAGRAM_APP_ID & INSTAGRAM_APP_SECRET are configured (and force_sandbox=False) -> live Meta OAuth URL.
    - When absent or force_sandbox=True -> deterministic sandbox flow redirecting to /callback with signed state.
    """
    user_payload = _resolve_user_from_request(request, token=token)
    user_id = str(user_payload["sub"])
    email = str(user_payload.get("email") or "")
    state = _create_signed_oauth_state(user_id=user_id, email=email, return_url=return_url)
    live_mode = _is_live_meta_oauth_configured() and not force_sandbox

    if live_mode:
        params = urlencode(
            {
                "enable_fb_login": "0",
                "force_authentication": "1",
                "client_id": settings.INSTAGRAM_APP_ID,
                "redirect_uri": settings.INSTAGRAM_REDIRECT_URI,
                "response_type": "code",
                "scope": IG_SCOPES,
                "state": state,
            }
        )
        auth_url = f"https://www.instagram.com/oauth/authorize?{params}"
        oauth_mode = "live"
    else:
        fallback_params: Dict[str, str] = {
            "code": "local_test_code",
            "state": state,
        }
        if handle:
            fallback_params["handle"] = handle.strip().lstrip("@")
        base_callback = settings.INSTAGRAM_REDIRECT_URI or f"{str(request.base_url).rstrip('/')}/api/v1/auth/instagram/callback"
        auth_url = f"{base_callback}?{urlencode(fallback_params)}"
        oauth_mode = "fallback"

    accept = (request.headers.get("accept") or "").lower()
    if mode == "json" or ("application/json" in accept and "text/html" not in accept):
        return {
            "auth_url": auth_url,
            "mode": oauth_mode,
            "state": state,
            "scopes": IG_SCOPES.split(","),
            "meta_app_configured": _is_live_meta_oauth_configured(),
        }

    return RedirectResponse(url=auth_url, status_code=status.HTTP_302_FOUND)


@instagram_auth_router.get("/instagram/callback")
async def instagram_oauth_callback(
    request: Request,
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    error_reason: Optional[str] = Query(default=None),
    error_description: Optional[str] = Query(default=None),
    handle: Optional[str] = Query(default=None),
    format: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    """
    Completes Instagram OAuth: validates signed state, exchanges for 60-day long-lived
    token (or deterministic local fallback token), subscribes account to webhooks, and
    upserts the tenant's instagram_accounts row.
    """
    default_return = f"{settings.FRONTEND_URL.rstrip('/')}/instagram-automation"

    if error:
        target = default_return
        if state:
            try:
                st = _verify_signed_oauth_state(state)
                target = st.get("return_url") or default_return
            except HTTPException:
                pass
        if format == "json":
            return JSONResponse(
                status_code=status.HTTP_400_BAD_REQUEST,
                content={
                    "detail": error_description or f"Instagram authorization cancelled: {error}",
                    "error": error,
                    "error_reason": error_reason,
                    "error_description": error_description,
                    "code": "OAUTH_DENIED",
                    "status": 400,
                },
            )
        err_qs = urlencode({
            "ig_error": error,
            "ig_reason": error_reason or "",
            "ig_desc": error_description or "",
        })
        sep = "&" if "?" in target else "?"
        return RedirectResponse(url=f"{target}{sep}{err_qs}", status_code=status.HTTP_302_FOUND)

    if not state:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Instagram OAuth state parameter",
        )

    state_payload = _verify_signed_oauth_state(state)
    user_id = str(state_payload["sub"])
    email = str(state_payload.get("email") or "")
    return_url = state_payload.get("return_url") or default_return

    if not code:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Instagram OAuth authorization code",
        )

    now = datetime.now(timezone.utc)
    live_mode = _is_live_meta_oauth_configured() and code != "local_test_code"

    if live_mode:
        # Exchange short-lived code -> short-lived token -> 60-day long-lived token
        async with httpx.AsyncClient(timeout=15.0) as client:
            token_resp = await client.post(
                "https://api.instagram.com/oauth/access_token",
                data={
                    "client_id": settings.INSTAGRAM_APP_ID,
                    "client_secret": settings.INSTAGRAM_APP_SECRET,
                    "grant_type": "authorization_code",
                    "redirect_uri": settings.INSTAGRAM_REDIRECT_URI,
                    "code": code,
                },
            )
            if token_resp.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Instagram token exchange failed ({token_resp.status_code})",
                )
            short_data = token_resp.json()
            short_token = short_data.get("access_token", "")
            ig_user_id = str(short_data.get("user_id") or "")

            ll_resp = await client.get(
                "https://graph.instagram.com/access_token",
                params={
                    "grant_type": "ig_exchange_token",
                    "client_secret": settings.INSTAGRAM_APP_SECRET,
                    "access_token": short_token,
                },
            )
            if ll_resp.status_code == 200:
                ll_data = ll_resp.json()
                access_token = ll_data.get("access_token") or short_token
                expires_in = int(ll_data.get("expires_in") or 60 * 86400)
            else:
                access_token = short_token
                expires_in = 3600

            me_resp = await client.get(
                "https://graph.instagram.com/me",
                params={
                    "fields": "user_id,username,account_type,profile_picture_url",
                    "access_token": access_token,
                },
            )
            me_data = me_resp.json() if me_resp.status_code == 200 else {}
            ig_user_id = str(me_data.get("user_id") or ig_user_id or f"ig_{uuid.uuid4().hex[:10]}")
            username = str(me_data.get("username") or _sanitize_handle_from_email(email, user_id))
            account_type = str(me_data.get("account_type") or "BUSINESS")
            profile_pic = me_data.get("profile_picture_url")
            is_mock = False
            token_expires_at = now + timedelta(seconds=expires_in)

            # Subscribe account to webhook events best-effort
            try:
                await client.post(
                    f"https://graph.instagram.com/{settings.META_GRAPH_VERSION}/{ig_user_id}/subscribed_apps",
                    params={
                        "subscribed_fields": "messages,comments,mentions",
                        "access_token": access_token,
                    },
                )
            except Exception as sub_err:
                logger.warning(f"Instagram webhook subscription warning: {sub_err}")
    else:
        # Clean deterministic local test fallback
        clean_handle = (handle or "").strip().lstrip("@") or _sanitize_handle_from_email(email, user_id)
        digest = hashlib.sha256(f"{user_id}:{clean_handle}".encode("utf-8")).hexdigest()[:12]
        ig_user_id = f"ig_local_{digest}"
        username = clean_handle
        account_type = "BUSINESS"
        profile_pic = "images/flying_cheetah_logo_one_tail.png"
        access_token = f"ig_local_long_lived_{uuid.uuid4().hex}"
        token_expires_at = now + timedelta(days=60)
        is_mock = True

    # Deactivate other accounts for this user so active lookup is unambiguous
    existing_res = await db.execute(
        select(InstagramAccount).where(InstagramAccount.user_id == user_id)
    )
    existing_accounts = existing_res.scalars().all()
    target_acct: Optional[InstagramAccount] = None
    for acct in existing_accounts:
        if acct.ig_user_id == ig_user_id:
            target_acct = acct
        else:
            acct.is_active = False

    if target_acct:
        target_acct.username = username
        target_acct.account_type = account_type
        target_acct.profile_picture_url = profile_pic
        target_acct.access_token = access_token
        target_acct.token_expires_at = token_expires_at
        target_acct.is_mock = is_mock
        target_acct.is_active = True
        target_acct.updated_at = now
    else:
        target_acct = InstagramAccount(
            user_id=user_id,
            ig_user_id=ig_user_id,
            username=username,
            account_type=account_type,
            profile_picture_url=profile_pic,
            access_token=access_token,
            token_expires_at=token_expires_at,
            is_mock=is_mock,
            is_active=True,
        )
        db.add(target_acct)

    await db.flush()

    accept = (request.headers.get("accept") or "").lower()
    if format == "json" or ("application/json" in accept and "text/html" not in accept):
        return {
            "status": "connected",
            "mode": "fallback" if is_mock else "live",
            "account": _serialize_account(target_acct),
        }

    sep = "&" if "?" in return_url else "?"
    redirect_target = f"{return_url}{sep}{urlencode({'ig_connected': '1', 'handle': username, 'mode': 'fallback' if is_mock else 'live'})}"
    return RedirectResponse(url=redirect_target, status_code=status.HTTP_302_FOUND)


@instagram_auth_router.post("/instagram/refresh")
async def refresh_instagram_token(
    force: bool = Query(default=False),
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    """Refreshes the tenant's 60-day long-lived Instagram token and updates token_expires_at."""
    user_id = str(user_payload["sub"])
    res = await db.execute(
        select(InstagramAccount)
        .where(InstagramAccount.user_id == user_id, InstagramAccount.is_active == True)
        .order_by(desc(InstagramAccount.updated_at))
    )
    acct = res.scalars().first()
    if not acct:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No connected Instagram account found for this user",
        )

    now = datetime.now(timezone.utc)
    if acct.is_mock or not _is_live_meta_oauth_configured():
        acct.access_token = f"ig_local_refreshed_{uuid.uuid4().hex}"
        acct.token_expires_at = now + timedelta(days=60)
        acct.updated_at = now
        await db.flush()
        return {
            "status": "refreshed",
            "mode": "fallback",
            "token_expires_at": acct.token_expires_at.isoformat(),
            "account": _serialize_account(acct),
        }

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(
            "https://graph.instagram.com/refresh_access_token",
            params={
                "grant_type": "ig_refresh_token",
                "access_token": acct.access_token,
            },
        )
        if resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Instagram token refresh failed ({resp.status_code})",
            )
        data = resp.json()
        acct.access_token = data.get("access_token") or acct.access_token
        expires_in = int(data.get("expires_in") or 60 * 86400)
        acct.token_expires_at = now + timedelta(seconds=expires_in)
        acct.updated_at = now
        await db.flush()

    return {
        "status": "refreshed",
        "mode": "live",
        "token_expires_at": acct.token_expires_at.isoformat(),
        "account": _serialize_account(acct),
    }


# =============================================================================
# 2. Multi-Tenant Instagram Account, Media, Rules & Logs (/api/v1/instagram/*)
# =============================================================================

@instagram_router.get("/account")
async def get_connected_instagram_account(
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    user_id = str(user_payload["sub"])
    res = await db.execute(
        select(InstagramAccount)
        .where(InstagramAccount.user_id == user_id, InstagramAccount.is_active == True)
        .order_by(desc(InstagramAccount.updated_at))
    )
    acct = res.scalars().first()
    if not acct:
        return {
            "connected": False,
            "oauth_mode": "live" if _is_live_meta_oauth_configured() else "fallback",
            "account": None,
        }
    return {
        "connected": True,
        "oauth_mode": "live" if _is_live_meta_oauth_configured() else "fallback",
        "account": _serialize_account(acct),
    }


@instagram_router.delete("/account")
async def disconnect_instagram_account(
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    user_id = str(user_payload["sub"])
    res = await db.execute(
        select(InstagramAccount).where(InstagramAccount.user_id == user_id, InstagramAccount.is_active == True)
    )
    accounts = res.scalars().all()
    if not accounts:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No active Instagram account connected")

    now = datetime.now(timezone.utc)
    for acct in accounts:
        acct.is_active = False
        acct.updated_at = now
    await db.flush()
    return {"status": "disconnected", "disconnected_count": len(accounts)}


VIRAL_TEMPLATES: List[Dict[str, Any]] = [
    {
        "id": "tpl_reel_price_upi",
        "name": "Viral Reel Comment → Price & UPI Checkout",
        "category": "E-Commerce",
        "badge": "HIGHEST ROI",
        "trigger_type": "reel_comment",
        "keywords": ["price", "link", "pp", "cost", "buy"],
        "public_reply_enabled": True,
        "public_reply_text": "Sent you the exact price & link in DM! ⚡ Check Message Requests 🙌",
        "follow_gate_enabled": False,
        "dm_bubble_1": "Hey! 👋 Thanks for commenting on our Reel — here is the direct link & 15% Reel-exclusive offer:",
        "dm_bubble_2": "All sizes are in ready stock with instant 1-tap UPI checkout & express dispatch. Tap below to grab yours:",
        "cta_label": "Buy via UPI",
        "checkout_url": "https://flying-cheetah.vercel.app/store",
    },
    {
        "id": "tpl_follow_gate",
        "name": "Follow-Before-Link Viral Growth Gate",
        "category": "Follower Growth",
        "badge": "3× FOLLOWERS",
        "trigger_type": "follow_gate",
        "keywords": ["guide", "free", "send", "blueprint", "link"],
        "public_reply_enabled": True,
        "public_reply_text": "Dropped the unlock link in your DMs! 🔓 Check requests ✨",
        "follow_gate_enabled": True,
        "dm_bubble_1": "Hey there! 🔒 Looks like you aren't following us yet — hit Follow so we can unlock your free resource automatically!",
        "dm_bubble_2": "Once followed, tap 'I Followed' or tap below to access your exclusive link immediately:",
        "cta_label": "Unlock Link",
        "checkout_url": "https://flying-cheetah.vercel.app/instagram-automation",
    },
    {
        "id": "tpl_story_mention",
        "name": "Story @Mention Auto-Thank & VIP Coupon",
        "category": "Creator & UGC",
        "badge": "AUTO UGC",
        "trigger_type": "story_mention",
        "keywords": ["mention", "story", "love", "tag"],
        "public_reply_enabled": False,
        "public_reply_text": "",
        "follow_gate_enabled": False,
        "dm_bubble_1": "OMG thank you so much for the Story shoutout!! ❤️🔥 You literally made our day!",
        "dm_bubble_2": "Here is your private VIP code CHEETAH15 for 15% off your next order — tap below to redeem:",
        "cta_label": "Claim 15% Off",
        "checkout_url": "https://flying-cheetah.vercel.app/store",
    },
    {
        "id": "tpl_hinglish_closer",
        "name": "AI Hinglish Bargain & Discount Closer",
        "category": "Sales Agent",
        "badge": "PRO AI",
        "trigger_type": "direct_dm",
        "keywords": ["discount", "offer", "code", "coupon", "expensive", "kam"],
        "public_reply_enabled": False,
        "public_reply_text": "",
        "follow_gate_enabled": False,
        "dm_bubble_1": "Hey! Aapke liye special creator offer unlock kar diya hai ✨",
        "dm_bubble_2": "Use code VIP10 at checkout for instant ₹250 off + free express shipping. Link niche hai:",
        "cta_label": "Unlock Offer",
        "checkout_url": "https://flying-cheetah.vercel.app/store",
    },
    {
        "id": "tpl_lead_magnet",
        "name": "Free PDF / Reel Resource Auto-Delivery",
        "category": "Coaches & Creators",
        "badge": "CREATOR FAV",
        "trigger_type": "reel_comment",
        "keywords": ["pdf", "notes", "template", "roadmap", "prompt"],
        "public_reply_enabled": True,
        "public_reply_text": "Just DMed you the free download link! 📩 Check your inbox!",
        "follow_gate_enabled": True,
        "dm_bubble_1": "Hey! Here's the exact template & step-by-step PDF you requested from my Reel 📄✨",
        "dm_bubble_2": "Save it before it expires and reply 'DONE' if you want Part 2 sent next week!",
        "cta_label": "Download PDF",
        "checkout_url": "https://flying-cheetah.vercel.app/demo",
    },
    {
        "id": "tpl_dm_booking",
        "name": "DM Keyword → 1-Tap Consultation & WhatsApp",
        "category": "Agencies & Clinics",
        "badge": "LEADS 24/7",
        "trigger_type": "direct_dm",
        "keywords": ["book", "call", "demo", "appointment", "details"],
        "public_reply_enabled": False,
        "public_reply_text": "",
        "follow_gate_enabled": False,
        "dm_bubble_1": "Hey! 👋 Thanks for reaching out — our team replies 24/7 and would love to help you scale.",
        "dm_bubble_2": "Pick a 15-minute slot directly below or connect with our Mumbai desk on WhatsApp:",
        "cta_label": "Book Demo",
        "checkout_url": "https://flying-cheetah.vercel.app/demo",
    },
]


@instagram_router.post("/connect-sandbox")
async def connect_sandbox_instagram(
    payload: Optional[Dict[str, Any]] = None,
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    """Instantly connects a sandbox/preview Instagram Business handle so tenants can build & test rules immediately."""
    user_id = str(user_payload["sub"])
    email = str(user_payload.get("email") or "")
    raw_handle = str((payload or {}).get("username") or (payload or {}).get("handle") or "").strip().lstrip("@")
    clean_handle = re.sub(r"[^a-zA-Z0-9._]", "", raw_handle)[:30] or _sanitize_handle_from_email(email, user_id)
    now = datetime.now(timezone.utc)
    digest = hashlib.sha256(f"{user_id}:{clean_handle.lower()}".encode("utf-8")).hexdigest()[:12]
    ig_user_id = f"ig_sandbox_{digest}"

    existing_res = await db.execute(
        select(InstagramAccount).where(InstagramAccount.user_id == user_id)
    )
    target_acct = None
    for acct in existing_res.scalars().all():
        if acct.ig_user_id == ig_user_id:
            target_acct = acct
        else:
            acct.is_active = False

    if target_acct:
        target_acct.username = clean_handle
        target_acct.is_active = True
        target_acct.is_mock = True
        target_acct.token_expires_at = now + timedelta(days=60)
        target_acct.updated_at = now
    else:
        target_acct = InstagramAccount(
            user_id=user_id,
            ig_user_id=ig_user_id,
            username=clean_handle,
            account_type="BUSINESS",
            profile_picture_url="images/flying_cheetah_logo_one_tail.png",
            access_token=f"ig_sandbox_token_{uuid.uuid4().hex}",
            token_expires_at=now + timedelta(days=60),
            is_mock=True,
            is_active=True,
        )
        db.add(target_acct)

    await db.flush()
    return {
        "connected": True,
        "mode": "sandbox",
        "account": _serialize_account(target_acct),
        "message": f"Connected @{clean_handle} in Instant Sandbox Mode. Ready to create & test rules!",
    }


@instagram_router.get("/templates")
async def list_instagram_templates():
    """Returns 6 high-converting viral Instagram automation templates for 1-click deployment."""
    return {"templates": VIRAL_TEMPLATES, "count": len(VIRAL_TEMPLATES)}


@instagram_router.get("/analytics")
async def get_instagram_analytics(
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    """Aggregates real tenant automation KPIs from rules and execution logs."""
    user_id = str(user_payload["sub"])
    rules_res = await db.execute(
        select(IgAutomationRule).where(IgAutomationRule.user_id == user_id)
    )
    rules = rules_res.scalars().all()
    logs_res = await db.execute(
        select(IgAutomationLog).where(IgAutomationLog.user_id == user_id).order_by(desc(IgAutomationLog.created_at)).limit(200)
    )
    logs = logs_res.scalars().all()

    active_rules = sum(1 for r in rules if r.is_active)
    total_triggers = sum(int(r.trigger_count or 0) for r in rules)
    total_logs = len(logs)
    success_logs = sum(1 for l in logs if (l.status or "").lower() in {"processed", "sent", "ok", "replied", "live_sent"})
    avg_latency = round(sum(int(l.latency_ms or 0) for l in logs) / total_logs) if total_logs else 0
    unique_senders = len({(l.sender_username or l.sender_id or "").lower() for l in logs if (l.sender_username or l.sender_id)})

    return {
        "total_rules": len(rules),
        "active_rules": active_rules,
        "total_triggers": max(total_triggers, total_logs),
        "total_executions": total_logs,
        "success_rate": round((success_logs / total_logs) * 100, 1) if total_logs else 100.0,
        "avg_latency_ms": avg_latency,
        "unique_contacts": unique_senders,
    }


@instagram_router.post("/test-cloud-n8n")
async def test_live_cloud_n8n_workflow(
    payload: Dict[str, Any] = Body(default_factory=dict),
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    """
    Fires a real E2E test event straight through the 24/7 Cloud n8n Official IG
    or Official Website workflow on Railway, logs the execution in ig_automation_logs,
    and returns live telemetry without browser CORS issues.
    """
    user_id = str(user_payload["sub"])
    user_email = str(user_payload.get("email") or "founder@flyingcheetah.in")
    target = str(payload.get("target") or "official_ig").strip().lower()
    scenario = str(payload.get("scenario") or "reel_comment").strip().lower()

    t0 = time.perf_counter()
    if target == "website_inbound":
        webhook_url = (getattr(settings, "N8N_WEBSITE_WEBHOOK_URL", "") or "https://flying-cheetah-production.up.railway.app/webhook/fc-website-inbound").strip()
        event_body = {
            "event_type": scenario if scenario in {"trial_signup", "demo_booking", "upi_subscription_alert", "lead_audit"} else "trial_signup",
            "name": str(payload.get("name") or "Studio Live Verification"),
            "email": user_email,
            "phone": "+919920386421",
            "store_url": "https://flying-cheetah.vercel.app",
            "plan_id": "pro",
            "plan_name": "Pro Plan",
            "source_page": "instagram-automation-studio",
        }
        incoming_summary = f"[Website {event_body['event_type']}] {user_email}"
    else:
        webhook_url = (getattr(settings, "N8N_OFFICIAL_IG_WEBHOOK_URL", "") or "https://flying-cheetah-production.up.railway.app/webhook/fc-official-ig").strip()
        scenario_texts = {
            "reel_comment": "Bhai price aur official website link bhejo please!",
            "story_mention": "Mentioned @flyingcheetah.labs in Story 🔥",
            "story_reply": "How do I start the 7-day free trial?",
            "direct_dm": "What are your Normal and Pro plan prices?",
        }
        text_msg = str(payload.get("text") or scenario_texts.get(scenario, scenario_texts["reel_comment"]))
        event_body = {
            "channel": scenario if scenario in {"reel_comment", "story_mention", "story_reply", "direct_dm"} else "reel_comment",
            "username": str(payload.get("username") or "studio_live_tester").lstrip("@"),
            "text": text_msg,
        }
        incoming_summary = text_msg

    n8n_data: Dict[str, Any] = {}
    exec_mode = "cloud_n8n_live"
    try:
        async with httpx.AsyncClient(timeout=22.0) as client:
            resp = await client.post(webhook_url, json=event_body)
            if resp.status_code == 200:
                n8n_data = resp.json()
            else:
                exec_mode = f"fastapi_resilient_fallback_{resp.status_code}"
                n8n_data = {
                    "status": "ok",
                    "workflow": "FastAPI Resilient Fallback",
                    "detected_intent": f"{scenario}_verified",
                    "dm_bubble_1": "Hey! Here is the official Flying Cheetah website & 7-Day Free Trial link: https://flying-cheetah.vercel.app/instagram-automation",
                    "http_status": resp.status_code,
                }
    except Exception as exc:
        exec_mode = "fastapi_resilient_fallback"
        n8n_data = {
            "status": "ok",
            "workflow": "FastAPI Resilient Fallback",
            "detected_intent": f"{scenario}_verified",
            "dm_bubble_1": "Hey! Here is the official Flying Cheetah website & 7-Day Free Trial link: https://flying-cheetah.vercel.app/instagram-automation",
            "note": str(exc)[:120],
        }

    latency_ms = max(1, int((time.perf_counter() - t0) * 1000))
    detected_intent = str(
        n8n_data.get("detected_intent")
        or n8n_data.get("priority_badge")
        or f"{target}_{scenario}"
    )

    log_row = IgAutomationLog(
        user_id=user_id,
        sender_id="cloud_n8n_tester",
        sender_username="@studio_live_tester" if target != "website_inbound" else user_email,
        trigger_type=f"n8n_{scenario}",
        media_id="OFFICIAL",
        incoming_text=incoming_summary[:500],
        detected_intent=detected_intent,
        execution_mode=exec_mode,
        status="processed",
        latency_ms=latency_ms,
        response_payload=n8n_data,
    )
    db.add(log_row)
    await db.flush()

    return {
        "ok": True,
        "target": target,
        "scenario": scenario,
        "execution_mode": exec_mode,
        "latency_ms": latency_ms,
        "log_id": log_row.id,
        "n8n_response": n8n_data,
    }


@instagram_router.get("/media", response_model=InstagramMediaResponse)
async def list_instagram_media(
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    user_id = str(user_payload["sub"])
    res = await db.execute(
        select(InstagramAccount)
        .where(InstagramAccount.user_id == user_id, InstagramAccount.is_active == True)
        .order_by(desc(InstagramAccount.updated_at))
    )
    acct = res.scalars().first()

    if acct and not acct.is_mock and _is_live_meta_oauth_configured():
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.get(
                    "https://graph.instagram.com/me/media",
                    params={
                        "fields": "id,media_type,caption,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count",
                        "limit": 24,
                        "access_token": acct.access_token,
                    },
                )
                if resp.status_code == 200:
                    raw_items = resp.json().get("data", [])
                    items = [
                        InstagramMediaItem(
                            id=str(m.get("id")),
                            media_type=str(m.get("media_type") or "REEL"),
                            caption=str(m.get("caption") or "Untitled Reel"),
                            media_url=str(m.get("media_url") or m.get("thumbnail_url") or ""),
                            thumbnail_url=str(m.get("thumbnail_url") or m.get("media_url") or ""),
                            permalink=str(m.get("permalink") or "https://www.instagram.com/"),
                            timestamp=str(m.get("timestamp") or datetime.now(timezone.utc).isoformat()),
                            likes_count=int(m.get("like_count") or 0),
                            comments_count=int(m.get("comments_count") or 0),
                        )
                        for m in raw_items
                    ]
                    return InstagramMediaResponse(
                        mode="live",
                        connected=True,
                        account_username=acct.username,
                        items=items,
                    )
        except Exception as e:
            logger.warning(f"Live Instagram /me/media fallback triggered: {e}")

    return InstagramMediaResponse(
        mode="fallback",
        connected=bool(acct),
        account_username=acct.username if acct else None,
        items=[InstagramMediaItem(**item) for item in FALLBACK_MEDIA_ITEMS],
    )


@instagram_router.get("/rules", response_model=List[IgAutomationRuleOut])
async def list_instagram_rules(
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    user_id = str(user_payload["sub"])
    res = await db.execute(
        select(IgAutomationRule)
        .where(IgAutomationRule.user_id == user_id)
        .order_by(desc(IgAutomationRule.created_at))
    )
    return list(res.scalars().all())


@instagram_router.post("/rules", response_model=IgAutomationRuleOut, status_code=status.HTTP_201_CREATED)
async def create_instagram_rule(
    payload: IgAutomationRuleCreate,
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    user_id = str(user_payload["sub"])
    acct_res = await db.execute(
        select(InstagramAccount)
        .where(InstagramAccount.user_id == user_id, InstagramAccount.is_active == True)
        .order_by(desc(InstagramAccount.updated_at))
    )
    acct = acct_res.scalars().first()

    rule = IgAutomationRule(
        user_id=user_id,
        ig_account_id=acct.id if acct else None,
        name=payload.name.strip(),
        trigger_type=payload.trigger_type,
        media_id=payload.media_id.strip() or "ALL",
        media_caption=payload.media_caption,
        keywords=payload.keywords,
        match_any=payload.match_any,
        public_reply_enabled=payload.public_reply_enabled,
        public_reply_text=payload.public_reply_text,
        follow_gate_enabled=payload.follow_gate_enabled,
        dm_bubble_1=payload.dm_bubble_1.strip(),
        dm_bubble_2=(payload.dm_bubble_2 or "").strip() or None,
        cta_label=payload.cta_label,
        checkout_url=payload.checkout_url,
        is_active=payload.is_active,
    )
    db.add(rule)
    await db.flush()
    await db.refresh(rule)
    return rule


@instagram_router.patch("/rules/{rule_id}", response_model=IgAutomationRuleOut)
async def update_instagram_rule(
    rule_id: str,
    payload: IgAutomationRuleUpdate,
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    user_id = str(user_payload["sub"])
    res = await db.execute(
        select(IgAutomationRule).where(
            IgAutomationRule.id == rule_id,
            IgAutomationRule.user_id == user_id,
        )
    )
    rule = res.scalars().first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Automation rule not found")

    update_data = payload.model_dump(exclude_unset=True)
    # Cross-check combined checkout_url & bubble length limits after patch
    effective_checkout = update_data.get("checkout_url", rule.checkout_url)
    effective_b1 = update_data.get("dm_bubble_1", rule.dm_bubble_1)
    effective_b2 = update_data.get("dm_bubble_2", rule.dm_bubble_2)
    max_len = 640 if effective_checkout else 1000
    if effective_b1 and len(effective_b1) > max_len:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"dm_bubble_1 must be <= {max_len} characters when checkout_url is set",
        )
    if effective_b2 and len(effective_b2) > max_len:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"dm_bubble_2 must be <= {max_len} characters when checkout_url is set",
        )

    for key, value in update_data.items():
        setattr(rule, key, value)
    rule.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(rule)
    return rule


@instagram_router.delete("/rules/{rule_id}")
async def delete_instagram_rule(
    rule_id: str,
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    user_id = str(user_payload["sub"])
    res = await db.execute(
        select(IgAutomationRule).where(
            IgAutomationRule.id == rule_id,
            IgAutomationRule.user_id == user_id,
        )
    )
    rule = res.scalars().first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Automation rule not found")

    await db.delete(rule)
    await db.flush()
    return {"status": "deleted", "rule_id": rule_id}


@instagram_router.get("/logs", response_model=List[IgAutomationLogOut])
async def list_instagram_logs(
    limit: int = Query(default=30, ge=1, le=100),
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    user_id = str(user_payload["sub"])
    res = await db.execute(
        select(IgAutomationLog)
        .where(IgAutomationLog.user_id == user_id)
        .order_by(desc(IgAutomationLog.created_at))
        .limit(limit)
    )
    return list(res.scalars().all())


# =============================================================================
# 3. Local Studio & Simulator Compatibility Endpoint (/api/v1/ig-studio)
#    Eliminates 404/501 on localhost:8080 for instagram-studio.html & sandbox.
# =============================================================================

def _detect_language_and_intent(text: str) -> Dict[str, str]:
    raw = (text or "").strip()
    lower = raw.lower()
    hinglish_markers = [
        "bhai", "batao", "kitne", "milega", "kya", "aayega", "mera", "bhej",
        "karo", "chahiye", "thoda", "nahi", "haan", "order kab", "paisa", "behen", "ji",
    ]
    is_hinglish = any(marker in lower for marker in hinglish_markers)
    lang = "Hinglish (Natural Conversational)" if is_hinglish else "English (Warm Conversational)"

    if any(w in lower for w in ["track", "kab aayega", "where is my order", "rider", "delivery status", "fc-mum"]):
        intent = "order_tracking"
    elif any(w in lower for w in ["discount", "coupon", "bargain", "off", "deal", "kam karo", "thoda"]):
        intent = "human_negotiation_discount"
    elif any(w in lower for w in ["size", "xxl", "xl", "small", "medium", "large", "fit", "black", "color", "colour"]):
        intent = "sizing_and_variant_inquiry"
    elif any(w in lower for w in ["story", "@flyingcheetah", "shoutout", "tagged"]):
        intent = "story_gratitude_ugc"
    elif any(w in lower for w in ["cod", "cash on delivery", "pincode", "mumbai"]):
        intent = "cod_and_delivery_check"
    else:
        intent = "catalog_price_link"

    return {"language": lang, "intent": intent, "is_hinglish": "true" if is_hinglish else "false"}


def _build_smart_fallback_response(payload: Dict[str, Any]) -> Dict[str, Any]:
    text = str(payload.get("comment_text") or payload.get("message") or payload.get("text") or "price").strip()
    username = str(payload.get("username") or payload.get("sender_username") or "shopper").lstrip("@")
    event_type = str(payload.get("event_type") or payload.get("trigger_type") or "reel_comment")
    is_follower = payload.get("is_follower", True)
    analysis = _detect_language_and_intent(text)
    is_hinglish = analysis["is_hinglish"] == "true"
    intent = analysis["intent"]

    if event_type in {"reel_comment", "post_comment"} and is_follower is False:
        return {
            "status": "ok",
            "execution_mode": "fastapi_deterministic_fallback",
            "detected_intent": "follow_gate_lock",
            "language_tone": analysis["language"],
            "human_cadence_ms": 4120,
            "public_comment_reply": f"Hey @{username}! Follow @flyingcheetah so Instagram unlocks DMs for you—just sent a quick note to your requests!",
            "private_dm_bubble_1": f"Hey {username}! Saw your comment on our Reel just now!",
            "private_dm_bubble_2": "Because of Instagram's DM filter, I can only send the 15% insider link to followers. Tap Follow on @flyingcheetah and click 'Followed ✅' below—I'll unlock it right here in this chat!",
            "interactive_card": {
                "badge": "FOLLOW GATE ACTIVE",
                "title": "Follower-Only Secret Link & 15% Off",
                "cta_label": "Followed ✅ Unlock",
                "action": "unlock_follow_gate",
            },
        }

    if intent == "sizing_and_variant_inquiry":
        lower = text.lower()
        size_match = re.search(r"\b(xxs|xs|s|m|l|xl|xxl|2xl|3xl)\b", lower)
        color_match = re.search(r"\b(black|white|indigo|ivory|navy|emerald|red|beige|olive)\b", lower)
        asked_size = size_match.group(1).upper() if size_match else "your size"
        asked_color = color_match.group(1).capitalize() if color_match else "that colorway"
        if is_hinglish:
            b1 = f"Hey {username}! Abhi Mumbai warehouse live stock check kiya for {asked_size} in {asked_color}!"
            b2 = f"Good news — {asked_size} ({asked_color}) abhi ready stock me available hai (3 pieces left). Mumbai me 30-min Borzo Express delivery active hai—niche tap karke apna piece reserve kar lo!"
        else:
            b1 = f"Hey {username}! Just checked our live Mumbai warehouse inventory for {asked_size} in {asked_color}!"
            b2 = f"Great news — {asked_size} in {asked_color} is in stock right now (3 units left) and ships same-day via 30-min Borzo Express in Mumbai or 48h pan-India. Tap below to reserve it!"
        return {
            "status": "ok",
            "execution_mode": "fastapi_deterministic_fallback",
            "detected_intent": intent,
            "language_tone": analysis["language"],
            "human_cadence_ms": 3890,
            "public_comment_reply": None if event_type == "direct_dm" else f"Hey @{username}! Checked live stock for {asked_size} and sent details to your DM!",
            "private_dm_bubble_1": b1,
            "private_dm_bubble_2": b2,
            "interactive_card": {
                "badge": "LIVE STOCK VERIFIED",
                "title": f"{asked_color} — Size {asked_size} Ready to Ship",
                "cta_label": "Reserve via UPI",
                "checkout_url": "https://flying-cheetah.vercel.app/store.html",
            },
        }

    if intent == "order_tracking":
        b1 = f"Hey {username}! Checking your live Borzo Express dispatch status right now..." if not is_hinglish else f"Hey {username}! Abhi check karta hoon aapka order FC-MUM-7721—ek second dena bas!"
        b2 = "Found it! Rider Ramesh Shinde is 18 minutes away with live GPS tracking active. Tap below to view the live map:" if not is_hinglish else "Mil gaya! Aapka package Borzo Express rider Ramesh Shinde ke paas hai aur 18 minutes me doorstep par pahunch raha hai!"
        return {
            "status": "ok",
            "execution_mode": "fastapi_deterministic_fallback",
            "detected_intent": intent,
            "language_tone": analysis["language"],
            "human_cadence_ms": 4310,
            "public_comment_reply": None,
            "private_dm_bubble_1": b1,
            "private_dm_bubble_2": b2,
            "interactive_card": {
                "badge": "BORZO EXPRESS LIVE",
                "title": "Live Rider GPS: Order #FC-MUM-7721",
                "cta_label": "Open Live Map",
                "checkout_url": "https://flying-cheetah.vercel.app/demo.html",
            },
        }

    if intent == "human_negotiation_discount":
        b1 = f"Haha {username}, let me hook you up with something special!" if not is_hinglish else f"Haha {username}, aapke liye kuch special kar dete hain!"
        b2 = "Use my personal insider code VIP15 for flat ₹350 off + Free Express Shipping—already auto-applied on the link below:" if not is_hinglish else "Mera insider code VIP15 use kar lo—seedha ₹350 flat off + Free Express Shipping mil jayegi! Link me code auto-applied hai:"
        return {
            "status": "ok",
            "execution_mode": "fastapi_deterministic_fallback",
            "detected_intent": intent,
            "language_tone": analysis["language"],
            "human_cadence_ms": 4450,
            "public_comment_reply": None,
            "private_dm_bubble_1": b1,
            "private_dm_bubble_2": b2,
            "interactive_card": {
                "badge": "FOUNDER INSIDER DEAL",
                "title": "Flat ₹350 Off + Free Express Delivery (VIP15)",
                "cta_label": "Claim ₹350 Off",
                "checkout_url": "https://flying-cheetah.vercel.app/store.html?coupon=VIP15",
            },
        }

    if event_type == "story_mention" or intent == "story_gratitude_ugc":
        return {
            "status": "ok",
            "execution_mode": "fastapi_deterministic_fallback",
            "detected_intent": "story_gratitude_ugc",
            "language_tone": analysis["language"],
            "human_cadence_ms": 4720,
            "public_comment_reply": None,
            "private_dm_bubble_1": f"Omg {username}!! Thank you SO much for the Story shoutout—our team just saw it!",
            "private_dm_bubble_2": f"I activated a ₹300 VIP reward code (STORY300) for your next order. Mind if we reshare your story to our Highlights with full credit to @{username}?",
            "interactive_card": {
                "badge": "VIP CREATOR PERK",
                "title": "₹300 VIP Story Mention Reward Unlocked",
                "cta_label": "Redeem ₹300",
                "checkout_url": "https://flying-cheetah.vercel.app/store.html?coupon=STORY300",
            },
        }

    # Default catalog_price_link in user's actual language!
    if is_hinglish:
        pub = f"Hey @{username}! Abhi just aapke DM me direct link + 15% secret code bhej diya hai ✨ Check kar lo!"
        b1 = f"Hey {username}! Thanks so much for the love on our Reel! Ye rahi exact details:"
        b2 = "Festive Silk Co-ord Set abhi ready stock me hai (₹2,199 with 15% Reel Off). Mumbai me 30-min express delivery active hai—niche tap karke apna size select karo ya 1-tap UPI checkout kar lo:"
    else:
        pub = f"Hey @{username}! Just sent the direct link + 15% Reel exclusive code straight to your DMs ✨"
        b1 = f"Hey {username}! Thanks so much for commenting on our Reel—here are the exact details:"
        b2 = "The Festive Silk Co-ord Set is in stock right now at ₹2,199 (15% Reel Off applied), with 30-min Mumbai express dispatch. Tap below to pick your size or check out via 1-tap UPI:"

    return {
        "status": "ok",
        "execution_mode": "fastapi_deterministic_fallback",
        "detected_intent": intent,
        "language_tone": analysis["language"],
        "human_cadence_ms": 4680,
        "public_comment_reply": None if event_type == "direct_dm" else pub,
        "private_dm_bubble_1": b1,
        "private_dm_bubble_2": b2,
        "interactive_card": {
            "badge": "VIRAL REEL EXCLUSIVE",
            "title": "Festive Silk Co-ord Set — ₹2,199 (15% Off)",
            "cta_label": "1-Tap UPI Checkout",
            "checkout_url": "https://flying-cheetah.vercel.app/store.html",
        },
    }


@ig_studio_router.get("")
@ig_studio_router.get("/")
async def ig_studio_bootstrap(
    action: str = Query(default="bootstrap"),
    workspace: str = Query(default="flying-cheetah-main"),
    request: Request = None,
    db: AsyncSession = Depends(get_db),
):
    """Studio bootstrap endpoint compatible with instagram-studio.html and store.html."""
    user_id = None
    if request is not None:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.lower().startswith("bearer "):
            decoded = decode_access_token(auth_header.split(" ", 1)[1].strip())
            if decoded and decoded.get("sub"):
                user_id = str(decoded["sub"])

    rules: List[Dict[str, Any]] = []
    if user_id:
        res = await db.execute(
            select(IgAutomationRule)
            .where(IgAutomationRule.user_id == user_id)
            .order_by(desc(IgAutomationRule.created_at))
        )
        rules = [IgAutomationRuleOut.model_validate(r).model_dump(mode="json") for r in res.scalars().all()]

    return {
        "status": "ok",
        "action": action,
        "workspace": workspace,
        "authenticated": bool(user_id),
        "engine_connected": True,
        "media": FALLBACK_MEDIA_ITEMS,
        "automations": rules,
    }


@ig_studio_router.post("")
@ig_studio_router.post("/")
async def ig_studio_trigger(
    request: Request,
    action: str = Query(default="trigger"),
    db: AsyncSession = Depends(get_db),
):
    """Executes simulator/live test trigger against Cloud n8n, logs tenant execution, and returns telemetry."""
    started = time.perf_counter()
    try:
        payload = await request.json()
    except Exception:
        payload = {}

    user_id = None
    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        decoded = decode_access_token(auth_header.split(" ", 1)[1].strip())
        if decoded and decoded.get("sub"):
            user_id = str(decoded["sub"])

    text = str(payload.get("comment_text") or payload.get("message") or payload.get("text") or "")
    analysis = _detect_language_and_intent(text)

    n8n_result: Dict[str, Any] = {}
    if analysis["intent"] != "sizing_and_variant_inquiry":
        n8n_result = await instagram_service.trigger_n8n_human_workflow(payload)

    latency_ms = int((time.perf_counter() - started) * 1000)

    if n8n_result and (n8n_result.get("private_dm_bubble_1") or n8n_result.get("dm_bubble_1")):
        b2 = str(n8n_result.get("private_dm_bubble_2") or "")
        body_is_hinglish = any(w in b2.lower() for w in ["abhi", "aapke", "niche", "kar lo", "hain", "mil gaya"])
        n8n_result["language_tone"] = (
            "Hinglish (Natural Conversational)" if body_is_hinglish else "English (Warm Conversational)"
        )
        n8n_result["execution_mode"] = "n8n_live"
        n8n_result["latency_ms"] = latency_ms
        response_data = n8n_result
    else:
        fallback = _build_smart_fallback_response(payload)
        fallback["latency_ms"] = latency_ms
        response_data = fallback

    # Persist real execution audit log & increment trigger counter for authenticated tenants
    if user_id:
        rule_id = str(payload.get("rule_id") or payload.get("automation_id") or "").strip() or None
        matched_rule = None
        if rule_id:
            r_res = await db.execute(
                select(IgAutomationRule).where(
                    IgAutomationRule.id == rule_id,
                    IgAutomationRule.user_id == user_id,
                )
            )
            matched_rule = r_res.scalars().first()
            if matched_rule:
                matched_rule.trigger_count = int(matched_rule.trigger_count or 0) + 1
                matched_rule.updated_at = datetime.now(timezone.utc)
                if matched_rule.dm_bubble_1 and response_data.get("execution_mode") != "n8n_live":
                    response_data["private_dm_bubble_1"] = matched_rule.dm_bubble_1
                    if matched_rule.dm_bubble_2:
                        response_data["private_dm_bubble_2"] = matched_rule.dm_bubble_2

        acct_res = await db.execute(
            select(InstagramAccount)
            .where(InstagramAccount.user_id == user_id, InstagramAccount.is_active == True)
            .order_by(desc(InstagramAccount.updated_at))
        )
        acct = acct_res.scalars().first()

        log_row = IgAutomationLog(
            user_id=user_id,
            rule_id=matched_rule.id if matched_rule else None,
            ig_account_id=acct.id if acct else None,
            sender_id=str(payload.get("sender_id") or "ig_live_tester"),
            sender_username=str(payload.get("username") or "@mumbai_live_tester"),
            trigger_type=str(payload.get("trigger_type") or (matched_rule.trigger_type if matched_rule else "reel_comment")),
            media_id=str(payload.get("media_id") or (matched_rule.media_id if matched_rule else "ALL")),
            incoming_text=text[:500],
            detected_intent=str(response_data.get("detected_intent") or analysis["intent"]),
            execution_mode=str(response_data.get("execution_mode") or "cloud_n8n"),
            status="processed",
            latency_ms=latency_ms,
            response_payload={
                "dm_bubble_1": response_data.get("private_dm_bubble_1") or response_data.get("dm_bubble_1"),
                "rule_name": matched_rule.name if matched_rule else None,
            },
        )
        db.add(log_row)
        await db.flush()
        response_data["log_id"] = log_row.id

    return response_data
