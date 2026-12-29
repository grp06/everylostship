import { readingLinks } from './source-links.js'
import { investigations } from './questions.js'
import areas from './story-areas.json' with { type: 'json' }
import { centers } from './geometry.js'
import { notes } from './story-notes.js'

const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x],
  )
const statuses = {
  supported: 'Supported',
  partial: 'Partial answer',
  conflict: 'Conflicting accounts',
  inconclusive: 'Inconclusive',
}
const studies = Array.from(investigations.values(), (r) => {
  const [title = r.question, hook, next] = notes[r.slug] || []
  return { ...r, ...areas[r.slug], title, hook, next }
})
const bySlug = new Map(studies.map((s) => [s.slug, s]))
const feature = bySlug.get('christmas-seal-1976-39832633cb2e')
const picks = [
  'diana-d-1983-eeb3a4198f99',
  'mi-amigo-1980-78625ba07d58',
  'malmi-1979-10ff53a41266',
  'a-regina-1985-f7475d6368d5',
  'atlantic-conveyor-1982-a502d70b3841',
  'betelgeuse-1979-0710e3cacd6e',
]
  .map((slug) => bySlug.get(slug))
  .concat(feature)
const order = [...new Set([...picks, ...studies])]
const storyPath = (s) => '/discover/' + s.slug
const image = (s, big = false) =>
  '/stories/' + s.slug + (big && [feature, picks[0], picks[2]].includes(s) ? '-large' : '') + '.webp'
