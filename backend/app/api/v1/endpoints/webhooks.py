import base64
import hashlib
import hmac
import json
import time
import uuid
import logging
from datetime import datetime, timezone
from typing import Optional, Dict, Any, List
from fastapi import APIRouter, Request, Response, HTTPException, status, Query, Header, Depends, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc

from app.core.config import settings
from app.core.database import get_db, async_session_factory
from app.core.security import verify_meta_signature, verify_razorpay_signature
from app.models.message import OmnichannelMessage
from app.models.fleet import FleetOrder
from app.models.payment import PaymentTransaction
from app.models.instagram import (
    InstagramAccount,
    IgAutomationRule,
    IgAutomationLog,
    IgDataDeletionRequest,
)
from app.schemas.webhook_schema import CourierGPSPayload
from app.services.meta_whatsapp import whatsapp_service
from app.services.meta_instagram import instagram_service
from app.api.websockets.manager import ws_manager

logger = logging.getLogger("flyingcheetah.webhooks")
router = APIRouter()

@router.get("/whatsapp")
async def verify_whatsapp_webhook(
    hub_mode: Optional[str] = Query(None, alias="hub.mode"),
    hub_challenge: Optional[str] = Query(None, alias="hub.challenge"),
    hub_verify_token: Optional[str] = Query(None, alias="hub.verify_token")
):
    """
    Meta Graph API Verification Handshake.
    Validates hub.verify_token matches META_WEBHOOK_VERIFY_TOKEN and echoes hub.challenge.
    """
    logger.info(f"Meta WhatsApp Webhook Handshake: mode={hub_mode}, token={hub_verify_token}")
    if hub_mode == "subscribe" and hub_verify_token == settings.META_WEBHOOK_VERIFY_TOKEN:
        return Response(content=hub_challenge or "", media_type="text/plain", status_code=200)
    
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Verification token mismatch or invalid hub.mode"
    )

@router.post("/whatsapp")
async def receive_whatsapp_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
    x_hub_signature_256: Optional[str] = Header(None, alias="X-Hub-Signature-256")
):
    """
    Receives incoming WhatsApp Cloud API events (messages, button clicks, delivery receipts).
    Verifies HMAC SHA-256 signature, logs to omnichannel_messages, and broadcasts to Inbox WebSocket.
    """
    raw_body = await request.body()
    if not verify_meta_signature(raw_body, x_hub_signature_256 or ""):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid X-Hub-Signature-256 signature"
        )

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    # Extract WhatsApp message details if present
    entries = payload.get("entry", [])
    for entry in entries:
        for change in entry.get("changes", []):
            value = change.get("value", {})
            messages = value.get("messages", [])
            contacts = value.get("contacts", [])

            for msg_item in messages:
                from_phone = msg_item.get("from")
                msg_type = msg_item.get("type", "text")
                msg_id = msg_item.get("id")
                
                content = ""
                if msg_type == "text":
                    content = msg_item.get("text", {}).get("body", "")
                elif msg_type == "interactive":
                    btn_reply = msg_item.get("interactive", {}).get("button_reply", {})
                    content = f"[Button Click]: {btn_reply.get('title')} (ID: {btn_reply.get('id')})"
                else:
                    content = f"[{msg_type} payload]"

                # Persist message to DB in background
                background_tasks.add_task(
                    _save_inbound_message,
                    channel="whatsapp",
                    sender_id=from_phone,
                    recipient_id=settings.META_PHONE_NUMBER_ID,
                    content=content,
                    external_msg_id=msg_id,
                    metadata=msg_item
                )

                # Broadcast to Inbox WebSocket
                background_tasks.add_task(
                    ws_manager.broadcast_inbox,
                    {
                        "type": "new_message",
                        "channel": "whatsapp",
                        "sender_id": from_phone,
                        "content": content,
                        "direction": "inbound",
                        "message_id": msg_id
                    }
                )

                # Auto-reply trigger for catalog inquiries
                if any(k in content.upper() for k in ["DEMO", "PRICE", "HI", "HELLO", "CATALOG", "ORDER"]):
                    reply_text = (
                        f"Namaste! 🙏 Thanks for reaching out to Flying Cheetah Labs.\n\n"
                        f"⚡ 18-min Hyperlocal Mumbai Dispatch is active.\n"
                        f"🤖 Explore AI Commerce: https://flyingcheetah.agency\n\n"
                        f"Reply 'AGENT' to talk to human support or 'DEMO' to book a live sandbox session."
                    )
                    background_tasks.add_task(
                        whatsapp_service.send_text_message,
                        to_phone=from_phone,
                        body=reply_text
                    )

    return {"status": "success", "processed_entries": len(entries)}

