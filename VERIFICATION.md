# Verification queue

The queue is a read-only selection of public research that could use another reader. Disputes come first. Anyone can browse it, search, or use the reading room. The catalog’s existing agent setup asks for sign-in.

[Browse the queue](https://everylostship.com/verify) or [read the JSON](https://everylostship.com/api/verify). Both routes accept GET and HEAD and bypass caching. Opening the queue never reserves a task.

## Filters and response

Try `/api/verify?source=coast&status=disputed&q=finch`. Both routes accept the same optional parameters once each.

| Parameter | Values |
| --- | --- |
| `q` | Up to 80 characters. Each word must match the title, context, collection or reference label. Case and accents are ignored. |
| `source` | `coast`, `impact`, `guest`, `catalog`, `room` |
| `status` | `disputed`, `reported`, `checked`, `corroborated`, `held` |

JSON returns `total` before filtering, `count` after filtering and the matching `items`. Each item has `source`, `status`, `title`, `context`, `detail`, `action` and optionally `evidence` and `preview`. Links have `label` and a site-relative `href`. Counts refer to rows in this selection. The page renders the selection on the server and filters it locally without additional requests. The form also works without JavaScript. Invalid filters return 400, unsupported methods 405 and unavailable projections 503.

## Where checks come from

- **Coast** groups up to 256 recently refreshed `peer_state` rows by public observation and event, links to the focused investigation and offers up to 12 checks. A passage match can be checked without counting as independent support. Two qualifying sources can still benefit from a third. Superseded and well-supported readings drop out.
- **Impact** uses the existing edition and active-source index, then `project()` to select up to 12 single-source or disputed ships. A fully assigned dispute links to library research. A fresh search alone cannot establish independent support.
- **Guest missions** use `shipStates()` for the featured set and take wording only from `featuredMission()`. Unresolved missions awaiting review and three documented disagreements can appear. Disagreements come from public editorial sources independently of any lead. A preview link gives the public assignment as JSON without JavaScript, authentication or starting a session. No guest answer, submitted link, report, receipt or identity enters the response.
- **Saved guest dates** use the same withdrawal-aware comparison as the ship page for the six most recently published ships. A single matched date appears as checked. The queue withholds the answer and links to [dated evidence](worker/donate/PUBLISH.md).
- **Catalog** samples 256 recent evidence rows for up to 24 public ship keys, then evaluates `claim_progress` on the full history of those ships. Up to eight candidate or disputed fields link to the catalog and a blind search. Only the ship and mode go to the setup page. The queue omits proposed values and target IDs.
- **Reading room** calls the existing public progress handler in-process. One row sends readers to the room’s own blind review allocator, which prioritizes disputes. Held records have a separate inspection link and accept no new readings. No individual answers or browser identifiers are requested.

## Local checks

Run `node --test tests/verification.test.js` with Node 24. Fixtures use disposable in-memory databases. The optional browser check uses an existing local Playwright Core installation and Chrome. Run `VERIFICATION_UI=1 TEST_BROWSER="/path/to/chrome" node --test tests/verification.test.js`. Browser requests are intercepted locally.
