"""GSTR-2B PDF Summary and Details Excel (.xlsx) export service."""

from __future__ import annotations

import base64
import io
import json
import re
import shutil
import subprocess
import threading
import uuid
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape as xml_escape

from src.backend.utils.security import sanitize_filename_part
from src.config import EXPORTS_DIR, PDFMAKE_DIR, RESOURCES_DIR, ensure_resource_dirs

_XML_CTRL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")
_SHEET_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
ET.register_namespace("", _SHEET_NS)


def _col_letter(idx: int) -> str:
    res = ""
    while idx > 0:
        idx, rem = divmod(idx - 1, 26)
        res = chr(65 + rem) + res
    return res


def _xml_str(val: Any) -> str:
    s = _XML_CTRL_RE.sub("", str(val if val is not None else ""))
    return xml_escape(s)


def _patch_sheet_xml(xml_bytes: bytes, updates: dict[str, tuple[str, Any]]) -> bytes:
    """Fast-patch specific cells (cell_ref -> ('s'|'n', value)) in an existing worksheet XML."""
    root = ET.fromstring(xml_bytes)
    sheet_data = root.find(f"{{{_SHEET_NS}}}sheetData")
    if sheet_data is None:
        return xml_bytes
    cell_map: dict[str, ET.Element] = {}
    for row_el in sheet_data.findall(f"{{{_SHEET_NS}}}row"):
        for c_el in row_el.findall(f"{{{_SHEET_NS}}}c"):
            ref = c_el.attrib.get("r")
            if ref in updates:
                cell_map[ref] = c_el
    for ref, (kind, val) in updates.items():
        c_el = cell_map.get(ref)
        if c_el is None:
            continue
        for child in list(c_el):
            c_el.remove(child)
        if kind == "n":
            c_el.attrib.pop("t", None)
            v_el = ET.SubElement(c_el, f"{{{_SHEET_NS}}}v")
            v_el.text = str(float(val or 0))
        else:
            c_el.attrib["t"] = "inlineStr"
            is_el = ET.SubElement(c_el, f"{{{_SHEET_NS}}}is")
            t_el = ET.SubElement(is_el, f"{{{_SHEET_NS}}}t")
            t_el.text = _XML_CTRL_RE.sub("", str(val or ""))
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def _append_rows_xml(xml_bytes: bytes, start_row: int, rows: list[list[Any]], num_cols: set[int]) -> bytes:
    """Append data rows directly before </sheetData> without re-parsing the worksheet."""
    if not rows:
        return xml_bytes
    chunks: list[str] = []
    for offset, row_vals in enumerate(rows):
        r_idx = start_row + offset
        cells: list[str] = []
        for c_idx, val in enumerate(row_vals, start=1):
            ref = f"{_col_letter(c_idx)}{r_idx}"
            if c_idx in num_cols:
                cells.append(f'<c r="{ref}"><v>{float(val or 0)}</v></c>')
            else:
                cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{_xml_str(val)}</t></is></c>')
        chunks.append(f'<row r="{r_idx}">{"".join(cells)}</row>')
    marker = b"</sheetData>"
    pos = xml_bytes.rfind(marker)
    if pos == -1:
        return xml_bytes
    return xml_bytes[:pos] + "".join(chunks).encode("utf-8") + xml_bytes[pos:]


