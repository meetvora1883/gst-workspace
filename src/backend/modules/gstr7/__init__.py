"""GSTR-7 feature module (API, services, models, and frontend assets)."""

from __future__ import annotations

from pathlib import Path

from flask import Blueprint, Flask

from src.backend.modules.gstr7.api.gstr7 import create_gstr7_blueprint

MODULE_FRONTEND_DIR = Path(__file__).resolve().parent / "frontend"


def create_gstr7_assets_blueprint() -> Blueprint:
    """Serve GSTR-7 module-specific frontend JS/CSS from /modules/gstr7/static/."""
    return Blueprint(
        "gstr7_assets",
        __name__,
        static_folder=str(MODULE_FRONTEND_DIR),
        static_url_path="/modules/gstr7/static",
    )


def register_gstr7_module(app: Flask) -> None:
    """Register GSTR-7 APIs and module frontend assets."""
    app.register_blueprint(create_gstr7_assets_blueprint())
    app.register_blueprint(create_gstr7_blueprint())
