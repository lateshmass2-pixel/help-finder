"""Utility script to initialize the SQLite database."""
from __future__ import annotations

from . import database


def main() -> None:
    database.init_db()
    print("Database initialized with seed data at", database.DB_PATH)


if __name__ == "__main__":
    main()
