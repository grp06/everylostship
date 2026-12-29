import { notes } from './discovery/field-notes.js'

const esc = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

function article(n) {
  return `<article data-topic="${esc(n.topic)}" id="${n.slug}" tabindex="-1">
    <div><small>${esc(n.date)} · ${esc(n.topic)}</small>
      <h2><a href="#${n.slug}">${esc(n.name)}</a></h2><span>${esc(n.place)}</span>
    </div>
    <div><p>${esc(n.finding)}</p><p>${esc(n.limit)}</p>
      <details><summary>Compare the sources</summary>
        <ol>${n.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noreferrer">${esc(s.title)} ↗</a><br>${esc(s.locator)}</li>`).join('')}</ol>
      </details>
      <aside><small>Open question</small><p>${esc(n.question)}</p>
        <button hidden>Copy research brief</button><span role="status"></span>
      </aside>
    </div>
  </article>`
}

// Deliberately independent of the account, logbook, and contribution ledger.
export function fieldNotes(req) {
  const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Field notes · Every Lost Ship</title><link rel="icon" href="/mark.svg">
<link rel="stylesheet" href="/field-notes.css"><script type="module" src="/field-notes.js"></script></head>
<body><header><a class="brand" href="/"><img alt="" width="38" height="38" src="/mark.svg">Every Lost Ship</a>
<a href="/community.html">Findings</a></header>
<main><section><div><small>Research from the atlas</small>
<h1>Field notes</h1><p>Compare accounts of losses, rescues and ships that sailed again.</p></div>
<img src="/atlas/boat.webp" alt=""></section>
<details class="method"><summary>How we checked these findings</summary>
<p>A research agent started with a public citation and looked for a separately written account. We checked both documents before writing each note. Some sources disagree. Open a note’s sources to see which details come from each.</p>
<p>These are editorial findings. A collision, fire or grounding alone cannot establish a ship’s final fate. These notes add no map positions or contributor points.</p></details>
<div class="tools" hidden><input type="search" placeholder="Ship, place, year or source" aria-label="Search field notes"><select aria-label="Filter by subject"><option value="">All subjects</option>${[
    ...new Set(notes.map((n) => n.topic)),
  ]
    .sort()
    .map((t) => `<option>${esc(t)}</option>`)
    .join('')}</select><span role="status"></span></div>
${notes.map(article).join('')}
<footer><a href="/library">Research library</a> · <a href="/atlas.html#logbook">My logbook</a> · <a href="#">Back to top ↑</a></footer>
</main></body></html>`
  return new Response(req.method === 'HEAD' ? null : page, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    },
  })
}