@router.get("/instagram")
async def verify_instagram_webhook(
    hub_mode: Optional[str] = Query(None, alias="hub.mode"),
    hub_challenge: Optional[str] = Query(None, alias="hub.challenge"),
    hub_verify_token: Optional[str] = Query(None, alias="hub.verify_token")
):
    """
    Meta Instagram Graph API Verification Handshake.
    Validates hub.verify_token matches META_WEBHOOK_VERIFY_TOKEN and echoes hub.challenge.
    """
    logger.info(f"Meta Instagram Webhook Handshake: mode={hub_mode}, token={hub_verify_token}")
    if hub_mode == "subscribe" and hub_verify_token == settings.META_WEBHOOK_VERIFY_TOKEN:
        return Response(content=hub_challenge or "", media_type="text/plain", status_code=200)

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Verification token mismatch or invalid hub.mode"
    )

def _match_tenant_rule(
    rules: List[IgAutomationRule],
    trigger_type: str,
    media_id: str,
    incoming_text: str,
) -> Optional[IgAutomationRule]:
    """
    Matches the highest-priority active rule for a tenant:
    1) Trigger type matches (comment rules accept reel_comment/post_comment/follow_gate).
    2) Specific media_id beats 'ALL' wildcard.
    3) Keyword substring match (case-insensitive) or match_any=True.
    """
    text_lower = (incoming_text or "").lower()
    if trigger_type in {"reel_comment", "post_comment"}:
        allowed_triggers = {"reel_comment", "post_comment", "follow_gate"}
    else:
        allowed_triggers = {trigger_type}

    candidates = []
    for rule in rules:
        if not rule.is_active:
            continue
        if rule.trigger_type not in allowed_triggers:
            continue
        rule_media = (rule.media_id or "ALL").strip()
        if rule_media != "ALL" and media_id and rule_media != media_id:
            continue
        keywords = rule.keywords or []
        kw_matched = bool(rule.match_any) or (
            len(keywords) > 0 and any(str(k).lower() in text_lower for k in keywords if str(k).strip())
        )
        if not kw_matched:
            continue
        specificity = 1 if (rule_media != "ALL" and rule_media == media_id) else 0
        candidates.append((specificity, rule))

    if not candidates:
        return None
    candidates.sort(key=lambda pair: pair[0], reverse=True)
    return candidates[0][1]


