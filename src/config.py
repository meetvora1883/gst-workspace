"""Application configuration and resource directory management."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

SRC_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SRC_DIR.parent

FRONTEND_DIR = SRC_DIR / "frontend"
TEMPLATES_DIR = FRONTEND_DIR / "templates"
STATIC_DIR = FRONTEND_DIR / "static"

RESOURCES_DIR = SRC_DIR / "resources"
DATABASE_DIR = RESOURCES_DIR / "database"
DATABASE_PATH = DATABASE_DIR / "gst_workspace.db"
SECURITY_DIR = RESOURCES_DIR / "security"
MASTER_KEY_PATH = SECURITY_DIR / "master.key"
BACKUPS_DIR = RESOURCES_DIR / "backups"
EXPORTS_DIR = RESOURCES_DIR / "exports"
TEMP_DIR = RESOURCES_DIR / "temp"
LOGS_DIR = RESOURCES_DIR / "logs"
PDFMAKE_DIR = RESOURCES_DIR / "pdfmake"

SERVICES_BASE = "https://services.gst.gov.in"
RETURNS_BASE = "https://return.gst.gov.in"
GSTR2B_BASE = "https://gstr2b.gst.gov.in"

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-GB,en-US;q=0.9,en;q=0.8",
    "Cache-Control": "no-cache",
    "Pragma": "no-cache",
}


def _load_dotenv(env_path: Path) -> None:
    """Load simple KEY=VALUE pairs from .env if present without overriding OS env."""
    if not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except OSError:
        pass


@dataclass(frozen=True)
class AppConfig:
    host: str = "127.0.0.1"
    port: int = 8765
    connect_timeout: int = 8
    read_timeout: int = 20
    max_body_bytes: int = 10 * 1024 * 1024  # 10 MiB for HAR uploads
    max_json_bytes: int = 1 * 1024 * 1024   # 1 MiB for API JSON payloads
    auto_open_browser: bool = True
    log_level: str = "INFO"
    app_session_ttl_minutes: int = 480
    db_path: Path = DATABASE_PATH
    master_key_path: Path = MASTER_KEY_PATH
    encryption_key: str = ""
    default_admin_username: str = "Patel"
    default_admin_password: str = "meetvora1883"

    @property
    def req_timeout(self) -> tuple[int, int]:
        return (self.connect_timeout, self.read_timeout)


def load_config() -> AppConfig:
    """Create AppConfig from environment variables and optional .env file."""
    _load_dotenv(PROJECT_ROOT / ".env")
    return AppConfig(
        host=os.environ.get("GST_HOST", "127.0.0.1"),
        port=int(os.environ.get("GST_PORT", "8765")),
        connect_timeout=int(os.environ.get("GST_CONNECT_TIMEOUT", "8")),
        read_timeout=int(os.environ.get("GST_READ_TIMEOUT", "20")),
        max_body_bytes=int(os.environ.get("GST_MAX_UPLOAD_BYTES", str(10 * 1024 * 1024))),
        max_json_bytes=int(os.environ.get("GST_MAX_JSON_BYTES", str(1024 * 1024))),
        auto_open_browser=os.environ.get("GST_OPEN_BROWSER", "true").lower() in ("1", "true", "yes"),
        log_level=os.environ.get("GST_LOG_LEVEL", "INFO").upper(),
        app_session_ttl_minutes=int(os.environ.get("GST_APP_SESSION_TTL_MINUTES", "480")),
        db_path=Path(os.environ.get("GST_DB_PATH", str(DATABASE_PATH))),
        master_key_path=Path(os.environ.get("GST_MASTER_KEY_PATH", str(MASTER_KEY_PATH))),
        encryption_key=os.environ.get("GST_ENCRYPTION_KEY", "").strip(),
        default_admin_username=os.environ.get("GST_ADMIN_USER", "Patel").strip() or "Patel",
        default_admin_password=os.environ.get("GST_ADMIN_PASSWORD", "meetvora1883"),
    )


def ensure_resource_dirs() -> None:
    """Create required runtime resource directories inside src/resources/."""
    for directory in (RESOURCES_DIR, DATABASE_DIR, SECURITY_DIR, BACKUPS_DIR, EXPORTS_DIR, TEMP_DIR, LOGS_DIR):
        directory.mkdir(parents=True, exist_ok=True)