const count = (n, noun) => n.toLocaleString('en-US') + ' ' + noun + (n === 1 ? '' : 's')
const art = `<img class="vessel" alt="" src="/atlas/boat.webp"><svg class="trail" aria-hidden="true" viewBox="0 0 410 170" fill="none"><path d="M405 142C300 162 212 141 223 94C235 40 312 99 226 113Q145 126 111 77T23 25" stroke="#164350" stroke-dasharray="6 7" stroke-width="2.4" stroke-linecap="round"/><path d="M9 12L33 37M32 9L11 38" stroke="#ac361e" stroke-width="6" stroke-linecap="round"/></svg>`
function icon(path) {
  return `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
}
const shuffle = icon('M3 6h3c4 0 8 12 12 12h3m-4-4 4 4-4 4M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-4-4 4 4-4 4')
const locate = icon('M12 2v4m0 12v4M2 12h4m12 0h4M12 4a8 8 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0')
const search = icon('M10 3a7 7 0 1 0 .01 0M15 15l6 6')
const shareIcon = icon('M5 10H3v11h18V10h-2M12 15V2m-5 5 5-5 5 5')
const nav = `<header><div class="wrap bar"><a class="brand" href="/"><img src="/mark.svg" width="42" height="42" alt="">Every Lost Ship</a><nav><a href="/discover" aria-current="page">Discover</a><a href="/atlas.html">Atlas</a><a href="/wrecks">Catalog</a></nav><div class="actions"><button data-near>${locate} Explore near me</button><a class="outline" href="/discover/random">${shuffle} Surprise me</a></div></div></header>`
const footer = `<footer><div class="wrap bar"><a class="brand" href="/"><img src="/mark.svg" width="30" height="30" alt="">Every Lost Ship</a><a href="/discover/shared">Community research</a><a href="/data/world/index.json">Map sources</a><a href="/atlas.html">Open atlas ↗</a></div></footer>
<dialog aria-labelledby="nearTitle" id="near"><form method="dialog"><button aria-label="Close">×</button></form><h2 id="nearTitle">Explore a place</h2><p>Find reports and open questions within 25 km of a town or stretch of water.</p>
<label class="search">${search}<input id="town" type="search" placeholder="Try Cocoa Beach or Cornwall" aria-label="Place name" maxlength="80" autocomplete="off"></label><div id="matches" aria-live="polite"></div>
<button class="solid" id="locate">${locate} Use my location</button><small>We round your location to the nearest tenth of a degree before opening the area. The center will be visible in its link.</small></dialog>
<dialog id="copy" aria-labelledby="copyTitle"><form method="dialog"><button aria-label="Close">×</button></form><h2 id="copyTitle">Copy this link</h2><input aria-label="Public URL" readonly></dialog><div role="status" id="toast"></div>`
const share = `<button class="outline" id="share">${shareIcon} Share</button>`
function page(req, { title, description, path, body, plate = feature, status = 200, privatePage = false }) {
  const u = new URL(req.url)
  const origin = ['localhost', '127.0.0.1'].includes(u.hostname) ? u.origin : 'https://everylostship.com'
  const href = esc(origin + path)
  const og = origin + '/stories/' + (plate?.slug || 'atlas') + '.jpg'
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${esc(title)} · Every Lost Ship</title><meta name="description" content="${esc(description)}">
 <link rel="canonical" href="${href}"><meta property="og:url" content="${href}"><meta property="og:type" content="${plate ? 'article' : 'website'}">
 <meta property="og:site_name" content="Every Lost Ship"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
 <meta property="og:image" content="${og}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(plate?.title || 'Every Lost Ship illustrated atlas')}"><meta name="twitter:card" content="summary_large_image">
 <link rel="icon" href="/mark.svg"><link rel="preload" href="/atlas/f4.ttf" as="font" type="font/ttf" crossorigin><link rel="stylesheet" href="/stories/read.css"><script src="/welcome/count.js" defer></script><script src="/stories/read.js" defer></script></head>
 <body>${nav}<main>${body}</main>${footer}</body></html>`
  return new Response(req.method === 'HEAD' ? null : html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': privatePage || status !== 200 ? 'no-store' : 'public, max-age=300',
      'content-security-policy':
        "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      ...(privatePage || status !== 200 ? { 'x-robots-tag': 'noindex' } : {}),
    },
  })
}
function hero(s) {
  return `<section class="hero"><div class="view"><img alt="" class="chart" src="${image(s, true)}" fetchpriority="high">${art}</div>
 <div class="wrap"><div class="intro"><div class="eyebrow"><i></i> Featured investigation</div><h1>What sank the <em>Christmas Seal?</em></h1><p>${esc(s.hook)}</p><a class="solid" href="${storyPath(s)}">Read investigation <span>→</span></a></div></div>
 <a class="caption" href="${atlas(s)}">${locate} ${s.region} · ${s.year}</a></section>`
}
function card(s, i) {
  return `<a class="card" href="${storyPath(s)}"><div class="plate"><img width="640" height="336" loading="${i < 3 ? 'eager' : 'lazy'}" src="${image(s)}" alt=""><span>${s.year}</span></div>
 <div class="copy"><div class="eyebrow">${esc(s.region)}</div><h3>${esc(s.title)}</h3><div class="stat"><b class="${s.outcome}">${statuses[s.outcome]}</b>${count(s.links.length, 'source')}</div></div></a>`
}
const fold = (v) =>
  v
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim()
function collection(req, u) {
  const filters = { all: 'All', open: 'Unsolved', conflict: 'Conflicting accounts', supported: 'Supported' }
  const params = u.searchParams
  const kind = Object.hasOwn(filters, params.get('show')) ? params.get('show') : 'all'
  const q = (params.get('q') || '').trim().slice(0, 100)
  const terms = fold(q).split(' ')
  const matches = order.filter((s) => {
    const hay = fold([s.name, s.question, s.region, s.year, s.title, s.summary].join(' '))
    return terms.every((x) => hay.includes(x))
  })
  const filtered = (k) =>
    matches.filter((s) => k === 'all' || k === s.outcome || (k === 'open' && s.outcome !== 'supported'))
  const results = filtered(kind)
  const pages = Math.max(1, Math.ceil(results.length / 12))
  const current = Math.min(pages, Math.max(1, parseInt(params.get('page'), 10) || 1))
  const href = (k, n = 1) => {
    const p = new URLSearchParams()
    if (k !== 'all') p.set('show', k)
    if (q) p.set('q', q)
    if (n > 1) p.set('page', n)
    return '/discover' + (p.size ? '?' + p : '')
  }
  const links = Object.entries(filters)
    .map(
      ([k, v]) =>
        `<a href="${esc(href(k))}#collection" ${k === kind ? 'aria-current="true"' : ''}>${v} <span>${filtered(k).length}</span></a>`,
    )
    .join('')
  const grid = results
    .slice((current - 1) * 12, current * 12)
    .map(card)
    .join('')
  const pagination =
    pages > 1
      ? `<div class="pager">${current > 1 ? `<a href="${esc(href(kind, current - 1))}#collection">← Previous</a>` : ''} Page ${current} of ${pages} ${current < pages ? `<a href="${esc(href(kind, current + 1))}#collection">Next →</a>` : ''}</div>`
      : ''
  return page(req, {
    title: 'Discover shipwreck investigations',
    description:
      'Explore 100 shipwreck investigations, compare original sources and follow unanswered questions on an illustrated world atlas.',
    plate: null,
    path: href(kind, current),
    privatePage: !!q,
    body:
      hero(feature) +
      `<section class="wrap library" id="collection">
 <div class="bar"><h2>Investigations</h2><form action="/discover#collection" class="search"><button aria-label="Search">${search}</button><input type="hidden" name="show" value="${kind}"><input name="q" placeholder="Search ship, place or year" aria-label="Search investigations" maxlength="100" type="search" value="${esc(q)}">${q ? `<a href="/discover#collection" aria-label="Clear search">×</a>` : ''}</form></div>
 <div class="tabs">${links}<a class="community" href="/discover/shared">Community research →</a></div>
 ${grid ? `<div class="grid">${grid}</div>${pagination}` : `<h3>No studies found here.</h3><p>These 100 studies cover a small part of the catalog. Try a place in the atlas or search all ship records.</p><div class="buttons"><button class="solid" data-near>Explore a place</button><a href="/wrecks?q=${encodeURIComponent(q)}">Search the catalog →</a></div>`}
 <div class="end"><h3>Looking for a different coast?</h3><a href="/atlas.html">Explore the world atlas →</a></div></section>`,
  })
}
function atlas({ lat, lon, radiusKm = 25 }, more = {}) {
  return '/atlas.html?' + esc(new URLSearchParams({ lat, lon, radiusKm, ...more }))
}
function source(label, url) {
  if (!/^https?:\/\/[^\s]+$/i.test(url)) return esc(label)
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer nofollow">${esc(label)} ↗</a>`
}
const back = `<a href="/discover#collection" class="back">← All investigations</a>`
function story(req, s) {
  const related = order
    .filter((t) => t !== s)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 3)
  function score(t) {
    return 5 * (t.region === s.region) + 2 * (t.outcome === s.outcome) + (t.year === s.year)
  }
  const map = atlas(s, { study: s.slug })
  return page(req, {
    path: storyPath(s),
    title: s.title,
    description: s.hook || s.summary,
    plate: s,
    body: `<article class="wrap story">
 <div class="bar">${back}${share}</div>
 <div class="spread"><div><div class="eyebrow">${esc(s.name)} · ${s.year}</div>
 <h1>${esc(s.title)}</h1><b class="${s.outcome}">${statuses[s.outcome]}</b>
 ${s.hook ? `<p class="lead">${esc(s.hook)}</p>` : ''}</div>
 <a class="map" href="${map}"><img alt="Illustrated chart of ${esc(s.region)}" src="${image(s, true)}"><span>${locate} ${s.region} · Open atlas ↗</span></a></div>
 <div class="columns"><div class="reading"><h2>What the records say</h2><p>${esc(s.summary)}</p>
 <section class="leadbox"><h3>${s.outcome === 'supported' ? 'Check the evidence' : 'What to look for next'}</h3><p>${esc(s.next || (s.outcome === 'supported' ? 'Compare the dates and vessel details in the cited sources with the original catalog entry.' : 'Look for an independent account of the voyage. Check the ship’s name, flag and date before connecting the records.'))}</p>
 <a class="solid" href="${map}">Research this area →</a>
 <small>Opens a 25 km search around the chart square. The exact wreck position is unknown from this map.</small></section></div>
 <aside><h2>Sources <span>${s.links.length}</span></h2><ol>${s.links.map(([label, url]) => `<li>${source(label, url)}</li>`).join('')}</ol><a href="/wrecks/${s.slug}">View catalog entry →</a></aside></div></article>
 <section class="wrap related"><h2>Keep exploring</h2><div class="grid">${related.map(card).join('')}</div></section>`,
  })
}

