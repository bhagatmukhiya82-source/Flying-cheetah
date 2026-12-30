from datetime import datetime
from typing import List, Optional, Literal, Any, Dict
from urllib.parse import urlparse
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

TriggerType = Literal[
    "reel_comment",
    "post_comment",
    "story_mention",
    "direct_dm",
    "follow_gate",
]

ALLOWED_TRIGGER_TYPES = {
    "reel_comment",
    "post_comment",
    "story_mention",
    "direct_dm",
    "follow_gate",
}


def _validate_https_url(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    lower = cleaned.lower()
    if lower.startswith(("javascript:", "data:", "vbscript:", "file:")):
        raise ValueError("checkout_url must use https:// (unsafe scheme rejected)")
    parsed = urlparse(cleaned)
    if parsed.scheme != "https":
        raise ValueError("checkout_url must be a valid https:// URL")
    host = (parsed.hostname or "").lower()
    if not host or host in {"localhost", "127.0.0.1", "0.0.0.0", "::1"} or host.endswith(".local"):
        raise ValueError("checkout_url must point to a public HTTPS host")
    return cleaned


class InstagramAccountOut(BaseModel):
    id: str
    user_id: str
    ig_user_id: str
    username: str
    account_type: str
    profile_picture_url: Optional[str] = None
    token_expires_at: Optional[datetime] = None
    is_mock: bool = False
    is_active: bool = True
    mode: str = "fallback"
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class InstagramMediaItem(BaseModel):
    id: str
    media_type: str
    caption: str
    media_url: str
    thumbnail_url: str
    permalink: str
    timestamp: str
    likes_count: int = 0
    comments_count: int = 0


class InstagramMediaResponse(BaseModel):
    mode: str
    connected: bool
    account_username: Optional[str] = None
    items: List[InstagramMediaItem]


class IgAutomationRuleCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    trigger_type: TriggerType
    media_id: str = Field(default="ALL", min_length=1, max_length=128)
    media_caption: Optional[str] = Field(default=None, max_length=500)
    keywords: List[str] = Field(default_factory=list)
    match_any: bool = False
    public_reply_enabled: bool = True
    public_reply_text: Optional[str] = Field(default=None, max_length=500)
    follow_gate_enabled: bool = False
    dm_bubble_1: str = Field(..., min_length=1, max_length=1000)
    dm_bubble_2: Optional[str] = Field(default=None, max_length=1000)
    cta_label: Optional[str] = Field(default=None, max_length=20)
    checkout_url: Optional[str] = Field(default=None, max_length=500)
    is_active: bool = True

    @field_validator("keywords", mode="before")
    @classmethod
    def normalize_keywords(cls, v: Any) -> List[str]:
        if v is None:
            return []
        if isinstance(v, str):
            items = [k.strip() for k in v.split(",")]
        elif isinstance(v, list):
            items = [str(k).strip() for k in v]
        else:
            raise ValueError("keywords must be a list of strings")
        deduped: List[str] = []
        seen = set()
        for item in items:
            if item and item.lower() not in seen:
                seen.add(item.lower())
                deduped.append(item[:60])
        return deduped[:25]

    @field_validator("checkout_url")
    @classmethod
    def validate_checkout_url(cls, v: Optional[str]) -> Optional[str]:
        return _validate_https_url(v)

    @field_validator("cta_label")
    @classmethod
    def validate_cta_label(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        if len(cleaned) > 20:
            raise ValueError("cta_label must be at most 20 characters (Meta button limit)")
        return cleaned

    @model_validator(mode="after")
    def validate_meta_lengths(self):
        max_len = 640 if self.checkout_url else 1000
        if len(self.dm_bubble_1.strip()) == 0:
            raise ValueError("dm_bubble_1 cannot be empty")
        if len(self.dm_bubble_1) > max_len:
            raise ValueError(f"dm_bubble_1 must be <= {max_len} characters")
        if self.dm_bubble_2 and len(self.dm_bubble_2) > max_len:
            raise ValueError(f"dm_bubble_2 must be <= {max_len} characters")
        if not self.match_any and self.trigger_type in {"reel_comment", "post_comment", "direct_dm"} and len(self.keywords) == 0:
            # Automatically default to match_any=True only if explicitly requested; otherwise require keywords or match_any
            raise ValueError("Provide at least one trigger keyword or enable match_any")
        return self


class IgAutomationRuleUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    trigger_type: Optional[TriggerType] = None
    media_id: Optional[str] = Field(default=None, min_length=1, max_length=128)
    media_caption: Optional[str] = Field(default=None, max_length=500)
    keywords: Optional[List[str]] = None
    match_any: Optional[bool] = None
    public_reply_enabled: Optional[bool] = None
    public_reply_text: Optional[str] = Field(default=None, max_length=500)
    follow_gate_enabled: Optional[bool] = None
    dm_bubble_1: Optional[str] = Field(default=None, min_length=1, max_length=1000)
    dm_bubble_2: Optional[str] = Field(default=None, max_length=1000)
    cta_label: Optional[str] = Field(default=None, max_length=20)
    checkout_url: Optional[str] = Field(default=None, max_length=500)
    is_active: Optional[bool] = None

    @field_validator("keywords", mode="before")
    @classmethod
    def normalize_keywords(cls, v: Any) -> Optional[List[str]]:
        if v is None:
            return None
        if isinstance(v, str):
            items = [k.strip() for k in v.split(",")]
        elif isinstance(v, list):
            items = [str(k).strip() for k in v]
        else:
            raise ValueError("keywords must be a list of strings")
        deduped: List[str] = []
        seen = set()
        for item in items:
            if item and item.lower() not in seen:
                seen.add(item.lower())
                deduped.append(item[:60])
        return deduped[:25]

    @field_validator("checkout_url")
    @classmethod
    def validate_checkout_url(cls, v: Optional[str]) -> Optional[str]:
        return _validate_https_url(v)

    @field_validator("cta_label")
    @classmethod
    def validate_cta_label(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        if len(cleaned) > 20:
            raise ValueError("cta_label must be at most 20 characters (Meta button limit)")
        return cleaned

    @model_validator(mode="after")
    def validate_meta_lengths(self):
        max_len = 640 if self.checkout_url else 1000
        if self.dm_bubble_1 is not None and len(self.dm_bubble_1) > max_len:
            raise ValueError(f"dm_bubble_1 must be <= {max_len} characters")
        if self.dm_bubble_2 is not None and len(self.dm_bubble_2) > max_len:
            raise ValueError(f"dm_bubble_2 must be <= {max_len} characters")
        return self


class IgAutomationRuleOut(BaseModel):
    id: str
    user_id: str
    ig_account_id: Optional[str] = None
    name: str
    trigger_type: str
    media_id: str
    media_caption: Optional[str] = None
    keywords: List[str] = Field(default_factory=list)
    match_any: bool = False
    public_reply_enabled: bool = True
    public_reply_text: Optional[str] = None
    follow_gate_enabled: bool = False
    dm_bubble_1: str
    dm_bubble_2: Optional[str] = None
    cta_label: Optional[str] = None
    checkout_url: Optional[str] = None
    is_active: bool = True
    trigger_count: int = 0
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class IgAutomationLogOut(BaseModel):
    id: str
    user_id: str
    rule_id: Optional[str] = None
    ig_account_id: Optional[str] = None
    sender_id: Optional[str] = None
    sender_username: Optional[str] = None
    trigger_type: Optional[str] = None
    media_id: Optional[str] = None
    incoming_text: Optional[str] = None
    detected_intent: Optional[str] = None
    execution_mode: str
    status: str
    latency_ms: int = 0
    response_payload: Dict[str, Any] = Field(default_factory=dict)
    created_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)
