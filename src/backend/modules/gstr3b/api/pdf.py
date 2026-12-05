"""PDF Center and GSTR-3B download API Blueprint."""

from __future__ import annotations

import json

from flask import Blueprint, Response, current_app, request

from src.backend.security.permissions import require_gst_auth
from src.backend.utils.security import sanitize_filename_part


def create_pdf_blueprint() -> Blueprint:
    bp = Blueprint("pdf_api", __name__)

    @bp.get("/api/gstr3b/filed-pdf")
    @require_gst_auth
    def get_filed_pdf():
        rtn_prd = request.args.get("rtn_prd", "")
        gstr3b_svc = current_app.extensions["gstr3b_service"]
        pdf_svc = current_app.extensions["pdf_service"]
        bundle = gstr3b_svc.fetch_gstr3b(rtn_prd)
        pdf_bytes, filename = pdf_svc.generate_pdf_from_bundle(bundle, save_export=True)
        return Response(
            pdf_bytes,
            status=200,
            mimetype="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @bp.get("/api/gstr3b/download")
    @require_gst_auth
    def download_gstr3b():
        rtn_prd = request.args.get("rtn_prd", "")
        fmt = (request.args.get("format") or "json").strip().lower()
        if fmt not in ("json", "html"):
            raise ValueError("Unsupported format. Use json or html.")

        gstr3b_svc = current_app.extensions["gstr3b_service"]
        pdf_svc = current_app.extensions["pdf_service"]
        bundle = gstr3b_svc.fetch_gstr3b(rtn_prd)
        gstin = sanitize_filename_part(bundle.get("gstin"), "GSTIN")
        period = sanitize_filename_part(bundle.get("rtn_prd"), "PERIOD")

        if fmt == "html":
            doc = pdf_svc.render_html(bundle)
            return Response(doc, status=200, mimetype="text/html")

        raw = json.dumps(bundle, indent=2)
        return Response(
            raw,
            status=200,
            mimetype="application/json",
            headers={"Content-Disposition": f'attachment; filename="GSTR3B_{gstin}_{period}.json"'},
        )

    return bp
