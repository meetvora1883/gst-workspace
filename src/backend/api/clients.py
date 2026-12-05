"""Client Management API Blueprint (encrypted credentials, selection, backup/restore)."""

from __future__ import annotations

from pathlib import Path

from flask import Blueprint, Response, current_app, jsonify, request

from src.backend.models.responses import error_payload, ok_payload
from src.backend.security.permissions import require_app_auth
from src.config import BACKUPS_DIR


def create_clients_blueprint() -> Blueprint:
    bp = Blueprint("clients_api", __name__)

    @bp.get("/api/clients")
    @require_app_auth
    def list_clients():
        q = request.args.get("q", "")
        client_svc = current_app.extensions["client_service"]
        sess_svc = current_app.extensions["session_service"]
        return jsonify(
            ok_payload(
                {
                    "clients": client_svc.list_clients(q),
                    "active_client": sess_svc.active_client or client_svc.get_active_client(),
                }
            )
        )

    @bp.post("/api/clients")
    @require_app_auth
    def create_client():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return jsonify(error_payload("JSON object body is required.", "BAD_REQUEST")), 400
        client = current_app.extensions["client_service"].create_client(body)
        return jsonify(ok_payload({"client": client})), 201

    @bp.put("/api/clients/<int:client_id>")
    @require_app_auth
    def update_client(client_id: int):
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return jsonify(error_payload("JSON object body is required.", "BAD_REQUEST")), 400
        client_svc = current_app.extensions["client_service"]
        sess_svc = current_app.extensions["session_service"]
        updated = client_svc.update_client(client_id, body)
        if sess_svc.active_client and int(sess_svc.active_client.get("id", -1)) == client_id:
            sess_svc.active_client = updated
        return jsonify(ok_payload({"client": updated}))

    @bp.delete("/api/clients/<int:client_id>")
    @require_app_auth
    def delete_client(client_id: int):
        client_svc = current_app.extensions["client_service"]
        sess_svc = current_app.extensions["session_service"]
        auth_svc = current_app.extensions["auth_service"]
        if sess_svc.active_client and int(sess_svc.active_client.get("id", -1)) == client_id:
            auth_svc.logout()
        client_svc.delete_client(client_id)
        return jsonify(ok_payload())

    @bp.post("/api/clients/<int:client_id>/select")
    @require_app_auth
    def select_client(client_id: int):
        """Select a client for one-click CAPTCHA login; safely close any previous GST session."""
        client_svc = current_app.extensions["client_service"]
        sess_svc = current_app.extensions["session_service"]
        auth_svc = current_app.extensions["auth_service"]

        client = client_svc.get_client(client_id)
        if not client:
            return jsonify(error_payload("Client not found.", "NOT_FOUND")), 404
        if client.get("status") != "Active":
            return jsonify(error_payload("Client is Inactive. Enable it before logging in.", "CLIENT_INACTIVE")), 400

        prev_id = sess_svc.active_client.get("id") if sess_svc.active_client else None
        if sess_svc.logged_in or (prev_id is not None and int(prev_id) != client_id):
            auth_svc.logout()

        client_svc.set_active_client_id(client_id)
        sess_svc.active_client = client
        return jsonify(ok_payload({"client": client, "gst_session_cleared": True}))

    @bp.get("/api/clients/backups")
    @require_app_auth
    def list_backups():
        BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
        files = sorted(BACKUPS_DIR.glob("gst_workspace_backup_*.zip"), reverse=True)
        items = [{"filename": f.name, "size_bytes": f.stat().st_size} for f in files]
        return jsonify(ok_payload({"backups": items}))

    @bp.post("/api/clients/backup")
    @require_app_auth
    def create_backup():
        db = current_app.extensions["database"]
        cfg = current_app.config["APP_CONFIG"]
        zip_path = db.create_backup(BACKUPS_DIR, cfg.master_key_path)
        return jsonify(ok_payload({"filename": zip_path.name, "size_bytes": zip_path.stat().st_size}))

    @bp.get("/api/clients/backups/<path:filename>")
    @require_app_auth
    def download_backup(filename: str):
        safe_name = Path(filename).name
        target = (BACKUPS_DIR / safe_name).resolve()
        if not safe_name.endswith(".zip") or not target.is_file() or target.parent != BACKUPS_DIR.resolve():
            return jsonify(error_payload("Backup file not found.", "NOT_FOUND")), 404
        return Response(
            target.read_bytes(),
            status=200,
            mimetype="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
        )

    @bp.post("/api/clients/restore")
    @require_app_auth
    def restore_backup():
        body = request.get_json(silent=True)
        if not isinstance(body, dict) or not body.get("filename"):
            return jsonify(error_payload("Backup filename is required.", "BAD_REQUEST")), 400
        safe_name = Path(str(body["filename"])).name
        target = (BACKUPS_DIR / safe_name).resolve()
        if not target.is_file() or target.parent != BACKUPS_DIR.resolve():
            return jsonify(error_payload("Backup file not found.", "NOT_FOUND")), 404

        db = current_app.extensions["database"]
        cfg = current_app.config["APP_CONFIG"]
        current_app.extensions["auth_service"].logout()
        db.restore_backup(target, cfg.master_key_path, BACKUPS_DIR)
        return jsonify(ok_payload({"restored": safe_name}))

    return bp
