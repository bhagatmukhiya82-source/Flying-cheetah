import math
import threading
import time
from collections import defaultdict, deque
from typing import Callable, Optional
from fastapi import Request

from app.core.config import settings
from app.core.errors import RateLimitExceeded


class SlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check_and_increment(
        self,
        key: str,
        max_requests: int,
        window_seconds: int,
    ) -> tuple[bool, int, int]:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= max_requests:
                oldest = bucket[0]
                retry_after = max(1, math.ceil(window_seconds - (now - oldest)))
                return False, retry_after, 0

            bucket.append(now)
            remaining = max(0, max_requests - len(bucket))
            return True, 0, remaining

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


_limiter = SlidingWindowRateLimiter()


def reset_rate_limiter() -> None:
    _limiter.reset()


def get_client_ip(request: Request) -> str:
    if getattr(settings, "TRUST_PROXY_HEADERS", True):
        xff = request.headers.get("x-forwarded-for")
        if xff:
            first_ip = xff.split(",")[0].strip()
            if first_ip:
                return first_ip
        xri = request.headers.get("x-real-ip")
        if xri and xri.strip():
            return xri.strip()

    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def rate_limit(
    scope: str,
    max_requests: int,
    window_seconds: int = 60,
    detail: Optional[str] = None,
) -> Callable[[Request], None]:
    async def _rate_limit_dependency(request: Request) -> None:
        if not getattr(settings, "RATE_LIMIT_ENABLED", True):
            return
        client_ip = get_client_ip(request)
        bucket_key = f"{scope}:{client_ip}"
        allowed, retry_after, _remaining = _limiter.check_and_increment(
            bucket_key,
            max_requests=max_requests,
            window_seconds=window_seconds,
        )
        if not allowed:
            raise RateLimitExceeded(
                retry_after=retry_after,
                limit=max_requests,
                window_seconds=window_seconds,
                detail=detail
                or f"Rate limit exceeded for {scope}. Please retry after {retry_after} seconds.",
            )

    return _rate_limit_dependency
