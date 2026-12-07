"""Application entry point for GST Workspace (`python -m src.main`)."""

from __future__ import annotations

import argparse
import signal
import threading
from typing import Any

from flask import Flask
from werkzeug.serving import make_server

from src.backend.api.app_auth import create_app_auth_blueprint
from src.backend.api.auth import create_auth_blueprint
from src.backend.api.clients import create_clients_blueprint
from src.backend.api.dashboard import create_dashboard_blueprint
from src.backend.api.gst import create_gst_blueprint
from src.backend.db.database import Database
from src.backend.middleware.errors import register_middleware
from src.backend.modules.gstr1 import register_gstr1_module
from src.backend.modules.gstr1.services.gstr1_export_service import GSTR1ExportService
from src.backend.modules.gstr1.services.gstr1_service import GSTR1Service
from src.backend.modules.gstr7 import register_gstr7_module
from src.backend.modules.gstr7.services.gstr7_export_service import GSTR7ExportService
from src.backend.modules.gstr7.services.gstr7_service import GSTR7Service
from src.backend.modules.gstr2b import register_gstr2b_module
from src.backend.modules.gstr2b.services.gstr2b_export_service import GSTR2BExportService
from src.backend.modules.gstr2b.services.gstr2b_service import GSTR2BService
from src.backend.modules.gstr3b import register_gstr3b_module
from src.backend.modules.gstr3b.services.gstr3b_service import GSTR3BService
from src.backend.modules.gstr3b.services.pdf_service import PDFService
from src.backend.security.encryption import CredentialCipher
from src.backend.services.app_auth_service import AppAuthService
from src.backend.services.auth_service import AuthService
from src.backend.services.client_service import ClientService
from src.backend.services.gst_client import GSTClient
from src.backend.services.session_service import SessionService
from src.backend.utils.browser import open_app_browser
from src.backend.utils.logger import get_logger
from src.config import STATIC_DIR, TEMPLATES_DIR, AppConfig, ensure_resource_dirs, load_config


def create_app(
    config: AppConfig | None = None,
    gst_client: GSTClient | None = None,
) -> Flask:
    """Create and configure the Flask application with Blueprints and services."""
    ensure_resource_dirs()
    cfg = config or load_config()
    logger = get_logger("gst_workspace", cfg.log_level)

    app = Flask(
        __name__,
        template_folder=str(TEMPLATES_DIR),
        static_folder=str(STATIC_DIR),
        static_url_path="/static",
    )
    app.config["MAX_CONTENT_LENGTH"] = cfg.max_body_bytes
    app.config["APP_CONFIG"] = cfg

    database = Database(cfg.db_path)
    database.initialize(cfg.default_admin_username, cfg.default_admin_password)
    cipher = CredentialCipher(cfg.master_key_path, cfg.encryption_key)
    app_auth_service = AppAuthService(database, cfg.app_session_ttl_minutes)
    client_service = ClientService(database, cipher)

    client = gst_client or GSTClient(cfg)
    session_service = SessionService(client)
    auth_service = AuthService(client, session_service)
    gstr3b_service = GSTR3BService(client, session_service)
    pdf_service = PDFService()
    gstr2b_service = GSTR2BService(client, session_service)
    gstr2b_export_service = GSTR2BExportService()
    gstr1_service = GSTR1Service(client, session_service, database)
    gstr1_export_service = GSTR1ExportService()
    gstr7_service = GSTR7Service(client, session_service, database)
    gstr7_export_service = GSTR7ExportService()

    app.extensions["database"] = database
    app.extensions["cipher"] = cipher
    app.extensions["app_auth_service"] = app_auth_service
    app.extensions["client_service"] = client_service
    app.extensions["gst_client"] = client
    app.extensions["session_service"] = session_service
    app.extensions["auth_service"] = auth_service
    app.extensions["gstr3b_service"] = gstr3b_service
    app.extensions["pdf_service"] = pdf_service
    app.extensions["gstr2b_service"] = gstr2b_service
    app.extensions["gstr2b_export_service"] = gstr2b_export_service
    app.extensions["gstr1_service"] = gstr1_service
    app.extensions["gstr1_export_service"] = gstr1_export_service
    app.extensions["gstr7_service"] = gstr7_service
    app.extensions["gstr7_export_service"] = gstr7_export_service

    register_middleware(app)
    app.register_blueprint(create_app_auth_blueprint())
    app.register_blueprint(create_clients_blueprint())
    app.register_blueprint(create_dashboard_blueprint())
    app.register_blueprint(create_auth_blueprint())
    app.register_blueprint(create_gst_blueprint())
    register_gstr3b_module(app)
    register_gstr2b_module(app)
    register_gstr1_module(app)
    register_gstr7_module(app)

    logger.info("GST Workspace Flask app initialized (resources inside src/resources/).")
    return app


def main() -> None:
    cfg = load_config()
    parser = argparse.ArgumentParser(description="GST Workspace — Flask Portal Client & GSTR-3B Downloader")
    parser.add_argument("--host", default=cfg.host)
    parser.add_argument("--port", type=int, default=cfg.port)
    parser.add_argument("--no-browser", action="store_true", help="Do not open the default browser automatically")
    args = parser.parse_args()

    logger = get_logger("gst_workspace", cfg.log_level)
    app = create_app(cfg)
    server = make_server(args.host, args.port, app, threaded=True)
    url = f"http://{args.host}:{args.port}/"
    logger.info("Serving GST Workspace at %s", url)

    def _shutdown(_signum: int, _frame: Any) -> None:
        threading.Thread(target=server.shutdown, daemon=True).start()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            signal.signal(sig, _shutdown)
        except (ValueError, AttributeError):
            pass

    if cfg.auto_open_browser and not args.no_browser:
        open_app_browser(url)

    def _warm_excel() -> None:
        try:
            import openpyxl  # noqa: F401
        except Exception:
            pass

    threading.Thread(target=_warm_excel, daemon=True).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        logger.info("Shutting down GST Workspace...")
        app.extensions["pdf_service"].close()
        app.extensions["gstr2b_export_service"].close()
        app.extensions["session_service"].reset()
        server.server_close()


if __name__ == "__main__":
    main()
