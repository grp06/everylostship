"""Apply the portable D1 export to empty SQLite in memory and verify every row."""

import hashlib
import sqlite3
import sys
from pathlib import Path

from export_sql import TABLES, archive_db, check, statements


def digest(db, table):
    result = hashlib.sha256()
    # WITHOUT ROWID tables have a canonical primary-key scan. Tables with
    # row IDs use the insertion order reproduced by the export.
    for row in db.execute(f"SELECT * FROM {table} NOT INDEXED"):
        result.update(repr(row).encode() + b"\n")
    return result.digest()


original = archive_db(Path(sys.argv[1]))
copy = sqlite3.connect(":memory:")
copy.executescript("PRAGMA foreign_keys=ON; PRAGMA temp_store=MEMORY;")
size = 0
for sql in statements(original):
    size += len(sql.encode()) + 1
    copy.executescript(sql)
for name in TABLES:
    check(digest(original, name) == digest(copy, name), f"Import differs in {name}")
check(not copy.execute("PRAGMA foreign_key_check").fetchone(), "Orphan")
check(copy.execute("PRAGMA integrity_check").fetchone() == ("ok",), "Corrupt import")
print("Verified", len(TABLES), "tables from", size, "bytes of SQL")
