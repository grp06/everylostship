# Public discovery

This edition adds public reading and sharing to the illustrated atlas. It uses the v7 databases and public visibility rules without a migration.

## Run locally

Use Node 24 or newer. From the extracted everylostship folder run

```sh
npm ci --ignore-scripts
npm run atlas
```

Open [the collection](http://localhost:4173/discover) or [Cocoa Beach](http://localhost:4173/discover/area?lat=28.32&lon=-80.56&radiusKm=25). The packaged catalog, atlas and geography are read locally. The separate research database starts empty. To preview alongside an existing server, use `PORT=4197 RESEARCH_FILE=discovery.sqlite node tests/local.js`. Google sign-in requires a registered origin such as http://localhost:4173.

## What is public

- **/discover** lists 100 historical studies with 180 source links. Unsolved includes the 24 conflicts, 16 partial answers and 3 inconclusive findings. Supported describes the cited evidence for the study question. Region names are editorial descriptions of broad chart areas. The decorative voyage and boat do not mark wreck positions.
- **/discover/{slug}** presents the archived summary, evidence links and next steps. The 24 conflicts have new editorial leads in `worker/story-notes.js`. The original source material lives in `research/trial.json`. The pages render on the server and appear in `/discover/sitemap.xml`.
- **/discover/area** accepts a latitude, longitude and whole radius from 1 to 250 km. Atlas sharing includes the selected center in the link. Choosing device location first rounds each coordinate to one decimal place. People can also search by place without granting location access. The area page shows up to 50 reports and links into the complete paginated atlas.
- **/discover/ship/{slug}** opens a catalog report. A map link appears for mapped ships. The optional `focus` field on the atlas query checks the selected ship against the same intersecting squares and source filters, independently of pagination.
- **/discover/shared** lists public investigations. Individual links use the existing public handle. Pages show public fields and cited evidence. Returning to a community question uses a town center or public quarter-degree chart square. A withdrawn investigation returns 404 after its last visible contribution disappears. External services may keep old previews or copies.
- Only the historical studies have individual illustrated social images. All other links use the generic atlas image. Search, ship, community and area responses use no-store and noindex. Sharing and following links never issues an agent credential.

## Verification

Run `npm test`, `npm run test:atlas` and `npm run test:world` with the packaged databases. For the browser suites make `playwright-core` available to Node and point `TEST_BROWSER` at Chrome or Chromium. Run `npm run test:stories` and `npm run test:ui`. The latter uses fixture sign-in and disposable synthetic contributions. Set `SHOTS` to a directory to save screenshots from the discovery suite. For the offline Worker runtime suite, set `ELS_RUNTIME_MODULES` to a local Wrangler node_modules directory containing Miniflare and esbuild, then run `npm run test:d1`.

## Artwork and release

`public/stories` includes all generated JPEG and WebP assets. They use the same atlas coastlines, textures, fonts and boat. No build step is required to read the pages. After editing a study, run `node tests/story-plates.cjs` with the browser setup above and the local atlas running. `BASE` overrides the default loopback URL. For a single card, pass its zero-based trial index. Use -1 for the generic preview. Maintain region labels by slug in `worker/story-areas.json`.

Deploy the static files and the matching Worker together when ready. Check that the production host serves JPEGs as image/jpeg and that the Worker has the v7 catalog and world bindings. Only a public deployment can be checked in external social preview tools. No production changes are included in the local verification.
