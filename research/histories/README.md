# Ship histories

The [UK Hydrographic Office adapter](ukho.md) maps a pinned public export to catalog slugs. This supplement publishes a limited set of reported details. A source reading can be wrong. It does not establish the identity or position of a wreck.

## Rebuild offline

Use the catalog's pinned UKHO archive, the current Atlas.sqlite, index.sqlite and edition.sqlite, Python 3.10+ and Node 24. Run from the repository root.

```sh
python3 -B -m research.histories.events
python3 -B -m doctest research/histories/voyage.md
python3 -B -m research.histories.build "$UKHO_ZIP"
node research/histories/verify.mjs
node --test tests/histories.test.js tests/history-campaign.test.js
```

The build keeps typed tonnage, reviewed cargo categories, [event and construction readings](events.md) and [voyage and builder town readings](voyage.md). It omits displacement above 110,000, post-1969 and undated passages and builder towns, and routes outside selected commercial vessel types. The library name and year must match. Only the permitted fields enter the static files. Keep raw source material and working extracts outside public assets.

The release has 15,072 profiles. Of those, 2,059 have [candidate return pages](returns.md) and 35 have a possible date discrepancy. Check identities and read the printed row before drawing conclusions. UKHO may itself cite Lloyd’s. The 13 [individually researched questions](leads.md) replace standard prompts wherever they cover the same work.

## Read or assign

- Search at `/histories/`. The index contains rows of slug, name, date, region, task IDs and optional featured question. Each slug points to a JSON shard named for its final two hex digits. The campaign and catalog use the same task generator as the index.
- Read `/api/wrecks/{slug}` for history details or `/api/campaign/brief?slug={slug}` for the available missions. A task is identified by slug and mission ID. A profile without a date has no missions.
- Preview at `/campaign/ship/{slug}?mission={id}`. The existing authenticated start request accepts a mission for a single ship. No change to the database schema or credentials is required. The selected question follows the run on resume. An independent blind check takes precedence and omits the history.
- The 32,040 questions share 13,870 existing ship cases, their reservation rules and publication controls. They are research options, not separate rewards or a count of available leases. The site accepts supported incident evidence and references under the existing filing rules. Additional details go back to the donor. No generated detail earns credit, becomes a finding or changes a catalog record automatically.