def _parse_and_verify_signed_request(signed_request: str) -> Dict[str, Any]:
    """Parses and verifies Meta signed_request (`encoded_sig.encoded_payload`)."""
    if not signed_request or "." not in signed_request:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Malformed signed_request")
    encoded_sig, encoded_payload = signed_request.split(".", 1)

    def _b64url_decode(val: str) -> bytes:
        padding = "=" * (-len(val) % 4)
        return base64.urlsafe_b64decode(val + padding)

    try:
        sig = _b64url_decode(encoded_sig)
        payload_bytes = _b64url_decode(encoded_payload)
        data = json.loads(payload_bytes.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid base64/JSON in signed_request")

    secret = (settings.INSTAGRAM_APP_SECRET or settings.META_APP_SECRET or "").strip()
    if secret:
        expected = hmac.new(secret.encode("utf-8"), encoded_payload.encode("utf-8"), hashlib.sha256).digest()
        if not hmac.compare_digest(sig, expected):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid signed_request signature")
    return data


@router.post("/instagram")
async def receive_instagram_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
    x_hub_signature_256: Optional[str] = Header(None, alias="X-Hub-Signature-256"),
    db: AsyncSession = Depends(get_db),
):
    """
    Multi-tenant Instagram Graph API webhook router (Reel comments, Story mentions, Direct DMs, Postbacks).
    Verifies X-Hub-Signature-256, guards against is_echo loops, resolves the tenant via entry[].id ->
    instagram_accounts.ig_user_id, matches active ig_automation_rules, dispatches to n8n (R0bBl2WdNu5o8kAS)
    with deterministic fallback, and logs every execution in ig_automation_logs.
    """
    started = time.perf_counter()
    raw_body = await request.body()
    app_secret = (settings.INSTAGRAM_APP_SECRET or "").strip() or settings.META_APP_SECRET
    if not verify_meta_signature(raw_body, x_hub_signature_256, secret=app_secret):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid X-Hub-Signature-256 signature",
        )

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    entries = payload.get("entry", [])
    matched_any = False
    last_rule_id: Optional[str] = None
    last_execution_mode = "unmatched"
    last_response: Dict[str, Any] = {}
    ignored_echoes = 0

    for entry in entries:
        entry_ig_id = str(entry.get("id") or "")
        tenant_acct: Optional[InstagramAccount] = None
        tenant_rules: List[IgAutomationRule] = []

        if entry_ig_id:
            acct_res = await db.execute(
                select(InstagramAccount)
                .where(
                    InstagramAccount.ig_user_id == entry_ig_id,
                    InstagramAccount.is_active == True,
                )
                .order_by(desc(InstagramAccount.updated_at))
            )
            tenant_acct = acct_res.scalars().first()
            if tenant_acct:
                rules_res = await db.execute(
                    select(IgAutomationRule)
                    .where(
                        IgAutomationRule.user_id == tenant_acct.user_id,
                        IgAutomationRule.is_active == True,
                    )
                    .order_by(desc(IgAutomationRule.created_at))
                )
                tenant_rules = list(rules_res.scalars().all())

        # Collect normalized events from changes[] and messaging[]
        events: List[Dict[str, Any]] = []
        for change in entry.get("changes", []):
            field = change.get("field")
            value = change.get("value", {}) or {}
            if field == "comments":
                media_obj = value.get("media") or {}
                events.append(
                    {
                        "trigger_type": "reel_comment",
                        "comment_id": value.get("id"),
                        "media_id": str(media_obj.get("id") or value.get("media_id") or "ALL"),
                        "sender_id": str((value.get("from") or {}).get("id") or "ig_commenter"),
                        "sender_username": str((value.get("from") or {}).get("username") or "shopper"),
                        "text": str(value.get("text") or ""),
                    }
                )
            elif field == "mentions":
                events.append(
                    {
                        "trigger_type": "story_mention",
                        "comment_id": value.get("comment_id"),
                        "media_id": str(value.get("media_id") or "STORY"),
                        "sender_id": str(value.get("sender_id") or value.get("id") or "ig_story_user"),
                        "sender_username": str(value.get("username") or "creator"),
                        "text": str(value.get("text") or "@mention"),
                    }
                )

        for msg_event in entry.get("messaging", []):
            if (msg_event.get("message") or {}).get("is_echo"):
                ignored_echoes += 1
                continue
            sender_id = str((msg_event.get("sender") or {}).get("id") or "")
            text = str(
                (msg_event.get("message") or {}).get("text")
                or (msg_event.get("postback") or {}).get("title")
                or ""
            )
            if sender_id and text:
                events.append(
                    {
                        "trigger_type": "direct_dm",
                        "comment_id": None,
                        "media_id": "DM",
                        "sender_id": sender_id,
                        "sender_username": str((msg_event.get("sender") or {}).get("username") or sender_id),
                        "text": text,
                        "external_msg_id": (msg_event.get("message") or {}).get("mid"),
                        "raw": msg_event,
                    }
                )

        for ev in events:
            matched_rule = (
                _match_tenant_rule(
                    rules=tenant_rules,
                    trigger_type=ev["trigger_type"],
                    media_id=ev["media_id"],
                    incoming_text=ev["text"],
                )
                if tenant_acct
                else None
            )

            n8n_payload = {
                "event_type": ev["trigger_type"],
                "tenant_user_id": tenant_acct.user_id if tenant_acct else None,
                "ig_account_id": tenant_acct.ig_user_id if tenant_acct else entry_ig_id,
                "username": ev["sender_username"],
                "sender_id": ev["sender_id"],
                "media_id": ev["media_id"],
                "comment_text": ev["text"],
                "message": ev["text"],
                "rule_id": matched_rule.id if matched_rule else None,
                "rule_name": matched_rule.name if matched_rule else None,
                "custom_dm_bubble_1": matched_rule.dm_bubble_1 if matched_rule else None,
                "custom_dm_bubble_2": matched_rule.dm_bubble_2 if matched_rule else None,
                "checkout_url": matched_rule.checkout_url if matched_rule else None,
                "is_follower": not (matched_rule.follow_gate_enabled if matched_rule else False),
            }

            n8n_out = await instagram_service.trigger_n8n_human_workflow(n8n_payload)
            if n8n_out and (n8n_out.get("private_dm_bubble_1") or n8n_out.get("status") == "ok"):
                execution_mode = "n8n_live"
            else:
                execution_mode = "deterministic_fallback"

            if matched_rule and tenant_acct:
                matched_any = True
                last_rule_id = matched_rule.id
                last_execution_mode = execution_mode
                matched_rule.trigger_count = int(matched_rule.trigger_count or 0) + 1
                matched_rule.updated_at = datetime.now(timezone.utc)

                bubble_1 = matched_rule.dm_bubble_1
                bubble_2 = matched_rule.dm_bubble_2 or ""
                public_reply = (
                    matched_rule.public_reply_text
                    or f"Hey @{ev['sender_username']}! Just slid the link into your DMs ✨"
                )
                last_response = {
                    "rule_name": matched_rule.name,
                    "public_reply": public_reply if matched_rule.public_reply_enabled and ev["comment_id"] else None,
                    "dm_bubble_1": bubble_1,
                    "dm_bubble_2": bubble_2,
                    "cta_label": matched_rule.cta_label,
                    "checkout_url": matched_rule.checkout_url,
                    "n8n_telemetry": n8n_out if n8n_out else None,
                }

                if matched_rule.public_reply_enabled and ev["comment_id"]:
                    background_tasks.add_task(
                        instagram_service.auto_reply_comment,
                        comment_id=ev["comment_id"],
                        reply_text=public_reply,
                        access_token=tenant_acct.access_token,
                    )
                background_tasks.add_task(
                    instagram_service.send_human_two_bubble_dm,
                    ig_user_id=ev["sender_id"],
                    bubble_1=bubble_1,
                    bubble_2=bubble_2,
                    action_url=matched_rule.checkout_url,
                    access_token=tenant_acct.access_token,
                )

                latency_ms = int((time.perf_counter() - started) * 1000)
                db.add(
                    IgAutomationLog(
                        user_id=tenant_acct.user_id,
                        rule_id=matched_rule.id,
                        ig_account_id=tenant_acct.id,
                        sender_id=ev["sender_id"],
                        sender_username=ev["sender_username"],
                        trigger_type=ev["trigger_type"],
                        media_id=ev["media_id"],
                        incoming_text=ev["text"],
                        detected_intent=str(n8n_out.get("detected_intent") or matched_rule.trigger_type),
                        execution_mode=execution_mode,
                        status="processed",
                        latency_ms=latency_ms,
                        response_payload=last_response,
                    )
                )
            else:
                # Backward-compatible default dispatch when no specific tenant rule matched
                last_execution_mode = execution_mode if not matched_any else last_execution_mode
                if ev["trigger_type"] == "reel_comment" and ev["comment_id"]:
                    reply_comment = f"Hey @{ev['sender_username']}! Just slid the exact link + 15% insider code into your DMs ✨"
                    background_tasks.add_task(
                        instagram_service.auto_reply_comment,
                        comment_id=ev["comment_id"],
                        reply_text=reply_comment,
                    )
                    background_tasks.add_task(
                        instagram_service.send_human_two_bubble_dm,
                        ig_user_id=ev["sender_id"],
                        bubble_1=f"Hey {ev['sender_username']}! 👋 Saw your comment on our Reel just now!",
                        bubble_2="Here is the direct link to the piece you asked about: https://flying-cheetah.vercel.app/store.html",
                    )
                elif ev["trigger_type"] == "direct_dm":
                    background_tasks.add_task(
                        _save_inbound_message,
                        channel="instagram",
                        sender_id=ev["sender_id"],
                        recipient_id=entry_ig_id or settings.INSTAGRAM_ACCOUNT_ID,
                        content=ev["text"],
                        external_msg_id=ev.get("external_msg_id"),
                        metadata=ev.get("raw") or {},
                    )
                if tenant_acct:
                    latency_ms = int((time.perf_counter() - started) * 1000)
                    db.add(
                        IgAutomationLog(
                            user_id=tenant_acct.user_id,
                            rule_id=None,
                            ig_account_id=tenant_acct.id,
                            sender_id=ev["sender_id"],
                            sender_username=ev["sender_username"],
                            trigger_type=ev["trigger_type"],
                            media_id=ev["media_id"],
                            incoming_text=ev["text"],
                            detected_intent="unmatched",
                            execution_mode=execution_mode,
                            status="no_matching_rule",
                            latency_ms=latency_ms,
                            response_payload={"note": "No active tenant rule matched"},
                        )
                    )

            background_tasks.add_task(
                ws_manager.broadcast_inbox,
                {
                    "type": f"instagram_{ev['trigger_type']}",
                    "username": ev["sender_username"],
                    "text": ev["text"],
                    "user_id": ev["sender_id"],
                    "matched_rule_id": matched_rule.id if matched_rule else None,
                },
            )

    await db.flush()
    return {
        "status": "success",
        "matched": matched_any,
        "rule_id": last_rule_id,
        "execution_mode": last_execution_mode,
        "ignored_echoes": ignored_echoes,
        "processed_entries": len(entries),
        "instagram_response": last_response,
    }


