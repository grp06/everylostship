# First visit

The home page is static. The three coasts use screenshots from the same atlas renderer, a separate boat and an SVG route. They load the interactive map only when a visitor enters the atlas. Coast labels and starting circles are in `public/welcome/coasts.js`. The ships on investigation cards are illustrative artwork. Case evidence and dates come from the published studies. The Malmi exercise is hypothetical and writes no research.

The home search uses public place and catalog endpoints. The community section lists at most three visible investigations, ordered by run start. It reads the same public view as Discover and rechecks on return. Direct links to the old archive work through `public/welcome/entry.js`. Atlas prompts start private. Opening a study or signing in cannot issue a grant. A selected historical question is a suggested lead within the existing area assignment. An agent must still follow its assigned gap and evidence rules.

## Local checks

Use Node 24 or newer and the full catalog, Atlas and World editions. Follow the project setup in README.md. Run `npm run atlas` on the registered localhost port 4173 for real Google sign-in. Use `PORT=4217 RESEARCH_FILE=welcome-preview.sqlite npm run dev` for a separate local preview without live sign-in. Keep private databases outside public/.

Run `npm test`, `npm run test:welcome`, `npm run test:ui`, `npm run test:stories` and `npm run test:d1`. The browser suites use playwright-core and TEST_BROWSER. Set SHOTS to an output directory for visitor screenshots. The signed-in suite uses temporary keys, test documents and in-memory storage. The D1 test uses Miniflare and esbuild from the Wrangler installation via ELS_RUNTIME_MODULES.

## Release and measurement

Apply `worker/welcome.sql` to the research D1 database after discovery.sql before releasing the Worker and static site together. The table is independent of existing research records. Local startup applies it automatically. No analytics vendor or API key is needed.

Run `npm run report:welcome -- path/to/research.sqlite` locally. For D1 use the read-only operator query in `worker/welcome-report.sql` on the research database. There is no public metrics endpoint.

- Browser counts are actions per UTC day. Opening an area counts a successful area response, including radius changes. A research start counts the choice to research. Copy counts successful clipboard writes. A repeat visit counts at most once per later day per browser profile under normal use. Storage clearing, bots, retries and blocking affect these figures. They cannot establish unique users or individual conversion rates.
- The browser stores only the last visit day for counting and a local opt-out flag if selected. The setting in the homepage FAQ, Global Privacy Control and Do Not Track disable client counting. Counts use a same-origin POST with no cookies or referrer. The rate limiter uses an IP-based key. The counter table stores only day, fixed event name and total. Hosting access logs are separate.
- Grants, submitted and currently_public are separate operational totals for all scoped atlas runs grouped by grant day. Submission means at least one saved non-attempt observation, linked research item or identity reading. A visible investigation counts once per run. A withdrawal can change earlier days. No browser event can increment these totals. Disabling visit counts leaves these operational records intact.
