"""Authentication service for CAPTCHA fetch, portal login, cookie import, and logout."""

from __future__ import annotations

import time
from typing import Any

import requests

from src.backend.services.gst_client import GSTClient
from src.backend.services.session_service import SessionService
from src.backend.utils.gst_errors import GST_ERROR_CODES
from src.backend.utils.logger import get_logger
from src.backend.utils.security import safe_json
from src.backend.utils.validators import validate_cookie_header, validate_login_payload
from src.config import RETURNS_BASE, SERVICES_BASE

LOGGER = get_logger("gst_workspace.auth")


class AuthService:
    """Coordinates GST portal authentication without storing or logging secrets."""

    def __init__(self, client: GSTClient, session_service: SessionService) -> None:
        self.client = client
        self.session_service = session_service

    def fetch_captcha(self) -> tuple[bytes, str]:
        with self.client.lock:
            if not len(self.client.session.cookies):
                init_resp = self.client.get(f"{SERVICES_BASE}/services/login")
                if init_resp.status_code >= 400:
                    raise RuntimeError(f"Login page returned HTTP {init_resp.status_code}.")

            rnd = str(time.time())
            resp = self.client.get(
                f"{SERVICES_BASE}/services/captcha?rnd={rnd}",
                headers={
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                    "Referer": f"{SERVICES_BASE}/services/login",
                },
            )
            if resp.status_code >= 400:
                raise RuntimeError(f"CAPTCHA request returned HTTP {resp.status_code}.")
            ctype = resp.headers.get("Content-Type", "image/png")
            if not resp.content or "html" in ctype.lower():
                raise RuntimeError("Portal did not return a valid CAPTCHA image.")
            return resp.content, ctype

    def login(self, username: str | None, password: str | None, captcha: str | None) -> dict[str, Any]:
        uname, pwd, cap = validate_login_payload(username, password, captcha)
        with self.client.lock:
            payload = {
                "username": uname,
                "password": pwd,
                "captcha": cap,
                "type": "username",
            }
            resp = self.client.post(
                f"{SERVICES_BASE}/services/authenticate",
                json=payload,
                headers={
                    "Accept": "application/json, text/plain, */*",
                    "Content-Type": "application/json;charset=UTF-8",
                    "Origin": SERVICES_BASE,
                    "Referer": f"{SERVICES_BASE}/services/login",
                },
            )
            auth_json = safe_json(resp, "authenticate")
            if auth_json.get("message") != "auth" or auth_json.get("errorCode"):
                self.session_service.invalidate()
                err_code = str(auth_json.get("errorCode") or "").strip()
                err_map = {
                    "AUTH_9002": "Incorrect GST username or password. Please verify your credentials and try again.",
                    "SWEB_9000": "The CAPTCHA you entered is incorrect or expired. Please enter the new CAPTCHA shown below.",
                }
                err_msg = (
                    err_map.get(err_code)
                    or GST_ERROR_CODES.get(err_code.upper())
                    or auth_json.get("message")
                    or "GST Portal sign-in failed. Please verify your details and try again."
                )
                return {
                    "ok": False,
                    "error": err_msg,
                    "error_code": err_code or None,
                    "auth": auth_json,
                }

            # Initialize portal navigation flow for return.gst.gov.in session
            self.client.get(f"{SERVICES_BASE}/services/auth/", headers={"Referer": f"{SERVICES_BASE}/services/login"})
            self.client.get(
                f"{SERVICES_BASE}/services/auth/fowelcome",
                headers={"Referer": f"{SERVICES_BASE}/services/auth/"},
            )
            self.client.get(
                f"{RETURNS_BASE}/returns/auth/dashboard",
                headers={"Referer": f"{SERVICES_BASE}/services/auth/fowelcome"},
            )
            info = self.session_service.finalize_session()
            info["auth"] = auth_json
            return info

    def login_with_client(self, client_service: Any, client_id: int, captcha: str | None) -> dict[str, Any]:
        """Retrieve encrypted client credentials internally and authenticate against GST Portal."""
        creds = client_service.get_decrypted_credentials(client_id)
        client_meta = creds["client"]
        with self.client.lock:
            prev = self.session_service.active_client
            if self.session_service.logged_in and (not prev or int(prev.get("id", -1)) != int(client_id)):
                self.logout()
            self.session_service.active_client = client_meta
            client_service.set_active_client_id(client_id)
            res = self.login(creds["username"], creds["password"], captcha)
            if res.get("ok"):
                synced = client_service.sync_from_gst_profile(client_id, res.get("ustatus") or {})
                if synced:
                    self.session_service.active_client = synced
                    res["active_client"] = synced
            return res

    def import_cookies(self, cookie_header: str | None) -> dict[str, Any]:
        pairs = validate_cookie_header(cookie_header)
        with self.client.lock:
            self.session_service.reset()
            for name, val in pairs:
                self.client.session.cookies.set(name, val, domain=".gst.gov.in", path="/")
            return self.session_service.finalize_session()

    def logout(self) -> None:
        with self.client.lock:
            if self.session_service.logged_in:
                try:
                    self.client.get(f"{SERVICES_BASE}/services/logout", timeout=10)
                except requests.RequestException:
                    pass
            self.session_service.reset()
            LOGGER.info("Logged out and reset session.")
