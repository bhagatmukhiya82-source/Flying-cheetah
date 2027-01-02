import pytest
import pytest_asyncio
from typing import AsyncGenerator
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

import app.models  # noqa: F401 - ensure all SQLAlchemy models are registered on Base.metadata
from app.main import app
from app.core.database import Base, get_db
from app.core.security import create_access_token
from app.core.config import settings
from app.core.rate_limit import reset_rate_limiter

# Test in-memory / temporary SQLite database
TEST_DB_URL = "sqlite+aiosqlite:///:memory:"


@pytest.fixture(autouse=True)
def mock_external_services(monkeypatch):
    monkeypatch.setattr(settings, "META_WA_TOKEN", "MOCK_META_WA_TOKEN")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "mock_test_password")
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)
    monkeypatch.setattr(settings, "SUPABASE_AUTH_MIRROR_ENABLED", False)
    monkeypatch.setattr(settings, "N8N_WEBHOOK_URL", "")
    monkeypatch.setattr(settings, "N8N_WEBSITE_WEBHOOK_URL", "")
    reset_rate_limiter()

    # Mock email service so automated tests never send real emails or trigger mailer-daemon bounces
    from app.services.email_service import email_service

    async def mock_send_otp(*args, **kwargs):
        return True

    monkeypatch.setattr(email_service, "send_otp_email", mock_send_otp)

    yield
    reset_rate_limiter()


test_engine = create_async_engine(TEST_DB_URL, echo=False)
TestingSessionLocal = async_sessionmaker(bind=test_engine, class_=AsyncSession, expire_on_commit=False)


@pytest_asyncio.fixture(scope="session")
async def prepare_database():
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest_asyncio.fixture
async def db_session(prepare_database) -> AsyncGenerator[AsyncSession, None]:
    async with TestingSessionLocal() as session:
        yield session


@pytest_asyncio.fixture
async def client(db_session: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.fixture
def admin_token() -> str:
    return create_access_token(
        subject="admin-test-id",
        extra_claims={
            "email": "flyingcheetah.agency@gmail.com",
            "role": "admin",
            "full_name": "Agency Administrator",
        },
    )


@pytest.fixture
def client_token() -> str:
    return create_access_token(
        subject="client-test-id",
        extra_claims={
            "email": "client@example.com",
            "role": "client",
            "full_name": "Test Client",
        },
    )
