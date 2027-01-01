import hashlib
import hmac
import json
import uuid
from datetime import datetime, timedelta, timezone

import httpx
import jwt
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.endpoints import auth as auth_endpoints
from app.core.config import settings
from app.core.rate_limit import reset_rate_limiter
from app.core.security import (
    create_access_token,
    get_password_hash,
    hash_otp,
    verify_meta_signature,
    verify_password,
    verify_razorpay_signature,
)
from app.models.user import PasswordResetOTP, Profile
from app.services.email_service import email_service


@pytest.mark.asyncio
async def test_health_check(client: AsyncClient):
    resp = await client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "healthy"
    assert data["service"] == "flying-cheetah-backend"


@pytest.mark.asyncio
async def test_register_trial_and_login(client: AsyncClient):
    payload = {
        "full_name": "Karan Malhotra",
        "email": "karan@mumbaicouture.in",
        "phone": "+91 98200 88776",
        "password": "Password123!",
        "store_url": "https://mumbaicouture.in",
    }

    reg_resp = await client.post("/api/v1/auth/register-trial", json=payload)
    assert reg_resp.status_code == 201
    reg_data = reg_resp.json()
    assert "access_token" in reg_data
    assert reg_data["user"]["email"] == payload["email"]
    assert reg_data["user"]["trial_days_left"] == 7

    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": payload["email"], "password": payload["password"]},
    )
    assert login_resp.status_code == 200
    login_data = login_resp.json()
    assert "access_token" in login_data

    headers = {"Authorization": f"Bearer {login_data['access_token']}"}
    me_resp = await client.get("/api/v1/auth/me", headers=headers)
    assert me_resp.status_code == 200
    me_data = me_resp.json()
    assert me_data["email"] == payload["email"]


@pytest.mark.asyncio
async def test_forgot_password_otp_and_reset(client: AsyncClient, monkeypatch):
    email = "pilot.reset@mumbaibrand.in"
    captured = {}

    async def capture_send_otp(*args, **kwargs):
        captured["to_email"] = kwargs.get("to_email")
        captured["otp_code"] = kwargs.get("otp_code")
        captured["action"] = kwargs.get("action")
        return True

    monkeypatch.setattr(email_service, "send_otp_email", capture_send_otp)

    reg_resp = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Reset Test User",
            "email": email,
            "phone": "+91 99887 66554",
            "password": "InitialPassword123!",
        },
    )
    assert reg_resp.status_code == 201

    forgot_resp = await client.post(
        "/api/v1/auth/forgot-password",
        json={"email": email, "phone": "+91 99887 66554"},
    )
    assert forgot_resp.status_code == 200
    forgot_data = forgot_resp.json()
    assert forgot_data["success"] is True
    assert "dispatched" not in forgot_data
    assert "otp" not in forgot_data
    assert forgot_data["email"] == email
    assert forgot_data["expires_in_minutes"] == 10

    otp_code = captured["otp_code"]
    assert captured["to_email"] == email
    assert len(otp_code) == 6
    assert otp_code.isdigit()

    verify_resp = await client.post(
        "/api/v1/auth/verify-otp",
        json={"email": email, "otp": otp_code},
    )
    assert verify_resp.status_code == 200
    assert verify_resp.json()["valid"] is True

    reset_resp = await client.post(
        "/api/v1/auth/reset-password",
        json={
            "email": email,
            "otp": otp_code,
            "new_password": "NewSecurePassword456!",
        },
    )
    assert reset_resp.status_code == 200
    reset_data = reset_resp.json()
    assert "access_token" in reset_data

    new_login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "NewSecurePassword456!"},
    )
    assert new_login_resp.status_code == 200


@pytest.mark.asyncio
async def test_update_merchant_profile(client: AsyncClient):
    email = "merchant.profile@boutique.in"
    reg_resp = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Merchant Founder",
            "email": email,
            "phone": "+91 98203 11223",
            "password": "SecurePassword123!",
        },
    )
    token = reg_resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    profile_payload = {
        "business_name": "Mumbai Couture & Luxury Silks",
        "category_niche": "Apparel & Fashion",
        "gstin_udyam": "27AAACF1234M1Z5",
        "whatsapp_support": "+91 99203 86421",
        "pickup_address": "Shop 4, Ground Floor, Opera House, Charni Road, Mumbai 400004",
        "merchant_upi_id": "mumbaicouture@okhdfcbank",
        "delivery_radius_km": 25,
    }
    update_resp = await client.put("/api/v1/auth/profile", json=profile_payload, headers=headers)
    assert update_resp.status_code == 200
    updated_data = update_resp.json()
    assert updated_data["business_name"] == profile_payload["business_name"]
    assert updated_data["category_niche"] == profile_payload["category_niche"]
    assert updated_data["gstin_udyam"] == profile_payload["gstin_udyam"]
    assert updated_data["whatsapp_support"] == profile_payload["whatsapp_support"]
    assert updated_data["pickup_address"] == profile_payload["pickup_address"]
    assert updated_data["merchant_upi_id"] == profile_payload["merchant_upi_id"]
    assert updated_data["delivery_radius_km"] == 25

    me_resp = await client.get("/api/v1/auth/me", headers=headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["business_name"] == profile_payload["business_name"]


@pytest.mark.asyncio
async def test_update_merchant_profile_unauthorized_and_partial(client: AsyncClient):
    unauth_resp = await client.put("/api/v1/auth/profile", json={"business_name": "Hack Attempt"})
    assert unauth_resp.status_code == 401

    email = "partial.merchant@boutique.in"
    reg_resp = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Partial Founder",
            "email": email,
            "phone": "+91 98200 99887",
            "password": "Password789!",
        },
    )
    token = reg_resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    partial_payload = {
        "business_name": "Express Electronics Hub",
        "delivery_radius_km": 50,
    }
    update_resp = await client.put("/api/v1/auth/profile", json=partial_payload, headers=headers)
    assert update_resp.status_code == 200
    data = update_resp.json()
    assert data["business_name"] == "Express Electronics Hub"
    assert data["delivery_radius_km"] == 50

    prof_resp = await client.get("/api/v1/auth/profile", headers=headers)
    assert prof_resp.status_code == 200
    assert prof_resp.json()["business_name"] == "Express Electronics Hub"
    assert prof_resp.json()["delivery_radius_km"] == 50

    name_only_update = {"business_name": "Express Electronics & Drone Hub"}
    update2_resp = await client.put("/api/v1/auth/profile", json=name_only_update, headers=headers)
    assert update2_resp.status_code == 200
    data2 = update2_resp.json()
    assert data2["business_name"] == "Express Electronics & Drone Hub"
    assert data2["delivery_radius_km"] == 50


