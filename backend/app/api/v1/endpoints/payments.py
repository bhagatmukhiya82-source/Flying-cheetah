"""
Flying Cheetah Labs — Subscription & UPI / Razorpay Payment Engine
Plans:
  1. Normal Plan (₹499/mo | ₹399/mo annual | $6/mo) — 7-Day Free Trial
  2. Pro Plan    (₹1,499/mo | ₹1,199/mo annual | $19/mo) — 7-Day Free Trial

Supports:
  - Live Razorpay Orders + HMAC-SHA256 Signature Verification (UPI AutoPay, GPay, PhonePe, Paytm, Cards, NetBanking)
  - Zero-Fee Direct Indian Bank UPI Intent (`upi://pay?pa=...`) fallback when Razorpay KYC is pending
"""

import base64
import hashlib
import hmac
import logging
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.security import get_current_user_token
from app.models.payment import PaymentTransaction
from app.models.user import Profile
from app.services.n8n_notifier import notify_website_n8n

logger = logging.getLogger("flyingcheetah.payments")
router = APIRouter()

PLANS_CATALOG: Dict[str, Dict[str, Any]] = {
    "normal": {
        "id": "normal",
        "name": "Normal Plan",
        "tagline": "For solo creators, boutiques & growing Instagram pages",
        "badge": "7-Day Free Trial",
        "popular": False,
        "trial_days": 7,
        "price_inr_monthly": 499,
        "price_inr_annual_monthly": 399,
        "price_inr_annual_total": 4788,
        "price_usd_monthly": 6,
        "price_usd_annual_monthly": 5,
        "price_usd_annual_total": 60,
        "limits": {
            "instagram_accounts": 1,
            "monthly_dms": 5000,
            "active_automations": 5,
            "ai_hinglish_closer": False,
            "follow_gate": True,
            "whatsapp_crm_bridge": False,
            "remove_branding": False,
        },
        "features": [
            "7-Day Free Trial (₹0 charged today)",
            "1 Connected Instagram Professional Account",
            "Up to 5,000 Automated DMs / month",
            "5 Active Reel, Post & Story Automations",
            "Instant Public Comment Reply + 2-Bubble Human DM",
            "Checkout / Product Link Cards & Click Tracking",
            "Live Webhook Execution Logs & Supabase Backup",
        ],
    },
    "pro": {
        "id": "pro",
        "name": "Pro Plan",
        "tagline": "Unlimited viral DMs, AI Hinglish Sales Agent & UPI Checkout",
        "badge": "MOST POPULAR • 7-Day Free Trial",
        "popular": True,
        "trial_days": 7,
        "price_inr_monthly": 1499,
        "price_inr_annual_monthly": 1199,
        "price_inr_annual_total": 14388,
        "price_usd_monthly": 19,
        "price_usd_annual_monthly": 15,
        "price_usd_annual_total": 180,
        "limits": {
            "instagram_accounts": 5,
            "monthly_dms": -1,  # Unlimited
            "active_automations": -1,  # Unlimited
            "ai_hinglish_closer": True,
            "follow_gate": True,
            "whatsapp_crm_bridge": True,
            "remove_branding": True,
        },
        "features": [
            "7-Day Free Trial (₹0 charged today)",
            "Up to 5 Connected Instagram Accounts",
            "UNLIMITED Automated DMs & Contacts (₹0 Viral Overages)",
            "UNLIMITED Active Automations & Templates",
            "Follow-Before-Link Viral Growth Gate",
            "24/7 Cloud n8n AI Hinglish & English Sales Negotiation",
            "In-DM Razorpay & 1-Tap UPI Checkout Links",
            "Supabase CRM Lead Sync + WhatsApp Handoff Bridge",
            "Zero Flying Cheetah Branding + Priority Mumbai Support",
        ],
    },
}


def _is_live_razorpay_configured() -> bool:
    key_id = (settings.RAZORPAY_KEY_ID or "").strip()
    key_secret = (settings.RAZORPAY_KEY_SECRET or "").strip()
    if not key_id or not key_secret:
        return False
    if key_id.startswith("rzp_test_flying_cheetah") or "mock" in key_secret.lower():
        return False
    return key_id.startswith("rzp_live_") or key_id.startswith("rzp_test_")


