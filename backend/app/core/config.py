import os
import json
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, field_validator

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        case_sensitive=True,
        env_file=(
            os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".env"),
            ".env"
        ),
        extra="allow"
    )

    PROJECT_NAME: str = "Flying Cheetah Labs Backend"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"
    
    # Environment
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    
    # CORS (explicit origins only; wildcard "*" is disallowed with allow_credentials=True)
    CORS_ORIGINS: List[str] = [
        "https://flying-cheetah.vercel.app",
        "https://flyingcheetah.agency",
        "https://www.flyingcheetah.agency",
        "http://localhost:8080",
        "http://127.0.0.1:8080",
        "http://localhost:3000",
        "http://localhost:5173",
    ]
    FRONTEND_URL: str = "http://localhost:8080"

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v):
        if isinstance(v, str):
            raw = v.strip()
            if raw.startswith("["):
                try:
                    parsed = json.loads(raw)
                    if isinstance(parsed, list):
                        return [str(o).strip() for o in parsed if str(o).strip() and str(o).strip() != "*"]
                except json.JSONDecodeError:
                    pass
            return [item.strip() for item in raw.split(",") if item.strip() and item.strip() != "*"]
        if isinstance(v, (list, tuple, set)):
            return [str(o).strip() for o in v if str(o).strip() and str(o).strip() != "*"]
        return v
    
    # Security & JWT
    SECRET_KEY: str = "flying_cheetah_super_secure_jwt_secret_key_2026_mumbai_d2c_ai"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7 # 7 days
    
    # Admin Credentials
    OFFICIAL_ADMIN_EMAIL: str = "flyingcheetah.agency@gmail.com"
    ADMIN_EMAILS: List[str] = [
        "flyingcheetah.agency@gmail.com",
        "bhagatmukhiya@gmail.com",
        "yashgaikwad@gmail.com"
    ]
    
    # Database
    # Defaults to SQLite async for local development & automated test execution
    # Set to PostgreSQL asyncpg connection string in production (Supabase)
    DATABASE_URL: str = "sqlite+aiosqlite:///./flying_cheetah.db"
    
    # Supabase Credentials
    SUPABASE_URL: str = "https://txqtkpxdyoatzdgkcsry.supabase.co"
    SUPABASE_ANON_KEY: str = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR4cXRrcHhkeW9hdHpkZ2tjc3J5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI4Mzk5NDksImV4cCI6MjEwODQxNTk0OX0.TuGGpGZKHOhvkcpv02W_R-2wwuXykBTdL1iXa9G1qFE"
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_SECRET: str = ""
    SUPABASE_AUTH_MIRROR_ENABLED: bool = True

    # Google OAuth (Public Client ID for GIS Token / ID Token Verification)
    GOOGLE_CLIENT_ID: str = "327094732143-91fk2tqsa84evqertqabv1r0v93g2ris.apps.googleusercontent.com"

    # Rate Limiting & Proxy Trust
    RATE_LIMIT_ENABLED: bool = True
    TRUST_PROXY_HEADERS: bool = True
    
    # Redis & Task Queue
    REDIS_URL: str = "redis://localhost:6379/0"
    
    # Meta WhatsApp Cloud API v21.0
    META_GRAPH_VERSION: str = "v21.0"
    META_WA_TOKEN: str = "MOCK_META_WA_TOKEN"
    META_PHONE_NUMBER_ID: str = "MOCK_PHONE_ID_100234"
    META_WABA_ID: str = "MOCK_WABA_ID_98765"
    META_WEBHOOK_VERIFY_TOKEN: str = "flying_cheetah_verify_token_2026"
    META_APP_SECRET: str = "mock_meta_app_secret_abc123"
    
    # Instagram Graph API & Business Login OAuth
    META_IG_ACCOUNT_ID: str = "MOCK_IG_ACCOUNT_998877"
    INSTAGRAM_APP_ID: str = ""
    INSTAGRAM_APP_SECRET: str = ""
    INSTAGRAM_REDIRECT_URI: str = "http://localhost:8000/api/v1/auth/instagram/callback"
    INSTAGRAM_ACCESS_TOKEN: str = ""
    INSTAGRAM_ACCOUNT_ID: str = "mock_ig_account_id_5544"
    
    # Hyperlocal Courier APIs (Borzo & Porter)
    BORZO_AUTH_TOKEN: str = "MOCK_BORZO_AUTH_TOKEN"
    BORZO_API_URL: str = "https://robot-in.borzodelivery.com/api/business/1.8"
    PORTER_API_KEY: str = "MOCK_PORTER_API_KEY"
    
    # Voice AI Pipeline (Twilio / Exotel / Deepgram / ElevenLabs)
    TWILIO_ACCOUNT_SID: str = "MOCK_TWILIO_ACCOUNT_SID"
    TWILIO_AUTH_TOKEN: str = "MOCK_TWILIO_AUTH_TOKEN"
    TWILIO_CALLER_NUMBER: str = "+919876543210"
    OPENAI_API_KEY: str = "MOCK_OPENAI_API_KEY"
    ELEVENLABS_API_KEY: str = "MOCK_ELEVENLABS_API_KEY"
    
    # Razorpay Payment Gateway & Direct Bank UPI Payouts
    RAZORPAY_KEY_ID: str = "rzp_test_flying_cheetah_2026"
    RAZORPAY_KEY_SECRET: str = "mock_rzp_secret_key_8899"
    MERCHANT_UPI_ID: str = ""
    MERCHANT_PAYEE_NAME: str = "Flying Cheetah Automation"
    FREE_TRIAL_DAYS: int = 7
    
    # n8n Automation Webhooks (24/7 Cloud n8n on Railway)
    N8N_WEBHOOK_URL: str = "https://flying-cheetah-production.up.railway.app/webhook/fc-website-inbound"
    N8N_WEBSITE_WEBHOOK_URL: str = "https://flying-cheetah-production.up.railway.app/webhook/fc-website-inbound"
    N8N_IG_WEBHOOK_URL: str = "https://flying-cheetah-production.up.railway.app/webhook/ig-human-automation"
    N8N_OFFICIAL_IG_WEBHOOK_URL: str = "https://flying-cheetah-production.up.railway.app/webhook/fc-official-ig"
    
    # Email SMTP / Resend
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = "flyingcheetah.agency@gmail.com"
    SMTP_PASSWORD: str = ""
    SMTP_FROM_NAME: str = "Flying Cheetah Security"

settings = Settings()