@pytest.mark.asyncio
async def test_phone_uniqueness_enforcement_on_registration(client: AsyncClient):
    phone_raw = "+91 98200 44556"
    resp1 = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Account One",
            "email": "user1.unique@brand.in",
            "phone": phone_raw,
            "password": "Password123!",
        },
    )
    assert resp1.status_code == 201

    resp2 = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Account Two",
            "email": "user2.conflict@brand.in",
            "phone": "09820044556",
            "password": "Password456!",
        },
    )
    assert resp2.status_code == 409
    assert "already linked to an existing account" in resp2.json()["detail"]

    resp3 = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Account Three",
            "email": "user3.conflict@brand.in",
            "phone": "9820044556",
            "password": "Password789!",
        },
    )
    assert resp3.status_code == 409
    assert "already linked to an existing account" in resp3.json()["detail"]

    resp4 = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Account Four",
            "email": "user4.conflict@brand.in",
            "phone": "+91 098200 44556",
            "password": "Password000!",
        },
    )
    assert resp4.status_code == 409
    assert "already linked to an existing account" in resp4.json()["detail"]

    resp5 = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Account Five",
            "email": "user5.conflict@brand.in",
            "phone": "+91 (0) 98200 44556",
            "password": "Password111!",
        },
    )
    assert resp5.status_code == 409
    assert "already linked to an existing account" in resp5.json()["detail"]

    resp_short = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Short Phone User",
            "email": "user.short@brand.in",
            "phone": "12345",
            "password": "Password123!",
        },
    )
    assert resp_short.status_code == 422

    resp_invalid = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Invalid Phone User",
            "email": "user.invalid@brand.in",
            "phone": "invalidphone77",
            "password": "Password123!",
        },
    )
    assert resp_invalid.status_code == 400
    assert "Please provide a valid phone number" in resp_invalid.json()["detail"]

    resp_bad_prefix = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Bad Prefix User",
            "email": "user.badprefix@brand.in",
            "phone": "+91 12345 67890",
            "password": "Password123!",
        },
    )
    assert resp_bad_prefix.status_code == 400
    assert "Please provide a valid phone number" in resp_bad_prefix.json()["detail"]


@pytest.mark.asyncio
async def test_phone_uniqueness_enforcement_on_profile_update(client: AsyncClient):
    reg_a = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Merchant Alpha",
            "email": "alpha.phone@store.in",
            "phone": "+91 98201 11222",
            "password": "Password123!",
        },
    )
    assert reg_a.status_code == 201
    token_a = reg_a.json()["access_token"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    reg_b = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Merchant Beta",
            "email": "beta.phone@store.in",
            "phone": "+91 98202 33444",
            "password": "Password123!",
        },
    )
    assert reg_b.status_code == 201
    token_b = reg_b.json()["access_token"]
    headers_b = {"Authorization": f"Bearer {token_b}"}

    conflict_update = await client.put(
        "/api/v1/auth/profile",
        json={"phone": "+91 98201 11222"},
        headers=headers_b,
    )
    assert conflict_update.status_code == 409
    assert "already linked to an existing account" in conflict_update.json()["detail"]

    conflict_wa = await client.put(
        "/api/v1/auth/profile",
        json={"whatsapp_support": "9820111222"},
        headers=headers_b,
    )
    assert conflict_wa.status_code == 409
    assert "already linked to an existing account" in conflict_wa.json()["detail"]

    self_update = await client.put(
        "/api/v1/auth/profile",
        json={"business_name": "Alpha Boutique", "phone": "+91 98201 11222"},
        headers=headers_a,
    )
    assert self_update.status_code == 200
    assert self_update.json()["business_name"] == "Alpha Boutique"


