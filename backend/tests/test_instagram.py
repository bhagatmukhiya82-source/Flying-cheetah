import base64
import hashlib
import hmac
import json
import uuid
import pytest
from httpx import AsyncClient

from app.core.config import settings


async def _register_and_get_token(client: AsyncClient, email_prefix: str) -> tuple[str, str]:
    uid = uuid.uuid4().hex[:8]
    email = f"{email_prefix}_{uid}@flyingcheetah.agency"
    phone = f"+9198{int(uid[:6], 16) % 100000000:08d}"
    resp = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": f"{email_prefix.title()} Founder",
            "email": email,
            "password": "StrongPassword!2026",
            "phone": phone,
            "business_name": f"{email_prefix.title()} D2C",
        },
    )
    assert resp.status_code in (200, 201), resp.text
    data = resp.json()
    return data["access_token"], data["user"]["id"]


@pytest.mark.asyncio
async def test_instagram_oauth_fallback_connect_refresh_and_disconnect(client: AsyncClient):
    token, _ = await _register_and_get_token(client, "ig_oauth")
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Initiate OAuth in JSON mode (fallback when INSTAGRAM_APP_ID/SECRET unset)
    init_resp = await client.get("/api/v1/auth/instagram/login?mode=json&handle=riya_boutique", headers=headers)
    assert init_resp.status_code == 200, init_resp.text
    init_data = init_resp.json()
    assert init_data["mode"] == "fallback"
    assert "state" in init_data and "code=local_test_code" in init_data["auth_url"]

    # 2. Tampered state must be rejected with 400
    bad_cb = await client.get("/api/v1/auth/instagram/callback?code=local_test_code&state=tampered.state.token&format=json")
    assert bad_cb.status_code == 400

    # 3. Access denied redirects cleanly with ig_error
    deny_cb = await client.get(
        f"/api/v1/auth/instagram/callback?error=access_denied&state={init_data['state']}",
        follow_redirects=False,
    )
    assert deny_cb.status_code == 302
    assert "ig_error=access_denied" in deny_cb.headers["location"]

    # 4. Valid callback connects account
    cb_resp = await client.get(
        f"/api/v1/auth/instagram/callback?code=local_test_code&state={init_data['state']}&handle=riya_boutique&format=json"
    )
    assert cb_resp.status_code == 200, cb_resp.text
    cb_data = cb_resp.json()
    assert cb_data["status"] == "connected"
    assert cb_data["account"]["username"] == "riya_boutique"
    assert cb_data["account"]["token_expires_at"] is not None

    # 5. GET /account returns connected state
    acct_resp = await client.get("/api/v1/instagram/account", headers=headers)
    assert acct_resp.status_code == 200
    assert acct_resp.json()["connected"] is True
    assert acct_resp.json()["account"]["username"] == "riya_boutique"

    # 6. POST /auth/instagram/refresh rotates token & updates expiry
    ref_resp = await client.post("/api/v1/auth/instagram/refresh?force=true", headers=headers)
    assert ref_resp.status_code == 200
    assert ref_resp.json()["status"] == "refreshed"

    # 7. GET /instagram/media returns fallback Reel items
    media_resp = await client.get("/api/v1/instagram/media", headers=headers)
    assert media_resp.status_code == 200
    media_data = media_resp.json()
    assert media_data["connected"] is True
    assert len(media_data["items"]) >= 3

    # 8. DELETE /account disconnects
    del_resp = await client.delete("/api/v1/instagram/account", headers=headers)
    assert del_resp.status_code == 200
    acct_after = await client.get("/api/v1/instagram/account", headers=headers)
    assert acct_after.json()["connected"] is False


