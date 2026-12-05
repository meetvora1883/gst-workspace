"""Centralised authentication and permission decorators for Flask API endpoints."""

from __future__ import annotations

from functools import wraps
from typing import Any, Callable

from flask import current_app, g, jsonify, request

from src.backend.models.responses import error_payload

APP_SESSION_COOKIE = "gst_ws_session"


def _extract_app_token() -> str:
    tok = request.cookies.get(APP_SESSION_COOKIE) or ""
    if not tok:
        auth_hdr = request.headers.get("X-App-Session", "")
        tok = auth_hdr.strip()
    return tok.strip()


def current_app_user() -> dict[str, Any] | None:
    """Resolve and cache the current authenticated application user on flask.g."""
    if hasattr(g, "_app_user"):
        return g._app_user
    tok = _extract_app_token()
    if not tok:
        g._app_user = None
        return None
    app_auth = current_app.extensions["app_auth_service"]
    user = app_auth.validate_session(tok)
    g._app_user = user
    return user


def require_app_auth(fn: Callable[..., Any]) -> Callable[..., Any]:
    """Require an active, unexpired local application administrator session."""

    @wraps(fn)
    def wrapper(*args: Any, **kwargs: Any):
        user = current_app_user()
        if not user:
            return jsonify(error_payload("Application login is required.", "APP_AUTH_REQUIRED")), 401
        return fn(*args, **kwargs)

    return wrapper


def require_gst_auth(fn: Callable[..., Any]) -> Callable[..., Any]:
    """Require BOTH local application authentication and an active GST Portal session."""

    @wraps(fn)
    def wrapper(*args: Any, **kwargs: Any):
        user = current_app_user()
        if not user:
            return jsonify(error_payload("Application login is required.", "APP_AUTH_REQUIRED")), 401
        sess_svc = current_app.extensions["session_service"]
        if not sess_svc.logged_in:
            return jsonify(error_payload("GST Portal login is required.", "GST_AUTH_REQUIRED")), 401
        return fn(*args, **kwargs)

    return wrapper
