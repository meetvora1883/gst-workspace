"""Session state and portal metadata service."""

from __future__ import annotations

from typing import Any

from src.backend.models.gst import TaxpayerProfile
from src.backend.services.gst_client import GSTClient
from src.backend.utils.logger import get_logger
from src.backend.utils.security import is_access_denied, safe_json, sanitize_filename_part
from src.backend.utils.validators import filter_periods_for_filing_pref, quarter_for_period, validate_rtn_prd
from src.config import RETURNS_BASE, SERVICES_BASE

LOGGER = get_logger("gst_workspace.session")


class SessionService:
    """Manages active GST portal session metadata and cached dropdown/snapshot."""

    def __init__(self, client: GSTClient) -> None:
        self.client = client
        self.logged_in = False
        self.ustatus: dict[str, Any] = {}
        self.filing_snapshot: dict[str, Any] = {}
        self.dropdown: dict[str, Any] = {}
        self.raw_dropdown: dict[str, Any] = {}
        self.quarter_prefs: dict[str, str] = {}
        self.filing_frequency: str = "Unknown"
        self.last_gstr3b_bundle: dict[str, Any] | None = None
        self.last_gstr2b_bundle: dict[str, Any] | None = None
        self.active_client: dict[str, Any] | None = None

    def reset(self, clear_active_client: bool = True) -> None:
        with self.client.lock:
            self.logged_in = False
            self.ustatus = {}
            self.filing_snapshot = {}
            self.dropdown = {}
            self.raw_dropdown = {}
            self.quarter_prefs = {}
            self.filing_frequency = "Unknown"
            self.last_gstr3b_bundle = None
            self.last_gstr2b_bundle = None
            if clear_active_client:
                self.active_client = None
            self.client.reset()

    def invalidate(self) -> None:
        with self.client.lock:
            self.logged_in = False
            self.ustatus = {}

    def finalize_session(self) -> dict[str, Any]:
        """Validate session via ustatus and retrieve filingsnapshot + dropdown."""
        with self.client.lock:
            ustatus_resp = self.client.get(
                f"{RETURNS_BASE}/services/api/ustatus",
                headers=self.client.auth_headers(f"{RETURNS_BASE}/returns/auth/dashboard"),
            )
            if is_access_denied(ustatus_resp):
                ustatus_resp = self.client.get(
                    f"{SERVICES_BASE}/services/api/ustatus",
                    headers=self.client.auth_headers(f"{SERVICES_BASE}/services/auth/fowelcome"),
                )

            try:
                ustatus_data = safe_json(ustatus_resp, "ustatus")
            except (PermissionError, RuntimeError) as exc:
                self.invalidate()
                return {"ok": False, "error": str(exc)}

            if not ustatus_data.get("gstin"):
                self.invalidate()
                return {
                    "ok": False,
                    "error": "Session did not return an active GSTIN.",
                    "ustatus": ustatus_data,
                }

            self.logged_in = True
            self.ustatus = ustatus_data

            self.filing_snapshot = {}
            try:
                snap_resp = self.client.get(
                    f"{SERVICES_BASE}/returns/auth/api/filingsnapshot",
                    headers=self.client.auth_headers(f"{SERVICES_BASE}/services/auth/fowelcome"),
                )
                if snap_resp.ok and not is_access_denied(snap_resp):
                    self.filing_snapshot = snap_resp.json()
            except Exception:
                LOGGER.warning("Could not retrieve filingsnapshot; continuing.")

            self.raw_dropdown = {}
            self.dropdown = {}
            self.quarter_prefs = {}
            self.filing_frequency = "Unknown"
            try:
                dd_resp = self.client.get(
                    f"{RETURNS_BASE}/returns/auth/api/dropdown",
                    headers=self.client.auth_headers(f"{RETURNS_BASE}/returns/auth/dashboard"),
                )
                if dd_resp.ok and not is_access_denied(dd_resp):
                    self.raw_dropdown = dd_resp.json()
                    self.dropdown = self._enrich_dropdown_by_filing_pref(self.raw_dropdown)
            except Exception:
                LOGGER.warning("Could not retrieve returns dropdown; continuing.")

            LOGGER.info("Session validated for GSTIN=%s", sanitize_filename_part(ustatus_data.get("gstin")))
            return {
                "ok": True,
                "ustatus": self.ustatus,
                "profile": TaxpayerProfile.from_ustatus(self.ustatus).to_dict(),
                "filingsnapshot": self.filing_snapshot,
                "dropdown": self.dropdown,
                "active_client": self.active_client,
            }

    def _probe_quarter_rolestatus(self, probe_prd: str) -> dict[str, Any]:
        """Fetch rolestatus once for a quarter representative period to detect Q vs M and GSTR-3B status."""
        try:
            resp = self.client.get(
                f"{RETURNS_BASE}/returns/auth/api/rolestatus?rtn_prd={probe_prd}",
                headers=self.client.auth_headers(f"{RETURNS_BASE}/returns/auth/dashboard"),
            )
            if not resp.ok or is_access_denied(resp):
                return {}
            body = resp.json()
            if not isinstance(body, dict) or body.get("status") != 1:
                return {}
            data = body.get("data") or {}
            g3b_info: dict[str, Any] = {}
            for grp in data.get("user") or []:
                for ret in (grp or {}).get("returns") or []:
                    if (ret or {}).get("return_ty") == "GSTR3B":
                        g3b_info = ret
                        break
            return {
                "userPref": str(data.get("userPref") or "").upper(),
                "userType": str(data.get("userType") or "").upper(),
                "gstr3b_status": str(g3b_info.get("status") or ""),
                "due_dt": str(g3b_info.get("due_dt") or ""),
                "tileDisable": bool(g3b_info.get("tileDisable", False)),
            }
        except Exception:
            return {}

    def _enrich_dropdown_by_filing_pref(self, raw_dd: dict[str, Any]) -> dict[str, Any]:
        """Filter Quarterly (QRMP) M1/M2 months out while preserving Monthly periods accurately."""
        if not isinstance(raw_dd, dict) or not isinstance(raw_dd.get("data"), dict):
            return raw_dd

        snap_pref_raw = str((self.filing_snapshot.get("data") or {}).get("currFilingPref") or "").strip().lower()
        fallback_pref = "Q" if snap_pref_raw.startswith("quarter") else ("M" if snap_pref_raw.startswith("month") else "")

        years_raw = raw_dd["data"].get("Years") or []
        def _fy_key(yr_obj: dict[str, Any]) -> int:
            try:
                return int(str((yr_obj or {}).get("year") or "0")[:4])
            except ValueError:
                return 0

        years = sorted((y for y in years_raw if isinstance(y, dict)), key=_fy_key, reverse=True)
        for yr_item in years:
            ms = yr_item.get("months")
            if isinstance(ms, list):
                ms.sort(
                    key=lambda m: (int(m["value"][2:]), int(m["value"][:2]))
                    if isinstance(m, dict) and str(m.get("value") or "").isdigit() and len(str(m.get("value"))) == 6
                    else (0, 0)
                )
        quarter_probes: dict[str, tuple[str, dict[str, Any]]] = {}
        quarter_prefs: dict[str, str] = {}
        quarter_meta: dict[str, dict[str, Any]] = {}
        user_types: list[str] = []

        # Pick one probe month per quarter (prefer quarter-end month 06/09/12/03 when present)
        for yr_item in years:
            for m_item in (yr_item or {}).get("months") or []:
                val = str((m_item or {}).get("value") or "").strip()
                try:
                    val = validate_rtn_prd(val)
                except ValueError:
                    continue
                q_key, q_code, q_range, q_end_prd = quarter_for_period(val)
                existing = quarter_probes.get(q_key)
                if existing is None or val == q_end_prd:
                    quarter_probes[q_key] = (val, {"q_code": q_code, "q_range": q_range, "q_end_prd": q_end_prd})

        for q_key, (probe_prd, meta) in quarter_probes.items():
            # QRMP for GSTR-3B started from Jan 2021 (012021); before 012021, GSTR-3B was always Monthly
            if (int(probe_prd[2:]), int(probe_prd[:2])) < (2021, 1):
                quarter_prefs[q_key] = "M"
                quarter_meta[q_key] = {**meta, "probe_prd": probe_prd, "pref": "M"}
                continue

            info = self._probe_quarter_rolestatus(probe_prd)
            if info.get("userType") == "TD" or str(self.ustatus.get("utype") or "").upper() == "TD":
                pref = "M"
            else:
                pref = info.get("userPref") or ""
                if pref not in {"Q", "M"}:
                    if info.get("tileDisable") and probe_prd != meta["q_end_prd"]:
                        pref = "Q"
                    else:
                        pref = fallback_pref or "M"
            quarter_prefs[q_key] = pref
            if info.get("userType"):
                user_types.append(info["userType"])
            quarter_meta[q_key] = {**meta, "probe_prd": probe_prd, "pref": pref, **info}

        filtered_years: list[dict[str, Any]] = []
        enriched_raw_years: list[dict[str, Any]] = []
        for yr_item in years:
            if not isinstance(yr_item, dict):
                continue
            new_months: list[dict[str, Any]] = []
            raw_months: list[dict[str, Any]] = []
            for m_item in yr_item.get("months") or []:
                if not isinstance(m_item, dict):
                    continue
                val = str(m_item.get("value") or "").strip()
                m_name = str(m_item.get("month") or val)
                try:
                    val = validate_rtn_prd(val)
                except ValueError:
                    new_months.append(dict(m_item))
                    raw_months.append(dict(m_item))
                    continue

                q_key, q_code, q_range, q_end_prd = quarter_for_period(val)
                pref = quarter_prefs.get(q_key, "M")
                q_info = quarter_meta.get(q_key, {})

                if pref == "Q":
                    is_q_end = (val == q_end_prd)
                    raw_entry = dict(m_item)
                    raw_entry.update(
                        {
                            "freq": "Q",
                            "period_type": "Quarterly" if is_q_end else "IFF (Monthly)",
                            "is_iff": not is_q_end,
                            "quarter": q_code,
                            "quarter_label": f"{q_code} ({q_range})",
                            "gstr1_label": f"{q_code} ({q_range}) - {m_name} [Quarterly]" if is_q_end else f"{m_name} [IFF - {q_code}]",
                        }
                    )
                    raw_months.append(raw_entry)
                    # QRMP / Quarterly filers only file GSTR-3B and GSTR-2B on the quarter-end month (06, 09, 12, 03)
                    if not is_q_end:
                        continue
                    entry = dict(m_item)
                    entry.update(
                        {
                            "freq": "Q",
                            "period_type": "Quarterly",
                            "quarter": q_code,
                            "quarter_label": f"{q_code} ({q_range})",
                            "display_month": f"{q_code} ({q_range}) - {m_name}",
                            "gstr3b_status": q_info.get("gstr3b_status", "") if q_info.get("probe_prd") == val else "",
                            "due_dt": q_info.get("due_dt", "") if q_info.get("probe_prd") == val else "",
                        }
                    )
                    new_months.append(entry)
                else:
                    entry = dict(m_item)
                    entry.update(
                        {
                            "freq": "M",
                            "period_type": "Monthly",
                            "display_month": m_name,
                            "gstr1_label": m_name,
                            "gstr3b_status": q_info.get("gstr3b_status", "") if q_info.get("probe_prd") == val else "",
                            "due_dt": q_info.get("due_dt", "") if q_info.get("probe_prd") == val else "",
                        }
                    )
                    new_months.append(entry)
                    raw_months.append(dict(entry))

            new_yr = dict(yr_item)
            new_yr["months"] = new_months
            filtered_years.append(new_yr)
            raw_yr = dict(yr_item)
            raw_yr["months"] = raw_months
            enriched_raw_years.append(raw_yr)

        pref_set = set(quarter_prefs.values())
        if pref_set == {"Q"}:
            filing_pref = "Q"
            filing_pref_label = "Quarterly (QRMP)"
        elif pref_set == {"M"}:
            filing_pref = "M"
            filing_pref_label = "Monthly"
        elif pref_set == {"Q", "M"}:
            filing_pref = "MIXED"
            filing_pref_label = "Mixed (Monthly & Quarterly)"
        elif fallback_pref == "Q":
            filing_pref = "Q"
            filing_pref_label = "Quarterly (QRMP)"
        else:
            filing_pref = "M"
            filing_pref_label = "Monthly"

        detected_utype = user_types[0] if user_types else str(self.ustatus.get("utype") or self.ustatus.get("regType") or "").upper()
        is_tds = (detected_utype == "TD")
        if is_tds:
            filing_pref = "M"
            filing_pref_label = "Monthly (TDS • GSTR-7)"

        self.quarter_prefs = quarter_prefs
        self.filing_frequency = filing_pref_label

        enriched_data = dict(raw_dd["data"])
        enriched_data["Years"] = filtered_years
        enriched_data["raw_years"] = enriched_raw_years
        enriched_data["filing_pref"] = filing_pref
        enriched_data["filing_pref_label"] = filing_pref_label
        enriched_data["user_type"] = detected_utype
        enriched_data["is_tds"] = is_tds
        enriched_data["quarter_prefs"] = dict(quarter_prefs)
        return {**raw_dd, "data": enriched_data}

    def filter_gstr3b_periods(self, periods: list[str]) -> list[str]:
        """Filter an inclusive MMYYYY range according to the active taxpayer's Q vs M schedule."""
        with self.client.lock:
            return filter_periods_for_filing_pref(periods, self.quarter_prefs)

    def status_snapshot(self) -> dict[str, Any]:
        with self.client.lock:
            return {
                "logged_in": self.logged_in,
                "ustatus": self.ustatus,
                "profile": TaxpayerProfile.from_ustatus(self.ustatus).to_dict() if self.logged_in else None,
                "filingsnapshot": self.filing_snapshot,
                "dropdown": self.dropdown,
                "active_client": self.active_client,
            }