function unavailable(req, status = 404) {
  const title =
    status === 404
      ? 'This page is unavailable'
      : status === 400
        ? 'Invalid search area'
        : 'Could not load this page'
  return page(req, {
    path: '/discover',
    title,
    status,
    plate: null,
    description: title,
    body: `<section class="wrap simple"><h1>${title}</h1><p>${status === 404 ? 'This link may be incorrect or the investigation may have been withdrawn.' : status === 400 ? 'Choose a center on the map and a radius from 1 to 250 km.' : 'Please try again later.'}</p>${back}</section>`,
  })
}
function publicView(req, path, title, kicker, description, contents, actions = '') {
  return page(req, {
    path,
    title,
    description,
    plate: null,
    privatePage: true,
    body: `<article class="wrap simple"><div class="bar">${back}${share}</div>
 <div class="sea-intro"><div class="vignette" aria-hidden="true">${art}</div><div class="eyebrow">${esc(kicker)}</div><h1>${esc(title)}</h1><p class="lead">${esc(description)}</p><div class="buttons">${actions}</div></div>${contents}</article>`,
  })
}
function coastalHistory({ mapped, readings, regional, otherTown, archive, navigation, wider, outside } = {}) {
  const comparison = mapped?.source
  let report = mapped
    ? `<h2>Research question</h2><a class="entry" href="/discover/ship/${esc(mapped.slug)}">${esc(mapped.question)} <span>Read the report →</span></a>`
    : ''
  if (comparison)
    report += `<section class="note"><p>${esc(comparison.summary)}</p>
      <p>${source(comparison.publisher, comparison.url)}${comparison.also ? ' · ' + source(comparison.credit, comparison.also) : ''}</p></section>`
  if (navigation?.length) {
    report += '<h2>Maritime history</h2><p>These records describe the area. They do not establish a wreck or its location.</p>'
    for (const r of navigation)
      report += `<section class="note"><div class="eyebrow">${esc(r.label)}${r.year ? ' · ' + esc(r.year) : ''}</div>
        <h3>${esc(r.name)}</h3><p>${esc(r.summary)}</p><p>${esc(r.question)}</p>
        <p>${source(r.title + ' · ' + r.publisher, r.url)}</p></section>`
  }
  if (navigation?.length) report += '<p><a href="/data/README.txt">Maritime sources and credits →</a></p>'
  if (outside && wider)
    report += `<h2>Outside this circle · ${wider.radiusKm} km search</h2>
      <p><a href="${esc(outside.href)}">Read the report on ${esc(outside.name)}${outside.year ? ' · ' + esc(outside.year) : ''} →</a></p>
      <p>This report appears only in the wider search. Chart squares give approximate locations.</p>`
  if (archive)
    report += `<h2>Try an archive search</h2><p>${source('Search ' + archive.publisher, archive.url)} for “${esc(archive.query)}”. ${esc(archive.hint)}</p>`
  if (otherTown)
    report += `<p>Outside this circle, ${esc(otherTown.name)} has a reference to ${esc(otherTown.vessel)}. <a href="${esc(otherTown.href)}">Explore ${esc(otherTown.name)}, about ${otherTown.km} km from the center →</a></p>`
  if (!readings?.length && !regional?.length) return report
  const accounts = readings.map((r) =>
    `<section class="note"><div class="eyebrow">${r.scope === 'local' ? 'Local account' : 'Wider region'} · ${esc(r.place)}</div>
      <h3>${esc(r.title)}</h3><p>${esc(r.vessel)} · ${r.year}</p><p>${esc(r.summary)}</p>
      <p><a href="${esc(r.url)}" rel="noreferrer">${esc(r.publisher)} ↗</a>
      ${r.href ? ' · <a href="' + esc(r.href) + '">Compare the catalog entry →</a>' : ''}</p></section>`,
  )
  const labels = { water: 'Wider waters', departure: 'Departure port', destination: 'Intended destination', account: 'Port reference' }
  const leads = regional.map((r) =>
    `<section class="note"><div class="eyebrow">${labels[r.role] || 'Regional catalog'} · ${esc(r.area)}</div>
      <h3>${esc(r.name)} · ${r.year}</h3><p>${esc(r.basis)}</p><p>${esc(r.question)}</p>
      <p><a href="${esc(r.url)}" rel="noreferrer">${esc(r.publisher)} ↗</a>${r.scan ? ' · ' + source('Inspect a possible match in Lloyd’s returns', r.scan) : ''} · <a href="${esc(r.href)}">Check the catalog entry →</a></p></section>`,
  )
  return report + '<h2>Coastal history</h2><p>Port and regional connections do not establish a wreck location.</p>' +
    accounts.join('') + leads.join('')
}
function areaPage(req, path, d) {
  const { geography: g, scope, records, totalRecords } = d
  const questions = [...(d.discovery?.nearby || []).map((q) => ({ ...q, id: q.question })), ...d.questions]
  const label = g?.towns[0]?.name || g?.waters[0]?.name
  const title = label ? 'Waters near ' + label : 'Search area'
  const coord = scope.lat + '°, ' + scope.lon + '°'
  const intro = totalRecords
    ? count(totalRecords, 'report') +
      ' in overlapping chart squares. Each square covers a broad area, so some wrecks may lie beyond the circle.'
    : 'There are no mapped reports in this circle yet. Local archives could help fill the gap.'
  const wider = d.discovery?.coastal?.wider
  const expand = wider
    ? `<p><a href="${atlas({ ...scope, radiusKm: wider.radiusKm })}">Search ${wider.radiusKm} km · ${count(wider.reports, 'report')} in overlapping squares →</a></p>`
    : ''
  const here = d.studies.map((s) => bySlug.get(s.slug)).filter(Boolean)
  return publicView(
    req,
    path,
    title,
    coord + ' · ' + scope.radiusKm + ' km radius',
    intro,
    expand +
      coastalHistory(d.discovery?.coastal) +
      (here.length ? `<h2>Investigations</h2><div class="grid">${here.map(card).join('')}</div>` : '') +
      (questions.length
        ? `<h2>Local questions</h2>${questions.map((q) => `<a class="entry" href="${atlas(scope, { tab: 'questions', question: q.id })}">${esc(q.prompt)} <span>${q.published ? count(q.published, 'investigation') + ' · ' : ''}Explore →</span></a>`).join('')}`
        : '') +
      (records.length
        ? `<h2>Ship reports</h2>${records.map((r) => `<a class="entry" href="/discover/ship/${esc(r.slug)}">${esc(r.name || 'Unnamed vessel')} <span>${r.year || 'Undated'} →</span></a>`).join('')}`
        : '') +
      (d.next ? `<p><a href="${atlas(scope)}">View all ${totalRecords} reports in the atlas →</a></p>` : ''),
    `<a class="solid" href="${atlas(scope)}">Explore in atlas →</a><button data-near>Choose another place</button>`,
  )
}
function evidence(n, items) {
  const details = [
    n.name,
    n.craft,
    n.event || n.relation || n.predicate || n.dimension || n.outcome,
    n.object || n.verdict,
    n.event_date,
    n.anchor,
    n.archiveLocator,
  ]
    .filter(Boolean)
    .join(' · ')
  const ref = n.url || n.citation || n.archive
  const { scan, text, csv } = readingLinks(ref)
  const links = [n.subject, n.target, n.other, n.lhs, n.rhs]
    .filter(Boolean)
    .map((id) => {
      if (/^w:[a-z0-9-]{1,100}$/.test(id))
        return `<a href="/discover/ship/${id.slice(2)}">Catalog record →</a>`
      const match = items.find((o) => o.id === id)
      return match
        ? `<a href="#item-${esc(id)}">${esc([match.name || match.craft, match.event || match.kind].filter(Boolean).join(' · '))} ↓</a>`
        : ''
    })
    .filter(Boolean)
    .join(' · ')
  return `<section class="note" id="item-${esc(n.id)}"><div class="eyebrow">${esc([n.archiveLocator ? 'Archive lead' : n.documentOnly ? 'Document lead' : n.kind, n.byline, n.archiveLocator ? 'Unverified' : n.documentOnly ? 'Text match only' : n.reviewDecision === 'supersede' ? 'Superseded after review' : n.reviewDecision === 'decline' ? 'Insufficient support' : n.stance === 'supported_correction' ? 'Evidence-backed correction' : n.corrects ? 'Reviewed correction' : n.reviewDecision === 'support' ? 'Supported on review' : n.confidence ? n.confidence.replaceAll('_',' ') + ' · ' + count(n.support, 'matching record') : n.basis === 'reader_reported' ? 'Reported by a reader · unverified' : n.state || n.status].filter(Boolean).join(' · ').replaceAll('_', ' '))}</div>
 ${[details, n.qualification, n.gap ? 'Still needed · ' + n.gap.replaceAll('_', ' ') : null]
   .filter(Boolean)
   .map((v) => `<p>${esc(v)}</p>`)
   .join('')}
 ${links ? `<p>${links}</p>` : ''}${[
   scan && source('Page image', scan),
   ref && source(/^https?:/.test(ref) ? 'View source' : ref, ref),
   text && source('Volume text', text),
   csv && source('Voyage data', csv),
 ]
   .filter(Boolean)
   .join(' · ')}</section>`
}
function questionMap(q) {
  // Only public centroids and grid cells. Never serialize a private search circle.
  const grid = q.place.match(/^grid-(\d+)-(\d+)$/)
  const center = grid ? [(+grid[1] - 360 + 0.5) / 4, (+grid[2] - 720 + 0.5) / 4] : centers.get(q.place)
  return center
    ? `<a class="solid" href="${atlas({ lat: center[0], lon: center[1] }, { tab: 'questions', question: q.question })}">Explore this question →</a>`
    : ''
}

