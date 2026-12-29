import { conflicts } from './donate/independent.js'
import { evidence } from './donate/publish.js'
import { featuredMission, resolution, shipStates } from './discovery/state.js'
import { impactPool, ships } from './impact/questions.js'
import { project } from './impact/ledger.js'
import { volunteer } from './volunteer/review.js'
import { record } from './library.js'
import redirects from '../catalog/redirects.json' with { type: 'json' }
import { matches, normalize } from '../public/verification.js'

const sources = {
  coast: 'Coastal investigations',
  impact: 'Causes of loss',
  guest: 'Guest missions',
  catalog: 'Ship catalog',
  room: 'Reading room',
}
const states = {
  disputed: 'Disputed',
  reported: 'Reported',
  checked: 'Checked',
  corroborated: 'Corroborated',
  held: 'On hold',
}
const priority = Object.keys(states)
const link = (label, href) => ({ label, href })
const library = (name) => link('Search the library', '/library?q=' + encodeURIComponent(name.slice(0, 70)))
const words = (value) => value.replaceAll('_', ' ')

// Sample the materialized public state before grouping. One job per event,
// even when several readers have proposed different dates.
async function coast({ DB }) {
  const { results } = await DB.prepare(
    `WITH recent AS MATERIALIZED (
       SELECT subject,question,predicate,status,matched,support FROM peer_state
       ORDER BY rowid DESC LIMIT 256
     )
     SELECT s.subject,s.question,s.predicate,s.status,max(s.matched) matched,max(s.support) support,
            n.name,coalesce(m.anchor,p.name) area
     FROM recent s JOIN coast_visible n ON n.id=s.subject AND n.question=s.question
     LEFT JOIN discovery_mentions m ON m.note=s.subject
     JOIN coast_questions q ON q.id=s.question JOIN coast_places p ON p.id=q.place
     WHERE s.status IN ('disputed','reported','corroborated') AND n.name IS NOT NULL
     GROUP BY s.subject,s.question,s.predicate,s.status
     ORDER BY s.status='disputed' DESC,support,s.subject,s.predicate LIMIT 12`,
  ).bind().all()
  return results.map((r) => {
    const status = r.status === 'reported' && r.matched ? 'checked' : r.status
    const field = words(r.predicate)
    return {
      source: 'coast', status, title: r.name, context: r.area + ' · ' + field,
      detail: {
        disputed: 'Dates differ. Check whether the accounts describe the same event or separate stages.',
        reported: 'A reader supplied a date. Look for a passage naming the vessel, event and day together.',
        checked: 'The wording matched a source. Look for a separate account from another publisher.',
        corroborated: 'Two records count toward this date. A third account could reveal a shared source or a conflict.',
      }[status],
      action: library(r.name),
      evidence: link('Compare citations', '/discover/record/' + r.question + '?subject=' + r.subject),
    }
  })
}

// Use the active-source index for the fixed edition. Only current
// sources matter for project() when we need no history or first-support date.
async function impact({ DB }) {
  const { results } = await DB.prepare(
    `WITH edition AS MATERIALIZED (
       SELECT value->>0 slug,value->>1 original,value->>2 alternate FROM json_each(?)
     ), documents AS (
       SELECT slug,'list' source,original version FROM edition UNION ALL
       SELECT slug,'check',alternate FROM edition WHERE alternate IS NOT NULL
     )
     SELECT r.slug,r.source,r.version,r.method,r.day,r.filed,r.hidden
     FROM documents d CROSS JOIN impact_readings r
     WHERE r.slug=d.slug AND r.source=d.source AND r.version=d.version
       AND r.shared=1 AND r.matched=1 AND r.hidden IS NULL`,
  ).bind(impactPool('impact')).all()
  const byShip = new Map()
  for (const row of results) {
    if (!byShip.has(row.slug)) byShip.set(row.slug, [])
    byShip.get(row.slug).push(row)
  }
  const items = []
  for (const [slug, rows] of byShip) {
    const ship = project(ships.get(slug), rows)
    if (!['disputed', 'single'].includes(ship.status)) continue
    const href = '/impact?ship=' + slug
    items.push({
      source: 'impact', status: ship.status === 'single' ? 'checked' : 'disputed',
      title: ship.name, context: ship.year + ' · Cause of loss',
      detail: ship.status === 'disputed'
        ? 'The date or cause conflicts with another record. Check the attack and the final loss separately.'
        : ship.search
          ? 'One source matches. Look for a firsthand account. A new lead alone cannot establish a cause.'
          : 'One source matches. Read the other account for the cause of loss and check the tonnage.',
      action: ship.available ? link('Research with an agent', href + '#contribute') : library(ship.name),
      evidence: link(ship.sources.map((s) => s.label).join(' · '), href),
    })
  }
  return items.sort(compare).slice(0, 12)
}

