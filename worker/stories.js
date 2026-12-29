import { readingLinks } from './source-links.js'
import { investigations } from './questions.js'
import { centers } from './geometry.js'
import areas from './story-areas.json' with { type: 'json' }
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
const studies = [...investigations.values()]
const storyPath = (s) => '/wrecks/' + s.slug + '#study'
const count = (n, noun) => n.toLocaleString('en-US') + ' ' + noun + (n === 1 ? '' : 's')
const art = `<img class="vessel" alt="" src="/atlas/boat.webp"><svg class="trail" aria-hidden="true" viewBox="0 0 410 170" fill="none"><path d="M405 142C300 162 212 141 223 94C235 40 312 99 226 113Q145 126 111 77T23 25" stroke="#164350" stroke-dasharray="6 7" stroke-width="2.4" stroke-linecap="round"/><path d="M9 12L33 37M32 9L11 38" stroke="#ac361e" stroke-width="6" stroke-linecap="round"/></svg>`
function icon(path) {
  return `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
}
const locate = icon('M12 2v4m0 12v4M2 12h4m12 0h4M12 4a8 8 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0')
const search = icon('M10 3a7 7 0 1 0 .01 0M15 15l6 6')
const shareIcon = icon('M5 10H3v11h18V10h-2M12 15V2m-5 5 5-5 5 5')
const nav = `<header><div class="wrap bar"><a class="brand" href="/"><img src="/mark.svg" width="42" height="42" alt="">Every Lost Ship</a><nav><a href="/atlas.html">Map</a><a href="/investigations/">Stories</a><a href="/community.html">Findings</a></nav><a class="outline" href="/donate">Help with research</a></div></header>`
const footer = `<footer><div class="wrap bar"><a class="brand" href="/"><img src="/mark.svg" width="30" height="30" alt="">Every Lost Ship</a><a href="/wrecks">Search ships</a><a href="/data/world/index.json">Map sources</a><a href="/atlas.html#logbook">My logbook</a></div></footer>
<dialog aria-labelledby="nearTitle" id="near"><form method="dialog"><button aria-label="Close">×</button></form><h2 id="nearTitle">Explore a place</h2><p>Find reports and open questions within 25 km of a town or stretch of water.</p>
<label class="search">${search}<input id="town" type="search" placeholder="Try Cocoa Beach or Cornwall" aria-label="Place name" maxlength="80" autocomplete="off"></label><div id="matches" aria-live="polite"></div>
<button class="solid" id="locate">${locate} Use my location</button><small>We round your location to the nearest tenth of a degree before opening the area. The center will be visible in its link.</small></dialog>
<dialog id="copy" aria-labelledby="copyTitle"><form method="dialog"><button aria-label="Close">×</button></form><h2 id="copyTitle">Copy this link</h2><input aria-label="Public URL" readonly></dialog><div role="status" id="toast"></div>`
const share = `<button class="outline" id="share">${shareIcon} Share</button>`
function page(req, { title, description, path, body, status = 200 }) {
  const u = new URL(req.url)
  const origin = ['localhost', '127.0.0.1'].includes(u.hostname) ? u.origin : 'https://everylostship.com'
  const href = esc(origin + path)
  const og = origin + '/stories/atlas.jpg'
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${esc(title)} · Every Lost Ship</title><meta name="description" content="${esc(description)}">
 <link rel="canonical" href="${href}"><meta property="og:url" content="${href}"><meta property="og:type" content="website">
 <meta property="og:site_name" content="Every Lost Ship"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
 <meta property="og:image" content="${og}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Every Lost Ship illustrated atlas"><meta name="twitter:card" content="summary_large_image">
 <link rel="icon" href="/mark.svg"><link rel="preload" href="/atlas/f4.ttf" as="font" type="font/ttf" crossorigin><link rel="stylesheet" href="/stories/read.css"><script src="/welcome/count.js" defer></script><script src="/stories/read.js" defer></script></head>
 <body>${nav}<main>${body}</main>${footer}</body></html>`
  return new Response(req.method === 'HEAD' ? null : html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy':
        "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex',
    },
  })
}
function card(s, i) {
  return `<a class="card" href="${storyPath(s)}"><div class="plate"><img width="640" height="336" loading="${i < 3 ? 'eager' : 'lazy'}" src="/stories/${s.slug}.webp" alt=""><span>${s.year}</span></div>
 <div class="copy"><div class="eyebrow">${esc(areas[s.slug].region)}</div><h3>${esc(notes[s.slug]?.[0] || s.question)}</h3><div class="stat"><b class="${s.outcome}">${statuses[s.outcome]}</b>${count(s.links.length, 'source')}</div></div></a>`
}
function atlas({ lat, lon, radiusKm = 25 }, more = {}) {
  return '/atlas.html?' + esc(new URLSearchParams({ lat, lon, radiusKm, ...more }))
}
function source(label, url) {
  if (!/^https?:\/\/[^\s]+$/i.test(url)) return esc(label)
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer nofollow">${esc(label)} ↗</a>`
}
const back = `<a href="/wrecks" class="back">← Search ships</a>`
function unavailable(req, status = 404) {
  const title =
    status === 404
      ? 'This page is unavailable'
      : status === 400
        ? 'Invalid search area'
        : 'Could not load this page'
  return page(req, {
    path: '/wrecks',
    title,
    status,
    description: title,
    body: `<section class="wrap simple"><h1>${title}</h1><p>${status === 404 ? 'This link may be incorrect or the investigation may have been withdrawn.' : status === 400 ? 'Choose a center on the map and a radius from 1 to 250 km.' : 'Please try again later.'}</p>${back}</section>`,
  })
}
function publicView(req, path, title, kicker, description, contents, actions = '') {
  return page(req, {
    path,
    title,
    description,
    body: `<article class="wrap simple"><div class="bar">${back}${share}</div>
 <div class="sea-intro"><div class="vignette" aria-hidden="true">${art}</div><div class="eyebrow">${esc(kicker)}</div><h1>${esc(title)}</h1><p class="lead">${esc(description)}</p><div class="buttons">${actions}</div></div>${contents}</article>`,
  })
}
function coastalHistory({ account, mapped, readings, regional, otherTown, archive, navigation, wider, outside } = {}) {
  const comparison = mapped?.source
  let report = mapped
    ? `<h2>Research question</h2><a class="entry" href="/discover/ship/${esc(mapped.slug)}">${esc(mapped.question)} <span>Read the report →</span></a>`
    : ''
  if (comparison)
    report += `<section class="note"><p>${esc(comparison.summary)}</p>
      <p>${source(comparison.publisher, comparison.url)}${comparison.also ? ' · ' + source(comparison.credit, comparison.also) : ''}</p></section>`
  if (account)
    report += `<section class="note"><div class="eyebrow">${esc(account.label)} · ${esc(account.date)}</div>
      <h2>${esc(account.ship)}</h2><h3>${esc(account.place)}</h3><p>${esc(account.summary)}</p>
      <p>The circle includes the place named in this source. The incident may have been farther away.</p>
      <p>${source(account.title + ' · ' + account.publisher, account.url)}<br>${esc(account.locator)}</p></section>`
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
      <h3>${esc(r.name)} · ${r.year}</h3><p>${esc(r.basis)}</p>
      ${r.notice && !r.notice.url ? '<p>Library reference from the list. Check the vessel and port in this issue.</p><p>' + esc(r.notice.label) + '</p>'
        : r.notice ? '<p>The list cites this issue. Check the vessel and port in the original. Library access may be needed.</p><p>' + source(r.notice.label, r.notice.url) + '</p>'
        : r.loss ? '<p>' + esc(r.loss.detail) + '</p><p>' + source(r.loss.label, r.loss.url) + '</p>'
        : '<p>' + esc(r.question) + '</p>'}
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
  const here = d.studies.map((s) => investigations.get(s.slug)).filter(Boolean)
  return publicView(
    req,
    path,
    title,
    coord + ' · ' + scope.radiusKm + ' km radius',
    intro,
    expand +
      coastalHistory(d.discovery?.coastal) +
      (here.length ? `<h2>Ship histories</h2><div class="grid">${here.map(card).join('')}</div>` : '') +
      (questions.length
        ? `<h2>Local questions</h2>${questions.map((q) => `<a class="entry" href="${atlas(scope, { tab: 'questions', question: q.id })}">${esc(q.prompt)} <span>${q.published ? count(q.published, 'investigation') + ' · ' : ''}Explore →</span></a>`).join('')}`
        : '') +
      (records.length
        ? `<h2>Ship reports</h2>${records.map((r) => `<a class="entry" href="/wrecks/${esc(r.slug)}">${esc(r.name || 'Unnamed vessel')} <span>${r.year || 'Undated'} →</span></a>`).join('')}`
        : '') +
      (d.next ? `<p><a href="${atlas(scope)}">View all ${totalRecords} reports in the atlas →</a></p>` : ''),
    `<a class="solid" href="${atlas(scope)}">View on map →</a><button data-near>Choose another place</button>`,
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
        return `<a href="/wrecks/${id.slice(2)}">Catalog record →</a>`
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
      r.other?.startsWith('w:') && `<a href="/wrecks/${esc(r.other.slice(2))}">Catalog record</a>`,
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
  if (path === '/discover/shared' || path === '/discover/shared/')
    return moved('/community.html?view=expeditions' + (after ? '&after=' + after : ''))
  const d = await read(
    path.replace('/discover/shared', '/api/investigations') + (after ? '?after=' + after : ''),
  )
  if (!d) return unavailable(req)
  const more = d.next ? `<p><a href="${path}?after=${d.next}">Read more →</a></p>` : ''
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
    map + '<a href="/community.html?view=expeditions">View community research →</a>',
  )
}
// Keep legacy links usable without forwarding arbitrary URL parameters to a new surface.
function moved(location) {
  return new Response(null, { status: 308, headers: { location, 'cache-control': 'no-store' } })
}

