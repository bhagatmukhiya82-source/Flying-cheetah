import logging
from typing import Optional
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("flyingcheetah.errors")

STATUS_CODE_MAP = {
    400: "BAD_REQUEST",
    401: "UNAUTHORIZED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    409: "CONFLICT",
    422: "VALIDATION_ERROR",
    429: "RATE_LIMIT_EXCEEDED",
    500: "INTERNAL_SERVER_ERROR",
    502: "BAD_GATEWAY",
    503: "SERVICE_UNAVAILABLE",
}


class RateLimitExceeded(Exception):
    def __init__(
        self,
        retry_after: int,
        limit: int,
        window_seconds: int,
        detail: str = "Too many requests. Please try again later.",
    ) -> None:
        self.retry_after = max(1, int(retry_after))
        self.limit = int(limit)
        self.window_seconds = int(window_seconds)
        self.detail = detail
        super().__init__(detail)


def error_payload(status_code: int, message: str, code: Optional[str] = None) -> dict:
    resolved_code = code or STATUS_CODE_MAP.get(
        status_code,
        "HTTP_ERROR" if status_code < 500 else "INTERNAL_SERVER_ERROR",
    )
    return {
        "detail": message,
        "error": message,
        "code": resolved_code,
        "status": status_code,
    }


def _extract_http_error_message_and_code(exc: StarletteHTTPException) -> tuple[str, Optional[str]]:
    detail = exc.detail
    if isinstance(detail, dict):
        msg = detail.get("detail") or detail.get("error") or detail.get("message") or str(detail)
        code = detail.get("code")
        return str(msg), str(code) if code else None
    if isinstance(detail, list):
        return "; ".join(str(item) for item in detail), None
    if detail is None:
        return "Request failed", None
    return str(detail), None


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
        message, custom_code = _extract_http_error_message_and_code(exc)
        return JSONResponse(
            status_code=exc.status_code,
            content=error_payload(exc.status_code, message, code=custom_code),
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
        parts = []
        for err in exc.errors():
            loc = [str(part) for part in err.get("loc", ()) if part != "body"]
            field = ".".join(loc) if loc else "request"
            msg = err.get("msg", "Invalid value")
            parts.append(f"{field}: {msg}")
        message = "; ".join(parts) if parts else "Request validation failed."
        return JSONResponse(
            status_code=422,
            content=error_payload(422, message, code="VALIDATION_ERROR"),
        )

    @app.exception_handler(RateLimitExceeded)
    async def rate_limit_exception_handler(_request: Request, exc: RateLimitExceeded) -> JSONResponse:
        headers = {
            "Retry-After": str(exc.retry_after),
            "X-RateLimit-Limit": str(exc.limit),
            "X-RateLimit-Remaining": "0",
        }
        return JSONResponse(
            status_code=429,
            content=error_payload(429, exc.detail, code="RATE_LIMIT_EXCEEDED"),
            headers=headers,
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled exception during request processing", exc_info=exc)
        return JSONResponse(
            status_code=500,
            content=error_payload(
                500,
                "Internal server error. Please try again later.",
                code="INTERNAL_SERVER_ERROR",
            ),
        )
