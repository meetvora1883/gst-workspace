"""Flask error handlers and security response middleware."""

from __future__ import annotations

from flask import Flask, Response, current_app, jsonify, request

from src.backend.models.responses import error_payload
from src.backend.security.permissions import current_app_user
from src.backend.utils.logger import get_logger
from src.backend.utils.security import apply_security_headers

LOGGER = get_logger("gst_workspace.errors")


def register_middleware(app: Flask) -> None:
    """Attach security headers and uniform JSON error handlers."""

    @app.after_request
    def _add_headers(response: Response) -> Response:
        allow_frame = request.path == "/api/gstr3b/download" and request.args.get("format") == "html"
        return apply_security_headers(response, allow_frame=allow_frame)

    @app.errorhandler(ValueError)
    def _handle_value_error(exc: ValueError):
        return jsonify(error_payload(str(exc), "BAD_REQUEST")), 400

    @app.errorhandler(PermissionError)
    def _handle_permission_error(exc: PermissionError):
        user = current_app_user()
        sess_svc = current_app.extensions.get("session_service")
        if not user:
            code = "APP_AUTH_REQUIRED"
        else:
            if sess_svc is not None and sess_svc.logged_in:
                sess_svc.invalidate()
            code = "GST_AUTH_REQUIRED"
        return jsonify(error_payload(str(exc), code)), 401

    @app.errorhandler(413)
    def _handle_too_large(_exc: Exception):
        return jsonify(error_payload("Uploaded payload exceeds maximum allowed size.", "PAYLOAD_TOO_LARGE")), 413

    @app.errorhandler(404)
    def _handle_not_found(_exc: Exception):
        if request.path.startswith("/api/"):
            return jsonify(error_payload("Endpoint not found.", "NOT_FOUND")), 404
        return jsonify(error_payload("Resource not found.", "NOT_FOUND")), 404

    @app.errorhandler(Exception)
    def _handle_unexpected(exc: Exception):
        LOGGER.warning("Unhandled request error on %s: %s", request.path, exc)
        return jsonify(error_payload(str(exc), "BAD_GATEWAY")), 502