class GSTR2BExportService:
    """Generates GSTR-2B Summary PDFs (pdfMake) and Multi-Sheet Details Excel workbooks."""

    def __init__(self) -> None:
        self._worker_lock = threading.Lock()
        self._worker_proc: subprocess.Popen[str] | None = None
        self._tpl_entries: dict[str, bytes] | None = None

    def close(self) -> None:
        with self._worker_lock:
            proc = self._worker_proc
            self._worker_proc = None
            if proc is not None:
                for stream in (proc.stdin, proc.stdout, proc.stderr):
                    if stream is not None:
                        try:
                            stream.close()
                        except Exception:
                            pass
                if proc.poll() is None:
                    try:
                        proc.terminate()
                        proc.wait(timeout=3)
                    except Exception:
                        try:
                            proc.kill()
                        except Exception:
                            pass

    def _find_node(self) -> str | None:
        node = shutil.which("node")
        if node:
            return node
        for candidate in (
            r"C:\Program Files\nodejs\node.exe",
            r"C:\Program Files (x86)\nodejs\node.exe",
        ):
            if Path(candidate).is_file():
                return candidate
        return None

    def _ensure_worker(self) -> subprocess.Popen[str]:
        node = self._find_node()
        if not node:
            raise RuntimeError("Node.js runtime not found for GSTR-2B PDF generation.")
        worker_js = PDFMAKE_DIR / "gstr2b_pdfmake_worker.js"
        if not worker_js.is_file():
            raise RuntimeError("gstr2b_pdfmake_worker.js missing from src/resources/pdfmake/.")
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
        filename = f"GSTR2B_{gstin}_{period}.pdf"

        payload = {
            "gstin": bundle.get("gstin") or "N/A",
            "fy": bundle.get("fy") or "N/A",
            "fm": bundle.get("fm") or "N/A",
            "rtn_prd": bundle.get("rtn_prd") or "N/A",
            "lglnm": bundle.get("lglnm") or "N/A",
            "trdnm": bundle.get("trdnm") or "N/A",
            "gendt": bundle.get("gendt") or "N/A",
            "invoice_count": len(bundle.get("invoices") or []),
            "summary": bundle.get("summary") or {},
        }

        with self._worker_lock:
            proc = self._ensure_worker()
            assert proc.stdin is not None and proc.stdout is not None
            req_id = uuid.uuid4().hex
            proc.stdin.write(json.dumps({"id": req_id, "payload": payload}) + "\n")
            proc.stdin.flush()
            line = proc.stdout.readline()
            if not line:
                self.close()
                raise RuntimeError("GSTR-2B pdfMake worker terminated unexpectedly.")
            resp = json.loads(line)
            if not resp.get("ok"):
                raise RuntimeError(f"GSTR-2B pdfMake error: {resp.get('error')}")
            pdf_bytes = base64.b64decode(resp["b64"])

        if save_export:
            (EXPORTS_DIR / filename).write_bytes(pdf_bytes)
        return pdf_bytes, filename

    def _get_tpl_entries(self) -> dict[str, bytes]:
        if self._tpl_entries is None:
            tpl_path = RESOURCES_DIR / "templates" / "gstr2b_official_template.xlsx"
            if not tpl_path.is_file():
                raise RuntimeError(f"Official GSTR-2B Excel template missing: {tpl_path}")
            with zipfile.ZipFile(tpl_path, "r") as zf:
                self._tpl_entries = {name: zf.read(name) for name in zf.namelist()}
        return self._tpl_entries

    def generate_details_excel(self, bundle: dict[str, Any], save_export: bool = True) -> tuple[bytes, str]:
        ensure_resource_dirs()
        gstin = sanitize_filename_part(bundle.get("gstin"), "GSTIN")
        period = sanitize_filename_part(bundle.get("rtn_prd"), "PERIOD")
        filename = f"GSTR2B_{gstin}_{period}.xlsx"

        entries = dict(self._get_tpl_entries())

        # 1. Read me metadata (sheet1.xml)
        entries["xl/worksheets/sheet1.xml"] = _patch_sheet_xml(
            entries["xl/worksheets/sheet1.xml"],
            {
                "C4": ("s", bundle.get("fy") or ""),
                "C5": ("s", bundle.get("fm") or bundle.get("rtn_prd") or ""),
                "C6": ("s", bundle.get("gstin") or ""),
                "C7": ("s", bundle.get("lglnm") or ""),
                "C8": ("s", bundle.get("trdnm") or ""),
                "C9": ("s", bundle.get("gendt") or ""),
            },
        )

        # 2. Summary sheets (sheet2..sheet5)
        def _tax_updates(row_list: list[int], rec: dict[str, Any] | None, out: dict[str, tuple[str, Any]]) -> None:
            r = rec or {}
            for r_idx in row_list:
                out[f"D{r_idx}"] = ("n", r.get("igst") or 0)
                out[f"E{r_idx}"] = ("n", r.get("cgst") or 0)
                out[f"F{r_idx}"] = ("n", r.get("sgst") or 0)
                out[f"G{r_idx}"] = ("n", r.get("cess") or 0)

        summary = bundle.get("summary") or {}
        avl = summary.get("itc_available") or []
        u_avl: dict[str, tuple[str, Any]] = {}
        if len(avl) > 0:
            _tax_updates([9, 10], avl[0], u_avl)
        if len(avl) > 1:
            _tax_updates([16], avl[1], u_avl)
        if len(avl) > 2:
            _tax_updates([19, 20], avl[2], u_avl)
        if len(avl) > 3:
            _tax_updates([24], avl[3], u_avl)
        if len(avl) > 4:
            _tax_updates([30, 31], avl[4], u_avl)
        if u_avl:
            entries["xl/worksheets/sheet2.xml"] = _patch_sheet_xml(entries["xl/worksheets/sheet2.xml"], u_avl)

        unavl = summary.get("itc_not_available") or []
        u_unavl: dict[str, tuple[str, Any]] = {}
        if len(unavl) > 0:
            _tax_updates([9, 10], unavl[0], u_unavl)
        if len(unavl) > 1:
            _tax_updates([16], unavl[1], u_unavl)
        if len(unavl) > 2:
            _tax_updates([19, 20], unavl[2], u_unavl)
        if len(unavl) > 3:
            _tax_updates([25, 26], unavl[3], u_unavl)
        if u_unavl:
            entries["xl/worksheets/sheet3.xml"] = _patch_sheet_xml(entries["xl/worksheets/sheet3.xml"], u_unavl)

        rev = summary.get("itc_reversal") or []
        if len(rev) > 0:
            u_rev: dict[str, tuple[str, Any]] = {}
            _tax_updates([9, 10], rev[0], u_rev)
            entries["xl/worksheets/sheet4.xml"] = _patch_sheet_xml(entries["xl/worksheets/sheet4.xml"], u_rev)

        rej = summary.get("itc_rejected") or []
        u_rej: dict[str, tuple[str, Any]] = {}
        if len(rej) > 0:
            _tax_updates([9, 10], rej[0], u_rej)
        if len(rej) > 1:
            _tax_updates([16], rej[1], u_rej)
        if len(rej) > 2:
            _tax_updates([20, 21], rej[2], u_rej)
        if u_rej:
            entries["xl/worksheets/sheet5.xml"] = _patch_sheet_xml(entries["xl/worksheets/sheet5.xml"], u_rej)

        # 3. B2B (sheet6.xml) & B2B-CDNR (sheet8.xml)
        b2b_rows: list[list[Any]] = []
        cdnr_rows: list[list[Any]] = []
        for inv in (bundle.get("invoices") or []):
            sec = inv.get("section")
            srctyp = "E-Invoice" if str(inv.get("srctyp") or "").lower().startswith("e") else (inv.get("srctyp") or "")
            rev_lbl = "Yes" if inv.get("rev") == "Y" else "No"
            itc_lbl = "Yes" if inv.get("itcavl") == "Y" else "No"
            if sec == "B2B":
                b2b_rows.append([
                    inv.get("ctin") or "",
                    inv.get("trdnm") or "",
                    inv.get("docnum") or "",
                    "Regular" if inv.get("doc_type") == "R" else (inv.get("doc_type") or ""),
                    inv.get("dt") or "",
                    float(inv.get("val") or 0),
                    inv.get("pos") or "",
                    rev_lbl,
                    float(inv.get("txval") or 0),
                    float(inv.get("igst") or 0),
                    float(inv.get("cgst") or 0),
                    float(inv.get("sgst") or 0),
                    float(inv.get("cess") or 0),
                    inv.get("supprd") or "",
                    inv.get("supfildt") or "",
                    itc_lbl,
                    inv.get("rsn") or "",
                    "100%",
                    srctyp,
                    inv.get("irn") or "",
                    inv.get("irngendate") or "",
                ])
            elif sec == "CDNR":
                nt_lbl = "Credit Note" if inv.get("doc_type") == "C" else ("Debit Note" if inv.get("doc_type") == "D" else (inv.get("doc_type") or ""))
                cdnr_rows.append([
                    inv.get("ctin") or "",
                    inv.get("trdnm") or "",
                    inv.get("docnum") or "",
                    nt_lbl,
                    "Regular",
                    inv.get("dt") or "",
                    float(inv.get("val") or 0),
                    inv.get("pos") or "",
                    rev_lbl,
                    float(inv.get("txval") or 0),
                    float(inv.get("igst") or 0),
                    float(inv.get("cgst") or 0),
                    float(inv.get("sgst") or 0),
                    float(inv.get("cess") or 0),
                    "NA", "NA", "NA", "NA", "NA",
                    "No remarks available",
                    inv.get("supprd") or "",
                    inv.get("supfildt") or "",
                    itc_lbl,
                    inv.get("rsn") or "",
                    "100%",
                    srctyp,
                    inv.get("irn") or "",
                    inv.get("irngendate") or "",
                ])

        if b2b_rows:
            entries["xl/worksheets/sheet6.xml"] = _append_rows_xml(
                entries["xl/worksheets/sheet6.xml"], 7, b2b_rows, {6, 9, 10, 11, 12, 13}
            )
        if cdnr_rows:
            entries["xl/worksheets/sheet8.xml"] = _append_rows_xml(
                entries["xl/worksheets/sheet8.xml"], 7, cdnr_rows, {7, 10, 11, 12, 13, 14}
            )

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zout:
            for name, raw in entries.items():
                zout.writestr(name, raw)
        xlsx_bytes = buf.getvalue()
        if save_export:
            (EXPORTS_DIR / filename).write_bytes(xlsx_bytes)
        return xlsx_bytes, filename