const preview = (id) => link('Preview assignment (JSON)', '/api/donate/preview?target=' + id)

async function guest(env) {
  const items = []
  const states = await shipStates(env)
  for (const id of new Set([...conflicts.keys(), ...states.keys()])) {
    const state = states.get(id)
    const [, slug, mission] = id.split('/')
    const task = featuredMission(slug, mission)
    if (!task || id !== 'ship/' + slug + '/' + mission || resolution(id)) continue
    if (!state && (!env.CATALOG || !(await record(env, slug)))) continue
    const conflict = conflicts.get(id)
    items.push({
      source: 'guest', status: conflict ? 'disputed' : 'reported', title: task.question,
      context: [task.name, task.year, task.region].join(' · '),
      detail: (conflict || 'Look for an independent source and cite the page.') +
        (state === 'review' ? ' A lead is under review.' : state ? ' A lead awaits review.' : ''),
      action: link('Check with an agent', '/donate?target=' + id),
      preview: preview(id),
      evidence: link('Ship history', '/wrecks/' + slug + (resolution('ship/' + slug + '/lead') ? '#discoveries' : '#study')),
    })
  }
  // Select a small number of ship keys, then use the same complete,
  // withdrawal-aware comparison as the ship page. No private report lookup.
  const { results } = await env.DB.prepare(
    'SELECT slug FROM donation_active GROUP BY slug ORDER BY max(published) DESC,slug LIMIT 6',
  ).bind().all()
  for (const { slug } of results) {
    const rows = await evidence(env, slug)
    if (!rows.length || !env.CATALOG) continue
    const ship = await record(env, slug)
    if (!ship) continue
    for (const [event, readings] of Map.groupBy(rows, (r) => r.predicate)) {
      const status = readings[0].status
      const target = 'verify/' + slug + '/' + event
      const open = status !== 'corroborated'
      items.push({
        source: 'guest', status: status === 'reported' ? 'checked' : status,
        title: ship.name, context: ship.year + ' · ' + event + ' date',
        detail: status === 'disputed'
          ? 'The sources give different dates. Check the sequence of events in another account.'
          : open ? 'Find an original account from a different publisher. Check the event and full date together.'
            : 'The dates agree. You can still check whether the accounts used the same source.',
        action: open ? link('Check with an agent', '/donate?target=' + target) : library(ship.name),
        preview: open ? preview(target) : undefined,
        evidence: link('Compare dated evidence', '/wrecks/' + slug + '#guest-evidence'),
      })
    }
  }
  return items
}

// Keep the ship restriction inside the partitioned claim_progress view.
// The sample selects keys only. The view still compares ALL public evidence
// for each selected ship, including older challenges and blind readings.
async function catalog(env) {
  if (!env.CATALOG) return []
  const { results: keys } = await env.DB.prepare(
    `WITH recent AS MATERIALIZED (
       SELECT id,ship,state,withdrawn FROM evidence ORDER BY rowid DESC LIMIT 256
     )
     SELECT DISTINCT e.ship FROM recent e CROSS JOIN work w ON w.id=e.id CROSS JOIN preferences p ON p.run=w.run
     WHERE e.ship GLOB 'w:*' AND e.state='text matched' AND e.withdrawn=0 AND p.share=1
       AND w.finished IS NOT NULL LIMIT 24`,
  ).bind().all()
  if (!keys.length) return []
  // SQLite can push literal bindings through the windows, but a subquery
  // in the IN clause causes a full notebook scan.
  const { results } = await env.DB.prepare(
    `SELECT ship,claim_type,status,sum(readings) readings FROM claim_progress
     WHERE ship IN (${keys.map(() => '?').join(',')}) AND status IN ('candidate','disputed')
       AND claim_type<>'unclassified'
     GROUP BY ship,claim_type,status ORDER BY status='disputed' DESC,max(is_main) DESC,ship,claim_type LIMIT 8`,
  ).bind(...keys.map((row) => row.ship)).all()
  const items = await Promise.all(results.map(async (r) => {
    const slug = r.ship.slice(2)
    if (Object.hasOwn(redirects, slug)) return
    const ship = await record(env, slug)
    if (!ship) return
    const disputed = r.status === 'disputed'
    return {
      source: 'catalog', status: disputed ? 'disputed' : 'checked', title: ship.name,
      context: [ship.year, ship.region, words(r.claim_type)].filter(Boolean).join(' · '),
      detail: (disputed ? 'A challenge or a different reading is open.' : 'The text matches, but independent support is missing.') +
        ' Sign in to start a blind agent search before comparing the clues.',
      action: link('Start a blind search', '/contribute?ship=' + encodeURIComponent(r.ship) + '&mode=agent&role=blind'),
      evidence: link(r.readings + (r.readings === 1 ? ' reading' : ' readings') + ' on file', '/wrecks/' + slug),
    }
  }))
  return items.filter(Boolean)
}

