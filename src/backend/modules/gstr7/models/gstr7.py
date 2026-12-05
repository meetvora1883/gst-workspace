"""GSTR-7 (TDS Return) data normalization models."""

from __future__ import annotations

from typing import Any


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


def normalize_gstr7_summary(summary_data: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Normalize Table 3 (TDS) and Table 4 (TDSA) summary from /returns2/auth/api/gstr7/summary."""
    d = summary_data or {}
    tds = d.get("tds") or {}
    tdsa = d.get("tdsa") or {}
    return [
        {
            "section": "TDS",
            "label": "Table 3 - Details of Tax Deducted at Source (TDS)",
            "no_gstin": _i(tds.get("no_gstin")),
            "no_rec": _i(tds.get("no_rec")),
            "ttl_amtDed": round(_f(tds.get("ttl_amtDed")), 2),
            "ttl_igst": round(_f(tds.get("ttl_igst")), 2),
            "ttl_cgst": round(_f(tds.get("ttl_cgst")), 2),
            "ttl_sgst": round(_f(tds.get("ttl_sgst")), 2),
        },
        {
            "section": "TDSA",
            "label": "Table 4 - Amendments to TDS Details (TDSA)",
            "no_gstin": _i(tdsa.get("no_gstin")),
            "no_rec": _i(tdsa.get("no_rec")),
            "ttl_amtDed": round(_f(tdsa.get("ttl_amtDed")), 2),
            "ttl_igst": round(_f(tdsa.get("ttl_igst")), 2),
            "ttl_cgst": round(_f(tdsa.get("ttl_cgst")), 2),
            "ttl_sgst": round(_f(tdsa.get("ttl_sgst")), 2),
        },
    ]


def normalize_gstr7_deductee_counts(totalsummary_data: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Normalize {ctin: {proc_cnt, err_cnt, pen_cnt}} map from /returns2/auth/api/gstr7/totalsummarycount."""
    if not isinstance(totalsummary_data, dict):
        return []
    out: list[dict[str, Any]] = []
    for ctin, det in totalsummary_data.items():
        if not isinstance(det, dict):
            continue
        gstin_ded = str(ctin or "").strip().upper()
        if len(gstin_ded) != 15:
            continue
        out.append(
            {
                "gstin_ded": gstin_ded,
                "trdnm": str(det.get("trade_name") or det.get("deductee_name") or det.get("legalName") or ""),
                "proc_cnt": _i(det.get("proc_cnt")),
                "err_cnt": _i(det.get("err_cnt")),
                "pen_cnt": _i(det.get("pen_cnt")),
                "ival": 0.0,
                "amt_ded": 0.0,
                "igst": 0.0,
                "cgst": 0.0,
                "sgst": 0.0,
            }
        )
    return out


def flatten_gstr7_records(
    section: str,
    payload_data: dict[str, Any] | None,
    ctin_hint: str = "",
    name_hint: str = "",
) -> list[dict[str, Any]]:
    """Flatten TDS / TDSA deductee and invoice-wise (inv[]) rows from /returns2/auth/api/gstr7/tds or /tdsa."""
    d = payload_data or {}
    sec = section.upper()
    raw_list = d.get(sec.lower()) or d.get("tds") or d.get("tdsa") or d.get("processedInvoice") or []
    rows: list[dict[str, Any]] = []
    if not isinstance(raw_list, list):
        return rows
    for item in raw_list:
        if not isinstance(item, dict):
            continue
        gstin_ded = str(item.get("gstin_ded") or item.get("ctin") or ctin_hint or "").strip()
        trdnm = str(item.get("deductee_name") or item.get("tradeName") or item.get("legalName") or item.get("cname") or name_hint or "")
        inv_list = item.get("inv")
        if isinstance(inv_list, list) and inv_list:
            for inv in inv_list:
                if not isinstance(inv, dict):
                    continue
                rows.append(
                    {
                        "section": sec,
                        "gstin_ded": gstin_ded,
                        "trdnm": trdnm,
                        "inum": str(inv.get("inum") or ""),
                        "idt": str(inv.get("idt") or ""),
                        "ival": round(_f(inv.get("ival") if "ival" in inv else inv.get("val")), 2),
                        "amt_ded": round(_f(inv.get("amt_ded") if "amt_ded" in inv else inv.get("amtDed")), 2),
                        "igst": round(_f(inv.get("iamt") if "iamt" in inv else inv.get("igst")), 2),
                        "cgst": round(_f(inv.get("camt") if "camt" in inv else inv.get("cgst")), 2),
                        "sgst": round(_f(inv.get("samt") if "samt" in inv else inv.get("sgst")), 2),
                        "omon": str(inv.get("omon") or item.get("omon") or ""),
                        "ogstin_ded": str(inv.get("ogstin_ded") or item.get("ogstin_ded") or ""),
                        "oamt_ded": round(_f(inv.get("oamt_ded") if "oamt_ded" in inv else item.get("oamt_ded")), 2),
                        "flag": str(inv.get("flag") or item.get("flag") or ""),
                        "chksum": str(inv.get("chksum") or item.get("chksum") or ""),
                        "edit_delete_disabled": (str(inv.get("idt") or "") == "NA" and str(inv.get("inum") or "") == "NA"),
                    }
                )
        else:
            rows.append(
                {
                    "section": sec,
                    "gstin_ded": gstin_ded,
                    "trdnm": trdnm,
                    "inum": str(item.get("inum") or ""),
                    "idt": str(item.get("idt") or ""),
                    "ival": round(_f(item.get("ival") if "ival" in item else item.get("val")), 2),
                    "amt_ded": round(_f(item.get("amt_ded") if "amt_ded" in item else item.get("amtDed")), 2),
                    "igst": round(_f(item.get("iamt") if "iamt" in item else item.get("igst")), 2),
                    "cgst": round(_f(item.get("camt") if "camt" in item else item.get("cgst")), 2),
                    "sgst": round(_f(item.get("samt") if "samt" in item else item.get("sgst")), 2),
                    "omon": str(item.get("omon") or ""),
                    "ogstin_ded": str(item.get("ogstin_ded") or ""),
                    "oamt_ded": round(_f(item.get("oamt_ded")), 2),
                    "flag": str(item.get("flag") or ""),
                    "chksum": str(item.get("chksum") or ""),
                    "edit_delete_disabled": (str(item.get("idt") or "") == "NA" and str(item.get("inum") or "") == "NA"),
                }
            )
    return rows


def extract_gstr7_payment_cards(summary_data: dict[str, Any] | None) -> tuple[dict[str, Any], dict[str, Any]]:
    """Extract Card 5&6 (Payment of tax) and Card 8 (Electronic cash ledger debit) from gstr7/summary."""
    d = summary_data or {}
    heads = ("igst", "cgst", "sgst", "cess")

    tax_payable = 0.0
    intr_payable = 0.0
    fee_payable = 0.0
    for row in d.get("tax_pay") or []:
        if not isinstance(row, dict):
            continue
        for h in heads:
            hd = row.get(h) or {}
            tax_payable += _f(hd.get("tx"))
            intr_payable += _f(hd.get("intr"))
            fee_payable += _f(hd.get("fee"))

    cash_tax = 0.0
    cash_intr = 0.0
    cash_fee = 0.0
    debit_ids: list[str] = []
    pd_cash = (d.get("tax_paid") or {}).get("pd_by_cash") or []
    for row in pd_cash:
        if not isinstance(row, dict):
            continue
        if row.get("debit_id"):
            debit_ids.append(str(row["debit_id"]))
        for h in heads:
            hd = row.get(h) or {}
            cash_tax += _f(hd.get("tx"))
            cash_intr += _f(hd.get("intr"))
            cash_fee += _f(hd.get("fee"))

    total_paid = round(cash_tax + cash_intr + cash_fee, 2)
    payment_card = {
        "tax_payable": round(tax_payable, 2),
        "interest_payable": round(intr_payable, 2),
        "late_fee_payable": round(fee_payable, 2),
        "total_amount_paid": total_paid,
    }
    cash_ledger_card = {
        "tax_to_be_paid": round(cash_tax or tax_payable, 2),
        "interest": round(cash_intr or intr_payable, 2),
        "late_fees": round(cash_fee or fee_payable, 2),
        "debit_ids": debit_ids,
    }
    return payment_card, cash_ledger_card
