"""GSTR-1 data retrieval service with Regular (Monthly / QRMP-IFF) and Composition (Quarterly) bifurcation."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from typing import Any
from urllib.parse import quote

from src.backend.modules.gstr1.models.gstr1 import (
    COUNTERPARTY_SECTIONS,
    detect_taxpayer_bifurcation,
    flatten_processed_invoices,
    normalize_section_counts,
    normalize_summary_sections,
)
from src.backend.services.gst_client import GSTClient
from src.backend.services.session_service import SessionService
from src.backend.utils.formatters import period_labels
from src.backend.utils.gst_errors import is_session_error_code, resolve_gst_error
from src.backend.utils.logger import get_logger
from src.backend.utils.security import is_access_denied
from src.backend.utils.validators import validate_rtn_prd
from src.config import RETURNS_BASE

LOGGER = get_logger("gst_workspace.gstr1")


class GSTR1Service:
    """Fetches GSTR-1 summary, section counts, counterparty summaries, and invoice/rate details."""

    def __init__(self, client: GSTClient, session_service: SessionService) -> None:
        self.client = client
        self.session_service = session_service

    def _get_json(self, url: str, referer: str) -> dict[str, Any]:
        resp = self.client.get(url, headers=self.client.auth_headers(referer))
        if is_access_denied(resp):
            self.session_service.invalidate()
            raise PermissionError("Your GST Portal session has expired. Please sign in again.")
        if not resp.ok:
            return {"status": 0, "error": {"message": f"HTTP {resp.status_code}"}}
        try:
            payload = resp.json()
        except ValueError:
            return {"status": 0, "error": {"message": "Invalid JSON from GST portal."}}
        if isinstance(payload, dict) and payload.get("status") == 0:
            err = payload.get("error") or {}
            code = str(err.get("errorCode") or err.get("error_cd") or "")
            if code and is_session_error_code(code):
                self.session_service.invalidate()
                raise PermissionError(resolve_gst_error(code, err.get("message")))
        return payload if isinstance(payload, dict) else {"status": 0}

    def _fetch_counterparty_section(
        self, period: str, sec_name: str, referer: str
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """Fetch counterparty counts and processed invoices for a counterparty section."""
        cpty_url = f"{RETURNS_BASE}/returns/auth/api/gstr1/totalsummarycount?rtn_prd={period}&sec_name={quote(sec_name)}"
        cpty_res = self._get_json(cpty_url, referer)
        if cpty_res.get("status") != 1:
            return [], []

        sec_list = (cpty_res.get("data") or {}).get("sec_count") or []
        cpty_cnts = (sec_list[0] or {}).get("cpty_cnts") or [] if sec_list else []
        suppliers: list[dict[str, Any]] = []
        active_cptys: list[dict[str, Any]] = []

        for c in cpty_cnts:
            if not isinstance(c, dict):
                continue
            ctin = str(c.get("ctin") or "").strip()
            if not ctin:
                continue
            proc_cnt = int(c.get("proc_cnt") or 0)
            sup_entry = {
                "section": sec_name,
                "ctin": ctin,
                "trdnm": str(c.get("trade_name") or ctin),
                "txp_typ": str(c.get("txp_typ") or "NT"),
                "proc_cnt": proc_cnt,
                "err_cnt": int(c.get("err_cnt") or 0),
                "pen_cnt": int(c.get("pen_cnt") or 0),
                "txval": 0.0,
                "igst": 0.0,
                "cgst": 0.0,
                "sgst": 0.0,
                "cess": 0.0,
                "val": 0.0,
            }
            suppliers.append(sup_entry)
            if proc_cnt > 0:
                active_cptys.append(c)

        invoices: list[dict[str, Any]] = []
        if active_cptys:
            def _fetch_one(c_obj: dict[str, Any]) -> tuple[str, list[dict[str, Any]]]:
                ctin = str(c_obj.get("ctin") or "")
                inv_url = (
                    f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice"
                    f"?ctin={quote(ctin)}&rtn_prd={period}&sec_name={quote(sec_name)}&uploaded_by=SU"
                )
                inv_res = self._get_json(inv_url, referer)
                if inv_res.get("status") != 1:
                    return ctin, []
                return ctin, flatten_processed_invoices(sec_name, inv_res.get("data"), c_obj)

            with ThreadPoolExecutor(max_workers=min(4, len(active_cptys))) as pool:
                results = list(pool.map(_fetch_one, active_cptys))

            sup_map = {s["ctin"]: s for s in suppliers}
            for ctin, rows in results:
                invoices.extend(rows)
                sup = sup_map.get(ctin)
                if sup:
                    for r in rows:
                        sup["val"] = round(sup["val"] + float(r.get("val") or 0.0), 2)
                        sup["txval"] = round(sup["txval"] + float(r.get("txval") or 0.0), 2)
                        sup["igst"] = round(sup["igst"] + float(r.get("igst") or 0.0), 2)
                        sup["cgst"] = round(sup["cgst"] + float(r.get("cgst") or 0.0), 2)
                        sup["sgst"] = round(sup["sgst"] + float(r.get("sgst") or 0.0), 2)
                        sup["cess"] = round(sup["cess"] + float(r.get("cess") or 0.0), 2)

        return suppliers, invoices

    def _fetch_flat_section(self, period: str, sec_name: str, referer: str) -> list[dict[str, Any]]:
        """Fetch non-counterparty section details (B2CS, B2CL, EXP, HSN, DOC, NIL, AT, TXPD, etc.)."""
        sec = sec_name.upper()
        if sec in {"B2CS", "B2CSA"}:
            rows: list[dict[str, Any]] = []
            for upd in ("OE", "E"):
                url = f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice?rtn_prd={period}&sec_name={sec}&uploaded_by={upd}"
                res = self._get_json(url, referer)
                if res.get("status") == 1:
                    rows.extend(flatten_processed_invoices(sec, res.get("data")))
            return rows
        if sec in {"DOC", "NIL"}:
            url = f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice?rtn_prd={period}&sec_name={sec}&inum={sec}"
        else:
            url = f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice?rtn_prd={period}&sec_name={quote(sec)}"
        res = self._get_json(url, referer)
        if res.get("status") != 1:
            return []
        return flatten_processed_invoices(sec, res.get("data"))

    def fetch_gstr1(self, rtn_prd: str | None) -> dict[str, Any]:
        period = validate_rtn_prd(rtn_prd)
        fy, fm = period_labels(period, self.session_service.dropdown)
        with self.client.lock:
            if not self.session_service.logged_in:
                raise PermissionError("Not logged in to GST portal.")
            ustatus = dict(self.session_service.ustatus or {})
            gstin = str(ustatus.get("gstin") or "")
            cached = getattr(self.session_service, "last_gstr1_bundle", None)
            if isinstance(cached, dict) and cached.get("rtn_prd") == period and cached.get("gstin") == gstin:
                return cached

        referer = f"{RETURNS_BASE}/returns/auth/gstr1"
        role_url = f"{RETURNS_BASE}/returns/auth/api/rolestatus?rtn_prd={period}"
        form_url = f"{RETURNS_BASE}/returns/auth/api/formdetails?rtn_prd={period}&rtn_typ=GSTR1"
        cnt_url = f"{RETURNS_BASE}/returns/auth/api/gstr1/totalsummarycount?rtn_prd={period}"
        sum_url = f"{RETURNS_BASE}/returns/auth/api/gstr1/summary?rtn_prd={period}&smrytyp=L"

        with ThreadPoolExecutor(max_workers=4) as pool:
            f_role = pool.submit(self._get_json, role_url, f"{RETURNS_BASE}/returns/auth/dashboard")
            f_form = pool.submit(self._get_json, form_url, referer)
            f_cnt = pool.submit(self._get_json, cnt_url, referer)
            f_sum = pool.submit(self._get_json, sum_url, referer)
            role_res = f_role.result()
            form_res = f_form.result()
            cnt_res = f_cnt.result()
            sum_res = f_sum.result()

        role_data = role_res.get("data") if role_res.get("status") == 1 else {}
        form_data = form_res.get("data") if form_res.get("status") == 1 else {}
        cnt_data = cnt_res.get("data") if cnt_res.get("status") == 1 else {}
        sum_data = sum_res.get("data") if sum_res.get("status") == 1 else {}

        if not sum_data:
            fallback_sum = self._get_json(f"{RETURNS_BASE}/returns/auth/api/gstr1/summary?rtn_prd={period}", referer)
            if fallback_sum.get("status") == 1:
                sum_data = fallback_sum.get("data") or {}

        bifurcation = detect_taxpayer_bifurcation(role_data, ustatus, form_data)
        section_counts = normalize_section_counts(cnt_data)

        suppliers: list[dict[str, Any]] = []
        invoices: list[dict[str, Any]] = []

        if not bifurcation["is_composition"]:
            populated = [r["sec_name"] for r in section_counts if r["proc_cnt"] > 0]
            cpty_secs = [s for s in populated if s in COUNTERPARTY_SECTIONS]
            flat_secs = [s for s in populated if s not in COUNTERPARTY_SECTIONS]

            for sec in cpty_secs:
                sec_sups, sec_invs = self._fetch_counterparty_section(period, sec, referer)
                suppliers.extend(sec_sups)
                invoices.extend(sec_invs)

            if flat_secs:
                with ThreadPoolExecutor(max_workers=min(4, len(flat_secs))) as pool:
                    for sec_invs in pool.map(lambda s: self._fetch_flat_section(period, s, referer), flat_secs):
                        invoices.extend(sec_invs)

        summary_sections = normalize_summary_sections(sum_data, section_counts, invoices)
        totals = {
            "records": sum(s["ttl_rec"] for s in summary_sections),
            "val": round(sum(s["ttl_val"] for s in summary_sections), 2),
            "txval": round(sum(s["ttl_tax"] for s in summary_sections), 2),
            "igst": round(sum(s["ttl_igst"] for s in summary_sections), 2),
            "cgst": round(sum(s["ttl_cgst"] for s in summary_sections), 2),
            "sgst": round(sum(s["ttl_sgst"] for s in summary_sections), 2),
            "cess": round(sum(s["ttl_cess"] for s in summary_sections), 2),
        }

        bundle = {
            "gstin": form_data.get("gstin") or gstin,
            "rtn_prd": period,
            "fy": form_data.get("fy") or fy,
            "fm": form_data.get("fm") or fm,
            "lglnm": form_data.get("ln") or ustatus.get("bname") or "N/A",
            "trdnm": form_data.get("tn") or ustatus.get("bname") or "N/A",
            "bifurcation": bifurcation,
            "formdetails": form_data,
            "rolestatus": role_data,
            "section_counts": section_counts,
            "summary_sections": summary_sections,
            "totals": totals,
            "suppliers": suppliers,
            "invoices": invoices,
            "raw": {
                "rolestatus": role_data,
                "formdetails": form_data,
                "totalsummarycount": cnt_data,
                "summary": sum_data,
                "invoices": invoices,
            },
        }
        with self.client.lock:
            self.session_service.last_gstr1_bundle = bundle
        return bundle

    def fetch_invoice_rates(
        self, rtn_prd: str, ctin: str, inum: str, section: str = "B2B"
    ) -> list[dict[str, Any]]:
        period = validate_rtn_prd(rtn_prd)
        sec = (section or "B2B").strip().upper()
        referer = f"{RETURNS_BASE}/returns/auth/gstr1"
        fy_year = period[2:]
        candidates = [f"{inum}_{fy_year}", inum]
        for cand in candidates:
            url = (
                f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice"
                f"?ctin={quote(ctin)}&inum={quote(cand)}&rtn_prd={period}&sec_name={quote(sec)}&uploaded_by=SU"
            )
            res = self._get_json(url, referer)
            if res.get("status") != 1:
                continue
            data = res.get("data") or {}
            sec_key = sec.lower()
            items_out: list[dict[str, Any]] = []
            for grp in data.get(sec_key) or data.get("b2b") or []:
                for inv in (grp or {}).get("inv") or (grp or {}).get("nt") or []:
                    for itm in (inv or {}).get("itms") or []:
                        det = (itm or {}).get("itm_det") or {}
                        txval = float(det.get("txval") or 0.0)
                        iamt = float(det.get("iamt") or 0.0)
                        camt = float(det.get("camt") or 0.0)
                        samt = float(det.get("samt") or 0.0)
                        csamt = float(det.get("csamt") or 0.0)
                        if txval or iamt or camt or samt or csamt:
                            items_out.append(
                                {
                                    "rt": float(det.get("rt") or 0.0),
                                    "txval": round(txval, 2),
                                    "igst": round(iamt, 2),
                                    "cgst": round(camt, 2),
                                    "sgst": round(samt, 2),
                                    "cess": round(csamt, 2),
                                }
                            )
            if items_out:
                return items_out
        return []
