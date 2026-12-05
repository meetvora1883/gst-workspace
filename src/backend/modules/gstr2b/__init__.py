"""GSTR-2B feature module (API, services, models, and frontend assets)."""

from __future__ import annotations

from pathlib import Path

from flask import Blueprint, Flask

from src.backend.modules.gstr2b.api.gstr2b import create_gstr2b_blueprint

MODULE_FRONTEND_DIR = Path(__file__).resolve().parent / "frontend"


def create_gstr2b_assets_blueprint() -> Blueprint:
    """Serve GSTR-2B module-specific frontend JS/CSS from /modules/gstr2b/static/."""
    return Blueprint(
        "gstr2b_assets",
        __name__,
        static_folder=str(MODULE_FRONTEND_DIR),
        static_url_path="/modules/gstr2b/static",
    )


def register_gstr2b_module(app: Flask) -> None:
    """Register GSTR-2B APIs and module frontend assets."""
    app.register_blueprint(create_gstr2b_assets_blueprint())
    app.register_blueprint(create_gstr2b_blueprint())
