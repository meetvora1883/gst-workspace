"""Local application administrator authentication and session management."""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from src.backend.db.database import Database, utc_now_iso
from src.backend.models.user import AdminUser
from src.backend.security.password import hash_password, verify_password
from src.backend.utils.logger import get_logger

LOGGER = get_logger("gst_workspace.app_auth")


def _parse_iso(ts: str) -> datetime:
    return datetime.strptime(ts, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def _format_iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class AppAuthService:
    """Manages local administrator authentication, salted password hashes, and session expiry."""

    def __init__(self, db: Database, session_ttl_minutes: int = 480) -> None:
        self.db = db
        self.session_ttl_minutes = max(5, int(session_ttl_minutes))

    def login(self, username: str | None, password: str | None) -> dict[str, Any]:
        uname = (username or "").strip()
        pwd = password or ""
        if not uname or not pwd:
            raise ValueError("Username and password are required.")

        with self.db.transaction() as conn:
            row = conn.execute(
                "SELECT * FROM users WHERE username = ? AND is_active = 1",
                (uname,),
            ).fetchone()
            if row is None or not verify_password(pwd, str(row["password_hash"])):
                return {"ok": False, "error": "Invalid application username or password."}

            now = datetime.now(timezone.utc)
            expires = now + timedelta(minutes=self.session_ttl_minutes)
            token = secrets.token_urlsafe(32)
            now_s = _format_iso(now)
            exp_s = _format_iso(expires)

            # Purge expired sessions opportunistically
            conn.execute("DELETE FROM app_sessions WHERE expires_at <= ?", (now_s,))
            conn.execute(
                """
                INSERT INTO app_sessions (token, user_id, expires_at, created_at, last_seen_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (token, int(row["id"]), exp_s, now_s, now_s),
            )
            user = AdminUser.from_row(row).to_dict()
            LOGGER.info("Application login succeeded for user='%s'.", uname)
            return {"ok": True, "user": user, "token": token, "expires_at": exp_s}

    def validate_session(self, token: str | None) -> dict[str, Any] | None:
        tok = (token or "").strip()
        if not tok:
            return None
        now = datetime.now(timezone.utc)
        now_s = _format_iso(now)

        with self.db.transaction() as conn:
            row = conn.execute(
                """
                SELECT u.*, s.expires_at
                FROM app_sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token = ? AND u.is_active = 1
                """,
                (tok,),
            ).fetchone()
            if row is None:
                return None

            try:
                exp = _parse_iso(str(row["expires_at"]))
            except ValueError:
                conn.execute("DELETE FROM app_sessions WHERE token = ?", (tok,))
                return None

            if exp <= now:
                conn.execute("DELETE FROM app_sessions WHERE token = ?", (tok,))
                return None

            new_exp = _format_iso(now + timedelta(minutes=self.session_ttl_minutes))
            conn.execute(
                "UPDATE app_sessions SET last_seen_at = ?, expires_at = ? WHERE token = ?",
                (now_s, new_exp, tok),
            )
            return AdminUser.from_row(row).to_dict()

    def logout(self, token: str | None) -> None:
        tok = (token or "").strip()
        if not tok:
            return
        with self.db.transaction() as conn:
            conn.execute("DELETE FROM app_sessions WHERE token = ?", (tok,))
        LOGGER.info("Application session logged out.")

    def expire_all_sessions(self) -> None:
        with self.db.transaction() as conn:
            conn.execute("DELETE FROM app_sessions")

    def change_credentials(
        self,
        user_id: int,
        current_password: str | None,
        new_username: str | None,
        new_password: str | None,
    ) -> dict[str, Any]:
        cur_pwd = current_password or ""
        if not cur_pwd:
            raise ValueError("Current password is required.")

        uname = (new_username or "").strip()
        npwd = new_password or ""
        if not uname and not npwd:
            raise ValueError("Provide a new username or a new password.")
        if uname and (len(uname) < 3 or len(uname) > 64):
            raise ValueError("Username must be between 3 and 64 characters.")
        if npwd and len(npwd) < 6:
            raise ValueError("New password must be at least 6 characters.")

        with self.db.transaction() as conn:
            row = conn.execute("SELECT * FROM users WHERE id = ? AND is_active = 1", (user_id,)).fetchone()
            if row is None:
                raise ValueError("Administrator account not found.")
            if not verify_password(cur_pwd, str(row["password_hash"])):
                raise ValueError("Current password is incorrect.")

            target_username = uname or str(row["username"])
            if target_username != str(row["username"]):
                dup = conn.execute(
                    "SELECT id FROM users WHERE username = ? AND id != ?",
                    (target_username, user_id),
                ).fetchone()
                if dup is not None:
                    raise ValueError("That username is already in use.")

            target_hash = hash_password(npwd) if npwd else str(row["password_hash"])
            now_s = utc_now_iso()
            conn.execute(
                "UPDATE users SET username = ?, password_hash = ?, updated_at = ? WHERE id = ?",
                (target_username, target_hash, now_s, user_id),
            )
            updated = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            LOGGER.info("Administrator credentials updated for user_id=%s.", user_id)
            return AdminUser.from_row(updated).to_dict()
