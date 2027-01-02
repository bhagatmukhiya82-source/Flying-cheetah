"""
Non-blocking Cloud n8n Website Inbound Notifier.
Forwards trial signups, audit leads, demo bookings, and UPI subscription alerts
to the live 24/7 Cloud n8n Website Automation workflow without blocking API latency.
"""

import logging
from datetime import datetime, timezone
from typing import Any, Dict

import httpx

from app.core.config import settings

logger = logging.getLogger("flyingcheetah.n8n_notifier")


async def notify_website_n8n(event_type: str, payload: Dict[str, Any]) -> bool:
    raw_override = (settings.N8N_WEBHOOK_URL or "").strip()
    website_default = (getattr(settings, "N8N_WEBSITE_WEBHOOK_URL", "") or "").strip()
    # Prefer dedicated website inbound webhook if N8N_WEBHOOK_URL points to legacy ig-human-automation
    if raw_override and "ig-human-automation" not in raw_override:
        url = raw_override
    else:
        url = website_default
    if not url or not url.startswith("http"):
        return False

    envelope = {
        "event_type": event_type,
        "agency": "Flying Cheetah",
        "source": "fastapi_backend",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        **payload,
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(url, json=envelope)
            return 200 <= resp.status_code < 300
    except Exception as exc:
        logger.debug(f"n8n website webhook notice ({event_type}): {exc}")
        return False
