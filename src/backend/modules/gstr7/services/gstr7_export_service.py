"""GSTR-7 PDF Summary and Details Excel (.xlsx) export service."""

from __future__ import annotations

import base64
import io
import json
import shutil
import subprocess
import threading
import uuid
from typing import Any

from src.backend.utils.security import sanitize_filename_part
from src.config import EXPORTS_DIR, PDFMAKE_DIR, ensure_resource_dirs


class GSTR7ExportService:
    """Generates GSTR-7 Summary PDF and Multi-sheet Details Excel workbooks."""

    def __init__(self) -> None:
        self._worker_lock = threading.Lock()
        self._worker_proc: subprocess.Popen[str] | None = None

    def _ensure_worker(self) -> subprocess.Popen[str]:
        node = shutil.which("node")
        if not node:
            raise RuntimeError("Node.js runtime not found for GSTR-7 PDF generation.")
        worker_js = PDFMAKE_DIR / "gstr7_pdfmake_worker.js"
        if not worker_js.is_file():
            raise RuntimeError("gstr7_pdfmake_worker.js missing from src/resources/pdfmake/.")
        if self._worker_proc is None or self._worker_proc.poll() is not None:
            self._worker_proc = subprocess.Popen(
                [node, str(worker_js)],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
            )
        return self._worker_proc

    def generate_summary_pdf(self, bundle: dict[str, Any], save_export: bool = True) -> tuple[bytes, str]:
        ensure_resource_dirs()
        gstin = sanitize_filename_part(bundle.get("gstin"), "GSTIN")
        period = sanitize_filename_part(bundle.get("rtn_prd"), "PERIOD")
        filename = f"GSTR7_{gstin}_{period}.pdf"

        payload = {
            "gstin": bundle.get("gstin") or "N/A",
            "fy": bundle.get("fy") or "N/A",
            "fm": bundle.get("fm") or "N/A",
            "rtn_prd": bundle.get("rtn_prd") or "N/A",
            "lglnm": bundle.get("lglnm") or "N/A",
            "status": bundle.get("status") or "N/A",
            "due_dt": bundle.get("due_dt") or "N/A",
            "arn": bundle.get("arn") or "",
            "summary_sections": bundle.get("summary_sections") or [],
            "totals": bundle.get("totals") or {},
        }

        with self._worker_lock:
            proc = self._ensure_worker()
            assert proc.stdin is not None and proc.stdout is not None
            req_id = uuid.uuid4().hex
            proc.stdin.write(json.dumps({"id": req_id, "payload": payload}) + "\n")
            proc.stdin.flush()
            line = proc.stdout.readline()

        if not line:
            raise RuntimeError("GSTR-7 PDF worker returned no response.")
        res = json.loads(line)
        if not res.get("ok"):
            raise RuntimeError(res.get("error") or "GSTR-7 PDF generation failed.")

        pdf_bytes = base64.b64decode(res["base64"])
        if save_export:
            (EXPORTS_DIR / filename).write_bytes(pdf_bytes)
        return pdf_bytes, filename

    def generate_details_excel(self, bundle: dict[str, Any], save_export: bool = True) -> tuple[bytes, str]:
        import openpyxl
        from openpyxl.styles import Alignment, Font, PatternFill

        ensure_resource_dirs()
        gstin = sanitize_filename_part(bundle.get("gstin"), "GSTIN")
        period = sanitize_filename_part(bundle.get("rtn_prd"), "PERIOD")
        filename = f"GSTR7_{gstin}_{period}.xlsx"

        wb = openpyxl.Workbook()
        hdr_fill = PatternFill("solid", fgColor="1F4E78")
        hdr_font = Font(bold=True, color="FFFFFF")

        ws_sum = wb.active
        ws_sum.title = "GSTR7_Summary"
        ws_sum.append(["GSTIN", bundle.get("gstin") or "N/A", "Status", bundle.get("status") or "N/A"])
        ws_sum.append(["Deductor Name", bundle.get("lglnm") or "N/A", "Period", f"{bundle.get('fm') or ''} ({bundle.get('rtn_prd') or ''})"])
        ws_sum.append([])
        ws_sum.append(["Section", "Description", "GSTINs", "Records", "Amount Paid Base", "IGST", "CGST", "SGST"])
        for cell in ws_sum[4]:
            cell.fill = hdr_fill
            cell.font = hdr_font
        for s in bundle.get("summary_sections") or []:
            ws_sum.append([
                s.get("section"), s.get("label"), s.get("no_gstin", 0), s.get("no_rec", 0),
                s.get("ttl_amtDed", 0.0), s.get("ttl_igst", 0.0), s.get("ttl_cgst", 0.0), s.get("ttl_sgst", 0.0),
            ])

        ws_ded = wb.create_sheet("Deductee_Summary")
        ws_ded.append(["Deductee GSTIN", "Trade/Legal Name", "Processed", "Errors", "Pending", "Invoice Value", "Amount Paid Base", "IGST", "CGST", "SGST"])
        for cell in ws_ded[1]:
            cell.fill = hdr_fill
            cell.font = hdr_font
            cell.alignment = Alignment(horizontal="center", vertical="center")
        for d in bundle.get("deductees") or []:
            ws_ded.append([
                d.get("gstin_ded"), d.get("trdnm"), d.get("proc_cnt", 0), d.get("err_cnt", 0), d.get("pen_cnt", 0),
                d.get("ival", 0.0), d.get("amt_ded", 0.0), d.get("igst", 0.0), d.get("cgst", 0.0), d.get("sgst", 0.0),
            ])

        ws_rec = wb.create_sheet("TDS_Records")
        ws_rec.append(["Section", "Deductee GSTIN", "Trade/Legal Name", "Invoice No.", "Invoice Date", "Invoice Value", "Amount Paid", "IGST", "CGST", "SGST", "Orig Period", "Orig GSTIN", "Orig Amount"])
        for cell in ws_rec[1]:
            cell.fill = hdr_fill
            cell.font = hdr_font
            cell.alignment = Alignment(horizontal="center", vertical="center")
        for r in bundle.get("records") or []:
            ws_rec.append([
                r.get("section"), r.get("gstin_ded"), r.get("trdnm"), r.get("inum"), r.get("idt"), r.get("ival", 0.0),
                r.get("amt_ded", 0.0), r.get("igst", 0.0), r.get("cgst", 0.0), r.get("sgst", 0.0),
                r.get("omon"), r.get("ogstin_ded"), r.get("oamt_ded", 0.0),
            ])

        buf = io.BytesIO()
        wb.save(buf)
        xlsx_bytes = buf.getvalue()
        if save_export:
            (EXPORTS_DIR / filename).write_bytes(xlsx_bytes)
        return xlsx_bytes, filename
