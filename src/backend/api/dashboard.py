"""Dashboard and UI index Blueprint."""

from __future__ import annotations

from flask import Blueprint, current_app, jsonify, render_template, request

from src.backend.models.responses import ok_payload
from src.backend.security.permissions import current_app_user, require_gst_auth


def _is_tds_user(ustatus: dict | None, dropdown: dict | None) -> bool:
    u = ustatus or {}
    ut = str(u.get("utype") or u.get("regType") or "").strip().upper()
    dd_ut = str(((dropdown or {}).get("data") or {}).get("user_type") or "").strip().upper()
    return ut == "TD" or dd_ut == "TD"


def _resolve_initial_view(path: str, app_ok: bool, gst_ok: bool, is_tds: bool = False) -> str:
    p = (path or "/").rstrip("/") or "/"
    route_map = {
        "/login": "app-login",
        "/gst-login": "auth",
        "/clients": "clients",
        "/dashboard": "dashboard",
        "/gstr3b": "gstr3b",
        "/gstr2b": "gstr2b",
        "/gstr1": "gstr1",
        "/gstr7": "gstr7",
        "/settings": "settings",
    }
    req = route_map.get(p, "")
    if not app_ok:
        return "app-login"
    if not gst_ok:
        return req if req in {"clients", "settings", "auth"} else "auth"
    if not req or req == "app-login":
        return "dashboard"
    if is_tds and req in {"gstr3b", "gstr2b", "gstr1"}:
        return "gstr7"
    if not is_tds and req == "gstr7":
        return "dashboard"
    return req


def create_dashboard_blueprint() -> Blueprint:
    bp = Blueprint("dashboard_api", __name__)

    @bp.get("/")
    @bp.get("/login")
    @bp.get("/gst-login")
    @bp.get("/dashboard")
    @bp.get("/clients")
    @bp.get("/gstr3b")
    @bp.get("/gstr2b")
    @bp.get("/gstr1")
    @bp.get("/gstr7")
    @bp.get("/settings")
    def index():
        user = current_app_user()
        app_ok = user is not None
        sess_svc = current_app.extensions["session_service"]
        client_svc = current_app.extensions["client_service"]
        gst_ok = bool(app_ok and sess_svc.logged_in)
        active_client = (sess_svc.active_client or client_svc.get_active_client()) if app_ok else None
        is_tds = bool(gst_ok and _is_tds_user(sess_svc.ustatus, sess_svc.dropdown))
        initial_auth = {
            "app_authenticated": app_ok,
            "app_user": user,
            "gst_authenticated": gst_ok,
            "is_tds": is_tds,
            "active_client": active_client,
            "ustatus": sess_svc.ustatus if gst_ok else None,
            "dropdown": sess_svc.dropdown if gst_ok else None,
            "initial_view": _resolve_initial_view(request.path, app_ok, gst_ok, is_tds=is_tds),
        }
        return render_template("index.html", initial_auth=initial_auth)

    @bp.get("/api/dashboard")
    @require_gst_auth
    def get_dashboard():
        sess_svc = current_app.extensions["session_service"]
        snap = sess_svc.status_snapshot()
        return jsonify(
            ok_payload(
                snap,
                has_gstr3b=sess_svc.last_gstr3b_bundle is not None,
                last_gstr3b=sess_svc.last_gstr3b_bundle,
            )
        )

    return bp
