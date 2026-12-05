"""GSTR-2B data normalization helpers for ITC summary, suppliers, and invoices."""

from __future__ import annotations

from typing import Any


def _f(val: Any) -> float:
    try:
        return float(val or 0.0)
    except (TypeError, ValueError):
        return 0.0


def _tax_dict(obj: dict[str, Any] | None) -> dict[str, float]:
    o = obj if isinstance(obj, dict) else {}
    return {
        "txval": _f(o.get("txval")),
        "igst": _f(o.get("igst")),
        "cgst": _f(o.get("cgst")),
        "sgst": _f(o.get("sgst")),
        "cess": _f(o.get("cess")),
    }


def extract_itc_summary_tables(itcsumm: dict[str, Any] | None) -> dict[str, list[dict[str, Any]]]:
    """Build structured rows for the 4 GSTR-2B summary tabs matching the GST Portal."""
    summ = itcsumm if isinstance(itcsumm, dict) else {}

    avl = summ.get("itcavl") or {}
    nonrev = avl.get("nonrevsup") or {}
    rev = avl.get("revsup") or {}
    other = avl.get("othersup") or {}

    itc_available = [
        {
            "part": "Part A",
            "sr_no": "I",
            "heading": "All other ITC - Supplies from registered persons",
            "gstr3b_table": "4(A)(5)",
            **_tax_dict(nonrev),
        },
        {
            "part": "Part A",
            "sr_no": "II",
            "heading": "Inward Supplies from ISD",
            "gstr3b_table": "4(A)(4)",
            **_tax_dict(nonrev.get("isd") or avl.get("isd")),
        },
        {
            "part": "Part A",
            "sr_no": "III",
            "heading": "Inward Supplies liable for reverse charge",
            "gstr3b_table": "3.1(d) / 4(A)(3)",
            **_tax_dict(rev),
        },
        {
            "part": "Part A",
            "sr_no": "IV",
            "heading": "Import of Goods",
            "gstr3b_table": "4(A)(1)",
            **_tax_dict(nonrev.get("impg") or avl.get("impg")),
        },
        {
            "part": "Part B",
            "sr_no": "I",
            "heading": "Others (Credit Notes / Amendments)",
            "gstr3b_table": "4(A)",
            **_tax_dict(other),
        },
    ]

    unavl = summ.get("itcunavl") or {}
    u_nonrev = unavl.get("nonrevsup") or {}
    u_other = unavl.get("othersup") or {}
    itc_not_available = [
        {
            "part": "Part A",
            "sr_no": "I",
            "heading": "All other ITC - Supplies from registered persons",
            "gstr3b_table": "Not Available",
            **_tax_dict(u_nonrev),
        },
        {
            "part": "Part A",
            "sr_no": "II",
            "heading": "Inward Supplies from ISD",
            "gstr3b_table": "Not Available",
            **_tax_dict(u_nonrev.get("isd") or unavl.get("isd")),
        },
        {
            "part": "Part A",
            "sr_no": "III",
            "heading": "Inward Supplies liable for reverse charge",
            "gstr3b_table": "Not Available",
            **_tax_dict(unavl.get("revsup")),
        },
        {
            "part": "Part B",
            "sr_no": "I",
            "heading": "Others",
            "gstr3b_table": "Not Available",
            **_tax_dict(u_other),
        },
    ]

    itcrev = summ.get("itcRev") or summ.get("itcrev") or {}
    itc_reversal = [
        {
            "part": "Part A",
            "sr_no": "I",
            "heading": "ITC Reversal - B2B / Credit Notes (Rule 38/42/43 / Sec 17(5) / IMS)",
            "gstr3b_table": "4(B)(1) / 4(B)(2)",
            **_tax_dict(itcrev.get("b2b") or itcrev),
        },
    ]

    itcrej = summ.get("itcRejected") or summ.get("itcrej") or {}
    itc_rejected = [
        {
            "part": "Part A",
            "sr_no": "I",
            "heading": "Rejected Supplies / Documents (IMS)",
            "gstr3b_table": "Not in GSTR-3B",
            **_tax_dict(itcrej.get("b2b") or itcrej),
        },
    ]

    return {
        "itc_available": itc_available,
        "itc_not_available": itc_not_available,
        "itc_reversal": itc_reversal,
        "itc_rejected": itc_rejected,
    }


