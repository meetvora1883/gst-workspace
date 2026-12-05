"""Security helpers: filename sanitization, response inspection, HTTP headers."""

from __future__ import annotations

import re
from typing import Any

import requests
from flask import Response

SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9_-]+")


def sanitize_filename_part(value: str | None, fallback: str = "NA") -> str:
    """Sanitize untrusted values for Content-Disposition filenames."""
    cleaned = SAFE_NAME_RE.sub("_", (value or "").strip()).strip("_")
    return cleaned or fallback


def is_access_denied(resp: requests.Response) -> bool:
    """Detect GST portal Access Denied HTML or HTTP 401/403 responses."""
    if resp.status_code in (401, 403):
        return True
    ctype = (resp.headers.get("Content-Type") or "").lower()
    text = resp.text or ""
    if "html" in ctype or text.lstrip().startswith("<"):
        return "Access Denied" in text
    return False


def safe_json(resp: requests.Response, label: str) -> dict[str, Any]:
    """Validate HTTP status, Access Denied pages, and JSON structure."""
    if is_access_denied(resp):
        raise PermissionError(f"GST Portal returned Access Denied on {label}.")
    if resp.status_code >= 400:
        raise RuntimeError(f"GST Portal HTTP {resp.status_code} on {label}.")
    try:
        data = resp.json()
    except ValueError as exc:
        raise RuntimeError(f"Invalid JSON response from {label}.") from exc
    if not isinstance(data, dict):
        raise RuntimeError(f"Unexpected JSON payload type from {label}.")
    return data


def apply_security_headers(response: Response, allow_frame: bool = False) -> Response:
    """Apply baseline security headers to Flask HTTP responses."""
    response.headers.setdefault("Cache-Control", "no-store")
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN" if allow_frame else "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    return response