@router.post("/instagram/data-deletion")
async def instagram_data_deletion_callback(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """
    Meta Instagram Data Deletion Callback.
    Verifies signed_request, deactivates matching instagram_accounts, records confirmation_code,
    and returns Meta-compliant `{url, confirmation_code}` JSON.
    """
    signed_request: Optional[str] = None
    content_type = (request.headers.get("content-type") or "").lower()
    if "application/json" in content_type:
        body = await request.json()
        signed_request = body.get("signed_request")
    else:
        form = await request.form()
        signed_request = form.get("signed_request")

    if not signed_request:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="signed_request is required")

    data = _parse_and_verify_signed_request(str(signed_request))
    ig_user_id = str(data.get("user_id") or "unknown")
    confirmation_code = f"fc_del_{uuid.uuid4().hex[:12]}"

    # Deactivate any connected Instagram accounts for this ig_user_id
    res = await db.execute(select(InstagramAccount).where(InstagramAccount.ig_user_id == ig_user_id))
    accounts = res.scalars().all()
    for acct in accounts:
        acct.is_active = False
        acct.access_token = "REVOKED_DATA_DELETION"

    db.add(
        IgDataDeletionRequest(
            confirmation_code=confirmation_code,
            ig_user_id=ig_user_id,
            status="completed",
            details=f"Revoked {len(accounts)} Instagram account record(s) for ig_user_id={ig_user_id}.",
        )
    )
    await db.flush()

    status_url = f"{settings.FRONTEND_URL.rstrip('/')}/data-deletion.html?code={confirmation_code}"
    return {
        "url": status_url,
        "confirmation_code": confirmation_code,
    }


