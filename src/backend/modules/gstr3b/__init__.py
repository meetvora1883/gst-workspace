"""GSTR-3B feature module (API, services, models, and frontend assets)."""

from __future__ import annotations

from pathlib import Path

from flask import Blueprint, Flask

from src.backend.modules.gstr3b.api.gstr3b import create_gstr3b_blueprint
from src.backend.modules.gstr3b.api.pdf import create_pdf_blueprint

MODULE_FRONTEND_DIR = Path(__file__).resolve().parent / "frontend"


def create_gstr3b_assets_blueprint() -> Blueprint:
    """Serve GSTR-3B module-specific frontend JS/CSS from /modules/gstr3b/static/."""
    return Blueprint(
        "gstr3b_assets",
        __name__,
        static_folder=str(MODULE_FRONTEND_DIR),
        static_url_path="/modules/gstr3b/static",
    )


def register_gstr3b_module(app: Flask) -> None:
    """Register GSTR-3B APIs and module frontend assets."""
    app.register_blueprint(create_gstr3b_assets_blueprint())
    app.register_blueprint(create_gstr3b_blueprint())
    app.register_blueprint(create_pdf_blueprint())
