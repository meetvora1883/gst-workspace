"""GSTR-1 data normalization models for Regular (Monthly / QRMP-IFF) and Composition (Quarterly) bifurcation."""

from __future__ import annotations

from typing import Any

SECTION_LABELS: dict[str, str] = {
    "B2B": "4A, 4B, 6B, 6C - B2B Invoices",
    "B2B_4A": "4A - B2B Regular",
    "B2B_4B": "4B - B2B Reverse Charge",
    "B2BA": "9A - Amended B2B Invoices",
    "B2CL": "5A - B2C (Large) Invoices",
    "B2CLA": "9A - Amended B2C (Large)",
    "B2CS": "7 - B2C (Others)",
    "B2CSA": "10 - Amended B2C (Others)",
    "CDNR": "9B - Credit/Debit Notes (Registered)",
    "CDNRA": "9C - Amended Credit/Debit Notes (Registered)",
    "CDNUR": "9B - Credit/Debit Notes (Unregistered)",
    "CDNURA": "9C - Amended Credit/Debit Notes (Unregistered)",
    "EXP": "6A - Exports Invoices",
    "EXPA": "9A - Amended Exports",
    "AT": "11A(1), 11A(2) - Advances Received",
    "ATA": "11B(1), 11B(2) - Amended Advances Received",
    "TXPD": "11A(1), 11A(2) - Advances Adjusted",
    "TXPDA": "11B(1), 11B(2) - Amended Advances Adjusted",
    "NIL": "8 - Nil Rated, Exempted & Non-GST Supplies",
    "HSN": "12 - HSN-wise Summary of Outward Supplies",
    "DOC": "13 - Documents Issued",
    "SUPECO": "14 - Supplies Made Through ECO",
    "SUPECOA": "14A - Amended Supplies Through ECO",
    "ECOM": "15 - Supplies U/S 9(5) Through ECO",
    "ECOMA": "15A - Amended Supplies U/S 9(5)",
    "ECOM_B2B": "15 - ECOM B2B",
    "ECOM_B2C": "15 - ECOM B2C",
    "ECOM_URP2B": "15 - ECOM URP2B",
    "ECOM_URP2C": "15 - ECOM URP2C",
}

COUNTERPARTY_SECTIONS = {
    "B2B",
    "B2BA",
    "CDNR",
    "CDNRA",
    "ECOM_B2B",
    "ECOM_B2BA",
    "ECOM_URP2B",
    "ECOM_URP2BA",
}

COMPOSITION_USER_TYPES = {"CT", "CO", "COMP", "COMPOSITION"}


def _f(val: Any) -> float:
    try:
        return float(val or 0.0)
    except (TypeError, ValueError):
        return 0.0


def _i(val: Any) -> int:
    try:
        return int(val or 0)
    except (TypeError, ValueError):
        return 0