@pytest.mark.asyncio
async def test_google_oauth_reconciliation_preserves_phone_and_profile(client: AsyncClient, monkeypatch):
    email = "founder.reconcile@brand.in"
    phone = "+91 98209 87654"

    reg_resp = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Original Founder",
            "email": email,
            "phone": phone,
            "password": "SecurePassword123!",
        },
    )
    assert reg_resp.status_code == 201
    user_id = reg_resp.json()["user"]["id"]
    token = reg_resp.json()["access_token"]

    await client.put(
        "/api/v1/auth/profile",
        json={
            "business_name": "Reconciled Artisans",
            "category_niche": "Handmade Gifts",
            "pickup_address": "404 Colaba Causeway, Mumbai 400005",
            "merchant_upi_id": "reconciled@okhdfcbank",
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    async def mock_verify_google(id_token=None, access_token=None):
        assert id_token == "valid-google-id-token"
        return {
            "email": email,
            "name": "Original Founder Google",
            "avatar_url": "https://lh3.googleusercontent.com/a/mock-avatar-123",
            "email_verified": True,
        }

    monkeypatch.setattr(auth_endpoints, "verify_google_oauth_token", mock_verify_google)

    google_resp = await client.post(
        "/api/v1/auth/google-callback",
        json={
            "id_token": "valid-google-id-token",
            "email": email,
            "name": "Original Founder Google",
            "avatar_url": "https://lh3.googleusercontent.com/a/mock-avatar-123",
        },
    )
    assert google_resp.status_code == 200
    google_data = google_resp.json()

    assert google_data["user"]["id"] == user_id
    assert google_data["user"]["email"] == email
    assert google_data["user"]["phone"] == "+919820987654"
    assert google_data["user"]["business_name"] == "Reconciled Artisans"
    assert google_data["user"]["category_niche"] == "Handmade Gifts"
    assert google_data["user"]["pickup_address"] == "404 Colaba Causeway, Mumbai 400005"
    assert google_data["user"]["merchant_upi_id"] == "reconciled@okhdfcbank"
    assert google_data["user"]["avatar_url"] == "https://lh3.googleusercontent.com/a/mock-avatar-123"


@pytest.mark.asyncio
async def test_google_oauth_mandatory_phone_binding_and_conflict(client: AsyncClient, monkeypatch):
    email1 = f"google.newuser.{uuid.uuid4().hex[:6]}@gmail.com"
    email2 = f"google.another.{uuid.uuid4().hex[:6]}@gmail.com"
    email3 = f"google.badphone.{uuid.uuid4().hex[:6]}@gmail.com"
    phone = "+91 98205 11223"

    token_map = {
        "tok-1": {"email": email1, "name": "New Google User", "avatar_url": "https://lh3.googleusercontent.com/a/mock", "email_verified": True},
        "tok-2": {"email": email2, "name": "Second User", "avatar_url": None, "email_verified": True},
        "tok-3": {"email": email3, "name": "Bad Phone User", "avatar_url": None, "email_verified": True},
    }

    async def mock_verify_google(id_token=None, access_token=None):
        return token_map[id_token]

    monkeypatch.setattr(auth_endpoints, "verify_google_oauth_token", mock_verify_google)

    resp = await client.post(
        "/api/v1/auth/google-callback",
        json={"id_token": "tok-1", "email": email1, "phone": phone},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["user"]["email"] == email1
    assert data["user"]["phone"] == "+919820511223"

    conflict_resp = await client.post(
        "/api/v1/auth/google-callback",
        json={"id_token": "tok-2", "email": email2, "phone": phone},
    )
    assert conflict_resp.status_code == 409
    assert "already linked" in conflict_resp.json()["detail"].lower()

    invalid_resp = await client.post(
        "/api/v1/auth/google-callback",
        json={"id_token": "tok-3", "email": email3, "phone": "1234"},
    )
    assert invalid_resp.status_code == 400
    assert "valid phone number" in invalid_resp.json()["detail"].lower()


@pytest.mark.asyncio
async def test_authenticated_change_password(client: AsyncClient):
    email = "changepass.test@brand.in"
    old_pass = "InitialPass123!"
    new_pass = "NewPass456!"

    reg = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Change Pass User",
            "email": email,
            "phone": "+91 98208 77665",
            "password": old_pass,
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    wrong_curr = await client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "WrongPassword999!", "new_password": new_pass},
        headers=headers,
    )
    assert wrong_curr.status_code == 400
    assert "Current password does not match" in wrong_curr.json()["detail"]

    change_resp = await client.post(
        "/api/v1/auth/change-password",
        json={"current_password": old_pass, "new_password": new_pass},
        headers=headers,
    )
    assert change_resp.status_code == 200
    assert change_resp.json()["success"] is True

    old_login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": old_pass},
    )
    assert old_login.status_code == 401

    new_login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": new_pass},
    )
    assert new_login.status_code == 200
    assert "access_token" in new_login.json()


@pytest.mark.asyncio
async def test_login_with_phone_identifier(client: AsyncClient):
    email = "phone.login@brand.in"
    phone = "+91 98205 55667"
    password = "SecretPassword123!"

    reg = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Phone Login Founder",
            "email": email,
            "phone": phone,
            "password": password,
        },
    )
    assert reg.status_code == 201

    login_phone_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": phone, "password": password},
    )
    assert login_phone_resp.status_code == 200
    phone_data = login_phone_resp.json()
    assert "access_token" in phone_data
    assert phone_data["user"]["email"] == email

    login_10digit_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "9820555667", "password": password},
    )
    assert login_10digit_resp.status_code == 200
    assert login_10digit_resp.json()["user"]["email"] == email

    wrong_pass_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": phone, "password": "WrongPassword999!"},
    )
    assert wrong_pass_resp.status_code == 401


