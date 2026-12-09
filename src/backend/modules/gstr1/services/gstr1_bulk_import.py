"""Bulk import parser and GST Portal duplicate detector for GSTR-1 (B2B/SEZ/DE, HSN Table 12, Docs Table 13)."""

from __future__ import annotations

import csv
import io
import re
from datetime import date, datetime
from typing import Any

from src.backend.utils.validators import validate_gstin, validate_rtn_prd


_DOC_TYPE_MAP = [
    (1, "Invoices for outward supply"),
    (2, "Invoices for inward supply from unregistered person"),
    (3, "Revised Invoice"),
    (4, "Debit Note"),
    (5, "Credit Note"),
    (6, "Receipt voucher"),
    (7, "Payment Voucher"),
    (8, "Refund voucher"),
    (9, "Delivery Challan for job work"),
    (10, "Delivery Challan for supply on approval"),
    (11, "Delivery Challan in case of liquid gas"),
    (12, "Delivery Challan in cases other than by way of supply"),
]

_INV_TYPE_MAP = {
    "R": "R",
    "REGULAR": "R",
    "REGULAR B2B": "R",
    "SEWP": "SEWP",
    "SEZ SUPPLIES WITH PAYMENT": "SEWP",
    "SEWOP": "SEWOP",
    "SEZ SUPPLIES WITHOUT PAYMENT": "SEWOP",
    "DE": "DE",
    "DEEMED EXP": "DE",
    "DEEMED EXPORTS": "DE",
    "CBW": "CBW",
}


def _clean_cell(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, (datetime, date)):
        return val.strftime("%d-%m-%Y")
    return str(val).strip()


def _to_float(val: Any) -> float:
    s = _clean_cell(val).replace(",", "")
    if not s:
        return 0.0
    try:
        return float(s)
    except ValueError:
        return 0.0


def _to_int(val: Any) -> int:
    return int(round(_to_float(val)))


def _normalize_date(val: Any) -> str:
    if isinstance(val, (datetime, date)):
        return val.strftime("%d-%m-%Y")
    s = _clean_cell(val)
    if not s:
        return ""
    for fmt in ("%d-%b-%Y", "%d-%B-%Y", "%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%d-%b-%y"):
        try:
            return datetime.strptime(s, fmt).strftime("%d-%m-%Y")
        except ValueError:
            continue
    return s


def _normalize_pos(val: Any, fallback_gstin: str = "") -> str:
    s = _clean_cell(val)
    m = re.match(r"^(\d{1,2})\b", s)
    if m:
        return m.group(1).zfill(2)
    if len(fallback_gstin) >= 2 and fallback_gstin[:2].isdigit():
        return fallback_gstin[:2]
    return ""


def _normalize_uqc(val: Any) -> str:
    s = _clean_cell(val).upper()
    if not s:
        return "NOS"
    return s.split("-", 1)[0].strip() or "NOS"


def _map_doc_nature(val: Any) -> tuple[int, str]:
    s = _clean_cell(val)
    sl = s.lower()
    for num, label in _DOC_TYPE_MAP:
        if sl == label.lower() or sl.startswith(f"{num} -") or sl.startswith(f"{num}-"):
            return num, label
    for num, label in _DOC_TYPE_MAP:
        if label.lower() in sl or sl in label.lower():
            return num, label
    return 1, s or "Invoices for outward supply"


def _read_tabular_blocks(file_bytes: bytes, filename: str) -> list[tuple[str, list[list[Any]]]]:
    name = (filename or "").lower()
    if name.endswith(".xlsx") or name.endswith(".xlsm"):
        import openpyxl

        wb = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=True, read_only=True)
        sheets: list[tuple[str, list[list[Any]]]] = []
        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            rows = [list(r) for r in ws.iter_rows(values_only=True)]
            sheets.append((sheet_name.lower(), rows))
        wb.close()
        return sheets

    text = None
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            text = file_bytes.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        raise ValueError("Unable to decode CSV file. Save as UTF-8 CSV or XLSX.")
    rows = [row for row in csv.reader(io.StringIO(text))]
    return [("csv", rows)]