@pytest.mark.asyncio
async def test_instagram_rules_validation_and_multi_tenant_isolation(client: AsyncClient):
    token_a, _ = await _register_and_get_token(client, "tenant_a")
    token_b, _ = await _register_and_get_token(client, "tenant_b")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # Unauthenticated access must fail with 401
    unauth = await client.get("/api/v1/instagram/rules")
    assert unauth.status_code == 401

    # Invalid URL scheme (javascript:) rejected with 422
    bad_url = await client.post(
        "/api/v1/instagram/rules",
        headers=headers_a,
        json={
            "name": "Bad URL Rule",
            "trigger_type": "reel_comment",
            "keywords": ["price"],
            "dm_bubble_1": "Hi!",
            "checkout_url": "javascript:alert(1)",
        },
    )
    assert bad_url.status_code == 422

    # CTA label > 20 chars rejected with 422
    bad_cta = await client.post(
        "/api/v1/instagram/rules",
        headers=headers_a,
        json={
            "name": "Long CTA Rule",
            "trigger_type": "reel_comment",
            "keywords": ["price"],
            "dm_bubble_1": "Hi!",
            "cta_label": "This CTA label is way longer than twenty characters",
            "checkout_url": "https://flying-cheetah.vercel.app/store.html",
        },
    )
    assert bad_cta.status_code == 422

    # Tenant A creates a valid rule
    create_resp = await client.post(
        "/api/v1/instagram/rules",
        headers=headers_a,
        json={
            "name": "Viral Silk Reel Auto-DM",
            "trigger_type": "reel_comment",
            "media_id": "reel_fc_festive_silk_001",
            "keywords": ["price", "link"],
            "public_reply_enabled": True,
            "public_reply_text": "Sent the link to your DMs!",
            "follow_gate_enabled": False,
            "dm_bubble_1": "Hey! Saw your comment on our Festive Silk Reel!",
            "dm_bubble_2": "Here is your 15% off 1-tap UPI checkout link.",
            "cta_label": "1-Tap UPI Checkout",
            "checkout_url": "https://flying-cheetah.vercel.app/store.html",
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    rule_a = create_resp.json()
    rule_id = rule_a["id"]

    # Tenant B CANNOT list, patch, or delete Tenant A's rule
    list_b = await client.get("/api/v1/instagram/rules", headers=headers_b)
    assert list_b.status_code == 200
    assert all(r["id"] != rule_id for r in list_b.json())

    patch_b = await client.patch(f"/api/v1/instagram/rules/{rule_id}", headers=headers_b, json={"is_active": False})
    assert patch_b.status_code == 404

    delete_b = await client.delete(f"/api/v1/instagram/rules/{rule_id}", headers=headers_b)
    assert delete_b.status_code == 404

    # Tenant A CAN toggle and delete its own rule
    patch_a = await client.patch(f"/api/v1/instagram/rules/{rule_id}", headers=headers_a, json={"is_active": False})
    assert patch_a.status_code == 200
    assert patch_a.json()["is_active"] is False

    delete_a = await client.delete(f"/api/v1/instagram/rules/{rule_id}", headers=headers_a)
    assert delete_a.status_code == 200


@pytest.mark.asyncio
async def test_multitenant_webhook_routing_echo_guard_and_data_deletion(client: AsyncClient):
    token_a, _ = await _register_and_get_token(client, "wh_tenant_a")
    token_b, _ = await _register_and_get_token(client, "wh_tenant_b")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # Connect Tenant A Instagram account
    init_a = await client.get("/api/v1/auth/instagram/login?mode=json&handle=silkstudio_mum", headers=headers_a)
    cb_a = await client.get(
        f"/api/v1/auth/instagram/callback?code=local_test_code&state={init_a.json()['state']}&handle=silkstudio_mum&format=json"
    )
    ig_user_id_a = cb_a.json()["account"]["ig_user_id"]

    # Create active rule for Tenant A
    rule_resp = await client.post(
        "/api/v1/instagram/rules",
        headers=headers_a,
        json={
            "name": "Price Keyword Trigger",
            "trigger_type": "reel_comment",
            "media_id": "reel_fc_festive_silk_001",
            "keywords": ["price", "cost"],
            "dm_bubble_1": "Hey! Here is your exclusive Silk Reel price!",
            "dm_bubble_2": "₹2,199 with 15% off applied.",
            "cta_label": "Buy Now",
            "checkout_url": "https://flying-cheetah.vercel.app/store.html",
        },
    )
    rule_id = rule_resp.json()["id"]

    # 1. Invalid X-Hub-Signature-256 MUST return 403
    bad_sig = await client.post(
        "/api/v1/webhooks/instagram",
        content=b'{"entry":[]}',
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": "sha256=deadbeef"},
    )
    assert bad_sig.status_code == 403

    # 2. Valid Reel comment webhook routes to Tenant A's rule & logs execution
    webhook_body = {
        "object": "instagram",
        "entry": [
            {
                "id": ig_user_id_a,
                "time": 1798600000,
                "changes": [
                    {
                        "field": "comments",
                        "value": {
                            "id": "comment_9991",
                            "text": "Hey what is the price of this set?",
                            "from": {"id": "buyer_555", "username": "ananya_shopper"},
                            "media": {"id": "reel_fc_festive_silk_001"},
                        },
                    }
                ],
            }
        ],
    }
    wh_resp = await client.post("/api/v1/webhooks/instagram", json=webhook_body)
    assert wh_resp.status_code == 200, wh_resp.text
    wh_data = wh_resp.json()
    assert wh_data["matched"] is True
    assert wh_data["rule_id"] == rule_id
    assert wh_data["instagram_response"]["dm_bubble_1"] == "Hey! Here is your exclusive Silk Reel price!"

    # Tenant A sees the log; Tenant B sees ZERO of Tenant A's logs
    logs_a = await client.get("/api/v1/instagram/logs", headers=headers_a)
    assert logs_a.status_code == 200
    assert len(logs_a.json()) >= 1
    assert logs_a.json()[0]["rule_id"] == rule_id

    logs_b = await client.get("/api/v1/instagram/logs", headers=headers_b)
    assert logs_b.status_code == 200
    assert len(logs_b.json()) == 0

    # 3. is_echo messages must be ignored cleanly
    echo_resp = await client.post(
        "/api/v1/webhooks/instagram",
        json={
            "object": "instagram",
            "entry": [
                {
                    "id": ig_user_id_a,
                    "messaging": [{"sender": {"id": ig_user_id_a}, "message": {"is_echo": True, "text": "Bot echo"}}],
                }
            ],
        },
    )
    assert echo_resp.status_code == 200
    assert echo_resp.json()["ignored_echoes"] == 1
    assert echo_resp.json()["matched"] is False

    # 4. Meta Data Deletion Callback + Status Lookup
    del_payload = base64.urlsafe_b64encode(json.dumps({"user_id": ig_user_id_a}).encode("utf-8")).decode("utf-8").rstrip("=")
    secret = (settings.INSTAGRAM_APP_SECRET or settings.META_APP_SECRET).encode("utf-8")
    del_sig = base64.urlsafe_b64encode(hmac.new(secret, del_payload.encode("utf-8"), hashlib.sha256).digest()).decode("utf-8").rstrip("=")
    signed_req = f"{del_sig}.{del_payload}"

    del_cb = await client.post("/api/v1/webhooks/instagram/data-deletion", json={"signed_request": signed_req})
    assert del_cb.status_code == 200, del_cb.text
    del_data = del_cb.json()
    assert "confirmation_code" in del_data
    assert "data-deletion.html?code=" in del_data["url"]

    status_resp = await client.get(f"/api/v1/webhooks/instagram/data-deletion/status?code={del_data['confirmation_code']}")
    assert status_resp.status_code == 200
    assert status_resp.json()["status"] == "completed"


@pytest.mark.asyncio
async def test_ig_studio_bootstrap_and_english_sizing_trigger(client: AsyncClient):
    boot = await client.get("/api/v1/ig-studio?action=bootstrap&workspace=flying-cheetah-main")
    assert boot.status_code == 200
    assert boot.json()["status"] == "ok"

    trig = await client.post(
        "/api/v1/ig-studio?action=trigger",
        json={"event_type": "direct_dm", "username": "alex_buyer", "message": "Do you have XXL in black?"},
    )
    assert trig.status_code == 200, trig.text
    data = trig.json()
    assert "English" in data["language_tone"]
    assert "XXL" in data["private_dm_bubble_1"] or "XXL" in data["private_dm_bubble_2"]
    assert "Black" in data["private_dm_bubble_1"] or "Black" in data["private_dm_bubble_2"]


@pytest.mark.asyncio
async def test_cloud_n8n_live_tester_proxy_and_log_persistence(
    client: AsyncClient, client_token: str, monkeypatch
):
    unauth = await client.post("/api/v1/instagram/test-cloud-n8n", json={"target": "official_ig"})
    assert unauth.status_code == 401

    monkeypatch.setattr(settings, "N8N_OFFICIAL_IG_WEBHOOK_URL", "http://127.0.0.1:9/offline-n8n-test")
    headers = {"Authorization": f"Bearer {client_token}"}
    res = await client.post(
        "/api/v1/instagram/test-cloud-n8n",
        headers=headers,
        json={"target": "official_ig", "scenario": "reel_comment"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["ok"] is True
    assert body["log_id"]
    assert body["n8n_response"]["status"] == "ok"

    logs_res = await client.get("/api/v1/instagram/logs", headers=headers)
    assert logs_res.status_code == 200
    assert any(l["id"] == body["log_id"] for l in logs_res.json())

