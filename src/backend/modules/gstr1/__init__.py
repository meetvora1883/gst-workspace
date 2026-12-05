"""GSTR-1 feature module (API, services, models, and frontend assets)."""

from __future__ import annotations

from pathlib import Path

from flask import Blueprint, Flask

from src.backend.modules.gstr1.api.gstr1 import create_gstr1_blueprint

MODULE_FRONTEND_DIR = Path(__file__).resolve().parent / "frontend"


def create_gstr1_assets_blueprint() -> Blueprint:
    """Serve GSTR-1 module-specific frontend JS/CSS from /modules/gstr1/static/."""
    return Blueprint(
        "gstr1_assets",
        __name__,
        static_folder=str(MODULE_FRONTEND_DIR),
        static_url_path="/modules/gstr1/static",
    )


def register_gstr1_module(app: Flask) -> None:
    """Register GSTR-1 APIs and module frontend assets."""
    app.register_blueprint(create_gstr1_assets_blueprint())
    app.register_blueprint(create_gstr1_blueprint())
