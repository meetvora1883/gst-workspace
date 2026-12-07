"""Thread-safe SQLite database, versioned migrations, seeding, and backup/restore."""

from __future__ import annotations

import shutil
import sqlite3
import threading
import zipfile
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from src.backend.security.password import hash_password
from src.backend.utils.logger import get_logger

LOGGER = get_logger("gst_workspace.db")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class Database:
    """Manages SQLite schema migrations, transactions, and backups."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()

    def connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=15, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA journal_mode = WAL")
        return conn

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        with self._lock:
            conn = self.connect()
            try:
                conn.execute("BEGIN IMMEDIATE")
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.close()

    @contextmanager
    def readonly(self) -> Iterator[sqlite3.Connection]:
        with self._lock:
            conn = self.connect()
            try:
                yield conn
            finally:
                conn.close()

    def initialize(self, default_username: str = "Patel", default_password: str = "meetvora1883") -> None:
        """Create tables via idempotent migrations and seed initial admin if empty."""
        with self.transaction() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version INTEGER PRIMARY KEY,
                    applied_at TEXT NOT NULL
                )
                """
            )
            applied = {
                row["version"]
                for row in conn.execute("SELECT version FROM schema_migrations").fetchall()
            }
            if 1 not in applied:
                self._apply_migration_v1(conn)
                conn.execute(
                    "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
                    (1, utc_now_iso()),
                )

            user_count = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
            if user_count == 0:
                now = utc_now_iso()
                conn.execute(
                    """
                    INSERT INTO users (username, password_hash, role, is_active, created_at, updated_at)
                    VALUES (?, ?, 'admin', 1, ?, ?)
                    """,
                    (default_username, hash_password(default_password), now, now),
                )
                LOGGER.info("Seeded initial administrator account '%s'.", default_username)

            next_row = conn.execute("SELECT value FROM app_state WHERE key = 'next_sr_no'").fetchone()
            if next_row is None:
                max_sr = conn.execute("SELECT COALESCE(MAX(sr_no), 0) AS mx FROM clients").fetchone()["mx"]
                conn.execute(
                    "INSERT INTO app_state (key, value, updated_at) VALUES ('next_sr_no', ?, ?)",
                    (str(int(max_sr) + 1), utc_now_iso()),
                )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS gstr7_deductees (
                    deductor_gstin TEXT NOT NULL,
                    deductee_gstin TEXT NOT NULL,
                    deductee_name TEXT NOT NULL DEFAULT '',
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (deductor_gstin, deductee_gstin)
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS gstr1_recipients (
                    supplier_gstin TEXT NOT NULL,
                    recipient_gstin TEXT NOT NULL,
                    recipient_name TEXT NOT NULL DEFAULT '',
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (supplier_gstin, recipient_gstin)
                )
                """
            )

    def upsert_gstr7_deductee(self, deductor_gstin: str, deductee_gstin: str, deductee_name: str) -> None:
        dg = str(deductor_gstin or "").strip().upper()
        cg = str(deductee_gstin or "").strip().upper()
        nm = str(deductee_name or "").strip()
        if len(dg) != 15 or len(cg) != 15:
            return
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT INTO gstr7_deductees (deductor_gstin, deductee_gstin, deductee_name, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(deductor_gstin, deductee_gstin)
                DO UPDATE SET
                    deductee_name = CASE WHEN excluded.deductee_name != '' THEN excluded.deductee_name ELSE gstr7_deductees.deductee_name END,
                    updated_at = excluded.updated_at
                """,
                (dg, cg, nm, utc_now_iso()),
            )

    def suggest_gstr7_deductees(self, deductor_gstin: str, query: str = "", limit: int = 12) -> list[dict[str, str]]:
        dg = str(deductor_gstin or "").strip().upper()
        if not dg:
            return []
        q = f"%{str(query or '').strip().upper()}%"
        with self.transaction() as conn:
            rows = conn.execute(
                """
                SELECT deductee_gstin, deductee_name
                FROM gstr7_deductees
                WHERE deductor_gstin = ?
                  AND (UPPER(deductee_gstin) LIKE ? OR UPPER(deductee_name) LIKE ?)
                ORDER BY updated_at DESC
                LIMIT ?
                """,
                (dg, q, q, int(limit)),
            ).fetchall()
        return [{"gstin_ded": r["deductee_gstin"], "name": r["deductee_name"]} for r in rows]

    def upsert_gstr1_recipient(self, supplier_gstin: str, recipient_gstin: str, recipient_name: str) -> None:
        sg = str(supplier_gstin or "").strip().upper()
        rg = str(recipient_gstin or "").strip().upper()
        nm = str(recipient_name or "").strip()
        if len(sg) != 15 or len(rg) != 15:
            return
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT INTO gstr1_recipients (supplier_gstin, recipient_gstin, recipient_name, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(supplier_gstin, recipient_gstin)
                DO UPDATE SET
                    recipient_name = CASE WHEN excluded.recipient_name != '' THEN excluded.recipient_name ELSE gstr1_recipients.recipient_name END,
                    updated_at = excluded.updated_at
                """,
                (sg, rg, nm, utc_now_iso()),
            )

    def suggest_gstr1_recipients(self, supplier_gstin: str, query: str = "", limit: int = 12) -> list[dict[str, str]]:
        sg = str(supplier_gstin or "").strip().upper()
        if not sg:
            return []
        q = f"%{str(query or '').strip().upper()}%"
        with self.transaction() as conn:
            rows = conn.execute(
                """
                SELECT recipient_gstin, recipient_name
                FROM gstr1_recipients
                WHERE supplier_gstin = ?
                  AND (UPPER(recipient_gstin) LIKE ? OR UPPER(recipient_name) LIKE ?)
                ORDER BY updated_at DESC
                LIMIT ?
                """,
                (sg, q, q, int(limit)),
            ).fetchall()
        return [{"ctin": r["recipient_gstin"], "name": r["recipient_name"]} for r in rows]

    @staticmethod
    def _apply_migration_v1(conn: sqlite3.Connection) -> None:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'admin',
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS app_sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                last_seen_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS clients (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sr_no INTEGER UNIQUE NOT NULL,
                client_name TEXT NOT NULL,
                gst_trade_name TEXT NOT NULL DEFAULT '',
                gstin TEXT NOT NULL,
                gst_username TEXT NOT NULL,
                gst_password_enc TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Active',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS app_state (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_clients_sr_no ON clients(sr_no)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_clients_gstin ON clients(gstin)")

    def create_backup(self, backups_dir: Path, master_key_path: Path) -> Path:
        """Create a consistent SQLite + encryption-key backup ZIP inside backups_dir."""
        backups_dir = Path(backups_dir)
        backups_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        zip_path = backups_dir / f"gst_workspace_backup_{stamp}.zip"
        temp_db = backups_dir / f".tmp_backup_{stamp}.db"

        with self._lock:
            src_conn = self.connect()
            dst_conn = sqlite3.connect(str(temp_db))
            try:
                src_conn.backup(dst_conn)
            finally:
                dst_conn.close()
                src_conn.close()

        try:
            with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                zf.write(temp_db, arcname="gst_workspace.db")
                if master_key_path.is_file():
                    zf.write(master_key_path, arcname="master.key")
        finally:
            if temp_db.exists():
                temp_db.unlink()
        return zip_path

    def restore_backup(self, backup_zip: Path, master_key_path: Path, backups_dir: Path) -> None:
        """Restore database and optional master key from a backup ZIP after taking a safety snapshot."""
        backup_zip = Path(backup_zip)
        if not backup_zip.is_file():
            raise ValueError("Backup file does not exist.")
        with zipfile.ZipFile(backup_zip, "r") as zf:
            names = set(zf.namelist())
            if "gst_workspace.db" not in names:
                raise ValueError("Invalid backup archive: missing gst_workspace.db.")
            # Save pre-restore safety backup first
            if self.db_path.is_file():
                self.create_backup(backups_dir, master_key_path)
            with self._lock:
                tmp_dir = backups_dir / ".restore_tmp"
                tmp_dir.mkdir(parents=True, exist_ok=True)
                try:
                    zf.extract("gst_workspace.db", path=tmp_dir)
                    shutil.copy2(tmp_dir / "gst_workspace.db", self.db_path)
                    if "master.key" in names:
                        zf.extract("master.key", path=tmp_dir)
                        master_key_path.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copy2(tmp_dir / "master.key", master_key_path)
                finally:
                    shutil.rmtree(tmp_dir, ignore_errors=True)
