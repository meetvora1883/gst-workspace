"""GSTR-3B data retrieval service."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from typing import Any

from src.backend.services.gst_client import GSTClient
from src.backend.services.session_service import SessionService
from src.backend.utils.security import is_access_denied
from src.backend.utils.validators import validate_rtn_prd
from src.config import RETURNS_BASE


class GSTR3BService:
    """Fetches GSTR-3B JSON endpoints from return.gst.gov.in."""

    def __init__(self, client: GSTClient, session_service: SessionService) -> None:
        self.client = client
        self.session_service = session_service

    def fetch_gstr3b(self, rtn_prd: str | None) -> dict[str, Any]:
        period = validate_rtn_prd(rtn_prd)
        with self.client.lock:
            if not self.session_service.logged_in:
                raise PermissionError("Not logged in to GST portal.")
            ustatus = dict(self.session_service.ustatus)
            gstin = str(ustatus.get("gstin") or "")
            headers = self.client.auth_headers(f"{RETURNS_BASE}/returns/auth/gstr3b")

        endpoints = {
            "rolestatus": f"{RETURNS_BASE}/returns/auth/api/rolestatus?rtn_prd={period}",
            "formdetails": f"{RETURNS_BASE}/returns/auth/api/formdetails?rtn_prd={period}&rtn_typ=GSTR3B",
            "sysint": f"{RETURNS_BASE}/returns/auth/api/gstr3b/sysint?gstin={gstin}&rtn_prd={period}",
            "getgenpdf": f"{RETURNS_BASE}/returns/auth/api/gstr3b/getgenpdf?rtn_prd={period}",
            "taxpayble": f"{RETURNS_BASE}/returns/auth/api/gstr3b/taxpayble?rtn_prd={period}",
        }
        result: dict[str, Any] = {
            "gstin": gstin,
            "rtn_prd": period,
            "ustatus": ustatus,
            "endpoints": {},
        }

        def _fetch_one(item: tuple[str, str]) -> tuple[str, dict[str, Any]]:
            name, url = item
            resp = self.client.get(url, headers=headers)
            if is_access_denied(resp):
                self.session_service.invalidate()
                raise PermissionError(f"GST Portal returned Access Denied on {name} (session expired).")
            if resp.status_code >= 400:
                return name, {"status": 0, "error": {"message": f"HTTP {resp.status_code} from {name}"}}
            try:
                body = resp.json()
            except ValueError:
                body = {"status": 0, "error": {"message": f"Non-JSON response from {name}"}}
            return name, (body if isinstance(body, dict) else {"status": 0, "data": body})

        with ThreadPoolExecutor(max_workers=5) as pool:
            for name, body in pool.map(_fetch_one, endpoints.items()):
                result["endpoints"][name] = body

        with self.client.lock:
            self.session_service.last_gstr3b_bundle = result
        return result