@pytest.mark.asyncio
async def test_profile_synchronization_phone_and_whatsapp(client: AsyncClient):
    email = "sync.contact@brand.in"
    phone_initial = "+91 98206 11223"
    password = "SecurePassword123!"

    reg = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Sync Contact Founder",
            "email": email,
            "phone": phone_initial,
            "password": password,
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Update phone only -> verify both phone and whatsapp_support are updated
    update_phone_resp = await client.put(
        "/api/v1/auth/profile",
        json={"phone": "+91 98207 33445"},
        headers=headers,
    )
    assert update_phone_resp.status_code == 200
    p_data = update_phone_resp.json()
    assert p_data["phone"] == "+919820733445"
    assert p_data["whatsapp_support"] == "+91 98207 33445"

    # 2. Update whatsapp_support only with raw 10-digit string -> formatted & phone synced
    update_wa_resp = await client.put(
        "/api/v1/auth/profile",
        json={"whatsapp_support": "9820855667"},
        headers=headers,
    )
    assert update_wa_resp.status_code == 200
    wa_data = update_wa_resp.json()
    assert wa_data["phone"] == "+919820855667"
    assert wa_data["whatsapp_support"] == "+91 98208 55667"

    # 3. Update both phone and whatsapp_support -> phone is NOT overwritten by whatsapp_support
    update_both_resp = await client.put(
        "/api/v1/auth/profile",
        json={"phone": "+91 98207 33445", "whatsapp_support": "9820855667"},
        headers=headers,
    )
    assert update_both_resp.status_code == 200
    both_data = update_both_resp.json()
    assert both_data["phone"] == "+919820733445"
    assert both_data["whatsapp_support"] == "+91 98208 55667"


# ==============================================================================
# M1 SECURITY & HARDENING TESTS
# ==============================================================================


@pytest.mark.asyncio
async def test_register_duplicate_email_returns_409_conflict(client: AsyncClient):
    email = "dup.email@brand.in"
    first = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "First User",
            "email": email,
            "phone": "+91 98111 11111",
            "password": "Password123!",
        },
    )
    assert first.status_code == 201

    second = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Duplicate Email User",
            "email": email.upper(),
            "phone": "+91 98111 22222",
            "password": "Password123!",
        },
    )
    assert second.status_code == 409
    err = second.json()
    assert err["code"] == "CONFLICT"
    assert err["status"] == 409
    assert err["detail"] == err["error"]
    assert "already exists" in err["detail"].lower()


@pytest.mark.asyncio
async def test_login_wrong_credentials_returns_401_structured_error(client: AsyncClient):
    email = "badlogin.user@brand.in"
    await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Valid User",
            "email": email,
            "phone": "+91 98112 33445",
            "password": "CorrectPassword123!",
        },
    )

    bad_pw = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "WrongPassword!"},
    )
    assert bad_pw.status_code == 401
    err = bad_pw.json()
    assert err["code"] == "UNAUTHORIZED"
    assert err["status"] == 401
    assert err["detail"] == err["error"]

    unknown_user = await client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@brand.in", "password": "CorrectPassword123!"},
    )
    assert unknown_user.status_code == 401
    assert unknown_user.json()["code"] == "UNAUTHORIZED"


@pytest.mark.asyncio
async def test_protected_routes_enforce_strict_jwt(client: AsyncClient):
    protected_calls = [
        ("GET", "/api/v1/auth/me", None),
        ("GET", "/api/v1/auth/profile", None),
        ("PUT", "/api/v1/auth/profile", {"business_name": "Test"}),
        ("POST", "/api/v1/auth/request-change-password-otp", None),
        ("POST", "/api/v1/auth/change-password", {"current_password": "a", "new_password": "Password123!"}),
    ]

    expired_token = create_access_token(
        subject="some-user",
        expires_delta=timedelta(minutes=-5),
        extra_claims={"email": "expired@brand.in"},
    )
    tampered_token = jwt.encode(
        {"sub": "some-user", "exp": datetime.now(timezone.utc) + timedelta(minutes=10)},
        "wrong-signing-secret-that-is-at-least-32-bytes",
        algorithm=settings.ALGORITHM,
    )
    missing_sub_token = jwt.encode(
        {"email": "nosub@brand.in", "exp": datetime.now(timezone.utc) + timedelta(minutes=10)},
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )

    bad_headers_list = [
        {},
        {"Authorization": "Bearer not-a-jwt"},
        {"Authorization": f"Bearer {expired_token}"},
        {"Authorization": f"Bearer {tampered_token}"},
        {"Authorization": f"Bearer {missing_sub_token}"},
    ]

    for method, path, body in protected_calls:
        for headers in bad_headers_list:
            if method == "GET":
                resp = await client.get(path, headers=headers)
            elif method == "PUT":
                resp = await client.put(path, json=body, headers=headers)
            else:
                resp = await client.post(path, json=body, headers=headers)
            assert resp.status_code == 401, f"{method} {path} with {headers} returned {resp.status_code}"
            data = resp.json()
            assert data["code"] == "UNAUTHORIZED"
            assert data["status"] == 401
            assert resp.headers.get("www-authenticate") == "Bearer"


@pytest.mark.asyncio
async def test_master_otp_123456_rejected_across_all_endpoints(client: AsyncClient):
    email = "nomaster.otp@brand.in"
    reg = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "No Master OTP",
            "email": email,
            "phone": "+91 98113 44556",
            "password": "InitialPassword123!",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Request real OTPs first so an active OTP record exists in DB
    await client.post("/api/v1/auth/forgot-password", json={"email": email})
    await client.post("/api/v1/auth/request-change-password-otp", headers=headers)

    v_resp = await client.post(
        "/api/v1/auth/verify-otp",
        json={"email": email, "otp": "123456"},
    )
    assert v_resp.status_code == 400

    r_resp = await client.post(
        "/api/v1/auth/reset-password",
        json={"email": email, "otp": "123456", "new_password": "HackedPassword123!"},
    )
    assert r_resp.status_code == 400

    c_resp = await client.post(
        "/api/v1/auth/change-password",
        json={"otp": "123456", "new_password": "HackedPassword123!"},
        headers=headers,
    )
    assert c_resp.status_code == 400

    # Original password must still work
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "InitialPassword123!"},
    )
    assert login_resp.status_code == 200


