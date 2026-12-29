"""Optional offline Parquet export of the tables produced by convert.mjs."""

import argparse
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

TABLES = ("catalog", "collections", "metadata", "notes", "discoveries", "links",
          "claims", "sources", "claim_sources")


def export(folder):
    try:
        import pyarrow as pa
        import pyarrow.parquet as pq
    except ImportError:
        raise SystemExit("This optional export requires a local PyArrow installation.") from None

    dest = folder / "parquet"
    if dest.exists():
        raise SystemExit("Choose a conversion without an existing parquet directory.")
    uri = (folder / "everylostship.sqlite").resolve().as_uri() + "?mode=ro"
    types = {"TEXT": pa.string(), "INTEGER": pa.int64()}
    with closing(sqlite3.connect(uri, uri=True)) as db, TemporaryDirectory(dir=folder) as tmp:
        stage = Path(tmp) / "parquet"
        stage.mkdir()
        db.row_factory = sqlite3.Row
        tables = TABLES
        if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='dates'").fetchone():
            tables += ("dates", "date_sources")
        for name in tables:
            columns = db.execute(f"PRAGMA table_info({name})")
            schema = pa.schema([(c["name"], types[c["type"]]) for c in columns])
            cursor = db.execute(f"SELECT * FROM {name}")
            file = stage / (name + ".parquet")
            count = 0
            with pq.ParquetWriter(file, schema) as writer:
                while rows := cursor.fetchmany(8192):
                    writer.write_table(pa.Table.from_pylist([dict(row) for row in rows], schema=schema))
                    count += len(rows)
            if pq.read_metadata(file).num_rows != count:
                raise ValueError(f"Row count mismatch for {name}")
        stage.rename(dest)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Output directory from convert.mjs")
    export(parser.parse_args().directory)
