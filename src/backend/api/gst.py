"""GST taxpayer profile, filing snapshot, and return period Blueprint."""

from __future__ import annotations

from flask import Blueprint, current_app, jsonify

from src.backend.models.gst import TaxpayerProfile
from src.backend.models.responses import ok_payload
from src.backend.security.permissions import require_app_auth, require_gst_auth


def create_gst_blueprint() -> Blueprint:
    bp = Blueprint("gst_api", __name__)

    @bp.get("/api/gst/profile")
    @require_gst_auth
    def get_profile():
        sess_svc = current_app.extensions["session_service"]
        return jsonify(ok_payload({"profile": TaxpayerProfile.from_ustatus(sess_svc.ustatus).to_dict(), "ustatus": sess_svc.ustatus}))

    @bp.get("/api/gst/snapshot")
    @require_gst_auth
    def get_snapshot():
        sess_svc = current_app.extensions["session_service"]
        return jsonify(ok_payload({"filingsnapshot": sess_svc.filing_snapshot}))

    @bp.get("/api/gst/periods")
    @require_gst_auth
    def get_periods():
        sess_svc = current_app.extensions["session_service"]
        return jsonify(ok_payload({"dropdown": sess_svc.dropdown}))

    @bp.post("/api/gst/refresh-session")
    @require_app_auth
    def refresh_session():
        sess_svc = current_app.extensions["session_service"]
        res = sess_svc.finalize_session()
        return jsonify(res), (200 if res.get("ok") else 401)

    return bp