def parse_gstr1_import_file(file_bytes: bytes, filename: str, supplier_gstin: str = "") -> dict[str, Any]:
    """Parse B2B/SEZ/DE, HSN (Table 12), and Documents Issued (Table 13) from GST Portal or Tally CSV/XLSX."""
    blocks = _read_tabular_blocks(file_bytes, filename)
    my_state = supplier_gstin[:2] if len(supplier_gstin) >= 2 and supplier_gstin[:2].isdigit() else ""

    b2b_groups: dict[tuple[str, str], dict[str, Any]] = {}
    b2b_order: list[tuple[str, str]] = []
    b2b_rate_seen: set[tuple[str, str, float, float]] = set()
    hsn_rows: list[dict[str, Any]] = []
    hsn_seen: set[tuple[str, str, str, float]] = set()
    hsn_exact_seen: set[tuple[str, str, float, float]] = set()
    doc_rows: list[dict[str, Any]] = []
    doc_seen: set[tuple[int, str, str]] = set()

    for sheet_name, rows in blocks:
        active_mode = ""
        headers: list[str] = []
        hsn_section_idx = 0

        for raw_row in rows:
            cells = [_clean_cell(c) for c in raw_row]
            non_empty = [c for c in cells if c]
            if not non_empty:
                continue
            first = cells[0].lower() if cells else ""
            first_ns = first.replace(" ", "")

            # Detect section banners
            if first_ns.startswith("summaryforb2b,sez,de") or first_ns.startswith("summaryforb2b(4)"):
                active_mode = "b2b"
                headers = []
                continue
            if first.startswith("summary for hsn"):
                active_mode = "hsn"
                headers = []
                hsn_section_idx += 1
                continue
            if first.startswith("summary of documents issued"):
                active_mode = "doc"
                headers = []
                continue
            if first.startswith("summary for ") or first.startswith("help instructions"):
                active_mode = ""
                headers = []
                continue

            # Detect header rows directly (works for multi-sheet XLSX too)
            joined_lower = [c.lower() for c in cells]
            if "gstin/uin of recipient" in joined_lower and "invoice number" in joined_lower:
                active_mode = "b2b"
                headers = joined_lower
                continue
            if "hsn" in joined_lower and "taxable value" in joined_lower and "uqc" in joined_lower:
                active_mode = "hsn"
                headers = joined_lower
                if hsn_section_idx == 0:
                    hsn_section_idx = 1
                continue
            if "nature of document" in joined_lower and "sr. no. from" in joined_lower:
                active_mode = "doc"
                headers = joined_lower
                continue

            if not active_mode or not headers:
                continue

            row_map = {headers[i]: (raw_row[i] if i < len(raw_row) else "") for i in range(len(headers)) if headers[i]}

            if active_mode == "b2b":
                ctin = _clean_cell(row_map.get("gstin/uin of recipient")).upper()
                inum = _clean_cell(row_map.get("invoice number"))
                if not ctin and not inum:
                    continue
                rec_name = _clean_cell(row_map.get("receiver name"))
                idt = _normalize_date(row_map.get("invoice date"))
                val = round(_to_float(row_map.get("invoice value")), 2)
                pos = _normalize_pos(row_map.get("place of supply"), ctin)
                rchrg = "Y" if _clean_cell(row_map.get("reverse charge")).upper() == "Y" else "N"
                inv_typ_raw = _clean_cell(row_map.get("invoice type")).upper()
                inv_typ = _INV_TYPE_MAP.get(inv_typ_raw, "R")
                rt = _to_float(row_map.get("rate"))
                txval = round(_to_float(row_map.get("taxable value")), 2)
                csamt = round(_to_float(row_map.get("cess amount")), 2)

                is_inter = inv_typ in ("SEWP", "SEWOP") or (bool(my_state) and bool(pos) and my_state != pos)
                if inv_typ == "SEWOP":
                    iamt = camt = samt = 0.0
                elif is_inter:
                    iamt = round(txval * rt / 100.0, 2)
                    camt = samt = 0.0
                else:
                    iamt = 0.0
                    half = round(txval * rt / 200.0, 2)
                    camt = half
                    samt = half

                key = (ctin, inum)
                if key not in b2b_groups:
                    b2b_groups[key] = {
                        "ctin": ctin,
                        "recipient_name": rec_name,
                        "inum": inum,
                        "idt": idt,
                        "pos": pos,
                        "rchrg": rchrg,
                        "inv_typ": inv_typ,
                        "val": val,
                        "txval": 0.0,
                        "iamt": 0.0,
                        "camt": 0.0,
                        "samt": 0.0,
                        "csamt": 0.0,
                        "items": [],
                    }
                    b2b_order.append(key)
                rate_sig = (ctin, inum, round(rt, 2), txval)
                if rate_sig in b2b_rate_seen:
                    continue
                b2b_rate_seen.add(rate_sig)
                grp = b2b_groups[key]
                grp["txval"] = round(grp["txval"] + txval, 2)
                grp["iamt"] = round(grp["iamt"] + iamt, 2)
                grp["camt"] = round(grp["camt"] + camt, 2)
                grp["samt"] = round(grp["samt"] + samt, 2)
                grp["csamt"] = round(grp["csamt"] + csamt, 2)
                grp["items"].append({
                    "rt": int(rt) if float(rt).is_integer() else rt,
                    "txval": txval,
                    "iamt": iamt,
                    "camt": camt,
                    "samt": samt,
                    "csamt": csamt,
                })

            elif active_mode == "hsn":
                hsn_sc = _clean_cell(row_map.get("hsn"))
                if not hsn_sc or not any(ch.isdigit() for ch in hsn_sc):
                    continue
                # Strip trailing .0 if Excel stored numeric HSN as float
                if hsn_sc.endswith(".0") and hsn_sc[:-2].isdigit():
                    hsn_sc = hsn_sc[:-2]
                supply_kind = "B2C" if ("b2c" in sheet_name or (hsn_section_idx == 2 and "b2b" not in sheet_name)) else "B2B"
                desc = _clean_cell(row_map.get("description"))
                uqc = _normalize_uqc(row_map.get("uqc"))
                qty = round(_to_float(row_map.get("total quantity")), 2)
                rt = _to_float(row_map.get("rate"))
                txval = round(_to_float(row_map.get("taxable value")), 2)
                if txval <= 0:
                    continue
                iamt = round(_to_float(row_map.get("integrated tax amount")), 2)
                camt = round(_to_float(row_map.get("central tax amount")), 2)
                samt = round(_to_float(row_map.get("state/ut tax amount")), 2)
                csamt = round(_to_float(row_map.get("cess amount")), 2)
                hsn_sig = (supply_kind, hsn_sc, uqc, round(rt, 2))
                hsn_exact = (hsn_sc, uqc, round(rt, 2), txval)
                if hsn_sig in hsn_seen or hsn_exact in hsn_exact_seen:
                    continue
                hsn_seen.add(hsn_sig)
                hsn_exact_seen.add(hsn_exact)
                hsn_rows.append({
                    "supply_kind": supply_kind,
                    "hsn_sc": hsn_sc,
                    "desc": desc or "GOODS",
                    "user_desc": desc or "Goods",
                    "uqc": uqc,
                    "rt": int(rt) if float(rt).is_integer() else rt,
                    "qty": qty,
                    "txval": txval,
                    "iamt": iamt,
                    "camt": camt,
                    "samt": samt,
                    "csamt": csamt,
                })

            elif active_mode == "doc":
                nature = _clean_cell(row_map.get("nature of document"))
                sr_from = _clean_cell(row_map.get("sr. no. from"))
                sr_to = _clean_cell(row_map.get("sr. no. to"))
                if not nature or not sr_from or not sr_to:
                    continue
                doc_num, doc_typ = _map_doc_nature(nature)
                totnum = _to_int(row_map.get("total number"))
                cancel = _to_int(row_map.get("cancelled"))
                doc_sig = (doc_num, sr_from.upper(), sr_to.upper())
                if doc_sig in doc_seen:
                    continue
                doc_seen.add(doc_sig)
                doc_rows.append({
                    "doc_num": doc_num,
                    "doc_typ": doc_typ,
                    "from": sr_from,
                    "to": sr_to,
                    "totnum": totnum,
                    "cancel": cancel,
                    "net_issue": max(0, totnum - cancel),
                })

    return {
        "b2b": [b2b_groups[k] for k in b2b_order],
        "hsn": hsn_rows,
        "doc": doc_rows,
    }


