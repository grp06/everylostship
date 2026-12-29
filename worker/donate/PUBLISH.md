# Guest evidence on ship records

A donor can save a filed lead with **Keep the private report in My receipts**, then open **My receipts → View private report** and choose **Check and publish if matched**. This separate choice allows a source check and site display only. It grants no open redistribution rights. Saving, filing, signing in and viewing a report never initiate a source check.

The worker reads the publisher page or checks the report against a reviewed document. A summary or locator can suggest a specific reading. Neither can establish a fact alone. The source receives no account cookies, report text or receipt details. A match leaves the original report available for operator review. It does not resolve an editorial question, edit the catalog, award points, or enter impact or export data.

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

An empty list means no current public observations. `day` is the printed event date. `published` is the UTC day of the owner's successful check. Only approved article links, canonical HISTORY calendar articles and fixed reviewed document citations can retain paths. Other sources link to the publisher homepage. No private report fields, contributor or receipt identifiers, comparison hashes or source passages appear. This endpoint supports site display and gives no redistribution permission.

## Eligibility and status

- Ordinary ship, ship mission, fixed-deck ship and verification leads qualify. For direct HTML checks, the following restrictions apply. The frozen name and year must match a unique catalog result. Possible matches, undated subjects, impact and private study assignments, places and stories stay out.
- The worker uses the direct peer reader. Queries, fragments, encoded or sensitive paths and unsupported hosts fail before retrieval. The normal check requires one canonical link matching the saved HTTPS URL. The limited exception below applies only when that link is absent.
- One visible editorial sentence must name the vessel, event and full day in the catalog year. Supported events are sinking, grounding, collision, fire and abandonment. The two existing event readers must agree. A pronoun, title, URL, relative day or nearby year cannot fill a gap. A conflicting date, denial, attribution, or ambiguous subject can veto a match.
- For each ship and event, an atomic insert rejects repeat contributors, publisher families, identical sentences and overlapping descriptive wording. Only comparison fingerprints and structured fields are retained with the internal receipt reference.
- One active reading is `reported`. Independent readings agreeing on the date are `corroborated`. Competing dates for the same event are `disputed`. Different stages are compared separately. These labels describe agreement among checked sources.
- Withdrawal, removing account access and operator dismissal immediately exclude an observation from both display and comparisons. A retained lead still needs explicit owner consent and a source match.

## Publisher checks

`worker/donate/publishers.js` handles URL screening, page identity and the public link. A page without a canonical link needs a complete HTML document with one title. Both that title and the filename must contain the catalog name as whole words. This applies only to the following collections.

- US Navy DANFS ship histories in the regular and `/content/history/nhhc/` layouts.
- Archive routes already recognized by `allowed()` at the National Park Service, National Archives and Canada.ca.
- NOAA's whaling fleet and Monitor shipwreck pages, and single articles under `www.noaa.gov/history/`, `/articles/` or `/stories/`.

Conflicting or duplicate canonical links fail. A successful check still uses `publisherSeries` for independence. For example, the two DANFS layouts share a vote. The legacy Navy layout and NOAA pages link to the publisher homepage. The public reader rechecks the link and family before counting it.

`publish.js` normalizes a few explicit forms such as “is sunk”, “was driven aground”, “runs aground” and “the 10th of November 1975” before checking the sentence and comparing copies. It keeps the surrounding editorial context. The existing owner routes, public exports and SQL need no changes for these HTML checks.

## Reviewed documents

[Register and scan checks](../../research/impact/date-validation.md) use exact edition and ship keys. They do not search by name alone or follow an arbitrary document link. A reported day may differ from the catalog. The UI shows the citation and labels the limitations of the British list. This path never edits catalog facts or promotes a general lead. The archive has a separate, narrower [release policy](../../open/DATES.md).

## Local checks

Run `node --test tests/donate-publish.test.js` on Node 24 or newer. The tests apply the SQL to disposable SQLite databases and mock all publisher requests. To exercise the surrounding flows and shared readers offline, run

```sh
node --test tests/donate*.test.js tests/impact.test.js tests/campaign-prose.test.js tests/campaign-context.test.js tests/archives.test.js
```