async function recordPage(req, u, read) {
  const question = u.pathname.split('/').at(-1)
  const params = new URLSearchParams(u.searchParams)
  if ([...params.keys()].some((k) => !['subject', 'before'].includes(k))) return unavailable(req, 400)
  const api = '/api/coast/record?question=' + question + (params.size ? '&' + params : '')
  const d = await read(api)
  if (!d) return unavailable(req)
  const c = d.counts
  const focus = (id) => d.url + '?subject=' + id
  const words = (value) => esc(value || '').replaceAll('_', ' ')
  const item = (r, summary = false) => {
    const title = [r.vessel, (r.predicate || r.kind).replaceAll('_', ' '), r.value]
      .filter(Boolean)
      .map(esc)
      .join(' · ')
    const sources = [
      r.scan && source('Page image', r.scan),
      r.citation && source(r.locator || 'Read citation', r.citation),
      r.text && source('Volume text', r.text),
      r.csv && source('Voyage data', r.csv),
      r.compared && source('Compare earlier citation', r.compared),
      r.original && source(r.reference || 'Original observation', r.original),
      r.answers &&
        d.history.some((h) => h.id === r.answers) &&
        '<a href="#item-' + r.answers + '">Original question</a>',
      r.answer &&
        d.history.some((h) => h.id === r.answer) &&
        '<a href="#item-' + r.answer + '">See answer</a>',
      r.otherUrl && `<a href="${esc(r.otherUrl)}">Compare ${esc(r.otherVessel || 'other observation')} →</a>`,
      r.other?.startsWith('w:') && `<a href="/discover/ship/${esc(r.other.slice(2))}">Catalog record</a>`,
      !d.subject && `<a href="${focus(r.subject)}">Trace this evidence →</a>`,
    ].filter(Boolean)
    const status = [
      r.alternatives > 1 && 'Conflicting claims',
      r.reviewDecision === 'supersede' ? 'Superseded after review'
        : r.reviewDecision === 'decline' ? 'Insufficient support'
        : r.stance === 'supported_correction' ? 'Evidence-backed correction'
        : r.corrects ? 'Reviewed correction'
        : r.reviewDecision === 'support' ? 'Supported on review'
        : r.evidence ? words(r.evidence.status) + ' · ' + count(r.evidence.records, 'matching record')
        : r.basis === 'reader_reported' ? 'Unverified date' : words(r.basis),
      words(r.reviewReason),
      !summary &&
        (r.stance === 'supports'
          ? 'Agrees with earlier reading'
          : r.stance === 'alternative'
            ? 'Disagrees with earlier reading'
            : ''),
      !r.explanation && words(r.caution),
      words(r.routing),
      words(r.status),
    ].filter(Boolean)
    const byline = r.contributorHandle ? '<a href="/community.html?profile='+esc(r.contributorHandle)+'">'+esc(r.byline)+'</a>':esc(r.byline)
    const author =
      summary && r.reports > 1
        ? count(r.reports, 'report') +
          ' · ' +
          count(r.sources, 'citation') +
          ' · example from ' +
          byline
        : byline + (r.predecessor ? ' building on ' + esc(r.predecessor) : '')
    return `<section class="note"${summary ? '' : ' id="item-' + r.id + '"'}>
      <div class="eyebrow">${status.join(' · ')}</div><p><strong>${title}</strong></p>
      ${r.explanation ? '<p>Compared with ' + esc(r.comparedValue) + ' · ' + esc(r.explanation) + '</p>' : ''}
      ${r.signals ? '<p>' + r.signals.map(words).join(' · ') + '</p>' : ''}
      ${r.prompt ? '<p>' + esc(r.prompt) + '</p>' : ''}
      <p>${author} · ${new Date(r.created).toISOString().slice(0, 10)}</p>
      <p>${sources.join(' · ')}</p></section>`
  }
  const lines = d.claims.map((r) => item(r, true)).join('')
  const contested = d.claims.find((r) => r.alternatives > 1)
  const lead =
    contested &&
    d.claims.filter((r) => r.subject === contested.subject && r.predicate === contested.predicate)
  const date = (s) =>
    new Date(s + 'T00:00:00Z').toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    })
  const comparison =
    lead && lead.length >= 2 && lead.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.value))
      ? '<h2>Which date fits the ' +
        words(contested.predicate) +
        '?</h2><p>' +
        lead.map((r) => source(date(r.value), r.citation)).join(' or ') +
        '</p><p>' +
        esc(
          lead.find((r) => r.explanation)?.explanation || 'Check whether the dates describe the same event.',
        ) +
        ' Compare the sources before choosing a date.</p>'
      : ''
  const review = d.concerns.map((r) => item(r, true)).join('')
  const related = d.related
    .map(
      (r) =>
        `<p><a href="${esc(r.url)}">${esc([r.name, r.day, r.locality].filter(Boolean).join(' · '))} →</a> · ${esc(r.reason)} for ${esc(r.vessel)}</p>`,
    )
    .join('')
  const questions = d.open
    .filter((r) => comparison || r.subject !== d.nextCheck?.subject || r.prompt !== d.nextCheck?.prompt)
    .map(
      (r) => `<p><a href="${focus(r.subject)}">${esc(r.vessel || 'Observation')}</a> · ${esc(r.prompt)}</p>`,
    )
    .join('')
  const intro = [
    count(c.contributors, 'contributor'),
    count(c.contributions, 'contribution'),
    count(c.citations, 'citation'),
  ].join(' · ')
  if (d.next) params.set('before', d.next)
  return publicView(
    req,
    u.pathname + u.search,
    d.subject ? d.history.find((r) => r.subject === d.subject)?.vessel || d.prompt : d.prompt,
    'Shared investigation',
    intro,
    `<p>These are reported observations. A name match does not establish a ship’s identity or location. Different accounts may repeat a single source.</p>
     ${comparison || (d.nextCheck ? '<h2>What to check next</h2><p>' + esc(d.nextCheck.prompt) + '</p>' : '')}
     ${lines ? '<h2>Reported claims</h2><p>' + count(c.statements, 'claim') + ' · ' + count(c.disputes, 'disputed question') + '</p>' + lines : ''}
     ${review ? '<h2>Challenges and competing interpretations</h2>' + review : ''}
     ${questions ? '<h2>Open questions</h2>' + questions : ''}
     ${related ? '<h2>Possibly related investigations</h2><p>Compare the original records. Different ships can have the same name.</p>' + related : ''}
     <h2>Contribution history</h2><p>Currently shared work, newest first. Dates below the findings show when readers contributed them.</p>
     ${d.history.map((r) => item(r)).join('')}
     ${d.next ? '<p><a href="' + esc(d.url + '?' + params) + '">Older contributions →</a></p>' : ''}`,
    questionMap(d) +
      (d.subject || u.search ? `<a href="${d.url}">All contributions</a>` : '') +
      `<a href="${esc(api)}">Download JSON</a>`,
  )
}

