import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Boolean, Integer, DateTime, Text, ForeignKey, JSON, UniqueConstraint
from app.core.database import Base


class InstagramAccount(Base):
    __tablename__ = "instagram_accounts"
    __table_args__ = (
        UniqueConstraint("user_id", "ig_user_id", name="uq_instagram_accounts_user_ig"),
    )

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(36), nullable=False, index=True)
    ig_user_id = Column(String(128), nullable=False, index=True)
    username = Column(String(150), nullable=False)
    account_type = Column(String(50), default="BUSINESS", nullable=False)
    profile_picture_url = Column(String(500), nullable=True)
    access_token = Column(Text, nullable=False)
    token_expires_at = Column(DateTime(timezone=True), nullable=True)
    is_mock = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class IgAutomationRule(Base):
    __tablename__ = "ig_automation_rules"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(36), nullable=False, index=True)
    ig_account_id = Column(String(36), ForeignKey("instagram_accounts.id", ondelete="CASCADE"), nullable=True, index=True)
    name = Column(String(200), nullable=False)
    trigger_type = Column(String(40), nullable=False, index=True)
    media_id = Column(String(128), default="ALL", nullable=False)
    media_caption = Column(String(500), nullable=True)
    keywords = Column(JSON, default=list, nullable=False)
    match_any = Column(Boolean, default=False, nullable=False)
    public_reply_enabled = Column(Boolean, default=True, nullable=False)
    public_reply_text = Column(Text, nullable=True)
    follow_gate_enabled = Column(Boolean, default=False, nullable=False)
    dm_bubble_1 = Column(Text, nullable=False)
    dm_bubble_2 = Column(Text, nullable=True)
    cta_label = Column(String(20), nullable=True)
    checkout_url = Column(String(500), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    trigger_count = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class IgAutomationLog(Base):
    __tablename__ = "ig_automation_logs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(36), nullable=False, index=True)
    rule_id = Column(String(36), ForeignKey("ig_automation_rules.id", ondelete="SET NULL"), nullable=True, index=True)
    ig_account_id = Column(String(36), ForeignKey("instagram_accounts.id", ondelete="SET NULL"), nullable=True)
    sender_id = Column(String(128), nullable=True)
    sender_username = Column(String(150), nullable=True)
    trigger_type = Column(String(40), nullable=True)
    media_id = Column(String(128), nullable=True)
    incoming_text = Column(Text, nullable=True)
    detected_intent = Column(String(100), nullable=True)
    execution_mode = Column(String(50), default="n8n_live", nullable=False)
    status = Column(String(40), default="processed", nullable=False)
    latency_ms = Column(Integer, default=0, nullable=False)
    response_payload = Column(JSON, default=dict, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False, index=True)


class IgDataDeletionRequest(Base):
    __tablename__ = "ig_data_deletion_requests"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    confirmation_code = Column(String(64), unique=True, nullable=False, index=True)
    ig_user_id = Column(String(128), nullable=False, index=True)
    status = Column(String(40), default="completed", nullable=False)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
