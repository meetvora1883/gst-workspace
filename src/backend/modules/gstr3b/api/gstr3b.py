"""GSTR-3B single-period and bulk retrieval API Blueprint."""

from __future__ import annotations

from pathlib import Path

from flask import Blueprint, current_app, jsonify, request

from src.backend.models.responses import ok_payload
from src.backend.security.permissions import require_gst_auth
from src.backend.utils.validators import expand_period_range


def create_gstr3b_blueprint() -> Blueprint:
    bp = Blueprint("gstr3b_api", __name__)

    @bp.get("/api/gstr3b")
    @require_gst_auth
    def get_gstr3b():
        rtn_prd = request.args.get("rtn_prd", "")
        gstr3b_svc = current_app.extensions["gstr3b_service"]
        bundle = gstr3b_svc.fetch_gstr3b(rtn_prd)
        return jsonify(bundle)

    @bp.post("/api/gstr3b/bulk-range")
    @require_gst_auth
    def bulk_range():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        raw_periods = expand_period_range(body.get("from_prd"), body.get("to_prd"))
        sess_svc = current_app.extensions["session_service"]
        periods = sess_svc.filter_gstr3b_periods(raw_periods)
        if not periods:
            raise ValueError("No applicable GSTR-3B return periods found in the selected range.")
        return jsonify(ok_payload({"periods": periods}))

    @bp.post("/api/gstr3b/choose-folder")
    @require_gst_auth
    def choose_folder():
        """Open native Windows folder picker dialog as fallback when showDirectoryPicker is unavailable."""
        import tkinter as tk
        from tkinter import filedialog

        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        try:
            folder = filedialog.askdirectory(title="Select Folder for Bulk GSTR-3B PDFs")
        finally:
            root.destroy()
        if not folder:
            return jsonify(ok_payload({"cancelled": True, "folder": ""}))
        return jsonify(ok_payload({"cancelled": False, "folder": folder}))

    @bp.post("/api/gstr3b/bulk-save")
    @require_gst_auth
    def bulk_save():
        """Fetch, generate PDF, and save directly into a user-selected folder."""
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        folder_raw = str(body.get("folder") or "").strip()
        if not folder_raw:
            raise ValueError("Destination folder is required.")
        dest_dir = Path(folder_raw).resolve()
        if not dest_dir.is_dir():
            raise ValueError("Selected destination folder does not exist.")

        raw_periods = expand_period_range(body.get("from_prd"), body.get("to_prd"))
        sess_svc = current_app.extensions["session_service"]
        periods = sess_svc.filter_gstr3b_periods(raw_periods)
        if not periods:
            raise ValueError("No applicable GSTR-3B return periods found in the selected range.")
        gstr3b_svc = current_app.extensions["gstr3b_service"]
        pdf_svc = current_app.extensions["pdf_service"]

        saved: list[dict[str, str]] = []
        errors: list[dict[str, str]] = []
        for prd in periods:
            try:
                bundle = gstr3b_svc.fetch_gstr3b(prd)
                pdf_bytes, filename = pdf_svc.generate_pdf_from_bundle(bundle, save_export=True)
                target = dest_dir / filename
                target.write_bytes(pdf_bytes)
                saved.append({"period": prd, "filename": filename, "path": str(target)})
            except PermissionError:
                raise
            except Exception as exc:
                errors.append({"period": prd, "error": str(exc)})

        return jsonify(ok_payload({"saved": saved, "errors": errors, "folder": str(dest_dir)}))

    return bp
