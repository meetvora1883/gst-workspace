"""Authentication API Blueprint."""

from __future__ import annotations

from flask import Blueprint, Response, current_app, jsonify, request

from src.backend.models.responses import error_payload, ok_payload
from src.backend.security.permissions import require_app_auth


def create_auth_blueprint() -> Blueprint:
    bp = Blueprint("auth_api", __name__)

    @bp.get("/api/captcha")
    @require_app_auth
    def get_captcha():
        auth_svc = current_app.extensions["auth_service"]
        img_bytes, ctype = auth_svc.fetch_captcha()
        return Response(img_bytes, status=200, mimetype=ctype)

    @bp.post("/api/login")
    @require_app_auth
    def post_login():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return jsonify(error_payload("JSON object body is required.", "BAD_REQUEST")), 400
        auth_svc = current_app.extensions["auth_service"]
        client_id = body.get("client_id")
        if client_id is not None and str(client_id).strip() != "":
            client_svc = current_app.extensions["client_service"]
            res = auth_svc.login_with_client(client_svc, int(client_id), body.get("captcha"))
        else:
            res = auth_svc.login(body.get("username"), body.get("password"), body.get("captcha"))
        status = 200 if res.get("ok") else 401
        return jsonify(res), status

    @bp.post("/api/set-cookies")
    @require_app_auth
    def post_set_cookies():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return jsonify(error_payload("JSON object body is required.", "BAD_REQUEST")), 400
        auth_svc = current_app.extensions["auth_service"]
        res = auth_svc.import_cookies(body.get("cookie"))
        status = 200 if res.get("ok") else 401
        return jsonify(res), status

    @bp.post("/api/logout")
    @require_app_auth
    def post_logout():
        auth_svc = current_app.extensions["auth_service"]
        auth_svc.logout()
        return jsonify(ok_payload())

    @bp.get("/api/session")
    @require_app_auth
    def get_session():
        sess_svc = current_app.extensions["session_service"]
        return jsonify(ok_payload(sess_svc.status_snapshot()))

    return bp
