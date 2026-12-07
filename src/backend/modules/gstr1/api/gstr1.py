"""GSTR-1 retrieval, item rate breakup, PDF/Excel/JSON export, and bulk download API Blueprint."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path

from flask import Blueprint, Response, current_app, jsonify, request

from src.backend.models.responses import ok_payload
from src.backend.security.permissions import require_gst_auth
from src.backend.utils.security import sanitize_filename_part
from src.backend.utils.validators import expand_period_range


def create_gstr1_blueprint() -> Blueprint:
    bp = Blueprint("gstr1_api", __name__)

    @bp.get("/api/gstr1")
    @require_gst_auth
    def get_gstr1():
        rtn_prd = request.args.get("rtn_prd", "")
        svc = current_app.extensions["gstr1_service"]
        bundle = svc.fetch_gstr1(rtn_prd)
        return jsonify(ok_payload(bundle))

    @bp.get("/api/gstr1/inv-rate")
    @require_gst_auth
    def get_inv_rate():
        svc = current_app.extensions["gstr1_service"]
        rates = svc.fetch_invoice_rates(
            rtn_prd=request.args.get("rtn_prd", ""),
            ctin=request.args.get("ctin", ""),
            inum=request.args.get("inum", ""),
            section=request.args.get("section", "B2B"),
        )
        return jsonify(ok_payload({"rates": rates}))

    @bp.get("/api/gstr1/recipient")
    @require_gst_auth
    def get_recipient():
        ctin = request.args.get("ctin", "")
        svc = current_app.extensions["gstr1_service"]
        return jsonify(ok_payload({"recipient": svc.fetch_recipient_detail(ctin)}))

    @bp.get("/api/gstr1/recipients/suggest")
    @require_gst_auth
    def suggest_recipients():
        q = request.args.get("q", "")
        svc = current_app.extensions["gstr1_service"]
        return jsonify(ok_payload({"items": svc.suggest_recipients(q)}))

    @bp.get("/api/gstr1/invoice/check")
    @require_gst_auth
    def check_invoice():
        svc = current_app.extensions["gstr1_service"]
        res = svc.check_invoice_duplicate(
            rtn_prd=request.args.get("rtn_prd", ""),
            inum=request.args.get("inum", ""),
            section=request.args.get("section", "B2B"),
        )
        return jsonify(ok_payload(res))

    @bp.post("/api/gstr1/invoice/add")
    @require_gst_auth
    def add_b2b_invoice():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        svc = current_app.extensions["gstr1_service"]
        return jsonify(ok_payload(svc.add_b2b_invoice(body)))

    @bp.post("/api/gstr1/invoice/edit")
    @require_gst_auth
    def edit_b2b_invoice():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        svc = current_app.extensions["gstr1_service"]
        return jsonify(ok_payload(svc.edit_b2b_invoice(body)))

    @bp.post("/api/gstr1/invoice/delete")
    @require_gst_auth
    def delete_b2b_invoice():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        svc = current_app.extensions["gstr1_service"]
        return jsonify(ok_payload(svc.delete_b2b_invoice(body)))

    @bp.post("/api/gstr1/hsn/delete")
    @require_gst_auth
    def delete_hsn_row():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        svc = current_app.extensions["gstr1_service"]
        return jsonify(ok_payload(svc.delete_hsn_row(body)))

    @bp.post("/api/gstr1/doc/delete")
    @require_gst_auth
    def delete_doc_row():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        svc = current_app.extensions["gstr1_service"]
        return jsonify(ok_payload(svc.delete_doc_row(body)))

    @bp.get("/api/gstr1/hsn/lookup")
    @require_gst_auth
    def lookup_hsn():
        code = request.args.get("code", "")
        svc = current_app.extensions["gstr1_service"]
        return jsonify(ok_payload({"items": svc.lookup_hsn(code)}))

    @bp.post("/api/gstr1/hsn/save")
    @require_gst_auth
    def save_hsn_summary():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        svc = current_app.extensions["gstr1_service"]
        return jsonify(ok_payload(svc.save_hsn_summary(body)))

    @bp.post("/api/gstr1/doc/save")
    @require_gst_auth
    def save_doc_issued():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        svc = current_app.extensions["gstr1_service"]
        return jsonify(ok_payload(svc.save_doc_issued(body)))

    @bp.post("/api/gstr1/bulk-import/preview")
    @require_gst_auth
    def preview_bulk_import():
        svc = current_app.extensions["gstr1_service"]
        if request.files and "file" in request.files:
            up = request.files["file"]
            period = request.form.get("rtn_prd", "")
            file_bytes = up.read()
            filename = up.filename or "import.csv"
        else:
            body = request.get_json(silent=True) or {}
            period = str(body.get("rtn_prd") or "")
            filename = str(body.get("filename") or "import.csv")
            content = str(body.get("content") or "")
            if not content:
                raise ValueError("Upload a CSV or Excel (.xlsx) file.")
            file_bytes = content.encode("utf-8")
        return jsonify(ok_payload(svc.preview_bulk_import(period, file_bytes, filename)))

    @bp.get("/api/gstr1/pdf")
    @require_gst_auth
    def download_pdf():
        rtn_prd = request.args.get("rtn_prd", "")
        svc = current_app.extensions["gstr1_service"]
        exp = current_app.extensions["gstr1_export_service"]
        bundle = svc.fetch_gstr1(rtn_prd)
        pdf_bytes, filename = exp.generate_summary_pdf(bundle, save_export=True)
        return Response(
            pdf_bytes,
            status=200,
            mimetype="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @bp.get("/api/gstr1/excel")
    @require_gst_auth
    def download_excel():
        rtn_prd = request.args.get("rtn_prd", "")
        svc = current_app.extensions["gstr1_service"]
        exp = current_app.extensions["gstr1_export_service"]
        bundle = svc.fetch_gstr1(rtn_prd)
        xlsx_bytes, filename = exp.generate_details_excel(bundle, save_export=True)
        return Response(
            xlsx_bytes,
            status=200,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @bp.get("/api/gstr1/json")
    @require_gst_auth
    def download_json():
        rtn_prd = request.args.get("rtn_prd", "")
        svc = current_app.extensions["gstr1_service"]
        bundle = svc.fetch_gstr1(rtn_prd)
        gstin = sanitize_filename_part(bundle.get("gstin"), "GSTIN")
        period = sanitize_filename_part(bundle.get("rtn_prd"), "PERIOD")
        raw = json.dumps(bundle.get("raw") or bundle, indent=2)
        return Response(
            raw,
            status=200,
            mimetype="application/json",
            headers={"Content-Disposition": f'attachment; filename="GSTR1_{gstin}_{period}.json"'},
        )

    @bp.post("/api/gstr1/bulk-range")
    @require_gst_auth
    def bulk_range():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            raise ValueError("JSON object body is required.")
        periods = expand_period_range(body.get("from_prd"), body.get("to_prd"))
        return jsonify(ok_payload({"periods": periods}))

    @bp.post("/api/gstr1/bulk-save")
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
        svc = current_app.extensions["gstr1_service"]
        exp = current_app.extensions["gstr1_export_service"]

        saved: list[dict[str, str]] = []
        errors: list[dict[str, str]] = []

        def _process_period(prd: str) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
            loc_saved: list[dict[str, str]] = []
            loc_err: list[dict[str, str]] = []
            try:
                bundle = svc.fetch_gstr1(prd)
                if fmt in ("excel", "both"):
                    x_bytes, x_name = exp.generate_details_excel(bundle, save_export=True)
                    x_target = dest_dir / x_name
                    x_target.write_bytes(x_bytes)
                    loc_saved.append({"period": prd, "format": "excel", "filename": x_name, "path": str(x_target)})
                if fmt in ("pdf", "both"):
                    p_bytes, p_name = exp.generate_summary_pdf(bundle, save_export=True)
                    p_target = dest_dir / p_name
                    p_target.write_bytes(p_bytes)
                    loc_saved.append({"period": prd, "format": "pdf", "filename": p_name, "path": str(p_target)})
            except PermissionError:
                raise
            except Exception as exc:
                loc_err.append({"period": prd, "error": str(exc)})
            return loc_saved, loc_err

        with ThreadPoolExecutor(max_workers=min(6, max(1, len(periods)))) as pool:
            for loc_saved, loc_err in pool.map(_process_period, periods):
                saved.extend(loc_saved)
                errors.extend(loc_err)

        return jsonify(ok_payload({"saved": saved, "errors": errors, "folder": str(dest_dir)}))

    return bp
