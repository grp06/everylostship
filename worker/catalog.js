import { historyFor } from './histories/store.js'
import { discoveryHistory } from './discovery/history.js'
import { shipDiscovery, shipStates } from './discovery/state.js'
import { evidenceFor } from './campaign-brief.js'
import { notes as studyNotes } from './story-notes.js'
import studyAreas from './story-areas.json' with { type: 'json' }
import { renderHistory, missionForm } from './histories/profile.js'
import { reader, readerPaths, readingBySlug } from './reader.js'
import { libraryPage as renderLibrary } from './directory.js'
import experiment from '../research/prospective/results.json' with { type: 'json' }
import { institutions, reportLinks } from './institutions.js'
import { casesForSlug } from '../public/connections.js'
import { studies } from '../public/cases.js'
import { attempts, pastSearches, claimTable } from './history.js'
import { brief, investigations, leads, paired, reviewed } from './questions.js'
import regions from '../catalog/regions.json' with { type: 'json' }
import redirects from '../catalog/redirects.json' with { type: 'json' }
import { publishedEvidence } from './donate/publish.js'
import { shipImpact } from './impact/ledger.js'
import { panel } from './impact/page.js'
import { features, record, search, block, comparisonPage, fold } from './library.js'
import { entries, hrefFor, listProposals, getProposal } from './contribute.js'
import { cases, fields, gaps } from '../public/cases.js'
import { form } from './form.js'
import collections from '../catalog/manifest.json' with { type: 'json' }
import counts from '../catalog/counts.json' with { type: 'json' }
import downloads from '../public/data/index.json' with { type: 'json' }

const origin = 'https://everylostship.com'
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const num = (n) => n.toLocaleString('en-US')
const allFeatures = [...features.values()]
const regionName = (name) => (name === 'French waters' ? 'France' : name)
const area = (name) => regions.find((r) => r[1] === regionName(name))
const info = (src) => collections[src]?.title || 'Historical record'
const label = (row) => [row.name, row.year].filter(Boolean).join(' · ')
const flagNames = {
  UKGBI: 'United Kingdom of Great Britain and Ireland',
  UK: 'United Kingdom',
  GB: 'United Kingdom',
  US: 'United States',
  DE: 'Germany',
  NO: 'Norway',
  NL: 'Netherlands',
  CA: 'Canada',
  IE: 'Ireland',
  FR: 'France',
  IT: 'Italy',
  PA: 'Panama',
  AU: 'Australia',
  JP: 'Japan',
  SE: 'Sweden',
  DK: 'Denmark',
  ES: 'Spain',
  GR: 'Greece',
}
const more = (url, txt) => '<a class="cat-link" href="' + esc(url) + '">' + esc(txt) + ' →</a>'
const ext = (url, txt) => '<a href="' + esc(url) + '" rel="noreferrer">' + esc(txt) + ' ↗</a>'
const join = (items) => items.filter(Boolean).map(esc).join(' · ')
const heading = (kicker, title, txt = '') =>
  '<div class="eyebrow">' +
  esc(kicker) +
  '</div><h1>' +
  esc(title) +
  '</h1>' +
  (txt ? '<p class="lede">' + esc(txt) + '</p>' : '')
const list = (items) => '<div class="directory">' + items.join('') + '</div>'
function item(url, name, details, aside = '') {
  return (
    '<a class="cat-item" href="' +
    esc(url) +
    '"><strong>' +
    esc(name) +
    '</strong><span>' +
    esc(details) +
    '</span><small>' +
    esc(aside) +
    '</small><b aria-hidden="true">→</b></a>'
  )
}
const titleRow = (x) =>
  x.caseId
    ? item(
        x.url,
        [x.candidate, x.name].filter(Boolean).join(' · '),
        x.candidate ? 'Possible identification' : 'Open investigation',
        x.year,
      )
    : item(
        '/wrecks/' + x.slug,
        x.name,
        [
          x.study ? 'Archive study' : leads.has(x.slug) ? 'Conflicting records' : '',
          x.kind,
          x.region || info(x.source),
        ]
          .filter(Boolean)
          .join(' · '),
        x.date || x.year || 'Undated',
      )
