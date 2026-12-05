"""Input validation helpers for GST Workspace."""

from __future__ import annotations

import re

RTN_PRD_RE = re.compile(r"^(0[1-9]|1[0-2])\d{4}$")
GSTIN_RE = re.compile(r"^[0-9]{2}[A-Z0-9]{10}[0-9A-Z]{3}$")

QUARTER_BY_MONTH: dict[int, tuple[str, str, int]] = {
    4: ("Q1", "Apr-Jun", 6),
    5: ("Q1", "Apr-Jun", 6),
    6: ("Q1", "Apr-Jun", 6),
    7: ("Q2", "Jul-Sep", 9),
    8: ("Q2", "Jul-Sep", 9),
    9: ("Q2", "Jul-Sep", 9),
    10: ("Q3", "Oct-Dec", 12),
    11: ("Q3", "Oct-Dec", 12),
    12: ("Q3", "Oct-Dec", 12),
    1: ("Q4", "Jan-Mar", 3),
    2: ("Q4", "Jan-Mar", 3),
    3: ("Q4", "Jan-Mar", 3),
}


def quarter_for_period(rtn_prd: str) -> tuple[str, str, str, str]:
    """Return (quarter_key, q_code, q_range, quarter_end_mmyyyy) for validated MMYYYY."""
    cleaned = validate_rtn_prd(rtn_prd)
    mm = int(cleaned[:2])
    yyyy = int(cleaned[2:])
    fy_start = yyyy if mm >= 4 else yyyy - 1
    fy_str = f"{fy_start}-{str(fy_start + 1)[-2:]}"
    q_code, q_range, end_mm = QUARTER_BY_MONTH[mm]
    end_yyyy = fy_start if end_mm >= 4 else fy_start + 1
    q_end_prd = f"{end_mm:02d}{end_yyyy:04d}"
    return (f"{fy_str}:{q_code}", q_code, q_range, q_end_prd)


def filter_periods_for_filing_pref(
    periods: list[str],
    quarter_prefs: dict[str, str] | None = None,
) -> list[str]:
    """Keep only valid GSTR-3B filing periods based on per-quarter Monthly (M) vs Quarterly (Q) preference."""
    prefs = quarter_prefs or {}
    if not prefs:
        return list(periods)
    filtered: list[str] = []
    for prd in periods:
        if (int(prd[2:]), int(prd[:2])) < (2021, 1):
            filtered.append(prd)
            continue
        q_key, _q_code, _q_range, q_end_prd = quarter_for_period(prd)
        if prefs.get(q_key) == "Q":
            if prd == q_end_prd:
                filtered.append(prd)
        else:
            filtered.append(prd)
    return filtered


def validate_rtn_prd(rtn_prd: str | None) -> str:
    """Validate MMYYYY return period format."""
    cleaned = (rtn_prd or "").strip()
    if not RTN_PRD_RE.match(cleaned):
        raise ValueError("Invalid return period. Expected MMYYYY (e.g. 092026).")
    return cleaned


def period_sort_key(rtn_prd: str) -> tuple[int, int]:
    """Convert validated MMYYYY into chronological (YYYY, MM) tuple."""
    p = validate_rtn_prd(rtn_prd)
    return (int(p[2:]), int(p[:2]))


def expand_period_range(from_prd: str | None, to_prd: str | None) -> list[str]:
    """Generate inclusive chronological list of MMYYYY periods from from_prd to to_prd."""
    fy, fm = period_sort_key(from_prd or "")
    ty, tm = period_sort_key(to_prd or "")
    if (fy, fm) > (ty, tm):
        raise ValueError("'From Month' must be earlier than or equal to 'To Month'.")
    out: list[str] = []
    y, m = fy, fm
    while (y, m) <= (ty, tm):
        out.append(f"{m:02d}{y:04d}")
        m += 1
        if m > 12:
            m = 1
            y += 1
        if len(out) > 120:
            raise ValueError("Bulk period range exceeds maximum of 120 months.")
    return out


def validate_gstin(gstin: str | None) -> str:
    """Validate 15-character GSTIN format."""
    cleaned = (gstin or "").strip().upper()
    if not GSTIN_RE.match(cleaned):
        raise ValueError("Invalid GSTIN format.")
    return cleaned


def validate_login_payload(username: str | None, password: str | None, captcha: str | None) -> tuple[str, str, str]:
    """Validate non-empty login credentials and CAPTCHA."""
    uname = (username or "").strip()
    pwd = password or ""
    cap = (captcha or "").strip()
    if not uname or not pwd or not cap:
        raise ValueError("Username, password, and CAPTCHA are required.")
    if len(uname) > 64 or len(pwd) > 128 or len(cap) > 20:
        raise ValueError("Login field exceeds maximum allowed length.")
    return uname, pwd, cap


def validate_cookie_header(cookie_header: str | None) -> list[tuple[str, str]]:
    """Parse and validate a browser Cookie header string."""
    raw = (cookie_header or "").strip()
    if not raw or "=" not in raw:
        raise ValueError("Invalid Cookie header format.")
    if "\r" in raw or "\n" in raw:
        raise ValueError("Cookie header must not contain newline characters.")

    pairs: list[tuple[str, str]] = []
    for part in raw.split(";"):
        if "=" in part:
            name, val = part.split("=", 1)
            name = name.strip()
            val = val.strip()
            if name and val:
                pairs.append((name, val))
    if not pairs:
        raise ValueError("No valid cookies found in Cookie header.")
    return pairs
