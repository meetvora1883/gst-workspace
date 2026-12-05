"""Client information CRUD service with encrypted GST credentials and stable serial numbers."""

from __future__ import annotations

from typing import Any

from src.backend.db.database import Database, utc_now_iso
from src.backend.models.client import ClientRecord
from src.backend.security.encryption import CredentialCipher
from src.backend.utils.logger import get_logger
from src.backend.utils.validators import validate_gstin

LOGGER = get_logger("gst_workspace.clients")

_VALID_STATUSES = {"Active", "Inactive"}


class ClientService:
    """Manages GST clients with monotonically increasing Sr. No. and encrypted credentials."""

    def __init__(self, db: Database, cipher: CredentialCipher) -> None:
        self.db = db
        self.cipher = cipher

    def list_clients(self, search: str = "") -> list[dict[str, Any]]:
        q = (search or "").strip().lower()
        with self.db.readonly() as conn:
            if q:
                like = f"%{q}%"
                rows = conn.execute(
                    """
                    SELECT * FROM clients
                    WHERE LOWER(client_name) LIKE ?
                       OR LOWER(gst_trade_name) LIKE ?
                       OR LOWER(gstin) LIKE ?
                       OR LOWER(gst_username) LIKE ?
                    ORDER BY sr_no ASC, id ASC
                    """,
                    (like, like, like, like),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM clients ORDER BY sr_no ASC, id ASC").fetchall()
            return [ClientRecord.from_row(r).to_dict() for r in rows]

    def get_client(self, client_id: int) -> dict[str, Any] | None:
        with self.db.readonly() as conn:
            row = conn.execute("SELECT * FROM clients WHERE id = ?", (int(client_id),)).fetchone()
            return ClientRecord.from_row(row).to_dict() if row else None

    def create_client(self, payload: dict[str, Any]) -> dict[str, Any]:
        gst_username = str(payload.get("gst_username") or "").strip()
        gst_password = str(payload.get("gst_password") or "")
        client_name = str(payload.get("client_name") or "").strip() or gst_username
        trade_name = str(payload.get("gst_trade_name") or "").strip()
        gstin_raw = str(payload.get("gstin") or "").strip()
        gstin = validate_gstin(gstin_raw) if gstin_raw else ""
        status = str(payload.get("status") or "Active").strip().title()
        if status not in _VALID_STATUSES:
            status = "Active"

        if not gst_username:
            raise ValueError("GST Username is required.")
        if not gst_password:
            raise ValueError("GST Password is required.")

        enc_pwd = self.cipher.encrypt(gst_password)
        now_s = utc_now_iso()

        with self.db.transaction() as conn:
            row_next = conn.execute("SELECT value FROM app_state WHERE key = 'next_sr_no'").fetchone()
            max_sr = conn.execute("SELECT COALESCE(MAX(sr_no), 0) AS mx FROM clients").fetchone()["mx"]
            next_sr = max(int(row_next["value"]) if row_next else 1, int(max_sr) + 1)

            cur = conn.execute(
                """
                INSERT INTO clients (
                    sr_no, client_name, gst_trade_name, gstin,
                    gst_username, gst_password_enc, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (next_sr, client_name, trade_name, gstin, gst_username, enc_pwd, status, now_s, now_s),
            )
            conn.execute(
                """
                INSERT INTO app_state (key, value, updated_at)
                VALUES ('next_sr_no', ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (str(next_sr + 1), now_s),
            )
            created = conn.execute("SELECT * FROM clients WHERE id = ?", (cur.lastrowid,)).fetchone()
            LOGGER.info("Created client id=%s sr_no=%s gstin=%s", cur.lastrowid, next_sr, gstin)
            return ClientRecord.from_row(created).to_dict()

    def update_client(self, client_id: int, payload: dict[str, Any]) -> dict[str, Any]:
        cid = int(client_id)
        gst_username = str(payload.get("gst_username") or "").strip()
        client_name = str(payload.get("client_name") or "").strip() or gst_username
        trade_name = str(payload.get("gst_trade_name") or "").strip()
        gstin_raw = str(payload.get("gstin") or "").strip()
        gstin = validate_gstin(gstin_raw) if gstin_raw else ""
        gst_password = payload.get("gst_password")
        status = str(payload.get("status") or "Active").strip().title()
        if status not in _VALID_STATUSES:
            status = "Active"

        if not client_name:
            raise ValueError("Client Name is required.")
        if not gst_username:
            raise ValueError("GST Username is required.")

        now_s = utc_now_iso()
        with self.db.transaction() as conn:
            existing = conn.execute("SELECT * FROM clients WHERE id = ?", (cid,)).fetchone()
            if existing is None:
                raise ValueError("Client not found.")

            if isinstance(gst_password, str) and gst_password != "":
                enc_pwd = self.cipher.encrypt(gst_password)
            else:
                enc_pwd = str(existing["gst_password_enc"])

            conn.execute(
                """
                UPDATE clients
                SET client_name = ?, gst_trade_name = ?, gstin = ?,
                    gst_username = ?, gst_password_enc = ?, status = ?, updated_at = ?
                WHERE id = ?
                """,
                (client_name, trade_name, gstin, gst_username, enc_pwd, status, now_s, cid),
            )
            updated = conn.execute("SELECT * FROM clients WHERE id = ?", (cid,)).fetchone()
            LOGGER.info("Updated client id=%s sr_no=%s", cid, updated["sr_no"])
            return ClientRecord.from_row(updated).to_dict()

    def delete_client(self, client_id: int) -> None:
        cid = int(client_id)
        with self.db.transaction() as conn:
            cur = conn.execute("DELETE FROM clients WHERE id = ?", (cid,))
            if cur.rowcount == 0:
                raise ValueError("Client not found.")
            active_row = conn.execute("SELECT value FROM app_state WHERE key = 'active_client_id'").fetchone()
            if active_row and str(active_row["value"]) == str(cid):
                conn.execute("DELETE FROM app_state WHERE key = 'active_client_id'")
            LOGGER.info("Deleted client id=%s", cid)

    def get_decrypted_credentials(self, client_id: int) -> dict[str, Any]:
        """Internal-only helper to fetch client metadata + decrypted GST password for portal login."""
        cid = int(client_id)
        with self.db.readonly() as conn:
            row = conn.execute("SELECT * FROM clients WHERE id = ?", (cid,)).fetchone()
            if row is None:
                raise ValueError("Selected client was not found.")
            if str(row["status"]) != "Active":
                raise ValueError("Selected client is Inactive. Activate the client before logging in.")
            client_dict = ClientRecord.from_row(row).to_dict()
            password = self.cipher.decrypt(str(row["gst_password_enc"]))
            return {
                "client": client_dict,
                "username": str(row["gst_username"]),
                "password": password,
            }

    def set_active_client_id(self, client_id: int | None) -> None:
        with self.db.transaction() as conn:
            if client_id is None:
                conn.execute("DELETE FROM app_state WHERE key = 'active_client_id'")
            else:
                conn.execute(
                    """
                    INSERT INTO app_state (key, value, updated_at)
                    VALUES ('active_client_id', ?, ?)
                    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                    """,
                    (str(int(client_id)), utc_now_iso()),
                )

    def get_active_client(self) -> dict[str, Any] | None:
        with self.db.readonly() as conn:
            row = conn.execute("SELECT value FROM app_state WHERE key = 'active_client_id'").fetchone()
            if not row:
                return None
            try:
                cid = int(row["value"])
            except ValueError:
                return None
            crow = conn.execute("SELECT * FROM clients WHERE id = ?", (cid,)).fetchone()
            return ClientRecord.from_row(crow).to_dict() if crow else None

    def sync_from_gst_profile(self, client_id: int, ustatus: dict[str, Any]) -> dict[str, Any] | None:
        """Auto-populate GSTIN, trade name, and client name from authenticated GST ustatus."""
        cid = int(client_id)
        gstin = str(ustatus.get("gstin") or "").strip().upper()
        bname = str(ustatus.get("bname") or "").strip()
        if not gstin and not bname:
            return self.get_client(cid)

        with self.db.transaction() as conn:
            row = conn.execute("SELECT * FROM clients WHERE id = ?", (cid,)).fetchone()
            if row is None:
                return None
            new_gstin = gstin or str(row["gstin"] or "")
            new_trade = str(row["gst_trade_name"] or "").strip() or bname
            cur_name = str(row["client_name"] or "").strip()
            new_name = bname if (not cur_name or cur_name == str(row["gst_username"] or "")) and bname else cur_name
            conn.execute(
                """
                UPDATE clients
                SET client_name = ?, gst_trade_name = ?, gstin = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_name, new_trade, new_gstin, utc_now_iso(), cid),
            )
            updated = conn.execute("SELECT * FROM clients WHERE id = ?", (cid,)).fetchone()
            return ClientRecord.from_row(updated).to_dict() if updated else None