export async function stories(req, env, read) {
  const u = new URL(req.url)
  const { pathname: path, searchParams } = u
  const show = searchParams.get('show')
  const filtered = ['open', 'conflict', 'supported'].includes(show)
  if (path === '/discover' || path === '/discover/') {
    const target = new URLSearchParams({ view: 'cases' })
    const q = searchParams.get('q')?.trim().slice(0, 100)
    const page = searchParams.get('page')
    if (filtered) target.set('show', show)
    if (q) target.set('q', q)
    if (/^[1-9]\d{0,2}$/.test(page)) target.set('page', page)
    return moved('/wrecks?' + target)
  }
  if (path === '/discover/sitemap.xml') {
    const xml = studies
      .map((s) => '<url><loc>https://everylostship.com/wrecks/' + s.slug + '</loc></url>')
      .join('')
    return new Response(
      req.method === 'HEAD'
        ? null
        : `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${xml}</urlset>`,
      { headers: { 'content-type': 'application/xml', 'cache-control': 'public, max-age=3600' } },
    )
  }
  if (path === '/discover/random') {
    const pool = filtered
      ? studies.filter((s) => (show === 'open' ? s.outcome !== 'supported' : s.outcome === show))
      : studies
    return new Response(null, {
      status: 302,
      headers: {
        location: storyPath(pool[Math.floor(Math.random() * pool.length)]),
        'cache-control': 'no-store',
      },
    })
  }
  if (/^\/discover\/shared(?:\/(?:[a-f0-9]{32})?)?$/.test(path)) return shared(req, u, read)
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
  if (slug) return moved('/wrecks/' + slug)
  const study = investigations.get(path.slice('/discover/'.length))
  return study ? moved(storyPath(study)) : unavailable(req)
}