@pytest.mark.asyncio
async def test_forgot_password_non_enumeration_and_no_otp_leak(
    client: AsyncClient, db_session: AsyncSession, monkeypatch
):
    send_calls = []

    async def spy_send_otp(*args, **kwargs):
        send_calls.append(kwargs)
        return True

    monkeypatch.setattr(email_service, "send_otp_email", spy_send_otp)

    known_email = f"known.{uuid.uuid4().hex[:6]}@brand.in"
    reg = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Known User",
            "email": known_email,
            "phone": "+91 98119 11223",
            "password": "Password123!",
        },
    )
    assert reg.status_code == 201

    known_resp = await client.post("/api/v1/auth/forgot-password", json={"email": known_email.upper()})
    assert known_resp.status_code == 200
    known_data = known_resp.json()
    assert len(send_calls) == 1
    assert send_calls[0]["to_email"] == known_email

    unknown_email = f"unknown.{uuid.uuid4().hex[:6]}@nonexistent.in"
    unknown_resp = await client.post("/api/v1/auth/forgot-password", json={"email": unknown_email.upper()})
    assert unknown_resp.status_code == 200
    unknown_data = unknown_resp.json()

    assert len(send_calls) == 1
    assert "otp" not in known_data
    assert "otp" not in unknown_data
    assert "dispatched" not in known_data
    assert "dispatched" not in unknown_data
    assert set(known_data.keys()) == set(unknown_data.keys())
    assert known_data["success"] is True
    assert unknown_data["success"] is True
    assert known_data["expires_in_minutes"] == unknown_data["expires_in_minutes"] == 10
    assert known_data["email"] == known_email
    assert unknown_data["email"] == unknown_email
    assert known_data["message"].replace(known_email, "<email>") == unknown_data["message"].replace(unknown_email, "<email>")

    otp_rows = (
        await db_session.execute(
            select(PasswordResetOTP).where(PasswordResetOTP.email == unknown_email)
        )
    ).scalars().all()
    assert len(otp_rows) == 0


@pytest.mark.asyncio
async def test_reset_password_never_auto_creates_unknown_user(
    client: AsyncClient, db_session: AsyncSession
):
    unknown_admin = "flyingcheetah.agency@gmail.com"
    # Ensure unknown_admin is not already present (if not present, reset must never create it)
    existing = (
        await db_session.execute(select(Profile).where(Profile.email == unknown_admin))
    ).scalar_one_or_none()
    if existing:
        target_email = f"ghost.{uuid.uuid4().hex[:6]}@brand.in"
    else:
        target_email = unknown_admin

    reset_resp = await client.post(
        "/api/v1/auth/reset-password",
        json={
            "email": target_email,
            "otp": "654321",
            "new_password": "ShouldNeverBeCreated123!",
        },
    )
    assert reset_resp.status_code == 400

    # Even if an OTP row somehow existed without a Profile, reset-password must NOT create Profile
    orphan_otp = PasswordResetOTP(
        email=target_email,
        purpose="password_reset",
        otp_hash=hash_otp(target_email, "777888", "password_reset"),
        attempts=0,
        used=False,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
    )
    db_session.add(orphan_otp)
    await db_session.commit()

    orphan_reset = await client.post(
        "/api/v1/auth/reset-password",
        json={
            "email": target_email,
            "otp": "777888",
            "new_password": "ShouldNeverBeCreated123!",
        },
    )
    assert orphan_reset.status_code == 400

    check_profile = (
        await db_session.execute(select(Profile).where(Profile.email == target_email))
    ).scalar_one_or_none()
    assert check_profile is None


@pytest.mark.asyncio
async def test_otp_single_use_expiry_and_attempt_lockout(
    client: AsyncClient, db_session: AsyncSession, monkeypatch
):
    email = "otp.lifecycle@brand.in"
    captured = {}

    async def capture_otp(*args, **kwargs):
        captured["otp"] = kwargs["otp_code"]
        return True

    monkeypatch.setattr(email_service, "send_otp_email", capture_otp)

    await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "OTP Lifecycle",
            "email": email,
            "phone": "+91 98114 55667",
            "password": "StartPassword123!",
        },
    )

    # 1. Request OTP and complete reset once
    await client.post("/api/v1/auth/forgot-password", json={"email": email})
    first_otp = captured["otp"]
    reset_ok = await client.post(
        "/api/v1/auth/reset-password",
        json={"email": email, "otp": first_otp, "new_password": "NextPassword123!"},
    )
    assert reset_ok.status_code == 200

    # 2. Replaying consumed OTP fails on both verify-otp and reset-password
    replay_verify = await client.post("/api/v1/auth/verify-otp", json={"email": email, "otp": first_otp})
    assert replay_verify.status_code == 400
    replay_reset = await client.post(
        "/api/v1/auth/reset-password",
        json={"email": email, "otp": first_otp, "new_password": "AnotherPassword123!"},
    )
    assert replay_reset.status_code == 400

    # 3. Attempt lockout after 5 wrong guesses
    await client.post("/api/v1/auth/forgot-password", json={"email": email})
    second_otp = captured["otp"]
    wrong_otp = "000000" if second_otp != "000000" else "999999"
    for _ in range(5):
        bad_attempt = await client.post(
            "/api/v1/auth/verify-otp",
            json={"email": email, "otp": wrong_otp},
        )
        assert bad_attempt.status_code == 400

    locked_out = await client.post(
        "/api/v1/auth/verify-otp",
        json={"email": email, "otp": second_otp},
    )
    assert locked_out.status_code == 400

    # 4. Expired OTP fails
    expired_row = PasswordResetOTP(
        email=email,
        purpose="password_reset",
        otp_hash=hash_otp(email, "246810", "password_reset"),
        attempts=0,
        used=False,
        expires_at=datetime.now(timezone.utc) - timedelta(minutes=1),
    )
    db_session.add(expired_row)
    await db_session.commit()

    exp_resp = await client.post(
        "/api/v1/auth/verify-otp",
        json={"email": email, "otp": "246810"},
    )
    assert exp_resp.status_code == 400
    assert "expired" in exp_resp.json()["detail"].lower()


