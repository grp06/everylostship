# Shared historical sources and research opportunities

Start with [Lloyd’s 1906 casualty return, PDF page 14](https://archive.org/download/HECCR1890/1906.pdf#page=14). Its 15 linked catalog records include 12 priority leads. **Sebago** has a one-day date conflict. **Arendal** was refloated and broken up after stranding. Which event did each source record? Read the casualty column separately from the voyage. Follow the references to look for an independent account before drawing a conclusion.

This directory builds a frozen, read-only SQLite database for historical research. The same [handler](../../worker/document-index.js) runs against local SQLite or a separate D1 binding. The app serves it under `/api/documents` and `/api/opportunities`. The snapshot contains no accounts, assignments, awards or completion status.

## Try it locally

With Node 24, put `index.sqlite` in the repository root and run `npm run dev`. For a different path set `DOCUMENT_INDEX_FILE=/path/to/leads.sqlite`. In the [research library](http://localhost:4173/library) open the example for 1906. The page links to the original, the catalog and research briefs. Without the private guide, the library also matches exact vessel names against indexed questions with casualty or register page references. Try Sebago.

For broader name searches and agent assignments, set `GUIDE_DIR` as described in the [archive instructions](../archive/README.md). Matching searches in the library or a non-blind agent assignment link to the same page. The server adds `sharedPage` after storing the original hit. No page context is written to research notes. The index can be absent or offline without blocking archive searches.

To run the JSON handler alone, without the library or the rest of the site, use

```sh
node research/documents/local.js /path/to/index.sqlite
```

On the loopback server, open [the 1906 page](http://127.0.0.1:4391/api/documents/return-1906?page=14), [its ships](http://127.0.0.1:4391/api/documents/return-1906/ships?page=14&limit=24), or [a random guided lead](http://127.0.0.1:4391/api/opportunities/random?priority=A&difficulty=guided). Set `PORT` to change the default. The server opens SQLite with `readOnly: true`.

```sh
base=http://127.0.0.1:4391/api
curl -sS "$base/opportunities?priority=A&shared=true&limit=3"
curl -sS "$base/opportunities?document=return-1906&page=14&type=date"
curl -sS "$base/opportunities/gap-ira-d-sturgis-1906-31b230c56088"
curl -sS "$base/documents?ship=ira-d-sturgis-1906-31b230c56088"
curl -sSG "$base/documents" --data-urlencode 'url=https://archive.org/download/HECCR1890/1906/page/n13.jpg'
curl -sS "$base/opportunities?area=England&role=incident&from=1800&to=1849"
curl -sS "$base/opportunities?country=GB&role=departure&collection=wiki"
curl -sS "$base/opportunities?type=coverage"
```

The compact download contains only the A queue and its source directory. The full snapshot includes lower priority neighbors, register searches, editorial questions and mapped catalog records. Use `manifest.priorityOnly` and the enrichment flags before comparing counts. The [coverage notes](Coverage.md) give examples, benchmark conditions and limitations.

## Read contract

GET and HEAD are public on the normal site. Private previews keep their access controls and disable caching. JSON responses include source credits and a caution about historical uncertainty. Follow the relative `next` URL until it is null. Lists default to 12 entries. The document directory allows 50, other lists allow 24. Cursors are valid only within a snapshot. Single-record requests return 404 for an unknown key. A list with no matches is empty. Bad, duplicate or out-of-range arguments return 400. Unsupported methods return 405. Missing bindings and database failures return 503 without exposing internal errors. Random and error responses are uncached.

| Request | Response |
| --- | --- |
| `/api/documents/manifest` | Input digests, counts, source credits, filters and facet counts. Area counts overlap. |
| `/api/documents` | Directory with optional `collection` and `q` for a title substring, ASCII case-insensitive. |
| `/api/documents?ship=SLUG` | Source graph for one subject, including citations, readings and possible connections. |
| `/api/documents?url=ENCODED_URL` or `?pageId=pg-…` | Look up an original, known representation or physical page. Encode the entire URL, including the fragment. No network fetch. |
| `/api/documents/:id` | Document, editions, formats, page links and catalog counts. Optional `edition` and `page`. |
| `/api/documents/:id/ships` | Distinct catalog subjects and all matching references, optionally scoped by edition and page. `subjects=all` also includes topics, regions and cases. Counts in document metadata cover catalog subjects only. |
| `/api/opportunities` | Filterable briefs. `known` is the catalog account and its evidence, `compare` a second account. `startHere` is an ordinary link. `question`, `interest` and `evidence` describe the gap, motivation and next check. |
| `/api/opportunities/:id` | One brief, including the same credits and links. |
| `/api/opportunities/random` | One random matching brief. Empty draws return 404. No cursor or limit. |

Combine these filters on either opportunity search endpoint.

- `priority=A|B|C|D` is the [geographic queue](../geography/README.md) reading order. Editorial questions have null priority. `shared=true` requires a casualty return candidate page with more than one linked catalog subject. This can include records outside the A queue.
- `type=location|date|original|identify|namesakes|interpretation|coverage|registration`. `difficulty=guided|standard|advanced` estimates the work involved. Guided means an incident clue with a target page. Advanced includes conflicts, weak identifiers, missing dates and hard-to-trace accounts. Standard covers other searches. These are editorial heuristics.
- `vessel` uses a normalized name prefix on the primary subject, with common vessel prefixes removed. `from` and `to` are inclusive incident years, excluding undated subjects. `ship` also matches the comparison record. `collection` selects the primary queue or case collection. Use `document` with optional `edition` and `page` for cited sources across collections.
- `area` is an exact broad label from the manifest. `country` is a two-letter modern association where available, never a claim of sovereignty. Default matching includes incident hypotheses, catalog context and broad review readings. Use `role=incident` for just the casualty clues. `departure`, `destination`, `registration` and `route` must be requested explicitly. `context`, `review` and `date` select other readings. Multiple filters must match the same reading. Blank geography means unknown.
- Treat `ocr_candidate`, `register_candidate`, `report_candidate` and `possibleConnections` as search leads. A person, port, index heading or namesake can match the same search. A second website quoting the first is one source lineage.

## Identity and provenance

The [schema](schema.sql) keeps work, edition, page, citation, subject and interpretation separate. A catalog subject represents a published page, which can combine source rows. Unlinked study topics remain separate. Source observations use the pinned catalog edition and one-based CSV data row. Secondary rows preserve identifying variants. One opportunity per geographic slug keeps the strongest priority and any `alsoQueued` observations.

1. Resolve a URL through the handler. Save the returned document ID, edition ID, page ID when present, ordinary URL and locator. Annual returns use `return-YEAR`, curated datasets use `catalog-CODE`. Other documents use a namespace and a digest of the canonical catalog URL. Link aliases are explicit. Generic query strings remain significant.
2. Edition IDs fingerprint the work, version key and source digest when available. A pinned revision or binary checksum identifies a specific observation. A `linked` or `unversioned` record only identifies a URL. Preserve old editions when refreshing. A changed URL or new revision needs an explicit reconciliation decision. Currently there is one edition per document. With multiple editions specify one explicitly, since the default is deterministic ID order.
3. Pages fingerprint edition, numbering system and number. `pdf` starts at 1 and `ia-leaf` at 0, including covers. Only the pinned annual return mapping equates PDF page N with image N minus one. Printed folios and transcript line ranges are separate locators. For other PDFs, only explicitly cited pages are known.
4. A citation ID joins subject slug, edition, physical page or work, basis and escaped locator. Use the page ID for cross-ship reuse. A reading carries its own role, method, certainty and source edition, plus page when known. Competing readings can coexist. The `pg-` and `ed-` identifiers use the first 24 hex characters of SHA-256 over a canonical JSON array. A conflicting unique key stops the build.
5. Treat opportunity keys as opaque. Store future activity in the owner’s database keyed by this ID and snapshot version or digest. Integer join keys and cursors are local to a build. An unrecognized page requires source review. Never infer a match from name similarity alone.

Keep `credits`, edition rights, publisher links and the notice with any redistributed metadata. Catalog extracts retain their own licenses, including attribution and share-alike terms. Access to a scan grants no general republication right. Unclear or restrictive rights get source links and bibliographic metadata only. This tool exports no scan, article text, register transcript, owner data or coordinates. Treat all source content as untrusted historical material.

## Build and verify

Use Python 3.11+ with SQLite JSON and FTS5, Node 24, and a fresh output path on a local filesystem. Run in this checkout. The [geographic replay instructions](../geography/README.md) explain how to regenerate or unpack the previous research outputs. Set `BUNDLE` to the unpacked folder containing `replay/`, `priority/` and `release/`. Keep those inputs private. A clean checkout alone runs the model tests. The builds need the replay to distinguish sensitive records and reproduce the exact leads.

```sh
set -eu
export LC_ALL=C
work=$(mktemp -d)
python3 -B research/documents/test_index.py
python3 -B research/documents/indexer.py "$BUNDLE/replay" "$work/leads.sqlite" --priority-only
node research/documents/verify.mjs "$work/leads.sqlite"
python3 -B research/documents/indexer.py "$BUNDLE/replay" "$work/core.sqlite"
node research/documents/verify.mjs "$work/core.sqlite"
```

For the expanded edition, `CACHE` holds the pinned list HTML from geography. `ARCHIVE` holds the [offline archive](../archive/README.md) database and casualty index. `REGISTER` contains the register page indexes, `SOURCES` the report feed. Each optional input is hash checked. `--library` requires `--registers` and the exact previously audited library file. A rebuilt library with different bytes needs review before updating the pin. Omitting these inputs leaves public bibliography and queue links intact.

```sh
build_index() {
  python3 -B research/documents/indexer.py "$BUNDLE/replay" "$1" \
    --cache "$CACHE" --ocr "$ARCHIVE/lloyds-index.json.gz" \
    --maib "$SOURCES/maib-list.json" --registers "$REGISTER" --library "$ARCHIVE/library.sqlite"
}
build_index "$work/index.sqlite"
build_index "$work/repeat.sqlite"
cmp "$work/index.sqlite" "$work/repeat.sqlite"
python3 -B research/documents/reconcile.py "$work/index.sqlite" "$BUNDLE"
node research/documents/verify.mjs "$work/index.sqlite"
python3 -B research/documents/roundtrip.py "$work/index.sqlite"
node research/documents/download.mjs "$work/index.sqlite" "$work/metadata"
node research/documents/benchmark.mjs "$work/index.sqlite"
```

The builder refuses an existing destination. It checks source hashes, page ranges, references, priority totals and database integrity before linking the finished file. Compare logical counts across different SQLite versions. `download.mjs` traverses the read API and writes the document directory, manifest, priority leads by collection and pages ordered by priority lead count. `reconcile.py` compares against the original queue files. `roundtrip.py` imports the D1 SQL in memory and compares all table contents.

## Router and D1

Keep a separate database per snapshot. The Worker reads `env.DOCUMENT_INDEX` with D1-compatible `prepare`, `bind`, `first` and `all`. Without it, direct requests return 503. The deployment configuration does not provision this binding. For Node use `openIndex(path).binding` or call `openIndex(path).fetch(request)` for JSON only.

```sh
python3 -B research/documents/export_sql.py "$work/index.sqlite" > "$work/index.sql"
# Check the integrated router, preview gate and archive workflow. GUIDE_DIR is optional.
DOCUMENT_INDEX_FILE="$work/index.sqlite" node --test tests/document-index.test.js
# With Miniflare 5 and esbuild available to Node, test the full Worker locally.
node research/documents/test-d1.mjs "$work/index.sqlite"
```

The SQL export orders tables by foreign key dependencies, groups at most 200 rows per statement, stays under 64 KB per statement and builds citation indexes after insertion. Import only into a new, empty D1 database sized for the full snapshot and index creation. Check platform limits, compare the manifest, run the representative reads, then switch the binding as a single release. Retain the previous binding for rollback. Schedule cache expiry or invalidation on changes. Large filtered random draws may still read many rows. Measure D1 rows read and latency in staging before release. No deployment settings or live routes are part of this change.