def flatten_docdata_invoices(docdata: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Flatten all GSTR-2B document/invoice sections (B2B, B2BA, CDNR, CDNRA, ISD, IMPG, etc.)."""
    dd = docdata if isinstance(docdata, dict) else {}
    rows: list[dict[str, Any]] = []
    sr = 1

    # Supplier-grouped invoice/note sections
    section_specs = [
        ("b2b", "B2B", "inv", "inum", "typ"),
        ("b2ba", "B2BA", "inv", "inum", "typ"),
        ("cdnr", "CDNR", "nt", "ntnum", "typ"),
        ("cdnra", "CDNRA", "nt", "ntnum", "typ"),
        ("isd", "ISD", "doclist", "docnum", "doctyp"),
        ("isda", "ISDA", "doclist", "docnum", "doctyp"),
        ("ecom", "ECO", "inv", "inum", "typ"),
        ("ecoma", "ECOA", "inv", "inum", "typ"),
    ]

    for raw_key, sec_label, list_key, num_key, typ_key in section_specs:
        suppliers = dd.get(raw_key)
        if not isinstance(suppliers, list):
            continue
        for sup in suppliers:
            if not isinstance(sup, dict):
                continue
            ctin = str(sup.get("ctin") or "")
            trdnm = str(sup.get("trdnm") or "")
            supprd = str(sup.get("supprd") or "")
            supfildt = str(sup.get("supfildt") or "")
            docs = sup.get(list_key) or sup.get("inv") or sup.get("nt") or []
            if not isinstance(docs, list):
                continue
            for doc in docs:
                if not isinstance(doc, dict):
                    continue
                docnum = str(doc.get(num_key) or doc.get("inum") or doc.get("ntnum") or doc.get("docnum") or "")
                rows.append(
                    {
                        "sr_no": sr,
                        "section": sec_label,
                        "ctin": ctin,
                        "trdnm": trdnm,
                        "supprd": supprd,
                        "supfildt": supfildt,
                        "docnum": docnum,
                        "doc_type": str(doc.get(typ_key) or doc.get("suptyp") or "R"),
                        "dt": str(doc.get("dt") or doc.get("docdt") or ""),
                        "val": _f(doc.get("val")),
                        "pos": str(doc.get("pos") or ""),
                        "rev": str(doc.get("rev") or "N"),
                        "itcavl": str(doc.get("itcavl") or "Y"),
                        "rsn": str(doc.get("rsn") or ""),
                        "srctyp": str(doc.get("srctyp") or ""),
                        "irn": str(doc.get("irn") or ""),
                        "irngendate": str(doc.get("irngendate") or ""),
                        "imsStatus": str(doc.get("imsStatus") or ""),
                        "txval": _f(doc.get("txval")),
                        "igst": _f(doc.get("igst")),
                        "cgst": _f(doc.get("cgst")),
                        "sgst": _f(doc.get("sgst")),
                        "cess": _f(doc.get("cess")),
                    }
                )
                sr += 1

    # Import of Goods (IMPG / IMPGSEZ) flat BOE entries
    for raw_key, sec_label in (("impg", "IMPG"), ("impgsez", "IMPGSEZ")):
        items = dd.get(raw_key)
        if not isinstance(items, list):
            continue
        for doc in items:
            if not isinstance(doc, dict):
                continue
            rows.append(
                {
                    "sr_no": sr,
                    "section": sec_label,
                    "ctin": str(doc.get("stin") or doc.get("ctin") or ""),
                    "trdnm": str(doc.get("trdnm") or doc.get("portcd") or ""),
                    "supprd": str(doc.get("refdt") or ""),
                    "supfildt": str(doc.get("recdt") or ""),
                    "docnum": str(doc.get("boenum") or ""),
                    "doc_type": "BOE",
                    "dt": str(doc.get("boedt") or ""),
                    "val": _f(doc.get("txval")),
                    "pos": str(doc.get("portcd") or ""),
                    "rev": "N",
                    "itcavl": str(doc.get("itcavl") or "Y"),
                    "rsn": "",
                    "srctyp": "ICEGATE",
                    "irn": "",
                    "irngendate": "",
                    "imsStatus": "",
                    "txval": _f(doc.get("txval")),
                    "igst": _f(doc.get("igst")),
                    "cgst": 0.0,
                    "sgst": 0.0,
                    "cess": _f(doc.get("cess")),
                }
            )
            sr += 1

    return rows


def flatten_supplier_summary(cpsumm: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Flatten supplier-wise summary across GSTR-2B sections."""
    cp = cpsumm if isinstance(cpsumm, dict) else {}
    rows: list[dict[str, Any]] = []
    sr = 1
    for sec_key, sec_label in (
        ("b2b", "B2B"),
        ("b2ba", "B2BA"),
        ("cdnr", "CDNR"),
        ("cdnra", "CDNRA"),
        ("isd", "ISD"),
        ("isda", "ISDA"),
        ("ecom", "ECO"),
    ):
        items = cp.get(sec_key)
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict):
                continue
            rows.append(
                {
                    "sr_no": sr,
                    "section": sec_label,
                    "ctin": str(item.get("ctin") or ""),
                    "trdnm": str(item.get("trdnm") or ""),
                    "supprd": str(item.get("supprd") or ""),
                    "supfildt": str(item.get("supfildt") or ""),
                    "ttldocs": int(item.get("ttldocs") or 0),
                    "txval": _f(item.get("txval")),
                    "igst": _f(item.get("igst")),
                    "cgst": _f(item.get("cgst")),
                    "sgst": _f(item.get("sgst")),
                    "cess": _f(item.get("cess")),
                }
            )
            sr += 1
    return rows