async function shared(req, u, read) {
  const after = u.searchParams.get('after')
  if (after && !/^[a-f0-9]{32}$/.test(after)) return unavailable(req)
  const path = u.pathname
  const d = await read(
    path.replace('/discover/shared', '/api/investigations') + (after ? '?after=' + after : ''),
  )
  if (!d) return unavailable(req)
  const more = d.next ? `<p><a href="${path}?after=${d.next}">Read more →</a></p>` : ''
  if (d.investigations)
    return publicView(
      req,
      path,
      'Community research',
      'Field notes',
      'Investigations with public contributions.',
      d.investigations
        .map(
          (q) =>
            `<a class="entry" href="/discover/shared/${q.id}">${esc(q.prompt)} <span>${esc(q.byline)} →</span></a>`,
        )
        .join('') + more || '<p>No published contributions here yet.</p>',
      '<a class="solid" href="/atlas.html">Start in the atlas →</a>',
    )
  const items = [...d.notes, ...d.items, ...d.identities, ...d.references]
  const render = (n) => evidence(n, items)
  const q = d.investigation
  const map = questionMap(q) + `<a href="/discover/record/${esc(q.question)}">All contributors →</a>`
  return publicView(
    req,
    path,
    q.prompt,
    'Community investigation',
    [q.byline, count(q.contributions, 'contribution')].join(' · '),
    [...d.notes, ...d.items, ...d.identities].map(render).join('') +
      more +
      (d.references.length ? '<h2>Cited observations</h2>' + d.references.map(render).join('') : ''),
    map + '<a href="/discover/shared">View community research →</a>',
  )
}
export async function stories(req, env, read) {
  const u = new URL(req.url),
    path = u.pathname
  if (path === '/discover' || path === '/discover/') return collection(req, u)
  if (path === '/discover/sitemap.xml') {
    const xml = ['/discover', ...studies.map(storyPath)]
      .map((p) => '<url><loc>https://everylostship.com' + p + '</loc></url>')
      .join('')
    return new Response(
      req.method === 'HEAD'
        ? null
        : `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${xml}</urlset>`,
      { headers: { 'content-type': 'application/xml', 'cache-control': 'public, max-age=3600' } },
    )
  }
  if (path === '/discover/random') {
    const pool = u.searchParams.get('show') === 'open' ? studies.filter((s) => s.outcome !== 'supported') : studies
    return new Response(null, {
      status: 302,
      headers: {
        location: storyPath(pool[Math.floor(Math.random() * pool.length)]),
        'cache-control': 'no-store',
      },
    })
  }
  if (/^\/discover\/shared(\/[a-f0-9]{32})?$/.test(path)) return shared(req, u, read)
  if (/^\/discover\/record\/[a-z0-9-]{1,90}$/.test(path)) return recordPage(req, u, read)
  if (path === '/discover/area') {
    const keys = ['lat', 'lon', 'radiusKm']
    if (
      u.searchParams.size !== 3 ||
      keys.some((k) => !/^[-]?\d{1,3}(\.\d{1,6})?$/.test(u.searchParams.get(k))) ||
      Math.abs(+u.searchParams.get('lat')) > 85
    )
      return unavailable(req, 400)
    const query = new URLSearchParams(keys.map((k) => [k, u.searchParams.get(k)]))
    const d = await read('/api/atlas?' + query)
    return d ? areaPage(req, path + '?' + query, d) : unavailable(req, 400)
  }
  const slug = path.match(/^\/discover\/ship\/([a-z0-9-]{1,100})$/)?.[1]
  if (slug) {
    const d = await read('/api/wrecks/' + slug)
    if (!d) return unavailable(req)
    const cell = await env.CATALOG.prepare('SELECT y,x FROM atlas WHERE slug=? ORDER BY y,x LIMIT 1')
      .bind(slug)
      .first()
    const scope = cell && { lat: cell.y / 4 + 0.125, lon: cell.x / 4 + 0.125 }
    const s = bySlug.get(slug)
    return publicView(
      req,
      path,
      d.name || 'Unnamed vessel',
      [d.year, d.kind, d.region].filter(Boolean).join(' · ') || 'Catalog report',
      d.question || 'Compare the original reports.',
      (s
        ? `<a class="entry" href="${storyPath(s)}">${esc(s.title)} <span>Read investigation →</span></a>`
        : '') +
        '<h2>Original records</h2>' +
        (d.sources || [])
          .map(
            (r) =>
              `<section class="note"><h3>${esc([r.date, r.flag, r.type, r.cause].filter(Boolean).join(' · ').replaceAll('_', ' '))}</h3><p>${esc(r.description)}</p>${source('View source', r.link || r.url)}</section>`,
          )
          .join(''),
      (cell ? `<a class="solid" href="${atlas(scope, { ship: slug })}">View in atlas →</a>` : '') +
        `<a href="/wrecks/${slug}">Full catalog entry →</a>`,
    )
  }
  const s = bySlug.get(path.slice('/discover/'.length))
  return s ? story(req, s) : unavailable(req)
}