@pytest.mark.asyncio
async def test_change_password_via_db_otp_no_master_otp(client: AsyncClient, monkeypatch):
    email = "change.otp@brand.in"
    captured = {}

    async def capture_otp(*args, **kwargs):
        captured["otp"] = kwargs["otp_code"]
        return True

    monkeypatch.setattr(email_service, "send_otp_email", capture_otp)

    reg = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Change OTP User",
            "email": email,
            "phone": "+91 98115 66778",
            "password": "OldPassword123!",
        },
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    req_otp = await client.post("/api/v1/auth/request-change-password-otp", headers=headers)
    assert req_otp.status_code == 200
    assert req_otp.json()["dispatched"] is True
    otp_code = captured["otp"]

    # Master OTP fails
    master_fail = await client.post(
        "/api/v1/auth/change-password",
        json={"otp": "123456", "new_password": "NewPassword123!"},
        headers=headers,
    )
    assert master_fail.status_code == 400

    # Captured OTP succeeds
    ok_resp = await client.post(
        "/api/v1/auth/change-password",
        json={"otp": otp_code, "new_password": "NewPassword123!"},
        headers=headers,
    )
    assert ok_resp.status_code == 200

    # Replay fails
    replay = await client.post(
        "/api/v1/auth/change-password",
        json={"otp": otp_code, "new_password": "NewerPassword123!"},
        headers=headers,
    )
    assert replay.status_code == 400

    # New password works
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "NewPassword123!"},
    )
    assert login_resp.status_code == 200


@pytest.mark.asyncio
async def test_google_callback_rejects_unverified_payload_without_token(
    client: AsyncClient, monkeypatch
):
    no_token_resp = await client.post(
        "/api/v1/auth/google-callback",
        json={"email": "spoofed@brand.in", "name": "Attacker"},
    )
    assert no_token_resp.status_code == 401
    assert no_token_resp.json()["code"] == "UNAUTHORIZED"

    async def mock_verify_google(id_token=None, access_token=None):
        return {
            "email": "real.user@brand.in",
            "name": "Real User",
            "avatar_url": None,
            "email_verified": True,
        }

    monkeypatch.setattr(auth_endpoints, "verify_google_oauth_token", mock_verify_google)
    mismatch_resp = await client.post(
        "/api/v1/auth/google-callback",
        json={"id_token": "tok-real", "email": "spoofed@brand.in"},
    )
    assert mismatch_resp.status_code == 401


@pytest.mark.asyncio
async def test_supabase_session_exchange_and_reconciliation(client: AsyncClient, monkeypatch):
    # 1. Missing token -> 401
    missing = await client.post("/api/v1/auth/supabase-session", json={})
    assert missing.status_code == 401

    # 2. Invalid Supabase token via local HS256 secret -> 401
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", "test-supabase-jwt-secret-32-bytes-minimum")
    bad_jwt = await client.post(
        "/api/v1/auth/supabase-session",
        headers={"Authorization": "Bearer invalid.jwt.token"},
        json={"access_token": "invalid.jwt.token"},
    )
    assert bad_jwt.status_code == 401

    # 3. Valid Supabase JWT via local secret creates & reconciles profile
    sb_sub = str(uuid.uuid4())
    sb_email = "supabase.founder@brand.in"
    valid_sb_jwt = jwt.encode(
        {
            "sub": sb_sub,
            "email": sb_email,
            "user_metadata": {
                "full_name": "Supabase Founder",
                "avatar_url": "https://example.com/avatar.png",
                "phone": "+91 98116 77889",
            },
            "exp": datetime.now(timezone.utc) + timedelta(minutes=30),
        },
        "test-supabase-jwt-secret-32-bytes-minimum",
        algorithm="HS256",
    )

    ex_resp = await client.post(
        "/api/v1/auth/supabase-session",
        headers={"Authorization": f"Bearer {valid_sb_jwt}"},
        json={"access_token": valid_sb_jwt},
    )
    assert ex_resp.status_code == 200
    ex_data = ex_resp.json()
    assert "access_token" in ex_data
    assert ex_data["user"]["email"] == sb_email
    assert ex_data["user"]["phone"] == "+919811677889"

    # Returned backend JWT works on /api/v1/auth/me
    me_resp = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {ex_data['access_token']}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == sb_email

    # 4. Upstream HTTP /auth/v1/user path (when SUPABASE_JWT_SECRET is unset) handles 502 & 401
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", "")

    class FailingAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, *args, **kwargs):
            raise httpx.ConnectError("Network unreachable")

    monkeypatch.setattr(auth_endpoints.httpx, "AsyncClient", FailingAsyncClient)
    net_err = await client.post(
        "/api/v1/auth/supabase-session",
        json={"access_token": "some-sb-token"},
    )
    assert net_err.status_code == 502