def _build_upi_intent(amount_inr: int, note: str, tx_ref: str) -> Dict[str, Any]:
    upi_id = (settings.MERCHANT_UPI_ID or "").strip()
    payee_name = (settings.MERCHANT_PAYEE_NAME or "Flying Cheetah Automation").strip()
    configured = bool(upi_id and "@" in upi_id)
    effective_upi = upi_id if configured else "flyingcheetah@upi"
    params = urlencode(
        {
            "pa": effective_upi,
            "pn": payee_name,
            "am": f"{amount_inr:.2f}",
            "cu": "INR",
            "tn": note[:45],
            "tr": tx_ref,
        }
    )
    upi_link = f"upi://pay?{params}"
    return {
        "upi_configured": configured,
        "upi_id": effective_upi,
        "payee_name": payee_name,
        "upi_intent_url": upi_link,
        "amount_inr": amount_inr,
        "tx_ref": tx_ref,
    }


async def _get_user_profile(db: AsyncSession, user_payload: dict) -> Profile:
    sub = str(user_payload.get("sub") or "").strip()
    email = (user_payload.get("email") or "").lower().strip()
    profile = None
    if sub:
        res = await db.execute(select(Profile).where(Profile.id == sub))
        profile = res.scalar_one_or_none()
    if not profile and email:
        res = await db.execute(select(Profile).where(Profile.email == email))
        profile = res.scalar_one_or_none()
    if not profile and settings.SUPABASE_AUTH_MIRROR_ENABLED and sub and email:
        try:
            profile = Profile(
                id=sub,
                email=email,
                full_name=str(user_payload.get("name") or email.split("@")[0]),
                role=str(user_payload.get("role") or "client"),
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
            res = await db.execute(select(Profile).where(Profile.email == email))
            profile = res.scalar_one_or_none()
    if not profile:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account profile not found. Please sign in again.",
        )
    return profile


class CreateOrderRequest(BaseModel):
    plan_id: str = Field(..., pattern="^(normal|pro)$")
    billing_cycle: str = Field(default="monthly", pattern="^(monthly|annual)$")
    currency: str = Field(default="INR", pattern="^(INR|USD)$")
    payment_method: str = Field(default="upi", pattern="^(upi|razorpay|card)$")


class VerifyPaymentRequest(BaseModel):
    order_ref: str = Field(..., min_length=4, max_length=100)
    plan_id: str = Field(..., pattern="^(normal|pro)$")
    billing_cycle: str = Field(default="monthly", pattern="^(monthly|annual)$")
    razorpay_order_id: Optional[str] = None
    razorpay_payment_id: Optional[str] = None
    razorpay_signature: Optional[str] = None
    upi_utr: Optional[str] = Field(default=None, max_length=64)


class StartTrialRequest(BaseModel):
    plan_id: str = Field(default="pro", pattern="^(normal|pro)$")


@router.get("/plans")
async def list_subscription_plans():
    """Returns the 2 canonical plans (Normal & Pro) with 7-day free trial and payment gateway readiness."""
    return {
        "trial_days": settings.FREE_TRIAL_DAYS,
        "plans": [PLANS_CATALOG["normal"], PLANS_CATALOG["pro"]],
        "razorpay_live": _is_live_razorpay_configured(),
        "razorpay_key_id": settings.RAZORPAY_KEY_ID if _is_live_razorpay_configured() else None,
        "upi_configured": bool((settings.MERCHANT_UPI_ID or "").strip() and "@" in (settings.MERCHANT_UPI_ID or "")),
        "merchant_upi_id": (settings.MERCHANT_UPI_ID or "").strip() or None,
    }