// The room publishes aggregate progress for its fixed deck. Let its own
// allocator pick a disputed or pending task without revealing prior answers.
async function room(env, url) {
  const response = await volunteer(new Request(new URL('/api/volunteer/progress', url)), env)
  if (!response.ok) throw Error('Reading room unavailable')
  const { disputed, pending, flagged } = await response.json()
  const items = []
  if (disputed || pending) items.push({
    source: 'room', status: disputed ? 'disputed' : 'reported', title: 'Read a record independently',
    context: [disputed + ' disputed', pending + ' awaiting agreement'].join(' · '),
    detail: 'Read one field as printed. The room offers disagreements first and hides earlier answers.',
    action: link('Read a record', '/volunteer/#review'),
    evidence: link('Room results', '/volunteer/#results'),
  })
  if (flagged) items.push({
    source: 'room', status: 'held', title: 'Records on hold',
    context: flagged + (flagged === 1 ? ' record' : ' records'),
    detail: 'Split or unclear readings paused these tasks. You can still inspect the originals.',
    action: link('View held records', '/volunteer/#results/flagged'),
  })
  return items
}

function compare(a, b) {
  return priority.indexOf(a.status) - priority.indexOf(b.status) ||
    a.title.localeCompare(b.title, 'en') || a.context.localeCompare(b.context, 'en')
}

const esc = (text) => String(text).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const searchText = (item) => normalize([item.title, item.context, sources[item.source], item.evidence?.label].join(' '))
const options = (labels, selected) => Object.entries(labels).map(([key, label]) =>
  `<option value="${key}"${key === selected ? ' selected' : ''}>${label}</option>`).join('')

function entry(item, filter) {
  const { source, status, title, context, detail, action, evidence } = item
  const search = searchText(item)
  return `<li data-source="${source}" data-status="${status}" data-search="${esc(search)}"${matches(filter, source, status, search) ? '' : ' hidden'}>
    <div class="origin"><strong>${states[status]}</strong><span>${sources[source]}</span></div>
    <div><h3>${esc(title)}</h3><p class="context">${esc(context)}</p><p>${esc(detail)}</p></div>
    <div class="actions"><a href="${esc(action.href)}">${esc(action.label)} →</a>
      ${[evidence, item.preview].filter(Boolean).map(ref =>
        `<a class="reference" href="${esc(ref.href)}">${esc(ref.label)}</a>`).join('')}</div>
  </li>`
}