const areaLink = (r) => '/regions/' + r[0]
const add = more('/contribute?ship=new', 'Add a missing ship')
const keyFor = (s) => 'w:' + s
const css = '/style.css?v=6'
function response(req, body, type, cache = 'private, no-store', status = 200) {
  return new Response(req.method === 'HEAD' ? null : body, {
    status,
    headers: {
      'content-type': type + '; charset=utf-8',
      'cache-control': cache,
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'content-security-policy':
        "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    },
  })
}
function html(
  req,
  title,
  desc,
  body,
  { index = true, canonical, staticPage = false, parent, contribute = false, history = false, plate } = {},
) {
  const path = canonical || new URL(req.url).pathname
  const crumbs = [['/', 'Every Lost Ship'], ...(parent ? [parent] : []), [path, title]]
  const structured = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map(([url, name], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: origin + url,
    })),
  }).replace(/</g, '\\u003c')
  return response(
    req,
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>${esc(title)} · Every Lost Ship</title><meta name="description" content="${esc(desc)}">
 <meta property="og:title" content="${esc(title)} · Every Lost Ship"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${origin}${esc(plate || '/clipper.png')}">
 ${index ? '<link rel="canonical" href="' + esc(origin + path) + '"><script type="application/ld+json">' + structured + '</script>' : '<meta name="robots" content="noindex,follow">'}
 <link rel="alternate" type="application/atom+xml" title="New findings" href="/findings.atom"><link rel="stylesheet" href="${css}"><link rel="stylesheet" href="/catalog.css?v=5"><link rel="icon" href="/mark.svg">
 ${plate ? '<script src="/welcome/count.js" defer></script>' : ''}
 ${history ? '<link rel="stylesheet" href="/histories/profile.css?v=3">' : ''}
 ${contribute ? '<link rel="stylesheet" href="/contribute.css?v=3"><script type="module" src="/contribute.js?v=5"></script>' : ''}</head><body>
 <header><a class="brand" href="/"><img src="/mark.svg" alt="" width="37" height="37">Every Lost Ship</a>
 <nav><a href="/atlas.html">Map</a><a href="/investigations/">Stories</a><a href="/community.html">Findings</a></nav><a class="log" href="/donate">Help with research</a></header>
 <main class="${contribute ? '' : 'catalog'}">${body}</main>
 <footer><a class="brand" href="/"><img src="/mark.svg" alt="" width="27" height="27">Every Lost Ship</a><a href="/atlas.html#logbook">My logbook</a><a href="/contribute">Add evidence</a><a href="/sources">Sources &amp; data</a><a href="/institutions">For archives</a><a href="/wrecks">Ship catalog</a><a href="/library">Research library</a><a href="https://github.com/grp06/everylostship">GitHub ↗</a></footer>
 </body></html>`,
    'text/html',
    staticPage ? 'public, max-age=300, s-maxage=3600' : 'private, no-store',
  )
}
const missing = (req) =>
  response(req, 'Page unavailable. <a href="/wrecks">Search the catalog</a>', 'text/html', 'no-store', 404)
const json = (req, d, status = 200) =>
  response(req, JSON.stringify(d), 'application/json', 'no-store', status)
export const libraryPage = (req, env, digest) => renderLibrary(req, env, digest, html, json)
const query = (q, region) =>
  `<form action="/wrecks" class="lookup" role="search"><input name="q" aria-label="Ship name or year" placeholder="Ship name or year" maxlength="90" value="${esc(q)}"><select name="region" aria-label="Region"><option value="">All regions</option>${regions.map(([key, name]) => '<option value="' + key + '"' + (region === name ? ' selected' : '') + '>' + name + '</option>').join('')}</select><button type="submit">Search</button></form>`
function directory(req) {
  const description =
    'Explore shipwrecks by region. See the historical records behind each loss and which questions are still open.'
  return html(
    req,
    'Shipwrecks by region',
    description,
    heading(
      'Browse the catalog',
      'Shipwrecks by region',
      'These are broad areas, including nearby waters. We have a region for ' +
        num(counts.total - counts.regions['']) +
        ' records. Search the whole catalog for the rest.',
    ) +
      list(
        regions.map((r) =>
          item(
            areaLink(r),
            r[1],
            r[2].split('.')[0] + '.',
            num(counts.regions[r[1] === 'France' ? 'French waters' : r[1]] || 0) + ' entries',
          ),
        ),
      ) +
      more('/wrecks', 'Search all records'),
    { staticPage: true },
  )
}

function parseQuery(params) {
  let raw = (params.get('q') || '').trim()
  let year = params.get('year') || ''
  const place = params.get('region') || ''
  const after = params.get('after') || ''
  let r = regions.find(
    ([id, name]) => place.toLowerCase() === id || place.toLowerCase() === name.toLowerCase(),
  )
  if (!place && raw) r = regions.find(([id, name]) => name.toLowerCase() === raw.toLowerCase())
  if (r && !place) raw = ''
  if (!year) {
    const m = raw.match(/(?:^|\s)([12]\d{3})$/)
    if (m) {
      year = m[1]
      raw = raw.slice(0, m.index)
    }
  }
  if (
    raw.length > 90 ||
    (raw && !fold(raw)) ||
    (year && !/^\d{4}$/.test(year)) ||
    (place && !r) ||
    after.length > 240 ||
    (after && !/^~?[\p{L}\p{N} ]+![a-z0-9-]+$/u.test(after))
  )
    return null
  return { q: raw, year: year ? Number(year) : null, region: r?.[1] || '', after }
}
function next(params, cursor, path = '/wrecks') {
  if (!cursor) return ''
  const p = new URLSearchParams(params)
  p.set('after', cursor)
  return more(path + '?' + p.toString(), 'Next records')
}
async function browse(req, env, u, api = false) {
  const researchCases = more('/wrecks?view=cases', 'Research cases')
  if (!api && u.searchParams.get('view') === 'histories') {
    const title = 'Ship histories'
    const desc = 'Find a ship by name, place or year. Choose a question for your agent to research.'
    return html(
      req,
      title,
      desc,
      heading('Ship catalog', title, desc) +
        `<div class="routes">${more('/wrecks', 'All records')}${researchCases}</div>
        <section id="browse" aria-label="Find a ship or research task">
          <div class="lookup lead-filters" role="search" id="filters" hidden>
            <input type="search" id="search" aria-label="Ship, region or year" placeholder="Ship, region or year" maxlength="150">
            <select id="task" aria-label="Research task">
              <option value="">All histories</option>
              <option value="lead">Featured leads</option>
              <option value="identity">Ship identity</option>
              <option value="voyage">Last voyage</option>
              <option value="incident">Loss account</option>
            </select>
            <button id="random">Random task</button>
          </div>
          <div class="routes">
            <span id="summary" role="status" tabindex="-1">Opening ship histories…</span>
            <button class="mini" id="clear" hidden>Clear filters</button>
          </div>
          <noscript>Search the <a href="/wrecks">full catalog</a> without JavaScript.</noscript>
          <div class="directory" id="results"></div>
          <div class="routes" id="pagination" role="group" aria-label="Search results" hidden>
            <button class="mini" id="prev">Previous</button>
            <span id="position"></span>
            <button class="mini" id="next">Next</button>
          </div>
        </section>
        <script type="module" src="/histories/browse.js?v=2"></script>`,
      { index: false },
    )
  }
  const args = parseQuery(u.searchParams)
  if (!args) return api ? json(req, { error: 'Check name, year, region or cursor.' }, 400) : missing(req)
  const { q, region, year, after } = args
  const empty = !q && !region && !year && !after
  const data = empty && !api ? null : await search(env, { ...args, includeCases: true })
  if (api) return json(req, data)
  const title = empty ? 'Search shipwrecks' : 'Search results'
  const lead = empty ? num(counts.total) + ' catalog entries. Some ships appear in several archives.' : null
  const regionsLink = more('/regions', 'Browse by region')
  const term = [q, year].filter(Boolean).join(' ')
  const histories = new URLSearchParams({ view: 'histories' })
  if (term || region) histories.set('q', [term, region].filter(Boolean).join(' '))
  const headings = heading('Every Lost Ship', title, lead) +
    '<div class="routes">' + more('/wrecks?' + histories, 'Ship histories') + researchCases + '</div>' +
    query(term, region)
  const letters = 'abcdefghijklmnopqrstuvwxyz'
    .split('')
    .map((letter) => '<a href="/wrecks?q=' + letter + '">' + letter.toUpperCase() + '</a>')
    .join('')
  const picks = empty
    ? '<div class="alphabet">' +
      letters +
      '</div><p class="routes">' +
      regionsLink +
      more('/comparisons', 'Compare historical records') +
      more('/proposals', 'New submissions') +
      '</p><h2>Stories from the archives</h2>' +
      list(allFeatures.map(titleRow))
    : ''
  const proposals =
    !empty && !after
      ? (
          await env.DB.prepare(
            "SELECT ship,name,year,region FROM proposals WHERE (?='' OR instr(lower(name),lower(?))>0) AND (? IS NULL OR year=?) AND (?='' OR region=?) ORDER BY finished DESC LIMIT 8",
          )
            .bind(q, q, year, year, region, region)
            .all()
        ).results
      : []
  const proposed = proposals.length
    ? '<h2>Proposed losses</h2>' + list(proposals.map((x) => item(hrefFor(x.ship), x.name, x.region, x.year)))
    : ''
  const result = empty
    ? ''
    : data.items.length
      ? list(data.items.map(titleRow)) + next(u.searchParams, data.after)
      : proposed
        ? ''
        : '<h2>No matches here</h2><p>Try the first few letters, remove the year or search all regions. Many entries have no date or location.</p>'
  return html(
    req,
    title,
    'Search by ship name, year or region. Compare accounts of historical losses and add a missing ship.',
    headings +
      picks +
      result +
      proposed +
      '<p class="routes">' +
      add +
      more('/sources', 'See our coverage') +
      '</p>',
    { index: empty, staticPage: empty },
  )
}
async function regionPage(req, env, u, r) {
  const picks = allFeatures.filter((x) => regionName(x.region) === r[1])
  const title =
    r[1] === 'Great Lakes'
      ? 'Great Lakes shipwrecks'
      : 'Shipwrecks in ' + (r[1] === 'France' ? 'French waters' : r[1])
  const source =
    r[0] === 'great-lakes'
      ? '<p>' + ext('https://www.shipwreck.info/swayze', 'Great Lakes Shipwreck File') + '</p>'
      : ''
  const data = await search(env, { region: r[1] })
  const extra = data.items.filter((x) => !features.has(x.slug))
  const p = new URLSearchParams({ region: r[0] })
  return html(
    req,
    title,
    r[2],
    heading('Regional collection', title, r[2]) +
      source +
      query('', r[1]) +
      more('/?area=' + encodeURIComponent(r[1]) + '#search', 'Research this region') +
      (picks.length ? '<h2>Featured losses</h2>' + list(picks.map(titleRow)) : '') +
      (extra.length ? '<h2>From the register</h2>' + list(extra.map(titleRow)) + next(p, data.after) : '') +
      '<p class="routes">' +
      more('/regions', 'All regions') +
      more('/sources', 'Sources and coverage') +
      '</p>',
    { parent: ['/regions', 'Regions'], staticPage: true },
  )
}
function dateText(value) {
  if (!value || value.length <= 4) return value
  const [year, month, day] = value.split('-')
  return [
    day && Number(day),
    'January February March April May June July August September October November December'.split(' ')[
      Number(month) - 1
    ],
    year,
  ]
    .filter(Boolean)
    .join(' ')
}
function sourceRow(src, slug) {
  const m = collections[src.id]
  if (!m) return ''
  const url = src.link || m.url
  const guide = src.link
    ? ''
    : '<br><small>In the ' +
      esc(m.edition) +
      ' collection, look up “' +
      esc(src.name) +
      '”' +
      (src.date ? ' under ' + esc(dateText(src.date)) : '') +
      '.</small>'
  const bits = [
    src.type,
    src.cause && 'Incident · ' + src.cause,
    src.flag && 'Flag · ' + (flagNames[src.flag] || src.flag),
    src.status && 'Register note · ' + src.status,
  ]
  return `<div class="citation"><div><span class="small">${esc(dateText(src.date) || 'Undated')}</span><strong>${esc(src.name)}</strong>${join(bits)}${src.description ? '<p>' + esc(src.description) + '</p>' : ''}</div>
 <div>${ext(url, m.title)}${guide}<br><a class="quiet" href="/sources#${esc(src.id)}">${esc(m.license)} · Credits</a>
 ${slug ? '<br>' + more('/wrecks/' + slug, 'View separate entry') : ''}</div></div>`
}
function evidence(e) {
  const response = '/contribute?ship=' + encodeURIComponent(e.ship) + '&target=' + e.id
  const related = e.related ? '<p>' + more(hrefFor(e.related), 'Proposed connection') + '</p>' : ''
  return `<article class="finding" id="finding-${e.id}"><div class="small">${e.verdict === 'challenges' ? 'Challenge' : e.verdict === 'supports' ? 'Supporting clue' : 'Lead'} · ${esc(new Date(e.finished).toISOString().slice(0, 10))}</div>
 <h3>${esc(fields[e.field])} · ${esc(e.val)}</h3>
 <p>${ext(e.record, e.archive)} mentions “${esc(e.val)}” and “${esc(e.anchor)}” together. ${esc(gaps[e.gap])}.</p>${related}
 <p class="quiet">Contributed by ${e.github ? '<a href="/#researcher/' + esc(e.github) + '">@' + esc(e.github) + '</a>' : esc(e.alias)} · <a href="/finding/${e.id}">Permalink</a>${e.predecessor ? ' · <a href="/finding/' + e.predecessor + '">Earlier clue</a>' : ''}</p>
 <div class="routes">${more(response, 'Add evidence')}${more(response + '&verdict=challenges', 'Challenge')}</div></article>`
}
function contribute(ship, question, status = 'open', outcome, missions = '', anchor = 'research') {
  const link = '/contribute?ship=' + encodeURIComponent(ship)
  const label = status !== 'open' ? 'Keep investigating' : outcome === 'supported' ? 'Check our reading' : 'Open question'
  const [prompt, hint] = question.split(/(?<=\?)\s+(?=[^?]+$)/)
  const guest = ship.startsWith('w:')
  const href = guest ? '/donate?target=ship/' + ship.slice(2) : link + '&mode=agent'
  return `<section class="open-question" id="${anchor}">
    ${missions || `<div class="eyebrow">${label}</div><h2>${esc(prompt)}</h2>
    <a class="cta" href="${esc(href)}">${guest ? 'Help check this with AI' : 'Send your agent'} →</a>`}
    ${guest ? '<p class="quiet">Use your own AI agent for up to 15 minutes. No sign-in needed.</p>' : ''}
    <details><summary>Already have evidence?</summary>
      ${hint && !missions ? '<p>' + esc(hint) + '</p>' : ''}
      <div class="routes">${more(link, 'Add evidence')}${more(link + '&verdict=challenges', 'Suggest a correction')}${more(link + '&mode=link', 'Link two records')}</div>
    </details>
  </section>`
}

function communityEvidence(rows) {
  return rows.length ? '<section><h2>Community research</h2><p>Each archive contains the quoted terms. A text match alone can’t establish an identity.</p>' + rows.map(evidence).join('') + '</section>' : ''
}
const outcomes = {
  supported: 'Supported by the evidence',
  conflict: 'Conflicting accounts',
  partial: 'Partly answered',
  inconclusive: 'Still open',
}

function researchPage(req) {
  const trials = [...investigations.values()]
  const desc =
    'We checked ' +
    trials.length +
    ' losses from 1976 to 1985 against the archives. Follow the sources or help resolve a disagreement.'
  const groups = Object.entries(outcomes).map(([key, label]) => ({
    key,
    label,
    rows: trials.filter((t) => t.outcome === key),
  }))
  return html(
    req,
    'Shipwreck research, 1976 to 1985',
    desc,
    heading('Every Lost Ship · Archive study', 'What the records missed', desc) +
      '<div class="routes">' +
      more('/experiment', 'The blind study') +
      more('/leads', 'Help check the records') +
      '</div><div class="routes">' +
      groups.map(({ key, label, rows }) => more('#' + key, rows.length + ' · ' + label)).join('') +
      '</div>' +
      '<section><h2>Two dates, one collision</h2><p>Yellowstone collided with Ibn Batouta on June 12. They stayed locked together overnight. Yellowstone sank on June 13, after the ships came apart.</p>' +
      more('/wrecks/yellowstone-1978-e6afd358075f', 'Read the court opinion and casualty return') +
      '<p class="quiet">Five AI research agents checked 20 named ships each. Most already had two matching records. These are project notes. A single source can support an answer, and some questions remain open.</p>' +
      ext('https://github.com/grp06/everylostship/blob/main/research/TRIAL.md', 'How we ran the study') +
      '</section>' +
      groups
        .map(
          ({ key, label, rows }) =>
            '<section id="' +
            key +
            '"><h2>' +
            label +
            '</h2>' +
            list(rows.map((x) => item('/wrecks/' + x.slug, x.name, x.question, x.year))) +
            '</section>',
        )
        .join(''),
    { staticPage: true },
  )
}
function report(study) {
  const { slug, outcome, question, links } = study
  const [title = question, , next] = studyNotes[slug] || []
  const { lat, lon, region } = studyAreas[slug]
  const map = '/atlas.html?' + new URLSearchParams({ lat, lon, radiusKm: 25, study: slug })
  return `<section id="study" class="ship-study">
    <div><div class="small">${outcomes[outcome]}</div><h2>${esc(title)}</h2>
    <p>${esc(study.summary)}</p>
    ${next ? '<p><strong>Next step</strong> ' + esc(next) + '</p>' : ''}
    <div class="routes">${links.map(([label, url]) => ext(url, label)).join('')}</div>
    ${more('/research', 'About the archive study')}</div>
    <a class="ship-chart" href="${esc(map)}">
      <img src="/stories/${esc(slug)}.webp" width="640" height="336" alt="Illustrated chart of ${esc(region)}">
      ${esc(region)} · View on map →<br>
      <small>Approximate area only. The chart does not pinpoint a wreck.</small>
    </a>
  </section>`
}

async function atlasLink(env, slug) {
  if (!env.WORLD_INDEX) return ''
  const cell = await env.CATALOG.prepare('SELECT y,x FROM atlas WHERE slug=? ORDER BY y,x LIMIT 1')
    .bind(slug).first()
  if (!cell) return ''
  const params = new URLSearchParams({ lat: cell.y / 4 + 0.125, lon: cell.x / 4 + 0.125, radiusKm: 25, ship: slug })
  return more('/atlas.html?' + params, 'View on map')
}

async function sharedReadings(env, slug) {
  if (!env.DOCUMENT_INDEX) return ''
  const q = (sql, ...args) => env.DB.prepare(sql).bind(...args)
  const row = await q('SELECT question FROM campaign_cases WHERE slug=?', slug).first()
  if (!row) return ''
  // Read only the existing public projection. Withdrawals, holds and eligibility
  // changes must be reflected immediately in the uncached catalog response.
  const { citations } = await evidenceFor({ env, q }, row.question, 3)
  if (!citations.length) return ''
  const path = '/campaign/ship/' + slug
  return `<section id="findings"><h2>Sources shared by researchers</h2>
    <p class="quiet">A source can mention a ship without confirming what happened to it.</p>
    ${citations.map((c) => `<div class="citation">
      <div>${ext(c.url, c.publisher)}<br><small>${esc(c.status)}</small></div>
      <div><a href="${esc(c.contributor.profile)}">${esc(c.contributor.name)}</a><br>
      ${more(path + '#note-' + c.id, 'See reading')}</div>
    </div>`).join('')}
    ${more(path + '#findings', 'All shared readings')}
  </section>`
}

function reading(status, rows, question) {
  const answers = rows
    .filter((e) => e.is_main || e.field === 'answer')
    .sort((a, b) => Number(b.is_main && b.status === status) - Number(a.is_main && a.status === status))
  if (!answers.length) return ''
  const label = {
    open: 'A possible answer',
    candidate: 'A possible answer',
    disputed: 'Accounts differ',
    corroborated: 'A second search found the same answer',
  }[status]
  const note =
    status === 'corroborated'
      ? 'A blind search found supporting evidence in another record series. The accounts may share an earlier source.'
      : status === 'disputed'
        ? 'The readings differ or someone challenged the evidence. Check the original passages below.'
        : 'We checked the wording in the source. A separate search can help test this reading.'
  return (
    '<section id="answer"><div class="small">' +
    label +
    '</div><h2>' +
    esc(question) +
    '</h2>' +
    answers
      .slice(0, 4)
      .map(
        (e) =>
          '<p>“' +
          esc(e.val) +
          '”<br>' +
          ext(e.record, e.archive) +
          ' · <a href="#finding-' +
          e.id +
          '">' +
          esc(e.github ? '@' + e.github : e.alias) +
          (e.verdict === 'challenges' ? ' · Challenge' : '') +
          '</a></p>',
      )
      .join('') +
    '<p class="quiet">' +
    note +
    '</p></section>'
  )
}

async function detailPage(req, env, slug, api) {
  if (Object.hasOwn(redirects, slug))
    return new Response(null, {
      status: 308,
      headers: {
        location: (api ? '/api' : '') + '/wrecks/' + redirects[slug],
        'cache-control': 'public, max-age=300',
      },
    })
  const row = await record(env, slug)
  if (!row) return api ? json(req, { error: 'Unknown record' }, 404) : missing(req)
  const { name, year, kind, region } = row
  const d = JSON.parse(row.detail)
  const src = d.sources || []
  const matches = await Promise.all((d.possible || []).map((id) => record(env, id)))
  const others = matches.filter(Boolean).map((x) => ({ ...x, source: JSON.parse(x.detail).sources[0] }))
  const ukho = src.some((x) => x.id === 'ukho')
  const [research, history, states] = await Promise.all([
    entries(env, keyFor(slug)),
    ukho ? historyFor(env, slug) : null,
    ukho ? shipStates(env, slug) : null,
  ])
  const discovery = await shipDiscovery(env, slug, undefined, states)
  const resolved = discovery?.state === 'resolved' ? discovery : null
  const prior = await attempts(
    async (sql, ...args) =>
      (
        await env.DB.prepare(sql)
          .bind(...args)
          .all()
      ).results,
    keyFor(slug),
  )
  const relatedCases = casesForSlug(slug).map((id) => cases.find((c) => c.id === id))
  const lead = leads.get(slug),
    otherLead = paired.get(slug)
  const counterpart = lead ? await record(env, lead.related) : null
  const studyLinks = others.filter((other) => investigations.has(other.slug))
  const relatedInfo = relatedCases.map((c) => ({
    id: c.id,
    question: c.title,
    summary: studies[c.id]?.summary || c.story,
    url: hrefFor(c.id),
  }))
  const status = research.some((e) => e.is_main || e.field === 'answer')
    ? (await env.DB.prepare('SELECT status FROM progress WHERE ship=?').bind(keyFor(slug)).first())?.status ||
      'open'
    : 'open'
  const check = reviewed.get(slug)
  const study = investigations.get(slug)
  const impact = await shipImpact(env.DB, slug)
  const { question: q, topic } = brief(row, d, others)
  if (history) {
    if (resolved) history.tasks = history.tasks.filter((task) => task.id !== resolved.mission)
    for (const task of history.tasks) {
      const state = states.get('ship/' + slug + '/' + task.id)
      if (state) task.state = state
    }
  }
  if (api)
    return json(req, {
      slug,
      name,
      year,
      region,
      kind,
      ...d,
      ...(history && { history }),
      ...(impact && { impact }),
      question: q,
      study,
      experiment: check,
      lead,
      pairedWith: otherLead?.slug,
      ...(discovery && { discovery }),
      relatedInvestigations: relatedInfo,
      relatedStudies: studyLinks.map((s) => s.slug),
      attempts: prior,
      status,
      research,
      url: origin + '/wrecks/' + slug,
    })
  const parent = area(region)
  const illustrated = readingBySlug.get(slug)
  const isFeature = features.has(slug)
  const title = isFeature
    ? name + ' shipwreck (' + year + ')'
    : study
      ? label(row) + ' · ' + study.question
      : check?.url
        ? label(row) + ' · Casualty return and register comparison'
        : lead
          ? label(row) + ' · ' + lead.question.split('?')[0] + '?'
          : d.comparison
            ? name + ' · ' + dateText(src[0].date) + ' · Compare the records'
            : label(row) + ' · Archive entry'
  const comparison = others.length > 0
  const fact = src[0] || {}
  const wiki = src.find((x) => x.id === 'wiki') || others.find((x) => x.source.id === 'wiki')?.source
  const comparisonLead = d.grouped
    ? 'The records agree on the name and date, ' +
      dateText(fact.date) +
      '. They also place the incident in the same area.' +
      (wiki?.cause ? ' The shipwreck list describes it as “' + wiki.cause + '”.' : '')
    : d.comparison && wiki
      ? info(fact.id) +
        ' records ' +
        name +
        ' as a ' +
        kind.toLowerCase() +
        ' on ' +
        dateText(fact.date) +
        '. The Wikipedia list for that day gives “' +
        wiki.cause +
        '” as the cause under the name ' +
        wiki.name +
        '. Is it the same vessel?'
      : ''
  const intro =
    check?.summary ||
    lead?.reason ||
    d.summary ||
    comparisonLead ||
    (comparison
      ? [
          fact.name + ' appears in ' + info(fact.id) + ' on ' + dateText(fact.date) + '.',
          others.map((x) => info(x.source.id)).join(' and ') +
            ' ' +
            (others.length === 1 ? 'has' : 'have') +
            ' an entry with a matching name and date. Did they record the same incident?',
        ].join(' ')
      : [
          name +
            ' appears in ' +
            info(fact.id) +
            (fact.date ? ' for ' + dateText(fact.date) : ' without a date') +
            '.',
          fact.cause ? 'The recorded incident is “' + fact.cause + '”.' : '',
          fact.id === 'wiki'
            ? 'Some ships survived the incident. Check the original report before assuming a total loss.'
            : '',
        ]
          .filter(Boolean)
          .join(' '))
  const relatedSection =
    relatedInfo
      .map(
        (c) =>
          '<section><div class="small">Related investigation · Possible link</div><h2>' +
          esc(c.question) +
          '</h2><p>' +
          esc(c.summary) +
          '</p>' +
          more(c.url, 'Read the investigation and add evidence') +
          '</section>',
      )
      .join('') +
    studyLinks
      .map(
        (s) =>
          '<section><h2>A possible match in our archive study</h2><p>' +
          esc(investigations.get(s.slug).summary) +
          '</p>' +
          more('/wrecks/' + s.slug, 'Check the evidence') +
          '</section>',
      )
      .join('') +
    (otherLead
      ? '<section><h2>Another record may tell a different story</h2><p>' +
        esc(otherLead.reason) +
        '</p>' +
        more('/wrecks/' + otherLead.slug, 'Compare the records and investigate') +
        '</section>'
      : '')
  const timeline = d.timeline?.length
    ? `<section><h2>What happened</h2><dl class="timeline">${d.timeline.map(([when, text]) => '<div><dt>' + esc(when) + '</dt><dd>' + esc(text) + '</dd></div>').join('')}</dl></section>
 <section><h2>What the records tell us</h2><p>${esc(d.insight)}</p><div class="routes">${d.links.map(([title, url]) => ext(url, title)).join('')}</div></section>`
    : ''
  const original = src.map((x) => sourceRow(x)).join('')
  const ids = new Set([...src, ...others.map((x) => x.source)].map((x) => x.id))
  const notes =
    ids.has('ie') && ids.has('ukho')
      ? 'Ireland’s inventory draws on UK Hydrographic Office data. These accounts may share a source.'
      : d.grouped
        ? 'We grouped the reports because the name, date, area and flag agree. That does not identify remains on the seabed.'
        : comparison
          ? 'These are possible matches. The entries stay separate until their histories can be linked.'
          : ''
  const kindLabel = [region, kind, year || 'Undated'].filter(Boolean).join(' · ')
  const separate = others.filter((x) => x.slug !== lead?.related)
  const othersSection = separate.length
    ? '<h3>Possible matches</h3>' + separate.map((x) => sourceRow(x.source, x.slug)).join('')
    : ''
  const crossCheck = counterpart
    ? '<h3>Compare with this entry</h3>' +
      sourceRow(JSON.parse(counterpart.detail).sources[0], counterpart.slug) +
      (lead?.summary
        ? ''
        : '<p class="quiet">The names and years agree. These could be separate vessels or different events in the same voyage.</p>') +
      more('/leads', 'See other leads')
    : ''
  const primary = parent ? [areaLink(parent), parent[1]] : ['/wrecks', 'Shipwrecks']
  const neighbor = allFeatures
    .filter((f) => regionName(f.region) === regionName(region) && f.slug !== slug)
    .sort((a, b) => Math.abs(year - a.year) - Math.abs(year - b.year))
    .slice(0, 3)
  const [map, findings] = await Promise.all([study ? '' : atlasLink(env, slug), sharedReadings(env, slug)])
  const preferred = study && (topic === 'registry' ? 'identity' : topic)
  const params = new URL(req.url).searchParams
  const selected = params.get('mission')
  const missions = history?.tasks.length
    ? missionForm(slug, history.tasks, selected, esc, { preferred, skip: params.get('skip') })
    : ''
  // Old history links with ?mission=lead#research should show the answer.
  const legacy = resolved && selected === resolved.mission
  const hook = resolved ? '' : studyNotes[slug]?.[1] || history?.lead?.text
  if (history && resolved?.disputed?.includes('built') && history.facts.built)
    history.facts = { ...history.facts, built: history.facts.built + ' (disputed)' }
  const body = `<article class="story"><div class="crumbs"><a href="/wrecks">Shipwrecks</a>${parent ? ' / <a href="' + areaLink(parent) + '">' + esc(parent[1]) + '</a>' : ''} / ${isFeature ? 'Ship history' : study ? 'Archive study' : d.comparison ? 'Record comparison' : 'Archive entry'}</div>
 ${heading(kindLabel, name, resolved ? '' : hook || intro)}
 <p class="routes"><a href="#records">Sources ↓</a>${map}${history ? '<a href="#history">Ship details ↓</a>' : ''}</p>
 ${illustrated ? more(illustrated.path, 'Read the story · ' + illustrated.title) : ''}
 ${legacy ? '<div id="research">' : ''}${discoveryHistory(discovery, esc, ext, more)}${legacy ? '</div>' : ''}
 ${!otherLead || research.length ? contribute(keyFor(slug), q, status, study?.outcome, missions, legacy ? 'other-questions' : 'research') : ''}
 ${otherLead ? '<section class="open-question" id="' + (research.length ? 'compare' : 'research') + '"><h2>' + esc(otherLead.outstanding || otherLead.question) + '</h2>' + more('/wrecks/' + otherLead.slug + '#research', 'Join this investigation') + '</section>' : ''}
 ${study ? report(study) : ''}
 ${history ? renderHistory(history, esc, hook) : ''}
 ${lead?.summary ? '<section><div class="small">What the dates mean</div><h2>Two attacks, a day apart</h2><p>' + esc(lead.summary) + '</p><div class="routes">' + lead.links.map(([label, url]) => ext(url, label)).join('') + '</div></section>' : ''}
 ${relatedSection}
 ${reading(status, research, q)}
 ${claimTable(research)}
 ${findings}
 ${panel(impact)}
 ${await publishedEvidence(env, slug)}
 ${communityEvidence(research)}
 ${check ? '<section id="experiment"><div class="small">Blind archive study</div><h2>Can we recover the name?</h2><p>We hid the name and gave the researchers the date, flag, type and gross tonnage (' + num(check.gross) + ' tons). ' + esc(studyAnswer(check)) + '</p>' + (check.built ? '<p>Our reading of the scan gives a build year of ' + check.built + '. A register could help rule out a namesake.</p>' : '') + '<div class="routes">' + (check.url ? ext(check.url, 'Lloyd’s casualty returns · PDF p. ' + check.page) : '') + more('/experiment#test-' + check.id, 'Compare the two searches') + '</div></section>' : ''}
 ${timeline}
 <section id="records"><h2>Sources</h2>
 ${d.aliases?.length ? '<div class="quiet">Also listed as ' + d.aliases.map(esc).join(', ') + '</div>' : ''}
 ${original || d.links?.map(([t, url]) => ext(url, t)).join(' · ') || ''}
 ${othersSection}${crossCheck}${notes ? '<p class="quiet">' + esc(notes) + '</p>' : ''}<div class="routes">${more('/library?q=' + encodeURIComponent(name), 'Find original documents')}${reportLinks(keyFor(slug))}</div><p class="quiet">For historical research only. Please keep exact locations private.</p></section>
 ${pastSearches(prior)}
 <section><h2>Keep looking</h2><div class="routes">${more('/wrecks?q=' + encodeURIComponent(row.search), 'Similar names')}${year ? more('/wrecks?year=' + year, 'Other entries for ' + year) : ''}</div>
 ${neighbor.length ? list(neighbor.map(titleRow)) : ''}</section></article>`
  return html(req, title, resolved?.answer || study?.summary || intro, body, {
    parent: primary,
    history: !!history || !!study,
    plate: study && '/stories/' + slug + '.jpg',
    index:
      isFeature || !!history || !!check?.url || !!d.comparison || !!study || !!counterpart || status === 'corroborated',
  })
}
function sources(req) {
  const total = Object.values(collections).reduce((s, x) => s + x.total, 0)
  const accepted = Object.values(collections).reduce((s, x) => s + x.accepted, 0)
  const title = 'Sources and downloads'
  const desc =
    'Download the historical records behind Every Lost Ship. Check which collections we cover, their licenses and what’s missing.'
  const body =
    heading(
      'Open data',
      title,
      'We looked at ' +
        num(total) +
        ' source records. ' +
        num(accepted) +
        ' are in the public collection, across ' +
        num(counts.total) +
        ' pages. Several entries can refer to one ship.',
    ) +
    `<p>We keep named records that pass our checks. We leave out precise positions, sensitive references and many unnamed or incomplete entries. The catalog includes groundings, uncertain losses and ships later refloated. It’s a work in progress.</p>
 <p class="routes">${more('/library','Browse original documents')}${more('/contribute?mode=source', 'Suggest a collection')}${more('/data/index.json', 'Download manifest')}${more('/data/README.txt', 'Data guide')}</p>
 <section><h2>Read the catalog by API</h2><p>Use <a href="/api/wrecks?q=Justicia">/api/wrecks?q=Justicia</a> to search or <a href="/api/wrecks/ss-justicia-1918">/api/wrecks/ss-justicia-1918</a> for a single record. Filter by year or region. Pass the returned <code>after</code> value to get the next page.</p>
 <p>Use the CSV downloads for larger projects. Each compressed file has its own reuse terms. Names, dates and classifications have been standardized. The original publishers retain their rights.</p></section>` +
    downloads.files
      .map(
        (
          f,
        ) => `<section id="${esc(f.id)}"><div class="small">${esc(f.edition)} · ${num(f.rows)} of ${num(f.total)} records · ${num(f.total - f.rows)} excluded</div>
 <h2>${esc(f.name)}</h2><p>${esc(f.notes)}</p><div class="routes"><a download href="${esc(f.url)}">CSV.gz · ${num(Math.ceil(f.bytes / 1024))} KB ↓</a>${ext(f.source, 'Original source')}${ext(f.licenseUrl, f.license)}</div><p class="quiet">${esc(f.attribution)}</p></section>`,
      )
      .join('') +
    '<section><h2>How to read a match</h2><p>A shared name and date give us a lead. Separate databases often cite the same register. We display possible matches together, preserve differences, and keep unconfirmed proposals out of search engines.</p><p>' +
    ext('https://github.com/grp06/everylostship/tree/main/catalog', 'Reproduce the catalog') +
    '</p></section>'
  return html(req, title, desc, body, { staticPage: true })
}
async function stats(env) {
  return env.PACKED ? await block(env, 'stats') : { ...counts, comparisons: 0 }
}
async function sitemaps(req, env, path) {
  const size = (await stats(env)).comparisons
  const pages = Math.ceil(size / 800)
  const index = path === '/sitemap.xml'
  const comparison = path.match(/^\/sitemaps\/matches-([1-9]\d*)\.xml$/)
  let urls = []
  if (index)
    urls = [
      '/sitemaps/pages.xml',
      ...Array.from({ length: pages }, (_, i) => '/sitemaps/matches-' + (i + 1) + '.xml'),
    ]
  else if (path === '/sitemaps/pages.xml')
    urls = [
      '/',
      '/wrecks',
      '/regions',
      '/wrecks?view=cases',
      ...readerPaths,
      '/sources',
      '/research',
      '/experiment',
      '/institutions',
      '/leads',

      ...regions.map(areaLink),
      ...allFeatures.map((x) => '/wrecks/' + x.slug),
      ...cases.map((c) => '/case/' + c.id),
      ...Array.from({ length: Math.ceil(size / 36) }, (_, n) => '/comparisons' + (n ? '/' + (n + 1) : '')),
    ]
  else if (comparison && Number(comparison[1]) <= pages)
    urls = (await block(env, 'sitemap|' + comparison[1])).map((s) => '/wrecks/' + s)
  else return missing(req)
  if (path === '/sitemaps/pages.xml') {
    // Remove overlap with precomputed comparison sitemaps. Recompute
    // eligibility from visible, checked answers whenever the map is read.
    const automatic = (
      await env.DB.prepare(
        "SELECT ship FROM progress WHERE ship LIKE 'w:%' AND status='corroborated' ORDER BY ship LIMIT 40000",
      )
        .bind()
        .all()
    ).results
    const extra = new Set([
      ...investigations.keys(),
      ...[...reviewed.values()].filter((x) => x.url).map((x) => x.slug),
      ...leads.keys(),
      ...automatic.map((r) => r.ship.slice(2)),
    ])
    for (let n = 1; n <= pages; n++) for (const slug of await block(env, 'sitemap|' + n)) extra.delete(slug)
    for (const slug of extra)
      if (!features.has(slug) && !Object.hasOwn(redirects, slug)) urls.push('/wrecks/' + slug)
  }
  const [tag, root] = index ? ['sitemap', 'sitemapindex'] : ['url', 'urlset']
  return response(
    req,
    `<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((url) => '<' + tag + '><loc>' + origin + esc(url) + '</loc></' + tag + '>').join('\n')}</${root}>`,
    'application/xml',
    path === '/sitemaps/pages.xml' ? 'no-store' : 'public, max-age=600',
  )
}
async function comparisons(req, env, n) {
  const statsRow = await stats(env)
  const size = statsRow.comparisons,
    pages = Math.ceil(size / 36)
  if (n < 1 || n > Math.max(1, pages)) return missing(req)
  const rows = env.PACKED ? await comparisonPage(env, n) : []
  const link = (i) => (i === 1 ? '/comparisons' : '/comparisons/' + i)
  const title = rows.length
    ? 'Shipwreck records · ' + rows[0].year + ' to ' + rows.at(-1).year + ' · ' + n
    : 'Compare records'
  const desc =
    'A name and a day match across collections. Compare each account before treating them as the same loss.'
  return html(
    req,
    title,
    desc,
    heading('Research index · ' + num(size) + ' possible connections', 'Compare records', desc) +
      (rows.length
        ? list(rows.map(titleRow))
        : '<p>Comparisons are available with a full catalog edition.</p>') +
      '<div class="routes">' +
      (n > 1 ? more(link(n - 1), 'Earlier entries') : '') +
      (n < pages ? more(link(n + 1), 'Later entries') : '') +
      '</div>' +
      '<div class="alphabet">' +
      Array.from({ length: pages }, (_, i) =>
        i % 10 === 0 ? '<a href="' + link(i + 1) + '">' + (i + 1) + '</a>' : '',
      ).join('') +
      '</div>',
    { canonical: link(n), staticPage: true },
  )
}
function redirectTo(path) {
  return new Response(null, { status: 308, headers: { location: path, 'cache-control': 'private, no-store' } })
}

function shipCases(req, params) {
  const options = { all: 'All', open: 'Unsolved', conflict: 'Conflicting accounts', supported: 'Supported' }
  const show = Object.hasOwn(options, params.get('show')) ? params.get('show') : 'all'
  const q = (params.get('q') || '').trim().slice(0, 100)
  const words = fold(q).split(' ')
  const matches = [...investigations.values()].filter((s) => {
    const text = fold([s.name, studyAreas[s.slug]?.region, s.year, s.question, s.summary, studyNotes[s.slug]?.[0]].join(' '))
    return words.every((word) => text.includes(word))
  })
  const results = (filter) => matches.filter(s =>
    filter === 'all' || filter === s.outcome || (filter === 'open' && s.outcome !== 'supported'))
  const rows = results(show)
  const pages = Math.max(1, Math.ceil(rows.length / 12))
  const n = Math.min(pages, Math.max(1, parseInt(params.get('page'), 10) || 1))
  const path = '/wrecks?view=cases'
  const url = (filter, page = 1) => path + (q ? '&q=' + encodeURIComponent(q) : '') +
    (filter === 'all' ? '' : '&show=' + filter) + (page === 1 ? '' : '&page=' + page)
  const title = 'Research cases'
  const desc = 'Compare historical accounts of 100 ships and see which questions still need evidence.'
  return html(req, title, desc, heading('Ship catalog', title, desc) +
    '<div class="routes">' + more('/wrecks', 'All records') + more('/wrecks?view=histories', 'Ship histories') +
    more('/discover/random?show=' + show, 'Random case') + '</div>' +
    `<form role="search" class="lookup" action="/wrecks"><input type="hidden" name="view" value="cases">
    <input name="q" aria-label="Search research cases" placeholder="Ship, place or year" maxlength="100" value="${esc(q)}">
    <select name="show" aria-label="Evidence">${Object.entries(options).map(([k, label]) =>
      `<option value="${k}"${show === k ? ' selected' : ''}>${label} (${results(k).length})</option>`).join('')}</select>
    <button>Search</button></form>` +
    (rows.length ? list(rows.slice((n-1)*12, n*12).map(s =>
      item('/wrecks/' + s.slug + '#study', studyNotes[s.slug]?.[0] || s.question,
        join([s.name, s.year, studyAreas[s.slug]?.region]), options[s.outcome] || 'Unsolved'))) : '<p>No matches. Try another name or year.</p>') +
    '<div class="routes">' + (n > 1 ? more(url(show, n - 1), 'Previous') : '') +
    (pages > 1 ? 'Page ' + n + ' of ' + pages : '') + (n < pages ? more(url(show, n + 1), 'Next') : '') +
    (q || show !== 'all' ? more(path, 'Clear filters') : '') + '</div>',
    { canonical: path, index: !q && show === 'all' && n === 1 })
}

async function proposals(req, env, u) {
  const n = Number(u.searchParams.get('page') || 1)
  if (!Number.isInteger(n) || n < 1 || n > 10000) return missing(req)
  if (u.pathname === '/proposals') {
    const result = await listProposals(env, n)
    const desc =
      'These reports have a matching passage in a public archive. The link to a lost ship still needs checking.'
    return html(
      req,
      'Proposed losses',
      desc,
      heading('Community submissions', 'Proposed losses', desc) +
        add +
        (result.items.length
          ? list(result.items.map((x) => item(hrefFor(x.ship), x.name, x.region, x.year)))
          : '<p>No new proposals on this page.</p>') +
        (result.more ? more('/proposals?page=' + (n + 1), 'More proposals') : ''),
      { index: false },
    )
  }
  const proposal = u.pathname.match(/^\/proposals\/([a-f0-9]{32})$/)
  if (!proposal) return missing(req)
  const x = await getProposal(env, proposal[1])
  if (!x) return missing(req)
  const desc =
    'A contributor found this name and year in the same passage. The proposed loss still needs independent evidence.'
  return html(
    req,
    label(x),
    desc,
    heading('Proposed loss · ' + x.region, label(x), desc) +
      contribute(x.ship, 'Can an independent account confirm what happened?') +
      communityEvidence(await entries(env, x.ship)),
    { index: false },
  )
}
export async function catalog(req, env) {
  const u = new URL(req.url),
    path = u.pathname
  const handoff = await institutions(req, env, html)
  if (handoff) return handoff
  if (path === '/contribute')
    return html(req, 'Contribute', 'Add a ship, share a source or investigate a loss.', form(), {
      index: false,
      contribute: true,
    })
  if (path === '/leads' || path === '/api/leads') return leadList(req, u, path.startsWith('/api/'))
  if (path === '/experiment') return experimentPage(req)
  if (path === '/api/experiment') return json(req, experiment)
  if (path === '/sources') return sources(req)
  if (readerPaths.includes(path))
    return response(req, reader(path), 'text/html', 'public, max-age=300, s-maxage=3600')
  if (path === '/research') return researchPage(req)
  if (path === '/regions') return directory(req)
  if (path === '/sitemap.xml' || path.startsWith('/sitemaps/')) return sitemaps(req, env, path)
  if (path === '/api/sources') return json(req, downloads)
  if (path === '/investigations') return redirectTo('/investigations/')
  if (path === '/discoveries') return redirectTo('/community.html?view=findings')
  if (['/histories', '/histories/', '/histories/index.html'].includes(path)) {
    const params = new URLSearchParams({ view: 'histories' })
    for (const key of ['q', 'task', 'page']) {
      const value = u.searchParams.get(key)
      if (value) params.set(key, value.slice(0, 150))
    }
    return redirectTo('/wrecks?' + params)
  }
  if (path === '/wrecks' && u.searchParams.get('view') === 'cases') return shipCases(req, u.searchParams)
  if (path === '/proposals' || path.startsWith('/proposals/')) return proposals(req, env, u)
  if (path === '/wrecks' || path === '/api/wrecks') return browse(req, env, u, path === '/api/wrecks')
  if (path.startsWith('/regions/')) {
    const r = regions.find((x) => areaLink(x) === path)
    return r ? regionPage(req, env, u, r) : missing(req)
  }
  const pair = path.match(/^\/comparisons(?:\/([1-9]\d{0,4}))?$/)
  if (pair) return comparisons(req, env, Number(pair[1] || 1))
  const page = path.match(/^(\/api)?\/wrecks\/([a-z0-9-]{1,100})$/)
  if (page) return detailPage(req, env, page[2], !!page[1])
  if (path.startsWith('/wrecks/') || path.startsWith('/comparisons/')) return missing(req)
  return null
}

function leadList(req, u, api) {
  const requested = u.searchParams.get('region') || ''
  const region = regions.find((r) => [r[0], r[1].toLowerCase()].includes(requested.toLowerCase()))
  const topic = u.searchParams.get('topic') || ''
  const topics = { date: 'Different dates', registry: 'Different flags', connection: 'Possible namesakes' }
  const cursor = u.searchParams.get('after') || '0'
  const start = Number(cursor)
  if (
    (requested && !region) ||
    (topic && !Object.hasOwn(topics, topic)) ||
    !/^\d{1,6}$/.test(cursor) ||
    start % 30
  )
    return api ? json(req, { error: 'Check the region, topic or cursor.' }, 400) : missing(req)
  const selection = [...leads.values()].filter(
    (x) => (!region || region[1] === x.region) && (!topic || x.topic === topic),
  )
  if (start && start >= selection.length)
    return api ? json(req, { error: 'No further leads.' }, 404) : missing(req)
  const items = selection.slice(start, start + 30)
  const after = start + items.length < selection.length ? String(start + items.length) : null
  if (api) return json(req, { items, total: selection.length, after })
  const title = 'When the records disagree'
  const desc =
    'Two records share a name and year. A different date or flag could point to another ship, or another chapter in the same story.'
  const filters =
    '<form class="lookup lead-filters" action="/leads"><select aria-label="Region" name="region"><option value="">All regions</option>' +
    regions
      .filter((r) => [...leads.values()].some((x) => x.region === r[1]))
      .map(
        (r) =>
          '<option value="' + r[0] + '"' + (r === region ? ' selected' : '') + '>' + esc(r[1]) + '</option>',
      )
      .join('') +
    '</select><select aria-label="Question" name="topic"><option value="">All topics</option>' +
    Object.entries(topics)
      .map(([k, v]) => '<option value="' + k + '"' + (k === topic ? ' selected' : '') + '>' + v + '</option>')
      .join('') +
    '</select><button class="cta">Filter</button></form>'
  const step = (dir, label) => {
    const p = new URLSearchParams(u.searchParams)
    p.set('after', String(dir))
    return more('/leads?' + p, label)
  }
  const body =
    heading('Open investigations', title, desc) +
    (!requested && !topic && !start
      ? '<p>Why do two dates turn up for HMS Falmouth? ' +
        more('/wrecks/falmouth-1916-62f182a5f09c', 'See what the naval history says') +
        '</p>'
      : '') +
    filters +
    '<p class="quiet">' +
    (selection.length
      ? start +
        1 +
        ' to ' +
        (start + items.length) +
        ' of ' +
        selection.length +
        ' leads. Start with the strongest comparisons.'
      : 'No leads match both filters. Try another region.') +
    '</p>' +
    list(items.map((x) => item('/wrecks/' + x.slug, x.name, x.reason, topics[x.topic]))) +
    '<div class="routes">' +
    (start ? step(start - 30, 'Previous leads') : '') +
    (after ? step(after, 'Next leads') : '') +
    more('/wrecks?view=cases', 'Research cases') +
    '</div>' +
    '<p class="quiet">We compare the UK Hydrographic Office inventory with Wikipedia shipwreck lists. Dates can refer to the first incident, sinking or report. ' +
    ext('https://github.com/grp06/everylostship/blob/main/catalog/anomalies.py', 'How we rank leads') +
    '</p>'
  return html(req, title, desc, body, { index: !requested && !start && !topic, canonical: '/leads' })
}

function studyAnswer(c) {
  if (c.solo.result === 'correct' && c.team.result === 'correct')
    return 'Both searches recovered the name in the UK record.'
  if (c.solo.result === 'abstain' && c.team.result === 'abstain') return 'Both searches left the name open.'
  if (c.solo.name && c.solo.name === c.team.name)
    return 'Both searches proposed ' + c.solo.name + '. The UK record gives ' + c.name + '.'
  const label = (x) =>
    x.result === 'correct'
      ? 'matched the UK record'
      : x.result === 'abstain'
        ? 'left the name open'
        : 'proposed ' + x.name
  return 'The solo researcher ' + label(c.solo) + '. The pair ' + label(c.team) + '.'
}

function experimentPage(req) {
  const { solo, team, cases: rows } = experiment
  const title = 'Can two researchers beat one?'
  const desc =
    'We hid the names of ' +
    rows.length +
    ' ships from UK records. Could the researchers work them out from the date, vessel type, flag and tonnage?'
  const result = (who, x) =>
    '<div class="pair"><b>' +
    who +
    '</b><span>' +
    x.correct +
    ' matched · ' +
    x.wrong +
    ' differed · ' +
    x.abstain +
    ' left open</span></div>'
  const difference = team.score - solo.score
  const verdict =
    difference === 0
      ? 'Both approaches scored ' + solo.score + ' points.'
      : (difference > 0 ? 'The pair' : 'The solo researcher') +
        ' finished ' +
        Math.abs(difference) +
        ' point' +
        (Math.abs(difference) === 1 ? '' : 's') +
        ' ahead.'
  const reviewedCount = rows.filter((c) => c.built && c.url).length
  const body =
    heading('Blind archive study · 1976 to 1985', title, desc) +
    '<p>One AI researcher could search two versions of the same casualty returns. Two others worked separately, one on each version. Each side could check up to two scanned pages per ship.</p>' +
    '<section><h2>' +
    verdict +
    '</h2>' +
    result('One researcher', solo) +
    result('Two researchers', team) +
    '<p class="quiet">A matching name scored one point. A different name cost one. Leaving the question open scored zero. When the pair proposed different names, we left their answer open.</p>' +
    '<p>The two independent readers agreed on 40 names, including all six that differed from the UK record. Both chose Erik Boye for a ship listed as Peter Sif. The tonnage fit, but the collision happened ten days too early. ' +
    more('/wrecks/peter-sif-1979-2925dd3f0674', 'Compare the two records') +
    '</p><p>We also checked the scans for build years. We found ' +
    reviewedCount +
    ' we could cite. Those dates give the next researcher a way to check for namesakes.</p></section>' +
    '<section><h2>How to read the results</h2><p>The ship names came from the UK Hydrographic Office. The researchers used Lloyd’s casualty returns. A different spelling counts against the score, even when the records may refer to the same vessel.</p>' +
    '<p>Both sides had the same page limit. The solo researcher reported 21 page checks and the pair reported 78. We didn’t measure time or token use. All three searched the same archive. A useful next test would give each reader a different archive. This study can’t tell us how often volunteers would identify an unknown wreck.</p><div class="routes">' +
    ext(
      'https://github.com/grp06/everylostship/tree/main/research/prospective',
      'See the protocol and scoring',
    ) +
    more('/api/experiment', 'Download results') +
    more('/leads', 'Try a real case') +
    '</div></section>' +
    '<section><h2>All ' +
    rows.length +
    ' cases</h2>' +
    rows
      .map(
        (c) =>
          '<div id="test-' +
          c.id +
          '">' +
          item('/wrecks/' + c.slug, c.name, studyAnswer(c), c.year) +
          '</div>',
      )
      .join('') +
    '</section>'
  return html(req, title, desc, body, { staticPage: true })
}