@router.get("/instagram/data-deletion/status")
async def instagram_data_deletion_status(
    code: str = Query(..., min_length=4, max_length=64),
    db: AsyncSession = Depends(get_db),
):
    """Status lookup endpoint used by flying-cheetah/data-deletion.html."""
    res = await db.execute(
        select(IgDataDeletionRequest).where(IgDataDeletionRequest.confirmation_code == code.strip())
    )
    record = res.scalars().first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deletion confirmation code not found")
    return {
        "confirmation_code": record.confirmation_code,
        "ig_user_id": record.ig_user_id,
        "status": record.status,
        "details": record.details,
        "created_at": record.created_at.isoformat() if record.created_at else None,
    }

@router.post("/courier-gps")
async def receive_courier_gps(
    payload: CourierGPSPayload,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db)
):
    """
    Receives real-time telemetry updates from Borzo / Porter delivery fleets.
    Updates the rider coordinates, ETA, and broadcasts live to telemetry WebSockets.
    """
    query = select(FleetOrder).where(FleetOrder.order_ref == payload.order_ref)
    result = await db.execute(query)
    fleet_order = result.scalar_one_or_none()

    if not fleet_order:
        raise HTTPException(status_code=404, detail=f"Fleet order '{payload.order_ref}' not found")

    fleet_order.rider_lat = payload.latitude
    fleet_order.rider_lng = payload.longitude
    if payload.eta_minutes is not None:
        fleet_order.eta_minutes = payload.eta_minutes
    if payload.rider_name:
        fleet_order.rider_name = payload.rider_name
    if payload.rider_phone:
        fleet_order.rider_phone = payload.rider_phone
    if payload.status:
        fleet_order.status = payload.status

    await db.commit()
    await db.refresh(fleet_order)

    # Broadcast real-time GPS telemetry to connected map screens
    telemetry_event = {
        "type": "rider_gps_update",
        "order_ref": fleet_order.order_ref,
        "courier": fleet_order.courier,
        "lat": fleet_order.rider_lat,
        "lng": fleet_order.rider_lng,
        "eta_minutes": fleet_order.eta_minutes,
        "status": fleet_order.status,
        "rider_name": fleet_order.rider_name,
        "rider_phone": fleet_order.rider_phone
    }
    background_tasks.add_task(ws_manager.broadcast_telemetry, telemetry_event)

    return {"status": "updated", "order_ref": fleet_order.order_ref, "eta_minutes": fleet_order.eta_minutes}

