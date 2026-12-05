"""Currency, date, and HTML formatting helpers."""

from __future__ import annotations

import calendar
import html
from typing import Any


def esc_html(val: Any) -> str:
    """Escape HTML special characters and display missing values as N/A."""
    if val is None or val == "":
        return "N/A"
    return html.escape(str(val))


def fmt_inr(val: Any) -> str:
    """Format a number using Indian comma grouping and 2 decimal places."""
    if val is None or val == "":
        return "N/A"
    if val == "-":
        return "-"
    try:
        num = float(val)
    except (TypeError, ValueError):
        return "N/A"

    neg = num < 0
    num = abs(num)
    whole, frac = f"{num:.2f}".split(".")
    if len(whole) > 3:
        last3 = whole[-3:]
        rest = whole[:-3]
        parts = []
        while len(rest) > 2:
            parts.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            parts.append(rest)
        grouped = ",".join(reversed(parts)) + "," + last3
    else:
        grouped = whole
    return f"-{grouped}.{frac}" if neg else f"{grouped}.{frac}"


def period_labels(rtn_prd: str, form: dict[str, Any] | None = None) -> tuple[str, str]:
    """Resolve (Financial Year, Month Name) from formdetails or MMYYYY."""
    form = form or {}
    fy = str(form.get("fy") or "").strip()
    fm = str(form.get("fm") or "").strip()
    if (not fy or not fm) and len(rtn_prd) == 6 and rtn_prd.isdigit():
        mm = int(rtn_prd[:2])
        yyyy = int(rtn_prd[2:])
        if 1 <= mm <= 12:
            fm = fm or calendar.month_name[mm]
            start_yr = yyyy if mm >= 4 else yyyy - 1
            fy = fy or f"{start_yr}-{str(start_yr + 1)[-2:]}"
    return fy or "N/A", fm or rtn_prd or "N/A"
