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
from src.backend.utils.validators import validate_gstin, validate_rtn_prd
from src.config import RETURNS_BASE

LOGGER = get_logger("gst_workspace.gstr1")

GSTR1_RATE_SLABS: list[tuple[int, float]] = [
    (1, 0),
    (10, 0.1),
    (25, 0.25),
    (100, 1),
    (150, 1.5),
    (300, 3),
    (500, 5),
    (600, 6),
    (750, 7.5),
    (1200, 12),
    (1800, 18),
    (2800, 28),
    (4000, 40),
]


class GSTR1Service:
    """Fetches GSTR-1 summary, section counts, counterparty summaries, and adds B2B invoices."""

    def __init__(self, client: GSTClient, session_service: SessionService, database: Any = None) -> None:
        self.client = client
        self.session_service = session_service
        self.database = database

    def _handle_json_resp(self, resp: Any) -> dict[str, Any]:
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

    def _get_json(self, url: str, referer: str) -> dict[str, Any]:
        return self._handle_json_resp(self.client.get(url, headers=self.client.auth_headers(referer)))

    def _post_json(self, url: str, body: dict[str, Any], referer: str) -> dict[str, Any]:
        headers = {**self.client.auth_headers(referer), "Content-Type": "application/json;charset=UTF-8"}
        return self._handle_json_resp(self.client.post(url, json=body, headers=headers))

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

            with ThreadPoolExecutor(max_workers=min(12, len(active_cptys))) as pool:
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

            with ThreadPoolExecutor(max_workers=max(1, min(6, len(cpty_secs) + len(flat_secs)))) as sec_pool:
                cpty_futures = [sec_pool.submit(self._fetch_counterparty_section, period, s, referer) for s in cpty_secs]
                flat_futures = [sec_pool.submit(self._fetch_flat_section, period, s, referer) for s in flat_secs]
                for fut in cpty_futures:
                    sec_sups, sec_invs = fut.result()
                    suppliers.extend(sec_sups)
                    invoices.extend(sec_invs)
                for fut in flat_futures:
                    invoices.extend(fut.result())

        summary_sections = normalize_summary_sections(sum_data, section_counts, invoices)
        ttl_liab = next((s for s in summary_sections if s.get("sec_nm") == "TTL_LIAB"), None)
        if ttl_liab:
            totals = {
                "records": int(ttl_liab.get("ttl_rec") or 0),
                "val": round(float(ttl_liab.get("ttl_val") or 0), 2),
                "txval": round(float(ttl_liab.get("ttl_tax") or 0), 2),
                "igst": round(float(ttl_liab.get("ttl_igst") or 0), 2),
                "cgst": round(float(ttl_liab.get("ttl_cgst") or 0), 2),
                "sgst": round(float(ttl_liab.get("ttl_sgst") or 0), 2),
                "cess": round(float(ttl_liab.get("ttl_cess") or 0), 2),
            }
        else:
            _EXCLUDED_TOTAL_SECS = {
                "TTL_LIAB", "HSN", "HSN_B2B", "HSN_B2C", "DOC_ISSUE",
                "B2B_4A", "B2B_4B", "B2B_6C", "B2B_SEZWP", "B2B_SEZWOP",
                "B2BA_4A", "B2BA_4B", "B2BA_6C", "B2BA_SEZWP", "B2BA_SEZWOP",
                "ECOM_REG", "ECOM_UNREG", "ECOM_DE", "ECOM_SEZWP", "ECOM_SEZWOP",
                "ECOMA_REG", "ECOMA_UNREG", "ECOMA_DE", "ECOMA_SEZWP", "ECOMA_SEZWOP",
            }
            top_rows = [s for s in summary_sections if s.get("sec_nm") not in _EXCLUDED_TOTAL_SECS]
            totals = {
                "records": sum(s["ttl_rec"] for s in top_rows),
                "val": round(sum(s["ttl_val"] for s in top_rows), 2),
                "txval": round(sum(s["ttl_tax"] for s in top_rows), 2),
                "igst": round(sum(s["ttl_igst"] for s in top_rows), 2),
                "cgst": round(sum(s["ttl_cgst"] for s in top_rows), 2),
                "sgst": round(sum(s["ttl_sgst"] for s in top_rows), 2),
                "cess": round(sum(s["ttl_cess"] for s in top_rows), 2),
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
        if self.database is not None and bundle.get("gstin"):
            for sup in suppliers:
                self.database.upsert_gstr1_recipient(bundle["gstin"], sup.get("ctin", ""), sup.get("trdnm", ""))
        return bundle

    def fetch_recipient_detail(self, ctin: str) -> dict[str, Any]:
        ctin_clean = validate_gstin(ctin)
        referer = f"{RETURNS_BASE}/returns/auth/gstr1"
        res = self._get_json(f"{RETURNS_BASE}/returns/auth/api/gstr1/userdetails?ctin={quote(ctin_clean)}", referer)
        if res.get("status") == 1 and isinstance(res.get("data"), dict):
            data = res["data"]
            if self.database is not None:
                sup_gstin = str((self.session_service.ustatus or {}).get("gstin") or "")
                nm = str(data.get("regName") or "")
                if sup_gstin and nm:
                    self.database.upsert_gstr1_recipient(sup_gstin, ctin_clean, nm)
            return data
        err = res.get("error") or {}
        raise ValueError(err.get("message") or "Recipient GSTIN details not found on GST Portal.")

    def suggest_recipients(self, query: str = "") -> list[dict[str, str]]:
        if self.database is None:
            return []
        with self.client.lock:
            gstin = str((self.session_service.ustatus or {}).get("gstin") or "")
        return self.database.suggest_gstr1_recipients(gstin, query=query)

    def check_invoice_duplicate(self, rtn_prd: str, inum: str, section: str = "B2B") -> dict[str, Any]:
        period = validate_rtn_prd(rtn_prd)
        inv_no = str(inum or "").strip()
        if not inv_no:
            raise ValueError("Invoice number is required.")
        fy_year = period[2:]
        referer = f"{RETURNS_BASE}/returns/auth/gstr1"
        url = (
            f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice/check"
            f"?check=1&inum={quote(f'{inv_no}_{fy_year}')}&rtn_prd={period}&sec_name={quote(section)}&uploaded_by=SU"
        )
        res = self._get_json(url, referer)
        if res.get("status") != 1:
            err = res.get("error") or {}
            return {"available": False, "message": err.get("detailMessage") or err.get("message") or "Duplicate or invalid invoice number."}
        return {"available": str(res.get("data")) == "1", "data": res.get("data")}

    def add_b2b_invoice(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Add a GSTR-1 B2B invoice via GET invoice/check + POST /returns/auth/api/gstr1/invoice/add."""
        return self._submit_b2b_invoice(payload, is_edit=False)

    def edit_b2b_invoice(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Edit an existing GSTR-1 B2B invoice via POST /returns/auth/api/gstr1/invoice/edit."""
        return self._submit_b2b_invoice(payload, is_edit=True)

    def _submit_b2b_invoice(self, payload: dict[str, Any], is_edit: bool = False) -> dict[str, Any]:
        period = validate_rtn_prd(payload.get("rtn_prd"))
        ctin = validate_gstin(payload.get("ctin"))
        inum = str(payload.get("inum") or "").strip()
        idt = str(payload.get("idt") or "").strip().replace("/", "-")
        pos = str(payload.get("pos") or ctin[:2]).strip().zfill(2)
        rchrg = "Y" if str(payload.get("rchrg") or "N").strip().upper() == "Y" else "N"
        inv_typ = str(payload.get("inv_typ") or "R").strip().upper()
        if not inum:
            raise ValueError("Invoice number is required.")
        if not idt:
            raise ValueError("Invoice date (DD-MM-YYYY) is required.")

        items_in = payload.get("items") or []
        if not isinstance(items_in, list) or not items_in:
            raise ValueError("At least one tax rate line item is required.")

        rate_map: dict[float, dict[str, float]] = {}
        total_taxable = 0.0
        total_tax = 0.0
        for row in items_in:
            if not isinstance(row, dict):
                continue
            rt = float(row.get("rt") or 0.0)
            txval = round(float(row.get("txval") or 0.0), 2)
            iamt = round(float(row.get("iamt") or 0.0), 2)
            camt = round(float(row.get("camt") or 0.0), 2)
            samt = round(float(row.get("samt") or 0.0), 2)
            csamt = round(float(row.get("csamt") or 0.0), 2)
            if txval <= 0 and iamt <= 0 and camt <= 0 and samt <= 0:
                continue
            rate_map[rt] = {"txval": txval, "iamt": iamt, "camt": camt, "samt": samt, "csamt": csamt}
            total_taxable += txval
            total_tax += iamt + camt + samt + csamt

        if not rate_map:
            raise ValueError("Enter a taxable value greater than 0 for at least one rate.")

        inv_val = round(float(payload.get("val") or (total_taxable + total_tax)), 2)

        with self.client.lock:
            if not self.session_service.logged_in:
                raise PermissionError("Not logged in to GST portal.")
            gstin = str((self.session_service.ustatus or {}).get("gstin") or "")

        if not is_edit:
            dup = self.check_invoice_duplicate(period, inum, "B2B")
            if not dup.get("available"):
                if payload.get("skip_if_exists"):
                    return {"saved": False, "skipped": True, "rtn_prd": period, "ctin": ctin, "inum": inum, "reason": dup.get("message") or f"Invoice {inum} already exists on GST Portal."}
                raise ValueError(dup.get("message") or f"Invoice {inum} already exists for {period}.")

        itms_payload: list[dict[str, Any]] = []
        for num, rt in GSTR1_RATE_SLABS:
            matched = rate_map.get(float(rt))
            if matched:
                det: dict[str, Any] = {
                    "rt": rt,
                    "txval": f"{matched['txval']:.2f}",
                    "csamt": f"{matched['csamt']:.2f}" if matched["csamt"] > 0 else None,
                }
                if matched["iamt"] > 0:
                    det["iamt"] = f"{matched['iamt']:.2f}"
                if matched["camt"] > 0 or matched["samt"] > 0:
                    det["camt"] = f"{matched['camt']:.2f}"
                    det["samt"] = f"{matched['samt']:.2f}"
                itms_payload.append({"num": num, "itm_det": det})
            else:
                itms_payload.append({"num": num, "itm_det": {"rt": rt}})

        referer = f"{RETURNS_BASE}/returns/auth/gstr1"
        add_body = {
            "gstin": gstin,
            "fp": period,
            "b2b": [
                {
                    "ctin": ctin,
                    "inv": [
                        {
                            "inum": inum,
                            "idt": idt,
                            "pos": pos,
                            "rchrg": rchrg,
                            "inv_typ": inv_typ,
                            "itms": itms_payload,
                            "updby": "S",
                            "val": f"{inv_val:.2f}",
                            "etin": None,
                            "diff_percent": None,
                        }
                    ],
                }
            ],
        }
        endpoint = "edit" if is_edit else "add"
        res = self._post_json(f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice/{endpoint}", add_body, referer)
        if res.get("status") != 1:
            err = res.get("error") or {}
            raise ValueError(err.get("detailMessage") or err.get("message") or f"Failed to {endpoint} GSTR-1 B2B invoice.")

        with self.client.lock:
            self.session_service.last_gstr1_bundle = None
        if self.database is not None and gstin:
            self.database.upsert_gstr1_recipient(gstin, ctin, str(payload.get("recipient_name") or ""))
        return {"saved": True, "rtn_prd": period, "ctin": ctin, "inum": inum, "portal_response": res.get("data")}

    @staticmethod
    def _fy_start_year(idt: str, period: str) -> str:
        clean = str(idt or "").strip().replace("/", "-")
        parts = clean.split("-")
        if len(parts) == 3 and parts[1].isdigit() and parts[2].isdigit():
            m, y = int(parts[1]), int(parts[2])
            return str(y if m >= 4 else y - 1)
        m, y = int(period[:2]), int(period[2:])
        return str(y if m >= 4 else y - 1)

    def delete_b2b_invoice(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Delete a GSTR-1 B2B invoice via GET /returns/auth/api/gstr1/invoice/delete."""
        period = validate_rtn_prd(payload.get("rtn_prd"))
        ctin = validate_gstin(payload.get("ctin"))
        inum = str(payload.get("inum") or "").strip()
        idt = str(payload.get("idt") or "").strip()
        sec = str(payload.get("section") or "B2B").strip().upper()
        uploaded_by = str(payload.get("uploaded_by") or "SU").strip().upper()
        if not inum:
            raise ValueError("Invoice number is required for deletion.")
        fy = self._fy_start_year(idt, period)
        inum_key = inum if inum.endswith(f"_{fy}") else f"{inum}_{fy}"
        url = (
            f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice/delete"
            f"?rtn_prd={period}&sec_name={quote(sec)}&uploaded_by={quote(uploaded_by)}"
            f"&ctin={quote(ctin)}&inum={quote(inum_key)}"
        )
        res = self._get_json(url, f"{RETURNS_BASE}/returns/auth/gstr1")
        if res.get("status") != 1:
            err = res.get("error") or {}
            raise ValueError(err.get("detailMessage") or err.get("message") or "Failed to delete GSTR-1 invoice.")
        with self.client.lock:
            self.session_service.last_gstr1_bundle = None
        return {"deleted": True, "rtn_prd": period, "ctin": ctin, "inum": inum}

    def lookup_hsn(self, code: str) -> list[dict[str, str]]:
        clean = "".join(ch for ch in str(code or "") if ch.isdigit())
        if len(clean) < 2:
            raise ValueError("Enter at least 2 digits of HSN/SAC code.")
        referer = f"{RETURNS_BASE}/returns/auth/gstr1"
        res = self._get_json(f"{RETURNS_BASE}/master/hsnsac/{quote(clean)}", referer)
        items = res.get("data") or []
        return [{"code": str(i.get("c") or ""), "desc": str(i.get("n") or "")} for i in items if isinstance(i, dict)]

    def _fetch_raw_hsn_lists(self, period: str) -> dict[str, list[dict[str, Any]]]:
        referer = f"{RETURNS_BASE}/returns/auth/gstr1"
        res = self._get_json(f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice?rtn_prd={period}&sec_name=HSN", referer)
        data = res.get("data") or {}
        proc = data.get("processedInvoice") or []
        hsn_b2b: list[dict[str, Any]] = []
        hsn_b2c: list[dict[str, Any]] = []
        for grp in proc:
            if isinstance(grp, dict):
                hsn_b2b.extend([dict(x) for x in (grp.get("hsn_b2b") or []) if isinstance(x, dict)])
                hsn_b2c.extend([dict(x) for x in (grp.get("hsn_b2c") or []) if isinstance(x, dict)])
        return {"hsn_b2b": hsn_b2b, "hsn_b2c": hsn_b2c}

    def save_hsn_summary(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Upsert a Table 12 HSN Summary row (preserving existing rows) via POST /returns/auth/api/gstr1/invoice/add."""
        period = validate_rtn_prd(payload.get("rtn_prd"))
        supply_kind = str(payload.get("supply_kind") or "B2B").strip().upper()
        hsn_sc = str(payload.get("hsn_sc") or "").strip()
        desc = str(payload.get("desc") or "").strip()
        user_desc = str(payload.get("user_desc") or desc).strip()
        uqc = str(payload.get("uqc") or "NOS").strip().upper().split("-", 1)[0].strip()
        rt = float(payload.get("rt") or 0.0)
        qty = round(float(payload.get("qty") or 0.0), 2)
        txval = round(float(payload.get("txval") or 0.0), 2)
        iamt = round(float(payload.get("iamt") or 0.0), 2)
        camt = round(float(payload.get("camt") or 0.0), 2)
        samt = round(float(payload.get("samt") or 0.0), 2)
        csamt = round(float(payload.get("csamt") or 0.0), 2)
        if not hsn_sc:
            raise ValueError("HSN/SAC code is required.")
        if txval <= 0:
            raise ValueError("Taxable value must be greater than 0.")

        try:
            lists = self._fetch_raw_hsn_lists(period)
        except Exception:
            lists = {"hsn_b2b": [], "hsn_b2c": []}
        key = "hsn_b2c" if supply_kind == "B2C" else "hsn_b2b"
        target_list = lists[key]

        def _same_hsn(r: dict[str, Any]) -> bool:
            return (
                str(r.get("hsn_sc") or "").strip() == hsn_sc
                and str(r.get("uqc") or "").split("-", 1)[0].strip().upper() == uqc
                and round(float(r.get("rt") or 0), 2) == round(rt, 2)
            )

        if payload.get("skip_if_exists") and any(_same_hsn(r) for r in target_list):
            return {"saved": False, "skipped": True, "rtn_prd": period, "hsn_sc": hsn_sc, "reason": "HSN row already exists on GST Portal."}

        entry = {
            "hsn_sc": hsn_sc,
            "desc": desc or user_desc or "GOODS",
            "user_desc": user_desc or desc or "Goods",
            "rt": int(rt) if rt.is_integer() else rt,
            "uqc": uqc,
            "qty": f"{qty:.2f}",
            "txval": f"{txval:.2f}",
            "iamt": f"{iamt:.2f}",
            "camt": f"{camt:.2f}",
            "samt": f"{samt:.2f}",
            "csamt": f"{csamt:.2f}",
            "num": 1,
        }
        updated = [r for r in target_list if not _same_hsn(r)]
        updated.append(entry)
        for idx, r in enumerate(updated, start=1):
            r["num"] = idx
        lists[key] = updated

        body = {"fp": period, "hsn": lists}
        res = self._post_json(f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice/add", body, f"{RETURNS_BASE}/returns/auth/gstr1")
        if res.get("status") != 1:
            err = res.get("error") or {}
            raise ValueError(err.get("detailMessage") or err.get("message") or "Failed to save GSTR-1 HSN summary.")
        with self.client.lock:
            self.session_service.last_gstr1_bundle = None
        return {"saved": True, "rtn_prd": period, "hsn_sc": hsn_sc, "portal_response": res.get("data")}

    def delete_hsn_row(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Delete a Table 12 HSN Summary row and post updated list to GST Portal."""
        period = validate_rtn_prd(payload.get("rtn_prd"))
        supply_kind = str(payload.get("supply_kind") or "B2B").strip().upper()
        hsn_sc = str(payload.get("hsn_sc") or "").strip()
        uqc = str(payload.get("uqc") or "").strip().upper().split("-", 1)[0].strip()
        rt = round(float(payload.get("rt") or 0.0), 2)
        if not hsn_sc:
            raise ValueError("HSN/SAC code is required.")
        lists = self._fetch_raw_hsn_lists(period)
        key = "hsn_b2c" if supply_kind == "B2C" else "hsn_b2b"
        lists[key] = [
            r for r in lists[key]
            if not (
                str(r.get("hsn_sc") or "").strip() == hsn_sc
                and (not uqc or str(r.get("uqc") or "").split("-", 1)[0].strip().upper() == uqc)
                and round(float(r.get("rt") or 0), 2) == rt
            )
        ]
        for idx, r in enumerate(lists[key], start=1):
            r["num"] = idx
        res = self._post_json(f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice/add", {"fp": period, "hsn": lists}, f"{RETURNS_BASE}/returns/auth/gstr1")
        if res.get("status") != 1:
            err = res.get("error") or {}
            raise ValueError(err.get("detailMessage") or err.get("message") or "Failed to delete HSN row.")
        with self.client.lock:
            self.session_service.last_gstr1_bundle = None
        return {"deleted": True, "rtn_prd": period, "hsn_sc": hsn_sc}

    def _fetch_raw_doc_det(self, period: str) -> list[dict[str, Any]]:
        doc_types = [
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
        by_num: dict[int, dict[str, Any]] = {num: {"doc_num": num, "doc_typ": label, "docs": []} for num, label in doc_types}
        try:
            res = self._get_json(f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice?inum=DOC&rtn_prd={period}&sec_name=DOC", f"{RETURNS_BASE}/returns/auth/gstr1")
            data = res.get("data") or {}
            doc_issue = data.get("doc_issue") or {}
            for grp in doc_issue.get("doc_det") or []:
                if isinstance(grp, dict) and grp.get("doc_num") in by_num:
                    by_num[int(grp["doc_num"])]["docs"] = [dict(d) for d in (grp.get("docs") or []) if isinstance(d, dict)]
        except Exception:
            pass
        return [by_num[num] for num, _ in doc_types]

    def save_doc_issued(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Upsert a Table 13 Documents Issued row (preserving existing rows) via POST /returns/auth/api/gstr1/invoice/add."""
        period = validate_rtn_prd(payload.get("rtn_prd"))
        doc_num = int(payload.get("doc_num") or 1)
        doc_typ = str(payload.get("doc_typ") or "Invoices for outward supply").strip()
        sr_from = str(payload.get("from") or "").strip()
        sr_to = str(payload.get("to") or "").strip()
        totnum = int(payload.get("totnum") or 0)
        cancel = int(payload.get("cancel") or 0)
        net_issue = max(0, totnum - cancel)
        if not sr_from or not sr_to:
            raise ValueError("From and To serial numbers are required.")
        if totnum <= 0:
            raise ValueError("Total number of documents must be greater than 0.")

        doc_det = self._fetch_raw_doc_det(period)
        new_entry = {"from": sr_from, "to": sr_to, "totnum": str(totnum), "cancel": str(cancel), "net_issue": net_issue}
        for grp in doc_det:
            if grp["doc_num"] == doc_num:
                if doc_typ:
                    grp["doc_typ"] = doc_typ
                exists = any(
                    str(d.get("from") or "").strip().upper() == sr_from.upper()
                    and str(d.get("to") or "").strip().upper() == sr_to.upper()
                    for d in grp["docs"]
                )
                if payload.get("skip_if_exists") and exists:
                    return {"saved": False, "skipped": True, "rtn_prd": period, "doc_num": doc_num, "reason": "Document range already exists on GST Portal."}
                grp["docs"] = [
                    d for d in grp["docs"]
                    if not (
                        str(d.get("from") or "").strip().upper() == sr_from.upper()
                        and str(d.get("to") or "").strip().upper() == sr_to.upper()
                    )
                ]
                grp["docs"].append(new_entry)

        body = {"fp": period, "doc_issue": {"doc_det": doc_det}}
        res = self._post_json(f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice/add", body, f"{RETURNS_BASE}/returns/auth/gstr1")
        if res.get("status") != 1:
            err = res.get("error") or {}
            raise ValueError(err.get("detailMessage") or err.get("message") or "Failed to save GSTR-1 Document Issued.")
        with self.client.lock:
            self.session_service.last_gstr1_bundle = None
        return {"saved": True, "rtn_prd": period, "doc_num": doc_num, "portal_response": res.get("data")}

    def delete_doc_row(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Delete a Table 13 Documents Issued row and post updated doc_det to GST Portal."""
        period = validate_rtn_prd(payload.get("rtn_prd"))
        doc_num = int(payload.get("doc_num") or 1)
        sr_from = str(payload.get("from") or "").strip().upper()
        sr_to = str(payload.get("to") or "").strip().upper()
        doc_det = self._fetch_raw_doc_det(period)
        for grp in doc_det:
            if grp["doc_num"] == doc_num:
                grp["docs"] = [
                    d for d in grp["docs"]
                    if not (
                        str(d.get("from") or "").strip().upper() == sr_from
                        and str(d.get("to") or "").strip().upper() == sr_to
                    )
                ]
        res = self._post_json(f"{RETURNS_BASE}/returns/auth/api/gstr1/invoice/add", {"fp": period, "doc_issue": {"doc_det": doc_det}}, f"{RETURNS_BASE}/returns/auth/gstr1")
        if res.get("status") != 1:
            err = res.get("error") or {}
            raise ValueError(err.get("detailMessage") or err.get("message") or "Failed to delete Document Issued row.")
        with self.client.lock:
            self.session_service.last_gstr1_bundle = None
        return {"deleted": True, "rtn_prd": period, "doc_num": doc_num}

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

    def preview_bulk_import(self, period: str, file_bytes: bytes, filename: str) -> dict[str, Any]:
        """Parse CSV/XLSX GSTR-1 export and cross-check live GST Portal data for duplicates."""
        from src.backend.modules.gstr1.services.gstr1_bulk_import import build_bulk_import_preview

        return build_bulk_import_preview(self, period, file_bytes, filename)