@router.post("/razorpay")
async def receive_razorpay_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
    x_razorpay_signature: Optional[str] = Header(None, alias="X-Razorpay-Signature"),
    db: AsyncSession = Depends(get_db)
):
    """
    Receives incoming Razorpay payment events (payment.captured, payment.failed, order.paid).
    Verifies HMAC SHA-256 signature, records to payments_transactions, and updates order fulfillment.
    """
    raw_body = await request.body()
    if not verify_razorpay_signature(raw_body, x_razorpay_signature):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid Razorpay webhook signature"
        )

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    event = payload.get("event", "")
    payment_entity = payload.get("payload", {}).get("payment", {}).get("entity", {})
    order_entity = payload.get("payload", {}).get("order", {}).get("entity", {})

    order_ref = payment_entity.get("notes", {}).get("order_ref") or order_entity.get("receipt") or "FC-DIRECT"
    payment_id = payment_entity.get("id") or f"pay_{uuid.uuid4().hex[:10]}"
    amount = float(payment_entity.get("amount", 0)) / 100.0 if payment_entity.get("amount") else 0.0
    status_str = "captured" if event == "payment.captured" else ("failed" if "failed" in event else "authorized")
    method = payment_entity.get("method", "upi")
    customer_phone = payment_entity.get("contact") or payment_entity.get("notes", {}).get("customer_phone", "")
    customer_email = payment_entity.get("email") or payment_entity.get("notes", {}).get("customer_email", "")

    # Save transaction in DB
    trx = PaymentTransaction(
        order_ref=order_ref,
        payment_gateway="razorpay",
        gateway_order_id=payment_entity.get("order_id") or order_entity.get("id"),
        gateway_payment_id=payment_id,
        amount_inr=amount,
        currency=payment_entity.get("currency", "INR"),
        status=status_str,
        method=method,
        customer_email=customer_email,
        customer_phone=customer_phone,
        raw_webhook_payload=payload
    )
    db.add(trx)
    await db.commit()

    # If captured, dispatch customer confirmation on WhatsApp
    if status_str == "captured" and customer_phone:
        receipt_text = (
            f"🐆 *FLYING CHEETAH LABS - PAYMENT CONFIRMED*\n\n"
            f"✅ Received *₹{amount:,.2f}* for Ref: *{order_ref}* via {method.upper()}.\n"
            f"⚡ Mumbai 18-minute hyperlocal dispatch is processing.\n"
            f"Live Tracking: https://flying-cheetah.vercel.app/delivery.html"
        )
        background_tasks.add_task(
            whatsapp_service.send_text_message,
            to_phone=customer_phone,
            body=receipt_text
        )

    # Broadcast to Telemetry & Admin Inbox
    background_tasks.add_task(
        ws_manager.broadcast_telemetry,
        {
            "type": "payment_received",
            "order_ref": order_ref,
            "amount": amount,
            "status": status_str,
            "gateway": "razorpay"
        }
    )

    return {"status": "success", "event": event, "payment_id": payment_id}

