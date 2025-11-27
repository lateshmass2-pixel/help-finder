"""Search and ranking utilities for the Real-Time Emergency Help Finder."""
from __future__ import annotations

import math
from typing import Dict, List, Optional

from .database import row_to_dict

try:
    from whoosh.fields import ID, TEXT, Schema
    from whoosh.filedb.filestore import RamStorage
    from whoosh.qparser import MultifieldParser

    WHOOSH_AVAILABLE = True
except Exception:  # pragma: no cover - optional dependency
    WHOOSH_AVAILABLE = False

EARTH_RADIUS_KM = 6371.0


def haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance between two points in kilometers."""
    lat1_rad, lon1_rad = math.radians(lat1), math.radians(lon1)
    lat2_rad, lon2_rad = math.radians(lat2), math.radians(lon2)
    d_lat = lat2_rad - lat1_rad
    d_lon = lon2_rad - lon1_rad

    a = math.sin(d_lat / 2) ** 2 + math.cos(lat1_rad) * math.cos(lat2_rad) * math.sin(d_lon / 2) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return EARTH_RADIUS_KM * c


def _build_text_relevance(rows, query: Optional[str]) -> Dict[int, float]:
    if not query:
        return {row["id"]: 1.0 for row in rows}

    if not WHOOSH_AVAILABLE:
        # fallback minimal relevance if Whoosh is not installed
        return {row["id"]: 1.0 for row in rows}

    schema = Schema(
        id=ID(stored=True),
        name=TEXT(stored=True),
        address=TEXT(stored=True),
        type=TEXT(stored=True),
    )
    storage = RamStorage()
    idx = storage.create_index(schema)
    writer = idx.writer()
    for row in rows:
        writer.add_document(
            id=str(row["id"]),
            name=row["name"],
            address=row["address"] or "",
            type=row["type"],
        )
    writer.commit()

    parser = MultifieldParser(["name", "address", "type"], schema=schema)
    parsed_query = parser.parse(query)
    searcher = idx.searcher()
    hits = searcher.search(parsed_query, limit=None)
    relevance = {int(hit["id"]): float(hit.score) for hit in hits}
    searcher.close()

    default_score = 0.4
    return {row["id"]: relevance.get(row["id"], default_score) for row in rows}


def _normalize(scores: Dict[int, float]) -> Dict[int, float]:
    if not scores:
        return {}
    max_score = max(scores.values()) or 1.0
    return {key: value / max_score for key, value in scores.items()}


def search_centers(
    conn,
    origin_lat: float,
    origin_lng: float,
    query: Optional[str] = None,
    center_type: Optional[str] = None,
    limit: int = 15,
) -> List[Dict]:
    """Return ranked emergency centers near the provided coordinates."""
    where_clauses = []
    params: List = []

    if center_type:
        where_clauses.append("LOWER(type) = ?")
        params.append(center_type.lower())

    if query:
        like_term = f"%{query.lower()}%"
        where_clauses.append(
            "(LOWER(name) LIKE ? OR LOWER(address) LIKE ? OR LOWER(type) LIKE ?)"
        )
        params.extend([like_term, like_term, like_term])

    clause = " WHERE " + " AND ".join(where_clauses) if where_clauses else ""
    sql = f"SELECT * FROM centers{clause} LIMIT 200"
    rows = conn.execute(sql, params).fetchall()

    if not rows:
        return []

    relevance_scores = _normalize(_build_text_relevance(rows, query))
    results: List[Dict] = []

    for row in rows:
        distance_km = haversine(origin_lat, origin_lng, row["latitude"], row["longitude"])
        status = (row["status"] or "open").lower()
        is_open = status == "open"
        is_busy = status == "busy"
        # Distance score favors anything within 10km with a soft drop-off afterwards.
        distance_score = max(0.0, 1 - min(distance_km, 50) / 50)
        status_score = 1.0 if is_open else 0.7 if is_busy else 0.4
        text_score = relevance_scores.get(row["id"], 0.5)

        composite_score = (distance_score * 0.6) + (status_score * 0.25) + (text_score * 0.15)

        payload = row_to_dict(row)
        contact_value = payload.get("contact")
        contact_links = (
            {
                "call": f"tel:{contact_value}",
                "sms": f"sms:{contact_value}",
            }
            if contact_value
            else {}
        )

        payload.update(
            {
                "distance_km": round(distance_km, 2),
                "is_open": is_open,
                "score": round(composite_score, 4),
                "status": payload.get("status"),
                "is_24h": bool(payload.get("is_24h")),
                "contact_links": contact_links,
            }
        )
        results.append(payload)

    results.sort(key=lambda item: (-item["score"], item["distance_km"]))
    return results[:limit]
