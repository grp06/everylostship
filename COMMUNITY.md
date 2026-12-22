# Contributor pages

A profile leads with the contributor's research. Each entry opens its investigation, links to the sources and explains its credit. A reader can follow a milestone to the work behind it or browse a specific area. A solo researcher can show a corrected date or an original document even if no one has replied. Recognition lists a sample finding with each researcher when one is available.

The private view shows publication outcomes, links back to the existing logbook for review, and offers investigations to try next. Responses put the new evidence first, with the original one click away. A disputed interpretation stays visibly disputed.

## Try it locally

Use Node 24+ from the repository root with the usual project dependencies installed.

```sh
node tests/community-demo.mjs
```

Open [Mara's example profile](http://127.0.0.1:4387/community.html?profile=q7L2kfN9). Try the source milestone, share the profile, filter activity by researcher, then open **My research → Responses** and compare the disputed date. The loopback server accepts `PORT` and `SCENARIO=new|long|signed-out|withdrawn|error`. For signed-out use the private view. For withdrawn use the profile. The long history repeats six studies for paging tests.

The small preview serves synthetic community data and local investigation stories. People, claims, points and milestones are illustrative. The studies and source URLs come from the site. External source links leave the preview. The demo has no live sign-in, catalog service or private logbook. Use the browser test below for the full logbook handoff. Nothing in public/ references the demo. Missing APIs show an unavailable state.

## Connected pages

The homepage links to Community. My research in the logbook opens the signed-in dashboard. Attributed bylines on research records link to public profiles. The Worker supplies the community reads and decisions described in [Research credit](RECOGNITION.md). The browser displays the evidence state returned by the server. It does not calculate scores.

For the integrated build apply the research migrations through `worker/peer.sql` and serve `public/` alongside the Worker. The fixture demo above remains separate. The browser suite signs in through a disposable test session and verifies activity, owner responses, investigation links, withdrawal and an unavailable API.

| Destination | Browser URL |
| --- | --- |
| Recent activity | `/community.html` |
| Shareable profile | `/community.html?profile=<handle>` |
| Recognition | `/community.html?view=board&category=source` |
| Private dashboard | `/community.html?view=me` |
| Private responses | `/community.html?view=updates` |

Activity accepts optional `type`, `area` and `researcher` (public handle). Profiles accept `type` and `area`. Filter changes restart paging. Cursors stay out of the page URL and share link.

## Community page reads

All paths below start with `/api/community`. Return JSON with no redirects. The public reads omit credentials, even for a signed-in visitor. The last two require an authorized same-origin session. Use private, no-store caching for owner responses and prevent stale public responses after withdrawals. Missing or withdrawn profiles should return 404 or 410. Sessions that need sign-in should return 401 or 403. Do not echo secrets or private details in errors. The UI never displays the raw error body.

| Path | Query | Response |
| --- | --- | --- |
| `/profile/:handle` | none | Profile |
| `/profile/:handle/contributions` | type, area, cursor | Page of Contribution plus areas |
| `/activity` | type, area, researcher, cursor | Page of Contribution plus areas and researchers |
| `/leaderboard` | category, cursor | Page of Ranking |
| `/me` | cursor | Page of the owner's public Contribution plus profile, unread, outcomes and next |
| `/me/notifications` | cursor | Page of Reply |

All query parameters are optional. Use stable newest-first ordering with a unique tie breaker for histories and replies. Rankings use the server's ordering including ties. Return the same envelope on subsequent pages. Each Page has `items` and `nextCursor`, either a nonempty opaque string of up to 2048 characters or null at the end. Use URL-safe cursors scoped to the filter set and owner where relevant. Returning to a hidden tab clears stale content and requests the page containing the last viewed entry again. The browser holds only a reading position in memory while away. A fresh request can fail if that cursor has expired. Retry starts from the beginning.

The following notation describes JSON fields. The fixture function in `tests/community-demo.mjs` supplies executable examples.

```ts
type Public = { visibility: 'public' }
type Person = Public & { handle: string, name: string, anonymous: false }
type Link = Public & { label: string, url: string }
type Kind = 'source' | 'identification' | 'correction' | 'discovery'
          | 'corroboration' | 'challenge' | 'extension'
type Contribution = Public & {
  id: string, type: Kind, title: string, summary: string,
  timestamp: string, area?: string, status: 'published' | 'disputed' | 'corrected',
  research: Link, evidence: Link[],
  evidenceStatus?: { status: string, records: number, matched: boolean, counted: boolean, countReason: string }
} & (
  { anonymous: false, contributor: Person, points: number, explanation: string }
  | { anonymous: true, contributor: null, points: null, explanation: null }
)
type Profile = Person & {
  joined: string,
  totals: { contributions: number, ships: number, sources: number, points: number },
  areas: string[], vessels: Link[],
  milestones: (Public & { type: Kind, label: string, description: string })[]
}
type Page<T> = { items: T[], nextCursor: string | null }
type History = Page<Contribution> & { areas: string[] }
type Activity = History & { researchers: Person[] }
type Ranking = Public & {
  rank: number, contributor: Person, value: number, unit: string, featured: Contribution | null
}
type Me = Page<Contribution> & {
  profile: Profile | null, unread: number,
  outcomes: { label: string, count: number, detail: string }[], next: Link[]
}
type Reply = Public & {
  id: string, unread: boolean, action: 'corroboration' | 'correction' | 'challenge' | 'extension',
  original: Contribution, response: Contribution
}
```

- IDs and handles are distinct opaque public tokens, 1 to 96 ASCII letters, digits, underscores or hyphens, never all digits. Never derive them from a private account ID or email. Use UTC ISO timestamps and a date or timestamp for joined. Use plain text, no markup or embedded URLs, up to 1200 characters per field. Keep area names within 120 characters.
- Supply bounded area, vessel and researcher lists suitable for display. Include selected options even for an empty result. Counts, category values and ranks are integers. Points can be signed. Category accepts `all`, `source`, `correction`, `identification`, `discovery` or `corroboration`. Omit any anonymous or withdrawn work from attributable aggregates, examples and facets.
- Prefer the exact shared observation, e.g. `/discover/shared/<investigation>#item-<observation>`. Research, vessel and suggestion URLs use site-relative reader routes under /discover or /wrecks, /library or /atlas.html. Supply safe public evidence URLs only. The adapter accepts a conservative subset of HTTPS links, including page fragments and a specific legal archive query already in the library. Extend its allowlist with a regression test for other verified archive formats. Never send signed, private or token-bearing links.
- An anonymous contribution can appear only without its identity or points. Remove all identifying text and links upstream. A profile with no shared research can have zero totals. A new owner can have a null profile, no items and no replies. Send aggregate outcome labels and standard guidance only. Private submissions stay in the existing logbook.
- Notifications are owner-only envelopes over public evidence. The visibility flag on Reply says the relationship is safe to display. The original must belong to the owner's public profile and the response type must match the action. Remove a reply and update counts when either side is withdrawn. Read state is supplied by the server. Viewing a response does not mark it read. There are no writes, polling, push messages or storage of private data.
- The server must enforce these guarantees before serializing. Client-side field selection and link checks cannot prevent exposure in a network payload. User-supplied text must be screened for identifiers and credentials upstream. Do not return private records and expect the UI to hide them.

## Verification

```sh
node --test tests/community.test.js
npm test
TEST_BROWSER=/path/to/chromium SHOTS=/tmp/els-community node tests/community-ui.cjs
TEST_BROWSER=/path/to/chromium npm run test:logbook
```

Use an installed Chromium and resolvable playwright-core as for the existing logbook tests. SHOTS is optional. The community suite exercises four viewport widths, local story links, filtering, sharing and clipboard fallback, empty and disputed states, withdrawals, retries, signed-out access, long histories and tab restoration. External requests are blocked. With Atlas.sqlite, World.sqlite and edition.sqlite present it also runs the existing disposable logbook harness. It uses the Worker for both owner reads, opens a shared item from the seeded activity and checks withdrawal. It simulates a 503 separately to check the unavailable state. This does not validate a deployed ledger or live session service.
