"""Database helpers for the Real-Time Emergency Help Finder backend."""
from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Dict, Iterable, Optional

BASE_DIR = Path(__file__).resolve().parent.parent
INSTANCE_DIR = BASE_DIR / "instance"
DB_PATH = INSTANCE_DIR / "emergency_help.db"
SCHEMA_PATH = Path(__file__).with_name("schema.sql")
SEED_PATH = Path(__file__).with_name("seed_data.sql")


def get_connection() -> sqlite3.Connection:
    """Return a SQLite connection with dictionary-style rows."""
    INSTANCE_DIR.mkdir(exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(include_seed: bool = True) -> None:
    """Initialize the SQLite database with schema and optional seed data."""
    conn = get_connection()
    with conn:
        conn.executescript(SCHEMA_PATH.read_text())
        if include_seed:
            conn.executescript(SEED_PATH.read_text())
    conn.close()


def database_exists() -> bool:
    return DB_PATH.exists()


def row_to_dict(row: sqlite3.Row) -> Dict:
    return {key: row[key] for key in row.keys()}


def execute(conn: sqlite3.Connection, query: str, params: Iterable = ()) -> None:
    conn.execute(query, params)
    conn.commit()


def fetch_all(conn: sqlite3.Connection, query: str, params: Iterable = ()) -> Iterable[sqlite3.Row]:
    return conn.execute(query, params).fetchall()


def fetch_one(conn: sqlite3.Connection, query: str, params: Iterable = ()) -> Optional[sqlite3.Row]:
    return conn.execute(query, params).fetchone()
