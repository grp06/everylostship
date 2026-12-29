# Guest evidence on ship records

A donor can save a filed lead with **Keep the private report in My receipts**, then open **My receipts → View private report** and choose **Check and publish if matched**. This separate choice allows a source check and site display only. It grants no open redistribution rights. Saving, filing, signing in and viewing a report never initiate a source check.

The worker reads the saved URL directly. It never uses the summary or locator to establish a fact. The source receives no account cookies, report text or receipt details. A match leaves the original report available for operator review. It does not resolve an editorial question, edit the catalog, award points, or enter impact or export data.

## Implementation

1. The migration runner applies `worker/donate/publication.sql` to the research DB after `donate/schema.sql` and `donate/retention.sql`. Include it in the local database initializer. The SQL is safe to run again. No backfill is needed.
2. Ship pages in `worker/catalog.js` import `publishedEvidence` from `./donate/publish.js`. Await `publishedEvidence(env, slug)` alongside `sharedReadings(env, slug)` and insert its returned HTML near the other evidence. It returns an escaped section with ID `guest-evidence` or an empty string. Keep ship pages uncached so withdrawals take effect on the next request.
3. Include `public/donate/publish.js` with the existing donation assets. The private report renderer loads it only for an owner with a supported ship lead. No new package, binding, provider key or background job is required.

## Owner API

Send JSON by same-origin POST to `/api/donate/publish` with the signed-in account cookie and an exact Origin header. The first claim must have set `keepReport: true`. Only the receipt owner can use this endpoint. Guest bearer keys, claim codes, tab secrets, query parameters and extra fields are rejected.

```json
{"id":"<32 lowercase hex receipt characters>","action":"publish"}
```

| Action | Result |
| --- | --- |
| `publish` | Checks the saved source and displays one matching observation. Repeating a successful request returns the current observation without another fetch. |
| `status` | Reads current status without opening the source. |
| `withdraw` | Removes a published observation from display. Withdrawal is idempotent and final for this receipt, including on a delayed publish retry. |

A successful response is the observation below or an object containing only `status` (`private`, `withdrawn` or `hidden`). The signed-in `/api/donate/saved` response includes an optional `publication` object with the same state, the ship slug and the existing receipt ID for the controls. Anonymous receipts and tab reports receive no publication metadata.

Invalid input returns 400, missing account authentication 401, a wrong origin or unavailable saved report 403, a duplicate or revoked choice 409, and an unsupported task, ambiguous catalog identity or failed source check 422. Normal donation limits apply. A failed check creates no observation. An owner can retry after a retrieval failure.

## Public API

`GET /api/donate/evidence?slug=edmund-fitzgerald-1975` accepts one catalog slug. An example response with synthetic evidence follows.

```json
{
  "slug": "edmund-fitzgerald-1975",
  "evidence": [
    {
      "predicate": "sinking",
      "day": "1975-11-10",
      "source": "https://www.noaa.gov/",
      "published": "2026-12-29",
      "status": "reported"
    }
  ]
}
```

An empty list means no current public observations. `day` is the printed event date. `published` is the UTC day of the owner's successful check. Only an exact article link approved by the archive policy or a canonical HISTORY calendar article can retain a path. Other sources link to the publisher homepage. No private report fields, contributor or receipt identifiers, comparison hashes or source passages appear. This endpoint supports site display and gives no redistribution permission.

## Eligibility and status

- Only ordinary ship and ship mission leads, including fixed-deck ships, qualify. The frozen name and year must match a unique catalog result. Possible matches, undated subjects, impact and private study assignments, places and stories stay out.
- A supported HTTPS publisher must return a complete HTML page with one canonical link matching the saved URL. Queries, fragments, encoded or sensitive paths and unsupported hosts fail before retrieval. The worker uses the peer reader and the existing editorial context and event checks. It requires a single unambiguous, dated statement about the ship in the catalog year. Supported events are sinking, grounding, collision, fire and abandonment.
- For each ship and event, an atomic insert rejects repeat contributors, publisher families, identical sentences and overlapping descriptive wording. Only comparison fingerprints and structured fields are retained with the internal receipt reference.
- One active reading is `reported`. Independent readings agreeing on the date are `corroborated`. Competing dates for the same event are `disputed`. Different stages are compared separately. These labels describe agreement among checked sources.
- Withdrawal, removing account access and operator dismissal immediately exclude an observation from both display and comparisons. A retained lead still needs explicit owner consent and a source match.

## Local checks

Run `node --test tests/donate-publish.test.js` on Node 24 or newer. The test applies the SQL to disposable SQLite databases and mocks all publisher requests. Run `node --test tests/donate*.test.js tests/impact.test.js` for the surrounding flows.