def _validate_b2b_row(row: dict[str, Any]) -> str | None:
    try:
        validate_gstin(row.get("ctin"))
    except ValueError as exc:
        return str(exc)
    if not row.get("inum"):
        return "Invoice number missing"
    if not re.match(r"^\d{2}-\d{2}-\d{4}$", str(row.get("idt") or "")):
        return f"Invalid invoice date: {row.get('idt')}"
    if float(row.get("txval") or 0) <= 0:
        return "Taxable value must be > 0"
    return None


def build_bulk_import_preview(service: Any, period: str, file_bytes: bytes, filename: str) -> dict[str, Any]:
    """Parse file and check live GST Portal records to flag duplicates and invalid entries."""
    prd = validate_rtn_prd(period)
    with service.client.lock:
        supplier_gstin = str((service.session_service.ustatus or {}).get("gstin") or "")
    parsed = parse_gstr1_import_file(file_bytes, filename, supplier_gstin=supplier_gstin)

    # Fetch live GST Portal records to prevent importing duplicates
    existing_b2b: set[tuple[str, str]] = set()
    existing_hsn: set[tuple[str, str, str, float]] = set()
    existing_doc: set[tuple[int, str, str]] = set()
    try:
        bundle = service.fetch_gstr1(prd)
        for inv in bundle.get("invoices") or []:
            sec = str(inv.get("section") or "").upper()
            if sec in ("B2B", "SEZ", "DE", "B2B,SEZ,DE"):
                c = str(inv.get("ctin") or "").strip().upper()
                n = str(inv.get("inum") or "").strip().upper()
                if c and n:
                    existing_b2b.add((c, n))
            elif sec == "HSN":
                h_sc = str(inv.get("hsn_sc") or inv.get("inum") or "").strip()
                uqc = _normalize_uqc(inv.get("uqc"))
                rt = round(float(inv.get("rt") or 0), 2)
                sk = "B2C" if "b2c" in str(inv.get("hsn_type") or inv.get("inv_typ") or "").lower() else "B2B"
                if h_sc:
                    existing_hsn.add((sk, h_sc, uqc, rt))
                    existing_hsn.add(("ANY", h_sc, uqc, rt))
            elif sec == "DOC":
                dn = int(inv.get("doc_num") or 1)
                sf = str(inv.get("from") or "").strip().upper()
                st = str(inv.get("to") or "").strip().upper()
                if sf and st:
                    existing_doc.add((dn, sf, st))
    except Exception:
        pass

    # Lookup missing recipient names once per GSTIN
    name_cache: dict[str, str] = {}
    b2b_out: list[dict[str, Any]] = []
    for idx, row in enumerate(parsed["b2b"], start=1):
        err = _validate_b2b_row(row)
        ctin = row["ctin"]
        inum_key = row["inum"].strip().upper()
        if not row["recipient_name"] and not err:
            if ctin not in name_cache:
                try:
                    info = service.fetch_recipient_detail(ctin)
                    name_cache[ctin] = str(info.get("reg_name") or "")
                except Exception:
                    name_cache[ctin] = ""
            row["recipient_name"] = name_cache[ctin]

        is_dup = (ctin, inum_key) in existing_b2b
        status = "invalid" if err else ("duplicate" if is_dup else "ready")
        reason = err or ("Already exists on GST Portal" if is_dup else "Ready to import")
        b2b_out.append({**row, "row_no": idx, "category": "B2B", "status": status, "reason": reason})

    hsn_out: list[dict[str, Any]] = []
    for idx, row in enumerate(parsed["hsn"], start=1):
        err = None if (row["hsn_sc"] and row["txval"] > 0) else "Invalid HSN or taxable value"
        rt_key = round(float(row["rt"] or 0), 2)
        is_dup = (row["supply_kind"], row["hsn_sc"], row["uqc"], rt_key) in existing_hsn
        status = "invalid" if err else ("duplicate" if is_dup else "ready")
        reason = err or ("Already exists on GST Portal" if is_dup else "Ready to import")
        hsn_out.append({**row, "row_no": idx, "category": "HSN", "status": status, "reason": reason})

    doc_out: list[dict[str, Any]] = []
    for idx, row in enumerate(parsed["doc"], start=1):
        err = None if (row["from"] and row["to"] and row["totnum"] > 0) else "Invalid document serial range or count"
        is_dup = (row["doc_num"], row["from"].strip().upper(), row["to"].strip().upper()) in existing_doc
        status = "invalid" if err else ("duplicate" if is_dup else "ready")
        reason = err or ("Already exists on GST Portal" if is_dup else "Ready to import")
        doc_out.append({**row, "row_no": idx, "category": "DOC", "status": status, "reason": reason})

    def _counts(items: list[dict[str, Any]]) -> dict[str, int]:
        return {
            "total": len(items),
            "ready": sum(1 for i in items if i["status"] == "ready"),
            "duplicate": sum(1 for i in items if i["status"] == "duplicate"),
            "invalid": sum(1 for i in items if i["status"] == "invalid"),
        }

    return {
        "rtn_prd": prd,
        "filename": filename,
        "summary": {
            "b2b": _counts(b2b_out),
            "hsn": _counts(hsn_out),
            "doc": _counts(doc_out),
        },
        "b2b": b2b_out,
        "hsn": hsn_out,
        "doc": doc_out,
    }