@pytest.mark.asyncio
async def test_rate_limiting_enforced_with_retry_after_and_429(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    reset_rate_limiter()

    ip_headers = {"X-Forwarded-For": "203.0.113.10"}
    for idx in range(5):
        resp = await client.post(
            "/api/v1/auth/forgot-password",
            json={"email": f"ratelimit{idx}@brand.in"},
            headers=ip_headers,
        )
        assert resp.status_code == 200

    blocked = await client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "ratelimit5@brand.in"},
        headers=ip_headers,
    )
    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) >= 1
    assert blocked.headers["X-RateLimit-Limit"] == "5"
    assert blocked.headers["X-RateLimit-Remaining"] == "0"
    err = blocked.json()
    assert err["code"] == "RATE_LIMIT_EXCEEDED"
    assert err["status"] == 429
    assert err["detail"] == err["error"]

    # Different client IP has its own bucket
    other_ip = await client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "ratelimit_other@brand.in"},
        headers={"X-Forwarded-For": "203.0.113.11"},
    )
    assert other_ip.status_code == 200

    # Login endpoint rate limit (10/60s)
    login_ip = {"X-Forwarded-For": "203.0.113.20"}
    for _ in range(10):
        r = await client.post(
            "/api/v1/auth/login",
            json={"email": "nonexistent@brand.in", "password": "wrong"},
            headers=login_ip,
        )
        assert r.status_code == 401
    login_blocked = await client.post(
        "/api/v1/auth/login",
        json={"email": "nonexistent@brand.in", "password": "wrong"},
        headers=login_ip,
    )
    assert login_blocked.status_code == 429


@pytest.mark.asyncio
async def test_structured_validation_error_format_422(client: AsyncClient):
    resp = await client.post(
        "/api/v1/auth/register-trial",
        json={"email": "not-an-email", "phone": "123", "password": "123"},
    )
    assert resp.status_code == 422
    data = resp.json()
    assert isinstance(data["detail"], str)
    assert isinstance(data["error"], str)
    assert data["detail"] == data["error"]
    assert data["code"] == "VALIDATION_ERROR"
    assert data["status"] == 422


@pytest.mark.asyncio
async def test_cors_no_wildcard_and_explicit_origins(client: AsyncClient):
    assert "*" not in settings.CORS_ORIGINS
    assert "http://localhost:8080" in settings.CORS_ORIGINS

    allowed = await client.get(
        "/health",
        headers={"Origin": "http://localhost:8080"},
    )
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:8080"
    assert allowed.headers.get("access-control-allow-credentials") == "true"

    disallowed = await client.get(
        "/health",
        headers={"Origin": "https://evil.example.com"},
    )
    assert disallowed.status_code == 200
    assert disallowed.headers.get("access-control-allow-origin") is None


@pytest.mark.asyncio
async def test_verify_meta_signature_hmac_enforcement(client: AsyncClient, monkeypatch):
    payload_bytes = json.dumps({"object": "instagram", "entry": []}).encode("utf-8")

    # Even with mock secret in development, wrong or malformed header MUST fail (403)
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(settings, "META_APP_SECRET", "mock_meta_app_secret_abc123")

    assert verify_meta_signature(payload_bytes, "sha256=deadbeef") is False
    assert verify_meta_signature(payload_bytes, "malformed_header") is False

    valid_sig = "sha256=" + hmac.new(
        settings.META_APP_SECRET.encode("utf-8"),
        msg=payload_bytes,
        digestmod=hashlib.sha256,
    ).hexdigest()
    assert verify_meta_signature(payload_bytes, valid_sig) is True
    assert verify_meta_signature(payload_bytes, "") is True

    # In production, omitted header MUST fail even with mock secret
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    assert verify_meta_signature(payload_bytes, "") is False
    assert verify_meta_signature(payload_bytes, None) is False
    assert verify_razorpay_signature(payload_bytes, "") is False

    # End-to-end check on webhook endpoint with wrong signature header
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    bad_webhook = await client.post(
        "/api/v1/webhooks/instagram",
        content=payload_bytes,
        headers={
            "Content-Type": "application/json",
            "X-Hub-Signature-256": "sha256=wrongsignature",
        },
    )
    assert bad_webhook.status_code == 403
    assert bad_webhook.json()["code"] == "FORBIDDEN"

    malformed_webhook = await client.post(
        "/api/v1/webhooks/instagram",
        content=payload_bytes,
        headers={
            "Content-Type": "application/json",
            "X-Hub-Signature-256": "wrongformat",
        },
    )
    assert malformed_webhook.status_code == 403


