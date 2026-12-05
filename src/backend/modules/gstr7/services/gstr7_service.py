"""GSTR-7 (TDS) retrieval & voucher save service communicating with return.gst.gov.in."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from typing import Any
from urllib.parse import quote

from src.backend.modules.gstr7.models.gstr7 import (
    extract_gstr7_payment_cards,
    flatten_gstr7_records,
    normalize_gstr7_deductee_counts,
    normalize_gstr7_summary,
)
from src.backend.services.gst_client import GSTClient
from src.backend.services.session_service import SessionService
from src.backend.utils.formatters import period_labels
from src.backend.utils.gst_errors import is_session_error_code, resolve_gst_error
from src.backend.utils.security import is_access_denied
from src.backend.utils.validators import validate_gstin, validate_rtn_prd
from src.config import RETURNS_BASE


class GSTR7Service:
    """Fetches GSTR-7 summary, deductees, invoice-wise TDS/TDSA vouchers, and saves new vouchers."""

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

    def fetch_gstr7(self, rtn_prd: str | None, force_refresh: bool = False) -> dict[str, Any]:
        period = validate_rtn_prd(rtn_prd)
        fy, fm = period_labels(period, self.session_service.dropdown)
        with self.client.lock:
            if not self.session_service.logged_in:
                raise PermissionError("Not logged in to GST portal.")
            ustatus = dict(self.session_service.ustatus or {})
            gstin = str(ustatus.get("gstin") or "")
            if not force_refresh:
                cached = getattr(self.session_service, "last_gstr7_bundle", None)
                if isinstance(cached, dict) and cached.get("rtn_prd") == period and cached.get("gstin") == gstin:
                    return cached

        referer = f"{RETURNS_BASE}/returns2/auth/gstr7"
        role_url = f"{RETURNS_BASE}/returns/auth/api/rolestatus?rtn_prd={period}"
        form_url = f"{RETURNS_BASE}/returns/auth/api/formdetails?rtn_prd={period}&rtn_typ=GSTR7"
        sum_url = f"{RETURNS_BASE}/returns2/auth/api/gstr7/summary?rtn_prd={period}&rtn_typ=GSTR7"
        cnt_url = f"{RETURNS_BASE}/returns2/auth/api/gstr7/totalsummarycount?rtn_prd={period}"

        with ThreadPoolExecutor(max_workers=4) as pool:
            f_role = pool.submit(self._get_json, role_url, f"{RETURNS_BASE}/returns/auth/dashboard")
            f_form = pool.submit(self._get_json, form_url, referer)
            f_sum = pool.submit(self._get_json, sum_url, referer)
            f_cnt = pool.submit(self._get_json, cnt_url, referer)
            role_res = f_role.result()
            form_res = f_form.result()
            sum_res = f_sum.result()
            cnt_res = f_cnt.result()

        role_data = role_res.get("data") if role_res.get("status") == 1 else {}
        form_data = form_res.get("data") if form_res.get("status") == 1 else {}
        sum_data = sum_res.get("data") if sum_res.get("status") == 1 else {}
        cnt_data = cnt_res.get("data") if cnt_res.get("status") == 1 else {}

        summary_sections = normalize_gstr7_summary(sum_data)
        deductees = normalize_gstr7_deductee_counts(cnt_data)
        records: list[dict[str, Any]] = []

        if deductees:
            def _fetch_for_deductee(ded: dict[str, Any]) -> tuple[str, str, list[dict[str, Any]]]:
                ctin = ded["gstin_ded"]
                name = ded.get("trdnm") or ""
                if not name:
                    info = self.fetch_deductee_detail(ctin)
                    name = str(info.get("tradeName") or info.get("legalName") or ctin)
                tds_res = self._get_json(f"{RETURNS_BASE}/returns2/auth/api/gstr7/tds?rtn_prd={period}&ctin={quote(ctin)}", referer)
                rows = flatten_gstr7_records("TDS", tds_res.get("data"), ctin_hint=ctin, name_hint=name) if tds_res.get("status") == 1 else []
                return ctin, name, rows

            with ThreadPoolExecutor(max_workers=min(4, len(deductees))) as pool:
                ded_results = list(pool.map(_fetch_for_deductee, deductees))

            ded_map = {d["gstin_ded"]: d for d in deductees}
            for ctin, name, rows in ded_results:
                d_obj = ded_map.get(ctin)
                if d_obj:
                    d_obj["trdnm"] = name
                    for r in rows:
                        d_obj["ival"] = round(d_obj["ival"] + float(r.get("ival") or 0.0), 2)
                        d_obj["amt_ded"] = round(d_obj["amt_ded"] + float(r.get("amt_ded") or 0.0), 2)
                        d_obj["igst"] = round(d_obj["igst"] + float(r.get("igst") or 0.0), 2)
                        d_obj["cgst"] = round(d_obj["cgst"] + float(r.get("cgst") or 0.0), 2)
                        d_obj["sgst"] = round(d_obj["sgst"] + float(r.get("sgst") or 0.0), 2)
                records.extend(rows)
        else:
            has_tds = any(s["no_rec"] > 0 for s in summary_sections if s["section"] == "TDS")
            if has_tds:
                tds_res = self._get_json(f"{RETURNS_BASE}/returns2/auth/api/gstr7/tds?rtn_prd={period}", referer)
                if tds_res.get("status") == 1:
                    records.extend(flatten_gstr7_records("TDS", tds_res.get("data")))

        has_tdsa = any(s["no_rec"] > 0 for s in summary_sections if s["section"] == "TDSA")
        if has_tdsa:
            tdsa_res = self._get_json(f"{RETURNS_BASE}/returns2/auth/api/gstr7/tdsa?rtn_prd={period}", referer)
            if tdsa_res.get("status") == 1:
                records.extend(flatten_gstr7_records("TDSA", tdsa_res.get("data")))

        gstr7_meta: dict[str, Any] = {}
        for grp in (role_data or {}).get("user") or []:
            for ret in (grp or {}).get("returns") or []:
                if str((ret or {}).get("return_ty") or "").upper() == "GSTR7":
                    gstr7_meta = ret or {}
                    break

        totals = {
            "records": sum(s["no_rec"] for s in summary_sections) or len(records),
            "gstins": sum(s["no_gstin"] for s in summary_sections) or len(deductees),
            "amt_ded": round(sum(s["ttl_amtDed"] for s in summary_sections), 2),
            "igst": round(sum(s["ttl_igst"] for s in summary_sections), 2),
            "cgst": round(sum(s["ttl_cgst"] for s in summary_sections), 2),
            "sgst": round(sum(s["ttl_sgst"] for s in summary_sections), 2),
        }

        payment_card, cash_ledger_card = extract_gstr7_payment_cards(sum_data)
        status_code = str(gstr7_meta.get("status") or form_data.get("status") or "NF").upper()
        is_locked = (status_code == "FIL")

        bundle = {
            "gstin": form_data.get("gstin") or gstin,
            "rtn_prd": period,
            "fy": form_data.get("fy") or fy,
            "fm": form_data.get("fm") or fm,
            "lglnm": form_data.get("ln") or form_data.get("bn") or ustatus.get("bname") or "N/A",
            "trdnm": form_data.get("tn") or form_data.get("bn") or ustatus.get("bname") or "N/A",
            "status": status_code,
            "is_locked": is_locked,
            "due_dt": str(gstr7_meta.get("due_dt") or form_data.get("due_dt") or ""),
            "fil_dt": str(form_data.get("fil_dt") or ""),
            "arn": str(form_data.get("arn") or ""),
            "formdetails": form_data,
            "rolestatus": role_data,
            "summary_sections": summary_sections,
            "payment_card": payment_card,
            "cash_ledger_card": cash_ledger_card,
            "deductees": deductees,
            "totals": totals,
            "records": records,
            "raw": {
                "rolestatus": role_data,
                "formdetails": form_data,
                "summary": sum_data,
                "totalsummarycount": cnt_data,
                "deductees": deductees,
                "records": records,
            },
        }
        with self.client.lock:
            self.session_service.last_gstr7_bundle = bundle
        if self.database is not None and bundle.get("gstin"):
            for d in deductees:
                self.database.upsert_gstr7_deductee(bundle["gstin"], d.get("gstin_ded", ""), d.get("trdnm", ""))
        return bundle

    def fetch_deductee_detail(self, ctin: str) -> dict[str, Any]:
        referer = f"{RETURNS_BASE}/returns2/auth/gstr7"
        res = self._get_json(f"{RETURNS_BASE}/returns2/auth/api/gstr7/getuserdetail?ctin={quote(ctin)}", referer)
        if res.get("status") == 1:
            mp = (res.get("data") or {}).get("map") or {}
            if self.database is not None:
                deductor_gstin = str((self.session_service.ustatus or {}).get("gstin") or "")
                nm = str(mp.get("tradeName") or mp.get("legalName") or "")
                if deductor_gstin and nm:
                    self.database.upsert_gstr7_deductee(deductor_gstin, ctin, nm)
            return mp
        return {}

    def suggest_deductees(self, query: str = "") -> list[dict[str, str]]:
        if self.database is None:
            return []
        with self.client.lock:
            gstin = str((self.session_service.ustatus or {}).get("gstin") or "")
        return self.database.suggest_gstr7_deductees(gstin, query=query)

    def save_tds_voucher(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Add/Save a Table 3 TDS voucher via POST /returns2/auth/api/gstr7/tds/save."""
        period = validate_rtn_prd(payload.get("rtn_prd"))
        ctin = validate_gstin(payload.get("gstin_ded"))
        inum = str(payload.get("inum") or "").strip()
        idt = str(payload.get("idt") or "").strip().replace("/", "-")
        if not inum:
            raise ValueError("Invoice / document number is required.")
        if not idt:
            raise ValueError("Invoice / document date (DD-MM-YYYY) is required.")

        ival = round(float(payload.get("ival") or 0.0), 2)
        amt_ded = round(float(payload.get("amt_ded") or 0.0), 2)
        iamt = round(float(payload.get("iamt") or 0.0), 2)
        camt = round(float(payload.get("camt") or 0.0), 2)
        samt = round(float(payload.get("samt") or 0.0), 2)
        if amt_ded <= 0:
            raise ValueError("Amount paid to deductee must be greater than 0.")

        with self.client.lock:
            if not self.session_service.logged_in:
                raise PermissionError("Not logged in to GST portal.")
            gstin = str((self.session_service.ustatus or {}).get("gstin") or "")

        deductee_name = str(payload.get("deductee_name") or "").strip()
        if not deductee_name:
            info = self.fetch_deductee_detail(ctin)
            deductee_name = str(info.get("tradeName") or info.get("legalName") or "")

        referer = f"{RETURNS_BASE}/returns2/auth/gstr7"
        save_body = {
            "fp": period,
            "gstin": gstin,
            "tds": [
                {
                    "gstin_ded": ctin,
                    "deductee_name": deductee_name,
                    "inv": [
                        {
                            "inum": inum,
                            "idt": idt,
                            "ival": ival,
                            "amt_ded": amt_ded,
                            "iamt": iamt,
                            "camt": camt,
                            "samt": samt,
                            "flag": str(payload.get("flag") or "N").upper(),
                        }
                    ],
                }
            ],
        }
        res = self._post_json(f"{RETURNS_BASE}/returns2/auth/api/gstr7/tds/save", save_body, referer)
        if res.get("status") != 1:
            err = res.get("error") or {}
            raise ValueError(err.get("detailMessage") or err.get("message") or "Failed to save GSTR-7 TDS voucher.")

        with self.client.lock:
            self.session_service.last_gstr7_bundle = None
        if self.database is not None and gstin:
            self.database.upsert_gstr7_deductee(gstin, ctin, deductee_name)
        return {"saved": True, "rtn_prd": period, "gstin_ded": ctin, "inum": inum, "portal_response": res.get("data")}

    def delete_tds_voucher(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Delete a Table 3 TDS voucher via POST /returns2/auth/api/gstr7/tds/save with flag='D'."""
        del_payload = {**payload, "flag": "D"}
        return self.save_tds_voucher(del_payload)