@router.post("/borzo-status")
async def receive_borzo_status_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db)
):
    """
    Receives Borzo courier status changes (courier_assigned, picked_up, delivered, cancelled).
    Updates fleet_orders and broadcasts live telemetry.
    """
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    order_id = str(payload.get("order_id", ""))
    order_status = payload.get("status", "")
    rider = payload.get("courier", {})
    tracking_url = payload.get("tracking_url", "")

    query = select(FleetOrder).where(
        (FleetOrder.courier_order_id == order_id) | 
        (FleetOrder.order_ref == payload.get("client_order_id", ""))
    )
    result = await db.execute(query)
    fleet_order = result.scalar_one_or_none()

    if fleet_order:
        status_map = {
            "planned": "assigning",
            "courier_assigned": "rider_assigned",
            "active": "in_transit",
            "completed": "delivered",
            "canceled": "cancelled"
        }
        fleet_order.status = status_map.get(order_status, order_status)
        if tracking_url:
            fleet_order.tracking_url = tracking_url
        if rider.get("name"):
            fleet_order.rider_name = rider.get("name")
        if rider.get("phone"):
            fleet_order.rider_phone = rider.get("phone")
        
        await db.commit()
        await db.refresh(fleet_order)

        background_tasks.add_task(
            ws_manager.broadcast_telemetry,
            {
                "type": "order_status_update",
                "order_ref": fleet_order.order_ref,
                "status": fleet_order.status,
                "rider_name": fleet_order.rider_name,
                "rider_phone": fleet_order.rider_phone,
                "tracking_url": fleet_order.tracking_url
            }
        )

    return {"status": "success", "order_id": order_id, "processed_status": order_status}

async def _save_inbound_message(channel: str, sender_id: str, recipient_id: str, content: str, external_msg_id: str, metadata: dict):
    try:
        async with async_session_factory() as session:
            msg = OmnichannelMessage(
                conversation_id=sender_id,
                channel=channel,
                direction="inbound",
                external_message_id=external_msg_id,
                sender_id=sender_id,
                recipient_id=recipient_id,
                content=content,
                status="delivered",
                metadata_json=metadata
            )
            session.add(msg)
            await session.commit()
    except Exception as e:
        logger.error(f"Failed to save inbound omnichannel message: {e}")