@pytest.mark.asyncio
async def test_over_72_byte_password_handling_and_boundary(client: AsyncClient):
    long_ascii = "A" * 80 + "1!"
    long_unicode = "🔒" * 20  # 20 chars, 80 UTF-8 bytes
    exact_72 = "B" * 72

    # 1. /register-trial rejects >72 bytes with 422 VALIDATION_ERROR (never 500)
    for bad_pw in (long_ascii, long_unicode):
        reg_bad = await client.post(
            "/api/v1/auth/register-trial",
            json={
                "full_name": "Long Password User",
                "email": f"longpw.{uuid.uuid4().hex[:6]}@brand.in",
                "phone": "+91 98117 11223",
                "password": bad_pw,
            },
        )
        assert reg_bad.status_code == 422
        assert reg_bad.json()["code"] == "VALIDATION_ERROR"

    # 2. Exact 72-byte password succeeds on /register-trial and /login
    boundary_email = f"boundary72.{uuid.uuid4().hex[:6]}@brand.in"
    reg_ok = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Boundary 72 User",
            "email": boundary_email,
            "phone": "+91 98117 33445",
            "password": exact_72,
        },
    )
    assert reg_ok.status_code == 201
    token = reg_ok.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    login_ok = await client.post(
        "/api/v1/auth/login",
        json={"email": boundary_email, "password": exact_72},
    )
    assert login_ok.status_code == 200

    # 3. /login with >72-byte password returns 401 UNAUTHORIZED cleanly (never 500)
    for bad_pw in (long_ascii, long_unicode):
        login_bad = await client.post(
            "/api/v1/auth/login",
            json={"email": boundary_email, "password": bad_pw},
        )
        assert login_bad.status_code == 401
        assert login_bad.json()["code"] == "UNAUTHORIZED"

    # 4. /reset-password rejects >72-byte new_password with 422 VALIDATION_ERROR (never 500)
    for bad_pw in (long_ascii, long_unicode):
        reset_bad = await client.post(
            "/api/v1/auth/reset-password",
            json={"email": boundary_email, "otp": "123456", "new_password": bad_pw},
        )
        assert reset_bad.status_code == 422
        assert reset_bad.json()["code"] == "VALIDATION_ERROR"

    # 5. /change-password rejects >72-byte new_password with 422 and >72-byte current_password with 400
    for bad_pw in (long_ascii, long_unicode):
        change_bad_new = await client.post(
            "/api/v1/auth/change-password",
            json={"current_password": exact_72, "new_password": bad_pw},
            headers=headers,
        )
        assert change_bad_new.status_code == 422
        assert change_bad_new.json()["code"] == "VALIDATION_ERROR"

    change_bad_curr = await client.post(
        "/api/v1/auth/change-password",
        json={"current_password": long_ascii, "new_password": "ValidNewPassword123!"},
        headers=headers,
    )
    assert change_bad_curr.status_code == 400
    assert change_bad_curr.json()["code"] == "BAD_REQUEST"

    # 6. Direct security.py helper guards
    hashed_72 = get_password_hash(exact_72)
    assert verify_password(exact_72, hashed_72) is True
    assert verify_password(long_ascii, hashed_72) is False
    assert verify_password(long_unicode, hashed_72) is False
    with pytest.raises(ValueError, match="72 bytes"):
        get_password_hash(long_ascii)


@pytest.mark.asyncio
async def test_change_password_rate_limited(client: AsyncClient, monkeypatch):
    email = f"rl.changepw.{uuid.uuid4().hex[:6]}@brand.in"
    reg = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Rate Limit Change PW",
            "email": email,
            "phone": "+91 98118 55667",
            "password": "StartPassword123!",
        },
    )
    assert reg.status_code == 201
    headers = {
        "Authorization": f"Bearer {reg.json()['access_token']}",
        "X-Forwarded-For": "203.0.113.55",
    }

    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    reset_rate_limiter()

    for _ in range(10):
        resp = await client.post(
            "/api/v1/auth/change-password",
            json={"current_password": "WrongPassword!", "new_password": "NextPassword123!"},
            headers=headers,
        )
        assert resp.status_code == 400

    blocked = await client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "WrongPassword!", "new_password": "NextPassword123!"},
        headers=headers,
    )
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "RATE_LIMIT_EXCEEDED"
    assert int(blocked.headers["Retry-After"]) >= 1


@pytest.mark.asyncio
async def test_supabase_auth_mirror_and_ephemeral_db_rehydration(
    client: AsyncClient, db_session: AsyncSession, monkeypatch
):
    """
    Verifies that when SUPABASE_AUTH_MIRROR_ENABLED is True:
    1. /register-trial mirrors user creation to Supabase Auth and returns sb_session.
    2. If the local ephemeral SQLite Profile is wiped (simulating a Render redeploy),
       /login verifies credentials against Supabase Auth and seamlessly rehydrates the Profile.
    """
    monkeypatch.setattr(settings, "SUPABASE_AUTH_MIRROR_ENABLED", True)
    sb_uid = str(uuid.uuid4())
    email = f"rehydrate.{uuid.uuid4().hex[:6]}@brand.in"
    password = "CloudPersist123!"

    async def fake_sb_signup(email_clean, password, full_name, phone_clean, store_url, role):
        return sb_uid, {"access_token": "sb-access-123", "refresh_token": "sb-refresh-123"}

    async def fake_sb_verify(email_clean, pw):
        if email_clean == email and pw == password:
            return (
                {
                    "id": sb_uid,
                    "email": email,
                    "user_metadata": {
                        "full_name": "Cloud Rehydrated Founder",
                        "phone": "+919820499887",
                        "store_url": "https://rehydrated.in",
                    },
                },
                {"access_token": "sb-access-456", "refresh_token": "sb-refresh-456"},
            )
        return None, None

    monkeypatch.setattr(auth_endpoints, "_supabase_auth_signup", fake_sb_signup)
    monkeypatch.setattr(auth_endpoints, "_supabase_auth_password_verify", fake_sb_verify)

    reg = await client.post(
        "/api/v1/auth/register-trial",
        json={
            "full_name": "Cloud Rehydrated Founder",
            "email": email,
            "phone": "+91 98204 99887",
            "password": password,
            "store_url": "https://rehydrated.in",
        },
    )
    assert reg.status_code == 201
    reg_json = reg.json()
    assert reg_json["user"]["id"] == sb_uid
    assert reg_json["sb_session"]["access_token"] == "sb-access-123"

    # Simulate ephemeral SQLite container wipe on Render redeploy
    existing = (await db_session.execute(select(Profile).where(Profile.email == email))).scalar_one()
    await db_session.delete(existing)
    await db_session.commit()

    # Wrong password still returns 401
    bad_login = await client.post("/api/v1/auth/login", json={"email": email, "password": "WrongPassword999!"})
    assert bad_login.status_code == 401

    # Valid password rehydrates Profile from Supabase Auth seamlessly!
    good_login = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert good_login.status_code == 200
    good_json = good_login.json()
    assert good_json["user"]["id"] == sb_uid
    assert good_json["user"]["email"] == email
    assert good_json["sb_session"]["access_token"] == "sb-access-456"