def detect_taxpayer_bifurcation(
    rolestatus: dict[str, Any] | None,
    ustatus: dict[str, Any] | None = None,
    formdetails: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Determine Regular (Monthly vs QRMP/IFF) vs Composition (Quarterly) mode from GST APIs."""
    rs = rolestatus or {}
    us = ustatus or {}
    fd = formdetails or {}

    user_type = str(rs.get("userType") or us.get("regType") or us.get("dty") or "NT").strip().upper()
    user_pref = str(rs.get("userPref") or "").strip().upper()

    gstr1_meta: dict[str, Any] = {}
    cmp08_meta: dict[str, Any] = {}
    for grp in rs.get("user") or []:
        for ret in (grp or {}).get("returns") or []:
            rty = str((ret or {}).get("return_ty") or "").upper()
            if rty == "GSTR1":
                gstr1_meta = ret or {}
            elif rty in {"CMP08", "CMP-08"}:
                cmp08_meta = ret or {}

    is_composition = (
        user_type in COMPOSITION_USER_TYPES
        or "COMPOSITION" in str(us.get("dty") or "").upper()
        or (bool(cmp08_meta) and not gstr1_meta)
    )

    rtn_subtype = str(
        gstr1_meta.get("rtn_subtype")
        or ("IFF" if isinstance(fd.get("gstr1IFF"), dict) and fd["gstr1IFF"].get("form") == "IFF" and user_pref == "Q" else "")
    ).strip().upper()

    if is_composition:
        taxpayer_scheme = "COMPOSITION"
        filing_mode = "Quarterly (Composition)"
        return_form = "CMP-08"
        status = str(cmp08_meta.get("status") or fd.get("status") or "")
        due_dt = str(cmp08_meta.get("due_dt") or fd.get("due_dt") or "")
    elif user_pref == "Q":
        taxpayer_scheme = "REGULAR"
        if rtn_subtype == "IFF":
            filing_mode = "Quarterly (QRMP • IFF)"
            return_form = "IFF"
        else:
            filing_mode = "Quarterly (QRMP • GSTR-1)"
            return_form = "GSTR-1"
        status = str(gstr1_meta.get("status") or fd.get("status") or "")
        due_dt = str(gstr1_meta.get("due_dt") or fd.get("due_dt") or "")
    else:
        taxpayer_scheme = "REGULAR"
        filing_mode = "Monthly (Regular • GSTR-1)"
        return_form = "GSTR-1"
        status = str(gstr1_meta.get("status") or fd.get("status") or "")
        due_dt = str(gstr1_meta.get("due_dt") or fd.get("due_dt") or "")

    return {
        "taxpayer_scheme": taxpayer_scheme,
        "user_type": user_type or "NT",
        "user_pref": user_pref or ("Q" if is_composition else "M"),
        "rtn_subtype": rtn_subtype,
        "return_form": return_form,
        "filing_mode": filing_mode,
        "is_composition": is_composition,
        "is_qrmp": (not is_composition and user_pref == "Q"),
        "is_iff": (not is_composition and user_pref == "Q" and rtn_subtype == "IFF"),
        "filing_status": status,
        "due_dt": due_dt,
        "fil_dt": str(fd.get("fil_dt") or ""),
        "arn": str(fd.get("arn") or ""),
    }


def normalize_section_counts(totalsummarycount_data: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Normalize sec_count list from /gstr1/totalsummarycount."""
    rows: list[dict[str, Any]] = []
    for item in (totalsummarycount_data or {}).get("sec_count") or []:
        if not isinstance(item, dict):
            continue
        sec = str(item.get("sec_name") or "").upper()
        if not sec:
            continue
        rows.append(
            {
                "sec_name": sec,
                "label": SECTION_LABELS.get(sec, sec),
                "proc_cnt": _i(item.get("proc_cnt")),
                "err_cnt": _i(item.get("err_cnt")),
                "pen_cnt": _i(item.get("pen_cnt")),
            }
        )
    return rows


def normalize_summary_sections(
    summary_data: dict[str, Any] | None,
    section_counts: list[dict[str, Any]],
    invoices: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Build normalized table-wise GSTR-1 summary combining /gstr1/summary, counts, and invoice totals."""
    sec_sum_map: dict[str, dict[str, Any]] = {}
    for item in (summary_data or {}).get("sec_sum") or []:
        if not isinstance(item, dict):
            continue
        sec = str(item.get("sec_nm") or item.get("sec_name") or "").upper()
        if sec:
            sec_sum_map[sec] = item

    inv_agg: dict[str, dict[str, float]] = {}
    for inv in invoices:
        sec = str(inv.get("section") or "").upper()
        agg = inv_agg.setdefault(
            sec,
            {"cnt": 0, "val": 0.0, "txval": 0.0, "igst": 0.0, "cgst": 0.0, "sgst": 0.0, "cess": 0.0},
        )
        agg["cnt"] += 1
        agg["val"] += _f(inv.get("val"))
        agg["txval"] += _f(inv.get("txval"))
        agg["igst"] += _f(inv.get("igst"))
        agg["cgst"] += _f(inv.get("cgst"))
        agg["sgst"] += _f(inv.get("sgst"))
        agg["cess"] += _f(inv.get("cess"))

    cnt_map = {r["sec_name"]: r for r in section_counts}
    ordered_secs: list[str] = []
    for r in section_counts:
        if r["sec_name"] not in ordered_secs:
            ordered_secs.append(r["sec_name"])
    for sec in sec_sum_map:
        if sec not in ordered_secs:
            ordered_secs.append(sec)

    out: list[dict[str, Any]] = []
    for sec in ordered_secs:
        sm = sec_sum_map.get(sec, {})
        cnt = cnt_map.get(sec, {})
        agg = inv_agg.get(sec, {})
        rec_cnt = _i(sm.get("ttl_rec")) or _i(cnt.get("proc_cnt")) or _i(agg.get("cnt"))
        val = round(_f(sm.get("ttl_val")) or _f(agg.get("val")), 2)
        txval = round(_f(sm.get("ttl_tax")) or _f(sm.get("ttl_txval")) or _f(agg.get("txval")), 2)
        igst = round(_f(sm.get("ttl_igst")) or _f(agg.get("igst")), 2)
        cgst = round(_f(sm.get("ttl_cgst")) or _f(agg.get("cgst")), 2)
        sgst = round(_f(sm.get("ttl_sgst")) or _f(agg.get("sgst")), 2)
        cess = round(_f(sm.get("ttl_cess")) or _f(agg.get("cess")), 2)
        out.append(
            {
                "sec_name": sec,
                "label": SECTION_LABELS.get(sec, sec),
                "ttl_rec": rec_cnt,
                "err_cnt": _i(cnt.get("err_cnt")),
                "pen_cnt": _i(cnt.get("pen_cnt")),
                "ttl_val": val,
                "ttl_tax": txval,
                "ttl_igst": igst,
                "ttl_cgst": cgst,
                "ttl_sgst": sgst,
                "ttl_cess": cess,
            }
        )
    return out


def flatten_processed_invoices(
    sec_name: str,
    payload_data: dict[str, Any] | None,
    cpty_meta: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Flatten processedInvoice or section-specific rows into unified GSTR-1 document records."""
    data = payload_data or {}
    cpty = cpty_meta or {}
    rows: list[dict[str, Any]] = []
    sec = sec_name.upper()

    proc_list = data.get("processedInvoice") or []
    if sec == "HSN":
        hsn_rows: list[dict[str, Any]] = []
        if isinstance(proc_list, list) and proc_list and isinstance(proc_list[0], dict) and ("hsn_b2b" in proc_list[0] or "hsn_b2c" in proc_list[0]):
            for grp_wrap in proc_list:
                for btype, key in (("HSN-B2B", "hsn_b2b"), ("HSN-B2C", "hsn_b2c")):
                    for h in grp_wrap.get(key) or []:
                        if isinstance(h, dict):
                            hsn_rows.append((btype, h))
        else:
            for h in (data.get("hsn") or {}).get("data") or []:
                if isinstance(h, dict):
                    hsn_rows.append(("HSN", h))
            for btype, key in (("HSN-B2B", "hsn_b2b"), ("HSN-B2C", "hsn_b2c")):
                for h in data.get(key) or []:
                    if isinstance(h, dict):
                        hsn_rows.append((btype, h))
        for btype, hsn_grp in hsn_rows:
            rows.append(
                {
                    "section": "HSN",
                    "ctin": str(hsn_grp.get("uqc") or ""),
                    "trdnm": str(hsn_grp.get("user_desc") or hsn_grp.get("desc") or ""),
                    "inum": str(hsn_grp.get("hsn_sc") or ""),
                    "idt": f"Qty: {_f(hsn_grp.get('qty'))}",
                    "pos": "",
                    "inv_typ": f"{btype} • {hsn_grp.get('rt', 0)}%",
                    "rchrg": "N",
                    "val": round(_f(hsn_grp.get("val")) or (_f(hsn_grp.get("txval")) + _f(hsn_grp.get("iamt")) + _f(hsn_grp.get("camt")) + _f(hsn_grp.get("samt")) + _f(hsn_grp.get("csamt"))), 2),
                    "txval": round(_f(hsn_grp.get("txval")), 2),
                    "igst": round(_f(hsn_grp.get("iamt")), 2),
                    "cgst": round(_f(hsn_grp.get("camt")), 2),
                    "sgst": round(_f(hsn_grp.get("samt")), 2),
                    "cess": round(_f(hsn_grp.get("csamt")), 2),
                    "flag": "U",
                    "srctyp": "",
                    "irn": "",
                    "irngendate": "",
                }
            )
        return rows

    if isinstance(proc_list, list) and proc_list:
        for inv in proc_list:
            if not isinstance(inv, dict):
                continue
            rows.append(
                {
                    "section": sec,
                    "ctin": str(inv.get("ctin") or cpty.get("ctin") or ""),
                    "trdnm": str(cpty.get("trade_name") or inv.get("cname") or ""),
                    "inum": str(inv.get("inum") or inv.get("nt_num") or inv.get("hsn_sc") or ""),
                    "idt": str(inv.get("idt") or inv.get("nt_dt") or ""),
                    "pos": str(inv.get("pos") or ""),
                    "inv_typ": str(inv.get("inv_typ") or inv.get("ntty") or inv.get("sply_ty") or "R"),
                    "rchrg": str(inv.get("rchrg") or "N"),
                    "val": round(_f(inv.get("val")), 2),
                    "txval": round(_f(inv.get("invtxval") if "invtxval" in inv else inv.get("txval")), 2),
                    "igst": round(_f(inv.get("inviamt") if "inviamt" in inv else inv.get("iamt")), 2),
                    "cgst": round(_f(inv.get("invcamt") if "invcamt" in inv else inv.get("camt")), 2),
                    "sgst": round(_f(inv.get("invsamt") if "invsamt" in inv else inv.get("samt")), 2),
                    "cess": round(_f(inv.get("invcsamt") if "invcsamt" in inv else inv.get("csamt")), 2),
                    "flag": str(inv.get("flag") or ""),
                    "srctyp": str(inv.get("srctyp") or ""),
                    "irn": str(inv.get("irn") or ""),
                    "irngendate": str(inv.get("irngendate") or ""),
                }
            )
        return rows

    if sec == "HSN":
        for hsn_grp in (data.get("hsn") or {}).get("data") or data.get("hsn_b2b") or data.get("hsn_b2c") or []:
            if not isinstance(hsn_grp, dict):
                continue
            rows.append(
                {
                    "section": "HSN",
                    "ctin": str(hsn_grp.get("uqc") or ""),
                    "trdnm": str(hsn_grp.get("desc") or ""),
                    "inum": str(hsn_grp.get("hsn_sc") or ""),
                    "idt": f"Qty: {_f(hsn_grp.get('qty'))}",
                    "pos": "",
                    "inv_typ": f"Rate {hsn_grp.get('rt', 0)}%",
                    "rchrg": "N",
                    "val": round(_f(hsn_grp.get("val")), 2),
                    "txval": round(_f(hsn_grp.get("txval")), 2),
                    "igst": round(_f(hsn_grp.get("iamt")), 2),
                    "cgst": round(_f(hsn_grp.get("camt")), 2),
                    "sgst": round(_f(hsn_grp.get("samt")), 2),
                    "cess": round(_f(hsn_grp.get("csamt")), 2),
                    "flag": "U",
                    "srctyp": "",
                    "irn": "",
                    "irngendate": "",
                }
            )
    elif sec == "DOC":
        for doc_det in (data.get("doc_issue") or {}).get("doc_det") or []:
            if not isinstance(doc_det, dict):
                continue
            doc_num = doc_det.get("doc_num")
            for d in doc_det.get("docs") or []:
                if not isinstance(d, dict):
                    continue
                rows.append(
                    {
                        "section": "DOC",
                        "ctin": f"Doc #{doc_num}",
                        "trdnm": f"Sr {d.get('from', '')} to {d.get('to', '')}",
                        "inum": f"Net: {_i(d.get('net_issue'))}",
                        "idt": f"Tot: {_i(d.get('totnum'))} / Cancel: {_i(d.get('cancel'))}",
                        "pos": "",
                        "inv_typ": "DOC",
                        "rchrg": "N",
                        "val": 0.0,
                        "txval": 0.0,
                        "igst": 0.0,
                        "cgst": 0.0,
                        "sgst": 0.0,
                        "cess": 0.0,
                        "flag": "U",
                        "srctyp": "",
                        "irn": "",
                        "irngendate": "",
                    }
                )
    elif sec == "NIL":
        for n in (data.get("nil") or {}).get("inv") or []:
            if not isinstance(n, dict):
                continue
            nil_amt = round(_f(n.get("nil_amt")) + _f(n.get("expt_amt")) + _f(n.get("ngsup_amt")), 2)
            rows.append(
                {
                    "section": "NIL",
                    "ctin": str(n.get("sply_ty") or ""),
                    "trdnm": f"Nil: {_f(n.get('nil_amt')):.2f}, Exempt: {_f(n.get('expt_amt')):.2f}, Non-GST: {_f(n.get('ngsup_amt')):.2f}",
                    "inum": str(n.get("sply_ty") or "NIL"),
                    "idt": "",
                    "pos": "",
                    "inv_typ": "NIL",
                    "rchrg": "N",
                    "val": nil_amt,
                    "txval": nil_amt,
                    "igst": 0.0,
                    "cgst": 0.0,
                    "sgst": 0.0,
                    "cess": 0.0,
                    "flag": "U",
                    "srctyp": "",
                    "irn": "",
                    "irngendate": "",
                }
            )
    return rows
