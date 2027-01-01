import hashlib
import hmac
import secrets
import random
import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.core.config import settings
from app.core.database import init_db


@pytest.mark.asyncio
async def test_payments_plans_and_7_day_trial_and_upi_order():
    await init_db()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Public plans endpoint returns EXACTLY 2 plans: Normal & Pro with 7-day trial
        plans_resp = await client.get("/api/v1/payments/plans")
        assert plans_resp.status_code == 200
        pdata = plans_resp.json()
        assert pdata["trial_days"] == 7
        plan_ids = [p["id"] for p in pdata["plans"]]
        assert plan_ids == ["normal", "pro"]
        assert pdata["plans"][0]["price_inr_monthly"] == 499
        assert pdata["plans"][1]["price_inr_monthly"] == 1499

        # 2. Register user -> confirms 7-day free trial
        email = f"paytest_{secrets.token_hex(4)}@flyingcheetah.agency"
        phone = f"+9197{random.randint(10000000, 99999999)}"
        reg = await client.post("/api/v1/auth/register-trial", json={
            "email": email,
            "password": "StrongPassword123!",
            "name": "Payment Tester",
            "phone": phone,
        })
        assert reg.status_code == 201
        user_data = reg.json()
        assert user_data["user"]["trial_days_left"] == 7
        token = user_data["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # 3. Activate 7-day trial for Pro plan
        tr = await client.post("/api/v1/payments/start-trial", json={"plan_id": "pro"}, headers=headers)
        assert tr.status_code == 200
        assert tr.json()["trial_days"] == 7
        assert tr.json()["plan_tier"] == "pro_trial"

        # 4. Create UPI / Razorpay order for Pro monthly
        order_resp = await client.post("/api/v1/payments/create-order", json={
            "plan_id": "pro",
            "billing_cycle": "monthly",
            "currency": "INR",
            "payment_method": "upi",
        }, headers=headers)
        assert order_resp.status_code == 200
        order = order_resp.json()
        assert order["amount_inr"] == 1499
        assert order["upi"]["upi_intent_url"].startswith("upi://pay?")
        order_ref = order["order_ref"]

        # 5. Verify via UPI UTR
        utr_val = f"4{random.randint(10000000000, 99999999999)}"
        ver = await client.post("/api/v1/payments/verify", json={
            "order_ref": order_ref,
            "plan_id": "pro",
            "billing_cycle": "monthly",
            "upi_utr": utr_val,
        }, headers=headers)
        assert ver.status_code == 200
        assert ver.json()["plan_tier"] == "pro"

        # 6. Verify Razorpay HMAC signature path too
        order2 = (await client.post("/api/v1/payments/create-order", json={
            "plan_id": "normal",
            "billing_cycle": "annual",
            "currency": "INR",
            "payment_method": "razorpay",
        }, headers=headers)).json()
        fake_rzp_order = f"order_{secrets.token_hex(6)}"
        fake_rzp_pay = f"pay_{secrets.token_hex(6)}"
        sig = hmac.new(
            settings.RAZORPAY_KEY_SECRET.encode("utf-8"),
            msg=f"{fake_rzp_order}|{fake_rzp_pay}".encode("utf-8"),
            digestmod=hashlib.sha256,
        ).hexdigest()
        ver2 = await client.post("/api/v1/payments/verify", json={
            "order_ref": order2["order_ref"],
            "plan_id": "normal",
            "billing_cycle": "annual",
            "razorpay_order_id": fake_rzp_order,
            "razorpay_payment_id": fake_rzp_pay,
            "razorpay_signature": sig,
        }, headers=headers)
        assert ver2.status_code == 200
        assert ver2.json()["status"] == "activated"
        assert ver2.json()["plan_tier"] == "normal"

        # 7. Sandbox connect + templates + analytics
        sb = await client.post("/api/v1/instagram/connect-sandbox", json={"username": "velvet_mumbai"}, headers=headers)
        assert sb.status_code == 200
        assert sb.json()["account"]["username"] == "velvet_mumbai"

        tpl = await client.get("/api/v1/instagram/templates")
        assert tpl.status_code == 200
        assert tpl.json()["count"] == 6

        ana = await client.get("/api/v1/instagram/analytics", headers=headers)
        assert ana.status_code == 200
        assert "active_rules" in ana.json()
