"""Stream an existing snapshot into a *new, empty* database in foreign key order."""

import argparse
import json
from pathlib import Path

from indexer import HERE, SCHEMA, archive_db, check, sha

# No owner tables, internal SQLite state, triggers or transaction directives.
TABLES = (
    "collection",
    "document",
    "edition",
    "representation",
    "leaf",
    "subject",
    "citation",
    "interpretation",
    "connection",
    "totals",
    "prompt",
    "opportunity",
    "snapshot",
)


def statements(database):
    metadata = json.loads(database.execute("SELECT value FROM snapshot WHERE key='manifest'").fetchone()[0])
    check(sha(HERE / "schema.sql") == metadata["pins"]["schema"], "Use matching schema version")
    schema, indexes = SCHEMA.split("-- indexes")
    yield schema
    for table in TABLES:
        fields = [r[1] for r in database.execute(f"PRAGMA table_info({table})")]
        values = ",".join(f'quote("{col}")' for col in fields)
        prefix = "INSERT INTO " + table + " VALUES "
        batch, size = [], len(prefix)
        for row in database.execute(f"SELECT {values} FROM {table}"):
            item = "(" + ",".join(row) + ")"
            length = len(item.encode()) + 1
            check(length < 64000, "Oversized row")
            if size + length > 64000 or len(batch) >= 200:
                yield prefix + ",".join(batch) + ";"
                batch, size = [], len(prefix)
            batch.append(item)
            size += length
        if batch:
            yield prefix + ",".join(batch) + ";"
    yield indexes


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    args = parser.parse_args()
    for statement in statements(archive_db(args.snapshot)):
        print(statement)
