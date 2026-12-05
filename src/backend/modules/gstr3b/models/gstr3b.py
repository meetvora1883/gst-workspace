"""GSTR-3B data extraction and Table 6.1 calculation helpers."""

from __future__ import annotations

from typing import Any

from src.backend.utils.formatters import fmt_inr


def endpoint_data(endpoints: dict[str, Any], name: str) -> dict[str, Any]:
    """Safely extract .data from an endpoint response only when status != 0."""
    entry = endpoints.get(name)
    if not isinstance(entry, dict) or entry.get("status") == 0:
        return {}
    data = entry.get("data")
    return data if isinstance(data, dict) else {}


def is_filing_verified(form: dict[str, Any], endpoints: dict[str, Any]) -> bool:
    """Return True only when portal metadata confirms status == FIL."""
    if form.get("status") == "FIL":
        return True
    role_data = endpoint_data(endpoints, "rolestatus")
    for group in role_data.get("user") or []:
        for ret in group.get("returns") or []:
            if ret.get("return_ty") == "GSTR3B" and ret.get("status") == "FIL":
                return True
    return False


def extract_paid_matrix(taxpay_data: dict[str, Any], trancd: int) -> dict[str, dict[str, str]]:
    """Build Table 6.1 payment rows aligned with gstr3bctrl.js for trancd 30002 / 30003."""
    db = taxpay_data.get("returnsDbCdredList")
    has_db = isinstance(db, dict)
    tax_pay_list = (db.get("tax_pay") or []) if has_db else []
    tax_paid = (db.get("tax_paid") or {}) if has_db else {}
    cash_list = tax_paid.get("pd_by_cash") or []
    itc_list = tax_paid.get("pd_by_itc") or []
    nls_list = tax_paid.get("pd_by_nls") or []
    net_list = (db.get("net_tax_pay") or []) if has_db else []

    tax_pay_row = next((r for r in tax_pay_list if r.get("trancd") == trancd), None)
    cash_row = next((r for r in cash_list if r.get("trancd") == trancd), None)
    itc_row = next((r for r in itc_list if r.get("trancd") == trancd), None)
    nls_row = next((r for r in nls_list if r.get("trancd") == trancd), None)
    net_row = next((r for r in net_list if r.get("trancd") == trancd), None)

    heads = [
        ("Integrated tax", "igst"),
        ("Central tax", "cgst"),
        ("State/UT tax", "sgst"),
        ("Cess", "cess"),
    ]
    rows: dict[str, dict[str, str]] = {}
    for label, key in heads:
        if not has_db or tax_pay_row is None:
            rows[label] = {
                "tax_payable": "N/A",
                "adj_neg": "N/A",
                "net_payable": "N/A",
                "itc_i": "N/A",
                "itc_c": "N/A",
                "itc_s": "N/A",
                "itc_cs": "N/A",
                "cash_tx": "N/A",
                "cash_intr": "N/A",
                "cash_fee": "N/A",
            }
            continue

        tp = tax_pay_row.get(key) or {}
        cs = (cash_row or {}).get(key) or {}
        nls = (nls_row or {}).get(key) or {}
        net_tp = (net_row or {}).get(key) or {}
        itc_src = itc_row or {}

        if trancd == 30002:
            if key == "igst":
                itc_cols: tuple[Any, ...] = (
                    itc_src.get("igst_igst_amt", 0),
                    itc_src.get("igst_cgst_amt", 0),
                    itc_src.get("igst_sgst_amt", 0),
                    "-",
                )
                late_cash = "-"
            elif key == "cgst":
                itc_cols = (
                    itc_src.get("cgst_igst_amt", 0),
                    itc_src.get("cgst_cgst_amt", 0),
                    "-",
                    "-",
                )
                late_cash = fmt_inr(cs.get("fee", 0))
            elif key == "sgst":
                itc_cols = (
                    itc_src.get("sgst_igst_amt", 0),
                    "-",
                    itc_src.get("sgst_sgst_amt", 0),
                    "-",
                )
                late_cash = fmt_inr(cs.get("fee", 0))
            else:
                itc_cols = ("-", "-", "-", itc_src.get("cess_cess_amt", 0))
                late_cash = "-"
            intr_cash = fmt_inr(cs.get("intr", 0))
        else:
            itc_cols = ("-", "-", "-", "-")
            intr_cash = "-"
            late_cash = "-"

        tx_val = tp.get("tx")
        adj_val = nls.get("tx", 0 if "tx" in tp or nls_row is not None else None)
        net_val = net_tp.get("tx", tx_val)
        rows[label] = {
            "tax_payable": fmt_inr(tx_val),
            "adj_neg": fmt_inr(adj_val),
            "net_payable": fmt_inr(net_val),
            "itc_i": fmt_inr(itc_cols[0]) if itc_cols[0] != "-" else "-",
            "itc_c": fmt_inr(itc_cols[1]) if itc_cols[1] != "-" else "-",
            "itc_s": fmt_inr(itc_cols[2]) if itc_cols[2] != "-" else "-",
            "itc_cs": fmt_inr(itc_cols[3]) if itc_cols[3] != "-" else "-",
            "cash_tx": fmt_inr(cs.get("tx", 0)),
            "cash_intr": intr_cash,
            "cash_fee": late_cash,
        }
    return rows
