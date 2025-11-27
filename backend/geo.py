"""Geospatial utilities built on top of OpenStreetMap's Nominatim API."""
from __future__ import annotations

import logging
from typing import Optional

import requests

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "RealTimeEmergencyHelpFinder/1.0 (+github.com/example)"


logger = logging.getLogger(__name__)


def geocode_place(place: Optional[str]) -> Optional[dict]:
    """Return {'lat': float, 'lng': float} for a place name via Nominatim."""
    if not place:
        return None

    try:
        response = requests.get(
            NOMINATIM_URL,
            params={"q": place, "format": "json", "limit": 1},
            headers={"User-Agent": USER_AGENT},
            timeout=10,
        )
        response.raise_for_status()
        payload = response.json()
    except Exception as exc:  # pragma: no cover - network failures
        logger.warning("Failed to geocode '%s': %s", place, exc)
        return None

    if not payload:
        return None

    top = payload[0]
    return {"lat": float(top["lat"]), "lng": float(top["lon"])}
