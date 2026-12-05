"""GSTR-7 retrieval, deductee lookup, PDF/Excel/JSON export, and bulk save API Blueprint."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path

from flask import Blueprint, Response, current_app, jsonify, request

from src.backend.models.responses import ok_payload
from src.backend.security.permissions import require_gst_auth
from src.backend.utils.security import sanitize_filename_part
from src.backend.utils.validators import expand_period_range


def create_gstr7_blueprint() -> Blueprint:
    bp = Blueprint("gstr7_api", __name__)

    @bp.get("/api/gstr7")
    @require_gst_auth
    def get_gstr7():
        rtn_prd = request.args.get("rtn_prd", "")
        svc = current_app.extensions["gstr7_service"]
        bundle = svc.fetch_gstr7(rtn_prd)
        return jsonify(ok_payload(bundle))

    @bp.get("/api/gstr7/deductee")
    @require_gst_auth
    def get_deductee():
        ctin = request.args.get("ctin", "")
        svc = current_app.extensions["gstr7_service"]
        return jsonify(ok_payload({"deductee": svc.fetch_deductee_detail(ctin)}))

    @bp.get("/api/gstr7/deductees/suggest")
    @require_gst_auth
    def suggest_deductees():
        q = request.args.get("q", "")
        svc = current_app.extensions["gstr7_service"]
        return jsonify(ok_payload({"items": svc.suggest_deductees(q)}))

    @bp.post("/api/gstr7/tds/save")
    @require_gst_auth
    def save_tds_voucher():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        svc = current_app.extensions["gstr7_service"]
        result = svc.save_tds_voucher(body)
        return jsonify(ok_payload(result))

    @bp.post("/api/gstr7/tds/delete")
    @require_gst_auth
    def delete_tds_voucher():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        svc = current_app.extensions["gstr7_service"]
        result = svc.delete_tds_voucher(body)
        return jsonify(ok_payload(result))

    @bp.get("/api/gstr7/pdf")
    @require_gst_auth
    def download_pdf():
        rtn_prd = request.args.get("rtn_prd", "")
        svc = current_app.extensions["gstr7_service"]
        exp = current_app.extensions["gstr7_export_service"]
        bundle = svc.fetch_gstr7(rtn_prd)
        pdf_bytes, filename = exp.generate_summary_pdf(bundle, save_export=True)
        return Response(
            pdf_bytes, status=200, mimetype="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @bp.get("/api/gstr7/excel")
    @require_gst_auth
    def download_excel():
        rtn_prd = request.args.get("rtn_prd", "")
        svc = current_app.extensions["gstr7_service"]
        exp = current_app.extensions["gstr7_export_service"]
        bundle = svc.fetch_gstr7(rtn_prd)
        xlsx_bytes, filename = exp.generate_details_excel(bundle, save_export=True)
        return Response(
            xlsx_bytes, status=200,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @bp.get("/api/gstr7/json")
    @require_gst_auth
    def download_json():
        rtn_prd = request.args.get("rtn_prd", "")
        svc = current_app.extensions["gstr7_service"]
        bundle = svc.fetch_gstr7(rtn_prd)
        gstin = sanitize_filename_part(bundle.get("gstin"), "GSTIN")
        period = sanitize_filename_part(bundle.get("rtn_prd"), "PERIOD")
        raw = json.dumps(bundle.get("raw") or bundle, indent=2)
        return Response(
            raw, status=200, mimetype="application/json",
            headers={"Content-Disposition": f'attachment; filename="GSTR7_{gstin}_{period}.json"'},
        )

    @bp.post("/api/gstr7/bulk-save")
    @require_gst_auth
    def bulk_save():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        folder_raw = str(body.get("folder") or "").strip()
        if not folder_raw:
            raise ValueError("Destination folder is required.")
        dest_dir = Path(folder_raw).resolve()
        if not dest_dir.is_dir():
            raise ValueError("Selected destination folder does not exist.")
        fmt = str(body.get("format") or "excel").strip().lower()
        if fmt not in ("excel", "pdf", "both"):
            raise ValueError("Unsupported format. Use excel, pdf, or both.")
        periods = expand_period_range(body.get("from_prd"), body.get("to_prd"))
        svc = current_app.extensions["gstr7_service"]
        exp = current_app.extensions["gstr7_export_service"]

        saved: list[dict[str, str]] = []
        errors: list[dict[str, str]] = []

        def _process(prd: str) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
            loc_saved: list[dict[str, str]] = []
            loc_err: list[dict[str, str]] = []
            try:
                bundle = svc.fetch_gstr7(prd)
                if fmt in ("excel", "both"):
                    xb, xn = exp.generate_details_excel(bundle, save_export=True)
                    xt = dest_dir / xn
                    xt.write_bytes(xb)
                    loc_saved.append({"period": prd, "format": "excel", "filename": xn, "path": str(xt)})
                if fmt in ("pdf", "both"):
                    pb, pn = exp.generate_summary_pdf(bundle, save_export=True)
                    pt = dest_dir / pn
                    pt.write_bytes(pb)
                    loc_saved.append({"period": prd, "format": "pdf", "filename": pn, "path": str(pt)})
            except PermissionError:
                raise
            except Exception as exc:
                loc_err.append({"period": prd, "error": str(exc)})
            return loc_saved, loc_err

        with ThreadPoolExecutor(max_workers=min(6, max(1, len(periods)))) as pool:
            for ls, le in pool.map(_process, periods):
                saved.extend(ls)
                errors.extend(le)
        return jsonify(ok_payload({"saved": saved, "errors": errors, "folder": str(dest_dir)}))

    return bp
