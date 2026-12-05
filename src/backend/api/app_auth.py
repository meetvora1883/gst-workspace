"""Local application authentication and centralised auth status API Blueprint."""

from __future__ import annotations

from flask import Blueprint, current_app, jsonify, make_response, request

from src.backend.models.responses import error_payload, ok_payload
from src.backend.security.permissions import APP_SESSION_COOKIE, current_app_user, require_app_auth


def create_app_auth_blueprint() -> Blueprint:
    bp = Blueprint("app_auth_api", __name__)

    @bp.get("/api/auth/status")
    def auth_status():
        """Single authoritative source of truth for App + GST auth state and permissions."""
        user = current_app_user()
        if not user:
            return jsonify(
                ok_payload(
                    {
                        "app_authenticated": False,
                        "app_user": None,
                        "gst_authenticated": False,
                        "active_client": None,
                        "logged_in": False,
                        "permissions": {
                            "can_access_clients": False,
                            "can_access_gst_login": False,
                            "can_access_dashboard": False,
                            "can_access_gstr3b": False,
                            "can_access_gstr2b": False,
                            "can_access_settings": False,
                        },
                    }
                )
            )

        sess_svc = current_app.extensions["session_service"]
        client_svc = current_app.extensions["client_service"]
        gst_ok = bool(sess_svc.logged_in)
        active_client = sess_svc.active_client or client_svc.get_active_client()

        payload = {
            "app_authenticated": True,
            "app_user": user,
            "gst_authenticated": gst_ok,
            "active_client": active_client,
            "permissions": {
                "can_access_clients": True,
                "can_access_gst_login": True,
                "can_access_dashboard": gst_ok,
                "can_access_gstr3b": gst_ok,
                "can_access_gstr2b": gst_ok,
                "can_access_settings": True,
            },
        }
        if gst_ok:
            payload["logged_in"] = True
            payload["ustatus"] = sess_svc.ustatus
            payload["has_gstr3b"] = sess_svc.last_gstr3b_bundle is not None
            payload["has_gstr2b"] = sess_svc.last_gstr2b_bundle is not None
        else:
            payload["logged_in"] = False
        return jsonify(ok_payload(payload))

    @bp.post("/api/app-auth/login")
    def app_login():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return jsonify(error_payload("JSON object body is required.", "BAD_REQUEST")), 400
        app_auth = current_app.extensions["app_auth_service"]
        res = app_auth.login(body.get("username"), body.get("password"))
        if not res.get("ok"):
            return jsonify(error_payload(res.get("error") or "Invalid credentials.", "APP_AUTH_FAILED")), 401

        cfg = current_app.config["APP_CONFIG"]
        resp = make_response(jsonify(ok_payload({"user": res["user"], "expires_at": res["expires_at"]})), 200)
        resp.set_cookie(
            APP_SESSION_COOKIE,
            res["token"],
            max_age=cfg.app_session_ttl_minutes * 60,
            httponly=True,
            samesite="Lax",
            path="/",
        )
        return resp

    @bp.post("/api/app-auth/logout")
    def app_logout():
        tok = request.cookies.get(APP_SESSION_COOKIE) or request.headers.get("X-App-Session", "")
        current_app.extensions["app_auth_service"].logout(tok)
        current_app.extensions["auth_service"].logout()
        resp = make_response(jsonify(ok_payload()), 200)
        resp.delete_cookie(APP_SESSION_COOKIE, path="/")
        return resp

    @bp.post("/api/app-auth/change-credentials")
    @require_app_auth
    def change_credentials():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return jsonify(error_payload("JSON object body is required.", "BAD_REQUEST")), 400
        user = current_app_user()
        assert user is not None
        app_auth = current_app.extensions["app_auth_service"]
        updated = app_auth.change_credentials(
            int(user["id"]),
            body.get("current_password"),
            body.get("new_username"),
            body.get("new_password"),
        )
        return jsonify(ok_payload({"user": updated}))

    return bp