function page(items, filter, count) {
  return `<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Verification queue · Every Lost Ship</title>
  <meta name="description" content="Find a ship that needs a second reader. Compare original sources or read a historical record independently.">
  <link rel="icon" href="/mark.svg"><link rel="preload" href="/atlas/f4.ttf" as="font" type="font/ttf" crossorigin>
  <link rel="stylesheet" href="/community/pages.css"><link rel="stylesheet" href="/verification.css">
  <script type="module" src="/verification.js"></script>
</head><body>
  <a href="#queue" class="skip">Skip to checks</a>
  <header><div class="wrap"><a class="brand" href="/"><img alt="" width="40" height="40" src="/mark.svg">Every Lost Ship</a>
    <nav aria-label="Main"><a href="/atlas.html">Map</a><a href="/investigations/">Stories</a><a href="/community.html">Findings</a></nav>
    <a class="help" href="/volunteer/#review">Reading room</a></div></header>
  <main>
    <div class="banner"><div class="sea" aria-hidden="true"><img alt="" src="/atlas/boat.webp" width="320" height="320"></div>
      <div class="wrap"><p class="kicker">Verification queue</p><h1>A second look</h1>
      <p class="subtitle">Find another account of a ship’s loss or read a line from the archives. Start with your own reading, then compare notes.</p></div>
    </div>
    <section class="wrap automatic" aria-labelledby="automatic-title">
      <div><h2 id="automatic-title">Check one source independently</h2>
        <p>Preview a question, then send the prompt to your agent. We assign an open check when it starts.
        Earlier answers stay hidden. Only you can choose to share a checked date. The report itself stays confidential.</p></div>
      <a class="primary" href="/donate?target=verify/next">Give me a check →</a>
    </section>
    <section class="wrap" id="queue" aria-labelledby="heading">
      <div class="heading"><h2 id="heading">Checks to make</h2>
        <details><summary>What the labels mean</summary>
          <dl><dt>Disputed</dt><dd>Accounts differ or a reader has challenged a claim.</dd>
          <dt>Reported</dt><dd>A lead or reading still needs a check.</dd>
          <dt>Checked</dt><dd>Text or a reference entry matched. The claim remains open.</dd>
          <dt>Corroborated</dt><dd>Two qualifying records agree. They could share an earlier source.</dd>
          <dt>On hold</dt><dd>The reading room has paused new answers until someone inspects the record.</dd></dl>
        </details></div>
      <form action="/verify#queue" method="get" role="search">
        <label>Search this selection<input type="search" name="q" maxlength="80" value="${esc(filter.q)}" placeholder="Ship, place or year"></label>
        <label>Collection<select name="source"><option value="">All collections</option>${options(sources, filter.source)}</select></label>
        <label>Status<select name="status"><option value="">All statuses</option>${options(states, filter.status)}</select></label>
        <button class="primary">Search</button>
      </form>
      <div class="summary"><p role="status"><b id="count">${count}</b> of ${items.length} shown · Disputes first</p>
        <a id="reset" href="/verify#queue">Clear filters</a></div>
      <ol>${items.map((item) => entry(item, filter)).join('')}</ol>
      <div id="empty"${count ? ' hidden' : ''}><h3>${items.length ? 'No matching checks' : 'No checks waiting here'}</h3>
        <p>${items.length ? 'Try a shorter name or clear the filters.' : 'You can still give a record its first reading.'}</p>
        <a href="/volunteer/#read">Visit the reading room →</a></div>
      <p class="scope">A selection from current public research. Reading room counts refer to records. For a blind search, open the evidence only after you finish.</p>
    </section>
  </main>
  <footer class="wrap"><a href="/community.html">Community findings</a><a href="/impact">Research impact</a><a href="/library">Research library</a><a href="/folio">Document reader</a><a href="/wrecks">Ship catalog</a><a href="/open">Open archive</a><a href="/api/verify">Queue JSON</a></footer>
</body></html>`
}

export async function verificationPage(req, env) {
  const url = new URL(req.url)
  const api = url.pathname === '/api/verify'
  const headers = {
    'Content-Type': (api ? 'application/json' : 'text/html') + '; charset=utf-8',
    'Content-Security-Policy': "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'private, no-store, no-transform',
  }
  const respond = (body, status = 200) => new Response(req.method === 'HEAD' ? null : body, { headers, status })
  const error = (message, status) => respond(api ? JSON.stringify({ error: message }) : message, status)
  if (!['GET', 'HEAD'].includes(req.method)) {
    headers.Allow = 'GET, HEAD'
    return error('Use GET or HEAD.', 405)
  }
  const params = url.searchParams
  const filter = {
    q: params.get('q')?.trim() || '',
    source: params.get('source') || '',
    status: params.get('status') || '',
  }
  if (
    [...params.keys()].some((key) => !Object.hasOwn(filter, key) || params.getAll(key).length !== 1) ||
    filter.q.length > 80 ||
    (filter.source && !Object.hasOwn(sources, filter.source)) ||
    (filter.status && !Object.hasOwn(states, filter.status))
  ) return error('Invalid verification filter.', 400)
  if (req.method === 'HEAD') return respond(null)
  let items
  try {
    const groups = await Promise.all([coast(env), impact(env), guest(env), catalog(env), room(env, url)])
    items = groups.flat().sort(compare)
  } catch {
    return error('The verification queue is temporarily unavailable. Please try again.', 503)
  }
  const selected = items.filter((item) => matches(filter, item.source, item.status, searchText(item)))
  return respond(api ? JSON.stringify({ total: items.length, count: selected.length, items: selected })
    : page(items, filter, selected.length))
}
