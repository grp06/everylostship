# Guest dates in the open archive

In **My receipts**, open a saved ship report and use **Check and publish if matched**. That choice only shares the observation on the site. If the date qualifies for the archive, review the ship, event, day and exact public citation below it. A publisher homepage means the article path stays private.

Tick the CC0 confirmation and choose **Release date to the open archive** only if you have the right to do so. Anyone can reuse the fact permanently. **Stop future exports** keeps the date on the ship record. Withdrawing the site publication, removing the saved report or a moderator dismissing it also removes the date from the live export. None of these actions revokes CC0 or recalls earlier copies.

Eligible citations currently cover approved US and Canadian public institutions, including NOAA, NPS and naval histories. Some citations identify only the publisher. The historical register, diary and inquiry pilots stay site-only. Copyright in an edition, a scan, an article or a transcription never transfers with a fact. The exact host and path policy lives in [date-source.mjs](archive/date-source.mjs). Both standalone tools carry the same policy.

## API

- Send a same-origin, signed-in `POST /api/open/dates/choice` with JSON `{"id":"RECEIPT"}` to preview. Filing keys cannot make this decision.
- To save, send `{"id":"RECEIPT","license":"CC0-1.0","fact":"PREVIEW_HASH","version":0,"release":true}` using the returned `fact` and `version`. The hash binds the choice to the public details you saw. Use `false` to stop exports. Reopen the report after a 409 to review the current choice.
- `GET /api/open/dates` takes no parameters. An empty response is `{"schema":1,"dates":[]}`. Each date has `id`, `slug`, `field`, `value`, `status` and `sources`. The ID is the lowercase SHA-256 hex digest of UTF-8 `JSON.stringify([slug, field, value])`. Dates sort by ID. Sources contain only `url` and `family` and sort by URL. The original `/api/open` feed stays separate.

The event is sinking, grounding, collision, fire or abandonment, with a `.date` suffix. The day must be a real `YYYY-MM-DD` in 1500 through 2099 and match the catalog year. Each publisher family gets one vote per ship and event. Repeated votes for the same day use the first URL in sort order. A family reporting multiple days is excluded. One remaining family yields `checked`, agreement between families yields `corroborated`, and different remaining dates are all `disputed`.

Only current released publications count. The site checks the publisher's text when publishing. The feed rechecks eligibility, catalog identity and the approved public citation locally. It cannot independently prove what the original page said or that publishers wrote independently.

## Integration

Apply `worker/open-dates.sql` after `worker/donate/publication.sql` on the research database. Route both date paths through `openData` with the existing helpers. The Worker and archive use `open/archive/date-source.mjs` for exact URL approval and publisher families. The export returns 503 above 500 active release rows to avoid publishing partial counts. Run `node --test tests/open-dates.test.js tests/open.test.js tests/donate-publish.test.js` with Node 24. The tests use local SQLite and mocked publisher pages.
