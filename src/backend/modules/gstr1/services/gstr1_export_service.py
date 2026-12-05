"""GSTR-1 PDF Summary, Details Excel (.xlsx), and bulk ZIP export service."""

from __future__ import annotations

import base64
import io
import json
import shutil
import subprocess
import threading
import uuid
import zipfile
from pathlib import Path
from typing import Any

from src.backend.utils.security import sanitize_filename_part
from src.config import EXPORTS_DIR, PDFMAKE_DIR, ensure_resource_dirs


class GSTR1ExportService:
    """Generates GSTR-1 Summary PDF and Multi-sheet Details Excel workbooks."""

    def __init__(self) -> None:
        self._worker_lock = threading.Lock()
        self._worker_proc: subprocess.Popen[str] | None = None

    def _ensure_worker(self) -> subprocess.Popen[str]:
        node = shutil.which("node")
        if not node:
            raise RuntimeError("Node.js runtime not found for GSTR-1 PDF generation.")
        worker_js = PDFMAKE_DIR / "gstr1_pdfmake_worker.js"
        if not worker_js.is_file():
            raise RuntimeError("gstr1_pdfmake_worker.js missing from src/resources/pdfmake/.")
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
        form_tag = sanitize_filename_part((bundle.get("bifurcation") or {}).get("return_form"), "GSTR1")
        filename = f"{form_tag}_{gstin}_{period}.pdf"

        payload = {
            "gstin": bundle.get("gstin") or "N/A",
            "fy": bundle.get("fy") or "N/A",
            "fm": bundle.get("fm") or "N/A",
            "rtn_prd": bundle.get("rtn_prd") or "N/A",
            "lglnm": bundle.get("lglnm") or "N/A",
            "trdnm": bundle.get("trdnm") or "N/A",
            "bifurcation": bundle.get("bifurcation") or {},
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
            raise RuntimeError("GSTR-1 PDF worker returned no response.")
        res = json.loads(line)
        if not res.get("ok"):
            raise RuntimeError(res.get("error") or "GSTR-1 PDF generation failed.")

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
        filename = f"GSTR1_{gstin}_{period}.xlsx"

        wb = openpyxl.Workbook()
        hdr_fill = PatternFill("solid", fgColor="1F4E78")
        hdr_font = Font(bold=True, color="FFFFFF")

        def _style_header(ws: Any, headers: list[str]) -> None:
            ws.append(headers)
            for cell in ws[1]:
                cell.fill = hdr_fill
                cell.font = hdr_font
                cell.alignment = Alignment(horizontal="center", vertical="center")

        # Sheet 1: Summary
        ws_sum = wb.active
        ws_sum.title = "GSTR1_Summary"
        bif = bundle.get("bifurcation") or {}
        ws_sum.append(["GSTIN", bundle.get("gstin") or "N/A", "Filing Mode", bif.get("filing_mode") or "N/A"])
        ws_sum.append(["Legal Name", bundle.get("lglnm") or "N/A", "Period", f"{bundle.get('fm') or ''} ({bundle.get('rtn_prd') or ''})"])
        ws_sum.append(["Status", bif.get("filing_status") or "N/A", "ARN", bif.get("arn") or "N/A"])
        ws_sum.append([])
        ws_sum.append(["Section", "Description", "Records", "Errors", "Pending", "Invoice Value", "Taxable Value", "IGST", "CGST", "SGST", "Cess"])
        for cell in ws_sum[5]:
            cell.fill = hdr_fill
            cell.font = hdr_font
        for s in bundle.get("summary_sections") or []:
            ws_sum.append([
                s.get("sec_name"),
                s.get("label"),
                s.get("ttl_rec", 0),
                s.get("err_cnt", 0),
                s.get("pen_cnt", 0),
                s.get("ttl_val", 0.0),
                s.get("ttl_tax", 0.0),
                s.get("ttl_igst", 0.0),
                s.get("ttl_cgst", 0.0),
                s.get("ttl_sgst", 0.0),
                s.get("ttl_cess", 0.0),
            ])

        # Sheet 2: Counterparty Summary
        ws_sup = wb.create_sheet("Counterparty_Summary")
        _style_header(ws_sup, ["Section", "Recipient GSTIN", "Trade/Legal Name", "Processed", "Errors", "Pending", "Invoice Value", "Taxable Value", "IGST", "CGST", "SGST", "Cess"])
        for sup in bundle.get("suppliers") or []:
            ws_sup.append([
                sup.get("section"),
                sup.get("ctin"),
                sup.get("trdnm"),
                sup.get("proc_cnt", 0),
                sup.get("err_cnt", 0),
                sup.get("pen_cnt", 0),
                sup.get("val", 0.0),
                sup.get("txval", 0.0),
                sup.get("igst", 0.0),
                sup.get("cgst", 0.0),
                sup.get("sgst", 0.0),
                sup.get("cess", 0.0),
            ])

        # Sheet 3: All Documents
        ws_inv = wb.create_sheet("Documents")
        _style_header(ws_inv, ["Section", "GSTIN / Ref", "Trade Name / Detail", "Invoice / Note No.", "Date / Info", "Type", "POS", "Reverse Charge", "Invoice Value", "Taxable Value", "IGST", "CGST", "SGST", "Cess", "Source", "IRN"])
        for inv in bundle.get("invoices") or []:
            ws_inv.append([
                inv.get("section"),
                inv.get("ctin"),
                inv.get("trdnm"),
                inv.get("inum"),
                inv.get("idt"),
                inv.get("inv_typ"),
                inv.get("pos"),
                inv.get("rchrg"),
                inv.get("val", 0.0),
                inv.get("txval", 0.0),
                inv.get("igst", 0.0),
                inv.get("cgst", 0.0),
                inv.get("sgst", 0.0),
                inv.get("cess", 0.0),
                inv.get("srctyp"),
                inv.get("irn"),
            ])

        buf = io.BytesIO()
        wb.save(buf)
        xlsx_bytes = buf.getvalue()
        if save_export:
            (EXPORTS_DIR / filename).write_bytes(xlsx_bytes)
        return xlsx_bytes, filename

    def build_bulk_zip(self, files: list[tuple[str, bytes]]) -> bytes:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for fname, data in files:
                zf.writestr(fname, data)
        return buf.getvalue()

    def save_bulk_to_folder(self, folder: str, files: list[tuple[str, bytes]]) -> tuple[str, list[str]]:
        dest = Path(folder).expanduser().resolve()
        dest.mkdir(parents=True, exist_ok=True)
        saved: list[str] = []
        for fname, data in files:
            target = dest / Path(fname).name
            target.write_bytes(data)
            saved.append(str(target))
        return str(dest), saved
