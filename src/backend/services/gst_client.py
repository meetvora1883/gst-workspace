"""Low-level thread-safe HTTP client wrapping requests.Session for GST portal."""

from __future__ import annotations

import threading
from typing import Any, Callable

import requests
from requests.adapters import HTTPAdapter

from src.config import DEFAULT_HEADERS, AppConfig


class GSTClient:
    """Thread-safe wrapper around requests.Session with RLock and clean close."""

    def __init__(
        self,
        config: AppConfig,
        session_factory: Callable[[], Any] = requests.Session,
    ) -> None:
        self.config = config
        self._lock = threading.RLock()
        self._session_factory = session_factory
        self._session: Any = None
        self.reset()

    @property
    def lock(self) -> threading.RLock:
        return self._lock

    @property
    def session(self) -> Any:
        with self._lock:
            if self._session is None:
                self._session = self._create_session()
            return self._session

    def _create_session(self) -> Any:
        sess = self._session_factory()
        sess.headers.update(DEFAULT_HEADERS)
        if isinstance(sess, requests.Session):
            adapter = HTTPAdapter(pool_connections=20, pool_maxsize=20)
            sess.mount("https://", adapter)
            sess.mount("http://", adapter)
        return sess

    def reset(self) -> None:
        """Close the active requests.Session and create a fresh one."""
        with self._lock:
            old = self._session
            self._session = self._create_session()
            if old is not None:
                try:
                    old.close()
                except Exception:
                    pass

    def auth_headers(self, referer: str) -> dict[str, str]:
        headers = {
            "Accept": "application/json, text/plain, */*",
            "Referer": referer,
        }
        sess = self.session
        at_cookie = None
        if hasattr(sess.cookies, "items"):
            for k, v in sess.cookies.items():
                if k in ("AuthToken", "at") and v:
                    at_cookie = v
                    break
        if at_cookie:
            headers["at"] = at_cookie
        return headers

    def get(self, url: str, **kwargs: Any) -> requests.Response:
        kwargs.setdefault("timeout", self.config.req_timeout)
        return self.session.get(url, **kwargs)

    def post(self, url: str, **kwargs: Any) -> requests.Response:
        kwargs.setdefault("timeout", self.config.req_timeout)
        return self.session.post(url, **kwargs)