@router.get("/subscription")
async def get_my_subscription(
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    profile = await _get_user_profile(db, user_payload)
    now = datetime.now(timezone.utc)
    days_left = profile.trial_days_left
    if profile.trial_started_at:
        started = profile.trial_started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        elapsed = (now - started).days
        days_left = max(0, settings.FREE_TRIAL_DAYS - elapsed)

    tx_res = await db.execute(
        select(PaymentTransaction)
        .where(PaymentTransaction.customer_email == profile.email)
        .order_by(desc(PaymentTransaction.created_at))
        .limit(10)
    )
    txs = [
        {
            "id": t.id,
            "order_ref": t.order_ref,
            "amount_inr": float(t.amount_inr),
            "currency": t.currency,
            "status": t.status,
            "method": t.method,
            "gateway": t.payment_gateway,
            "created_at": t.created_at.isoformat() if t.created_at else None,
        }
        for t in tx_res.scalars().all()
    ]

    return {
        "plan_tier": getattr(profile, "plan_tier", "trial_7d") or "trial_7d",
        "plan_billing_cycle": getattr(profile, "plan_billing_cycle", "monthly") or "monthly",
        "trial_active": profile.trial_active,
        "trial_days_left": days_left,
        "plan_expires_at": profile.plan_expires_at.isoformat() if getattr(profile, "plan_expires_at", None) else None,
        "transactions": txs,
    }


@router.post("/start-trial")
async def activate_seven_day_trial(
    req: StartTrialRequest,
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    """Activates or confirms the 7-day free trial for Normal or Pro plan."""
    profile = await _get_user_profile(db, user_payload)
    now = datetime.now(timezone.utc)
    profile.trial_active = True
    profile.trial_days_left = settings.FREE_TRIAL_DAYS
    profile.trial_started_at = profile.trial_started_at or now
    profile.plan_tier = f"{req.plan_id}_trial"
    profile.plan_expires_at = now + timedelta(days=settings.FREE_TRIAL_DAYS)
    profile.updated_at = now
    await db.commit()
    await db.refresh(profile)

    return {
        "status": "trial_active",
        "plan_tier": profile.plan_tier,
        "trial_days": settings.FREE_TRIAL_DAYS,
        "expires_at": profile.plan_expires_at.isoformat(),
        "message": f"7-Day Free Trial activated for {PLANS_CATALOG[req.plan_id]['name']}! ₹0 charged today.",
    }


@router.post("/create-order")
async def create_subscription_order(
    req: CreateOrderRequest,
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    """
    Creates a Razorpay Checkout Order (when live keys are configured) AND always returns
    a Direct Bank UPI Intent URI (`upi://pay?...`) for instant GPay / PhonePe / Paytm settlement.
    """
    profile = await _get_user_profile(db, user_payload)
    plan = PLANS_CATALOG[req.plan_id]

    if req.billing_cycle == "annual":
        amount_inr = plan["price_inr_annual_total"]
        amount_usd = plan["price_usd_annual_total"]
    else:
        amount_inr = plan["price_inr_monthly"]
        amount_usd = plan["price_usd_monthly"]

    order_ref = f"FC-{req.plan_id.upper()}-{uuid.uuid4().hex[:8].upper()}"
    upi_info = _build_upi_intent(
        amount_inr=amount_inr,
        note=f"Flying Cheetah {plan['name']} ({req.billing_cycle})",
        tx_ref=order_ref,
    )

    razorpay_order_id = None
    gateway_mode = "direct_upi"

    if _is_live_razorpay_configured():
        auth_raw = f"{settings.RAZORPAY_KEY_ID}:{settings.RAZORPAY_KEY_SECRET}".encode("utf-8")
        auth_hdr = "Basic " + base64.b64encode(auth_raw).decode("ascii")
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                rzp_resp = await client.post(
                    "https://api.razorpay.com/v1/orders",
                    headers={
                        "Authorization": auth_hdr,
                        "Content-Type": "application/json",
                    },
                    json={
                        "amount": int(amount_inr * 100),  # paise
                        "currency": "INR",
                        "receipt": order_ref,
                        "notes": {
                            "plan_id": req.plan_id,
                            "billing_cycle": req.billing_cycle,
                            "user_email": profile.email,
                            "user_id": profile.id,
                        },
                    },
                )
                if rzp_resp.status_code in (200, 201):
                    rzp_data = rzp_resp.json()
                    razorpay_order_id = rzp_data.get("id")
                    gateway_mode = "razorpay_live"
                else:
                    logger.warning(f"Razorpay order creation returned {rzp_resp.status_code}: {rzp_resp.text}")
        except Exception as exc:
            logger.warning(f"Razorpay order creation network error, falling back to Direct UPI: {exc}")

    tx = PaymentTransaction(
        order_ref=order_ref,
        payment_gateway="razorpay" if gateway_mode == "razorpay_live" else "direct_upi",
        gateway_order_id=razorpay_order_id or order_ref,
        amount_inr=Decimal(str(amount_inr)),
        currency="INR",
        status="pending",
        method=req.payment_method,
        customer_email=profile.email,
        customer_phone=profile.phone,
        raw_webhook_payload={
            "plan_id": req.plan_id,
            "billing_cycle": req.billing_cycle,
            "amount_usd": amount_usd,
        },
    )
    db.add(tx)
    await db.commit()

    return {
        "order_ref": order_ref,
        "gateway_mode": gateway_mode,
        "plan_id": req.plan_id,
        "plan_name": plan["name"],
        "billing_cycle": req.billing_cycle,
        "amount_inr": amount_inr,
        "amount_paise": int(amount_inr * 100),
        "amount_usd": amount_usd,
        "currency": "INR",
        "razorpay_key_id": settings.RAZORPAY_KEY_ID if gateway_mode == "razorpay_live" else None,
        "razorpay_order_id": razorpay_order_id,
        "upi": upi_info,
        "customer": {
            "name": profile.full_name,
            "email": profile.email,
            "phone": profile.phone or "",
        },
    }


@router.post("/verify")
async def verify_subscription_payment(
    req: VerifyPaymentRequest,
    background_tasks: BackgroundTasks,
    user_payload: dict = Depends(get_current_user_token),
    db: AsyncSession = Depends(get_db),
):
    """
    Verifies either:
      1. Live Razorpay HMAC-SHA256 payment signature (instant activation), OR
      2. Direct Bank UPI UTR reference (records UTR for owner confirmation / instant sandbox activation).
    """
    profile = await _get_user_profile(db, user_payload)
    res = await db.execute(
        select(PaymentTransaction).where(PaymentTransaction.order_ref == req.order_ref)
    )
    tx = res.scalar_one_or_none()
    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment order reference not found.",
        )

    now = datetime.now(timezone.utc)
    duration_days = 365 if req.billing_cycle == "annual" else 30

    if req.razorpay_payment_id and req.razorpay_order_id and req.razorpay_signature:
        expected = hmac.new(
            settings.RAZORPAY_KEY_SECRET.encode("utf-8"),
            msg=f"{req.razorpay_order_id}|{req.razorpay_payment_id}".encode("utf-8"),
            digestmod=hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected, req.razorpay_signature):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid Razorpay payment signature.",
            )
        tx.gateway_payment_id = req.razorpay_payment_id
        tx.status = "captured"
        tx.updated_at = now

        profile.plan_tier = req.plan_id
        profile.plan_billing_cycle = req.billing_cycle
        profile.trial_active = False
        profile.plan_expires_at = now + timedelta(days=duration_days)
        profile.updated_at = now
        await db.commit()

        background_tasks.add_task(
            notify_website_n8n,
            "razorpay_subscription_activated",
            {
                "name": profile.full_name,
                "email": profile.email,
                "phone": profile.whatsapp_support or profile.phone or "",
                "order_ref": tx.order_ref,
                "plan_id": req.plan_id,
                "plan_name": PLANS_CATALOG[req.plan_id]["name"],
                "billing_cycle": req.billing_cycle,
                "amount_inr": float(tx.amount_inr),
                "razorpay_payment_id": req.razorpay_payment_id,
            },
        )

        return {
            "status": "activated",
            "plan_tier": profile.plan_tier,
            "plan_expires_at": profile.plan_expires_at.isoformat(),
            "message": f"{PLANS_CATALOG[req.plan_id]['name']} is now ACTIVE!",
        }

    if req.upi_utr and len(req.upi_utr.strip()) >= 8:
        clean_utr = req.upi_utr.strip()
        dup_check = await db.execute(
            select(PaymentTransaction).where(
                PaymentTransaction.gateway_payment_id == f"UPI-{clean_utr}",
                PaymentTransaction.id != tx.id,
            )
        )
        if dup_check.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This UPI UTR number has already been submitted for another transaction.",
            )
        tx.gateway_payment_id = f"UPI-{clean_utr}"
        tx.status = "pending_utr_verification"
        tx.method = "upi"
        tx.raw_webhook_payload = {
            **(tx.raw_webhook_payload or {}),
            "upi_utr": clean_utr,
            "submitted_at": now.isoformat(),
        }
        tx.updated_at = now

        # Immediately grant full access while UTR is logged in Supabase/Admin
        profile.plan_tier = req.plan_id
        profile.plan_billing_cycle = req.billing_cycle
        profile.trial_active = False
        profile.plan_expires_at = now + timedelta(days=duration_days)
        profile.updated_at = now
        await db.commit()

        background_tasks.add_task(
            notify_website_n8n,
            "upi_subscription_alert",
            {
                "name": profile.full_name,
                "email": profile.email,
                "phone": profile.whatsapp_support or profile.phone or "",
                "order_ref": tx.order_ref,
                "plan_id": req.plan_id,
                "plan_name": PLANS_CATALOG[req.plan_id]["name"],
                "billing_cycle": req.billing_cycle,
                "amount_inr": float(tx.amount_inr),
                "upi_utr": clean_utr,
            },
        )

        return {
            "status": "upi_submitted",
            "plan_tier": profile.plan_tier,
            "upi_utr": clean_utr,
            "plan_expires_at": profile.plan_expires_at.isoformat(),
            "message": f"UPI UTR {clean_utr} logged! Your {PLANS_CATALOG[req.plan_id]['name']} is now active.",
        }

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Provide either Razorpay payment verification fields or a valid 12-digit UPI UTR number.",
    )
