"""Flask application that powers the Real-Time Emergency Help Finder backend."""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS

from . import database
from .geo import geocode_place
from .search_service import search_centers

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR.parent / "frontend"
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "change-me-admin-token")


def _parse_float(value: Any) -> Optional[float]:
    try:
        if value is None:
            return None
        return float(value)
    except (TypeError, ValueError):
        return None


def _ensure_coordinates(data: Dict[str, Any]) -> Tuple[Optional[float], Optional[float]]:
    lat = _parse_float(data.get("lat"))
    lng = _parse_float(data.get("lng"))

    if (lat is None or lng is None) and data.get("place"):
        location = geocode_place(data.get("place"))
        if location:
            return location["lat"], location["lng"]
    return lat, lng


def create_app() -> Flask:
    app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path="")
    CORS(app)

    if not database.database_exists():
        database.init_db()

    @app.route("/")
    def index() -> Any:
        return send_from_directory(app.static_folder, "index.html")

    @app.route("/admin")
    def admin_portal() -> Any:
        return send_from_directory(app.static_folder, "admin.html")

    @app.route("/health")
    def health() -> Any:
        return jsonify({"status": "ok"})

    @app.route("/api/search")
    @app.route("/search")
    def search() -> Any:
        lat = _parse_float(request.args.get("lat"))
        lng = _parse_float(request.args.get("lng"))
        place = request.args.get("place")
        if (lat is None or lng is None) and place:
            location = geocode_place(place)
            if location:
                lat, lng = location["lat"], location["lng"]

        if lat is None or lng is None:
            return jsonify({"error": "lat and lng query parameters are required"}), 400

        center_type = request.args.get("type")
        query = request.args.get("q") or request.args.get("query")
        limit = request.args.get("limit", default=15, type=int)

        conn = database.get_connection()
        try:
            results = search_centers(
                conn,
                origin_lat=lat,
                origin_lng=lng,
                query=query,
                center_type=center_type,
                limit=limit,
            )
        finally:
            conn.close()

        return jsonify({"origin": {"lat": lat, "lng": lng}, "results": results})

    @app.route("/api/centers", methods=["GET"])
    def list_centers() -> Any:
        center_type = request.args.get("type")
        conn = database.get_connection()
        try:
            if center_type:
                rows = conn.execute(
                    "SELECT * FROM centers WHERE LOWER(type) = ? ORDER BY name",
                    (center_type.lower(),),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM centers ORDER BY name").fetchall()
            centers = [database.row_to_dict(row) for row in rows]
        finally:
            conn.close()
        return jsonify({"results": centers})

    def _require_admin() -> bool:
        request_token = request.headers.get("X-Admin-Token")
        return request_token == ADMIN_TOKEN

    @app.route("/api/centers", methods=["POST"])
    def create_center() -> Any:
        if not _require_admin():
            return jsonify({"error": "Unauthorized"}), 401

        payload = request.get_json(force=True)
        required = [field for field in ("name", "type", "contact") if not payload.get(field)]
        if required:
            return jsonify({"error": f"Missing required fields: {', '.join(required)}"}), 400

        lat, lng = _ensure_coordinates(payload)
        if lat is None or lng is None:
            return jsonify({"error": "lat/lng or place is required"}), 400

        conn = database.get_connection()
        try:
            cursor = conn.execute(
                """
                INSERT INTO centers (name, type, latitude, longitude, contact, status, address, is_24h)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload.get("name"),
                    payload.get("type"),
                    lat,
                    lng,
                    payload.get("contact"),
                    payload.get("status", "open"),
                    payload.get("address"),
                    int(bool(payload.get("is_24h", False))),
                ),
            )
            conn.commit()
            center_id = cursor.lastrowid
        finally:
            conn.close()

        return jsonify({"message": "Center created", "center_id": center_id}), 201

    @app.route("/api/centers/<int:center_id>", methods=["PUT"])
    def update_center(center_id: int) -> Any:
        if not _require_admin():
            return jsonify({"error": "Unauthorized"}), 401

        payload = request.get_json(force=True)
        fields = []
        params: list[Any] = []
        for column in ("name", "type", "contact", "status", "address", "is_24h"):
            if column in payload:
                value = payload[column]
                if column == "is_24h":
                    value = int(bool(value))
                fields.append(f"{column} = ?")
                params.append(value)

        lat, lng = _ensure_coordinates(payload)
        if lat is not None and lng is not None:
            fields.extend(["latitude = ?", "longitude = ?"])
            params.extend([lat, lng])

        if not fields:
            return jsonify({"error": "No fields to update"}), 400

        params.append(center_id)
        conn = database.get_connection()
        try:
            conn.execute(f"UPDATE centers SET {', '.join(fields)} WHERE id = ?", params)
            conn.commit()
        finally:
            conn.close()
        return jsonify({"message": "Center updated"})

    @app.route("/api/report", methods=["POST"])
    @app.route("/report", methods=["POST"])
    def create_report() -> Any:
        payload = request.get_json(force=True)
        lat, lng = _ensure_coordinates(payload)

        conn = database.get_connection()
        try:
            cursor = conn.execute(
                """
                INSERT INTO reports (reporter_name, reporter_contact, latitude, longitude, address, type, description, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload.get("reporter_name"),
                    payload.get("reporter_contact"),
                    lat,
                    lng,
                    payload.get("address"),
                    payload.get("type"),
                    payload.get("description"),
                    payload.get("status", "new"),
                ),
            )
            conn.commit()
            report_id = cursor.lastrowid
        finally:
            conn.close()

        return jsonify({"message": "Report submitted", "report_id": report_id}), 201

    @app.route("/api/reports", methods=["GET"])
    def list_reports() -> Any:
        conn = database.get_connection()
        try:
            rows = conn.execute(
                "SELECT * FROM reports ORDER BY created_at DESC LIMIT 50"
            ).fetchall()
            reports = [database.row_to_dict(row) for row in rows]
        finally:
            conn.close()
        return jsonify({"results": reports})

    return app


if __name__ == "__main__":
    application = create_app()
    application.run(host="0.0.0.0", port=int(os.getenv("PORT", 5000)), debug=True)
