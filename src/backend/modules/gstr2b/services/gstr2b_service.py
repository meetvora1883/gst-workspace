"""GSTR-2B data retrieval service communicating with gstr2b.gst.gov.in."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from src.backend.modules.gstr2b.models.gstr2b import (
    extract_itc_summary_tables,
    flatten_docdata_invoices,
    flatten_supplier_summary,
)
from src.backend.services.gst_client import GSTClient
from src.backend.services.session_service import SessionService
from src.backend.utils.formatters import period_labels
from src.backend.utils.gst_errors import is_session_error_code, resolve_gst_error
from src.backend.utils.logger import get_logger
from src.backend.utils.security import is_access_denied
from src.backend.utils.validators import validate_rtn_prd
from src.config import GSTR2B_BASE, RETURNS_BASE

LOGGER = get_logger("gst_workspace.gstr2b")


class GSTR2BService:
    """Fetches GSTR-2B summary, supplier summary, and invoice/rate details from GST Portal."""

    def __init__(self, client: GSTClient, session_service: SessionService) -> None:
        self.client = client
        self.session_service = session_service
        self._user_dtls_cache: dict[tuple[str, str], dict[str, Any]] = {}

    def _ensure_gstr2b_session(self, fy: str, period: str) -> None:
        """Initialize gstr2b.gst.gov.in context from return.gst.gov.in."""
        try:
            self.client.post(
                f"{GSTR2B_BASE}/gstr2b/auth/gstr2b/summary",
                data={"finyr": fy, "rtnprd": period, "form": "GSTR2B", "gstin": ""},
                headers={
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    "Origin": RETURNS_BASE,
                    "Referer": f"{RETURNS_BASE}/",
                    "Content-Type": "application/x-www-form-urlencoded",
                },
            )
            self.client.get(
                f"{GSTR2B_BASE}/services/api/ustatus",
                headers=self.client.auth_headers(f"{GSTR2B_BASE}/gstr2b/auth/gstr2b/summary"),
            )
        except Exception as exc:
            LOGGER.debug("GSTR-2B summary init skipped/non-fatal: %s", exc)

    def fetch_gstr2b(self, rtn_prd: str | None) -> dict[str, Any]:
        period = validate_rtn_prd(rtn_prd)
        fy, fm = period_labels(period, {})
        with self.client.lock:
            if not self.session_service.logged_in:
                raise PermissionError("Not logged in to GST portal.")

            gstin = str(self.session_service.ustatus.get("gstin") or "")
            self._ensure_gstr2b_session(fy, period)

            cached = getattr(self.session_service, "last_gstr2b_bundle", None)
            if isinstance(cached, dict) and cached.get("rtn_prd") == period and cached.get("gstin") == gstin:
                return cached

            headers = self.client.auth_headers(f"{GSTR2B_BASE}/gstr2b/auth/gstr2b/summary")
            cache_key = (gstin, fy)
            user_dtls = self._user_dtls_cache.get(cache_key)
            bname = self.session_service.ustatus.get("bname")

        user_url = f"{GSTR2B_BASE}/gstr2b/auth/api/gstr2b/getuserdtls?rtnprd={period}&fy={quote(fy)}"
        data_url = f"{GSTR2B_BASE}/gstr2b/auth/api/gstr2b/getdata?rtnprd={period}"

        if user_dtls is None:
            user_dtls = {}
            u_resp = self.client.get(user_url, headers=headers)
            if is_access_denied(u_resp):
                self.session_service.invalidate()
                raise PermissionError("Your GST Portal session has expired. Please sign in again.")
            if u_resp.ok:
                try:
                    u_json = u_resp.json()
                    if isinstance(u_json, dict) and isinstance(u_json.get("data"), dict):
                        user_dtls = u_json["data"]
                        with self.client.lock:
                            self._user_dtls_cache[cache_key] = user_dtls
                except ValueError:
                    pass

        d_resp = self.client.get(data_url, headers=headers)
        if is_access_denied(d_resp):
            self.session_service.invalidate()
            raise PermissionError("Your GST Portal session has expired. Please sign in again.")
        if d_resp.status_code >= 400:
            raise RuntimeError(f"GSTR-2B getdata returned HTTP {d_resp.status_code}.")

        try:
            raw_json = d_resp.json()
        except ValueError as exc:
            raise RuntimeError("Portal returned non-JSON response for GSTR-2B getdata.") from exc

        if isinstance(raw_json, dict) and raw_json.get("status") == 0:
            code, msg = resolve_gst_error(raw_json, "GSTR-2B data not available for this period.")
            if is_session_error_code(code):
                self.session_service.invalidate()
                raise PermissionError(msg)
            raise RuntimeError(msg)

        data_obj = raw_json.get("data") if isinstance(raw_json, dict) and isinstance(raw_json.get("data"), dict) else raw_json
        if not isinstance(data_obj, dict):
            data_obj = {}

        itc_tables = extract_itc_summary_tables(data_obj.get("itcsumm"))
        invoices = flatten_docdata_invoices(data_obj.get("docdata"))
        suppliers = flatten_supplier_summary(data_obj.get("cpsumm"))

        bundle: dict[str, Any] = {
            "gstin": str(user_dtls.get("gstin") or data_obj.get("gstin") or gstin),
            "rtn_prd": period,
            "fy": str(user_dtls.get("fy") or fy),
            "fm": fm,
            "lglnm": str(user_dtls.get("lgnm") or bname or "N/A"),
            "trdnm": str(user_dtls.get("trdnm") or user_dtls.get("lgnm") or "N/A"),
            "gendt": str(data_obj.get("gendt") or ""),
            "version": str(data_obj.get("version") or ""),
            "summary": itc_tables,
            "suppliers": suppliers,
            "invoices": invoices,
            "userdtls": user_dtls,
            "raw": raw_json,
        }
        with self.client.lock:
            self.session_service.last_gstr2b_bundle = bundle
        return bundle

    def fetch_invoice_rates(
        self,
        rtn_prd: str | None,
        ctin: str | None,
        docnum: str | None,
        docdt: str | None,
        section: str = "B2B",
        form_typ: str = "",
    ) -> list[dict[str, Any]]:
        period = validate_rtn_prd(rtn_prd)
        c = (ctin or "").strip()
        dnum = (docnum or "").strip()
        ddt = (docdt or "").strip()
        sec = (section or "B2B").strip().upper()
        if not c or not dnum:
            raise ValueError("Supplier GSTIN (ctin) and Document Number (docnum) are required.")

        with self.client.lock:
            if not self.session_service.logged_in:
                raise PermissionError("Not logged in to GST portal.")
            headers = self.client.auth_headers(f"{GSTR2B_BASE}/gstr2b/auth/gstr2b/section/{sec.lower()}")
            url = (
                f"{GSTR2B_BASE}/gstr2b/auth/api/gstr2b/getinvrate"
                f"?ctin={quote(c)}&docnum={quote(dnum)}&docdt={quote(ddt)}"
                f"&ret_period={period}&section={quote(sec)}&form_typ={quote(form_typ or '')}"
            )
            resp = self.client.get(url, headers=headers)
            if is_access_denied(resp):
                self.session_service.invalidate()
                raise PermissionError("GST Portal returned Access Denied on GSTR-2B getinvrate.")
            if resp.status_code >= 400:
                raise RuntimeError(f"getinvrate returned HTTP {resp.status_code}.")
            try:
                body = resp.json()
            except ValueError:
                return []
            if isinstance(body, list):
                return body
            if isinstance(body, dict) and isinstance(body.get("data"), list):
                return body["data"]
            return []

    def enrich_invoice_rates(self, bundle: dict[str, Any]) -> dict[str, Any]:
        """Fetch and attach per-tax-rate bifurcation for every invoice in the GSTR-2B bundle."""
        invoices = bundle.get("invoices") or []
        rtn_prd = str(bundle.get("rtn_prd") or "")
        rates_map = bundle.setdefault("rates_by_key", {})
        for inv in invoices:
            key = f"{inv.get('section')}|{inv.get('ctin')}|{inv.get('docnum')}|{inv.get('dt')}"
            if key in rates_map:
                inv["rates"] = rates_map[key]
                continue
            try:
                rates = self.fetch_invoice_rates(
                    rtn_prd=rtn_prd,
                    ctin=inv.get("ctin"),
                    docnum=inv.get("docnum"),
                    docdt=inv.get("dt"),
                    section=str(inv.get("section") or "B2B"),
                    form_typ=str(inv.get("srctyp") or ""),
                )
            except PermissionError:
                raise
            except Exception:
                rates = []
            rates_map[key] = rates
            inv["rates"] = rates
        return bundle
