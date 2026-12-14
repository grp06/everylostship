import { features, record, search, block, comparisonPage, fold } from './library.js'
import { entries, bylines, hrefFor, listProposals, getProposal } from './contribute.js'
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
const regions = [
  [
    'ireland',
    'Ireland',
    'Start with the records kept by Ireland’s National Monuments Service. A date in a register can mark the first attack, even when the ship stayed afloat overnight.',
  ],
  [
    'great-lakes',
    'Great Lakes',
    'Five ships tell five different stories, from a boat that capsized at a Chicago wharf to a freighter caught in a Lake Superior storm. This is a selection. For a broader list, see the Great Lakes Shipwreck File.',
  ],
  [
    'nova-scotia',
    'Nova Scotia',
    'The Maritime Museum of the Atlantic recorded ships that ran aground as well as ships that sank. Some were refloated. A year alone can mean the precise date is uncertain.',
  ],
  [
    'france',
    'France',
    'Explore French hydrographic records, including overseas waters. Some dates come from the account of the incident. The original French vessel descriptions are preserved.',
  ],
  [
    'south-australia',
    'South Australia',
    'The state register includes historical losses and material recovered from wrecks. This selection focuses on named vessels and omits designated protected zones.',
  ],
  [
    'western-australia',
    'Western Australia',
    'This selection from the Western Australian Museum covers named ships with dated losses. It represents part of the museum’s collection.',
  ],
]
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
  item(
    '/wrecks/' + x.slug,
    x.name,
    [x.kind, x.region || info(x.source)].filter(Boolean).join(' · '),
    x.date || x.year || 'Undated',
  )
const areaLink = (r) => '/regions/' + r[0]
const add = more('/contribute?ship=new', 'Add a missing ship')
const keyFor = (s) => 'w:' + s
const css = '/style.css?v=3'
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
  { index = true, canonical, staticPage = false, parent, contribute = false } = {},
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
 <meta property="og:title" content="${esc(title)} · Every Lost Ship"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${origin}/clipper.png">
 ${index ? '<link rel="canonical" href="' + esc(origin + path) + '"><script type="application/ld+json">' + structured + '</script>' : '<meta name="robots" content="noindex,follow">'}
 <link rel="stylesheet" href="${css}"><link rel="stylesheet" href="/catalog.css?v=1"><link rel="icon" href="/mark.svg">
 ${contribute ? '<link rel="stylesheet" href="/contribute.css?v=1"><script type="module" src="/contribute.js?v=1"></script>' : ''}</head><body>
 <header><a class="brand" href="/"><img src="/mark.svg" alt="" width="37" height="37">Every Lost Ship</a>
 <nav><a href="/wrecks">Shipwrecks</a><a href="/regions">Regions</a><a href="/investigations">Investigations</a><a href="/discoveries">Discoveries</a></nav><a class="log" href="/#log">My log</a></header>
 <main class="${contribute ? '' : 'catalog'}">${body}</main>
 <footer><a class="brand" href="/"><img src="/mark.svg" alt="" width="27" height="27">Every Lost Ship</a><a href="/contribute">Contribute</a><a href="/sources">Sources &amp; data</a><a href="/#leaderboard">Leaderboard</a><a href="https://github.com/grp06/everylostship">GitHub ↗</a></footer>
 </body></html>`,
    'text/html',
    staticPage ? 'public, max-age=300, s-maxage=3600' : 'private, no-store',
  )
}
const missing = (req) =>
  response(req, 'Page unavailable. <a href="/wrecks">Search the catalog</a>', 'text/html', 'no-store', 404)
const json = (req, d, status = 200) =>
  response(req, JSON.stringify(d), 'application/json', 'no-store', status)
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
      'Choose a place to start. Many records have no region yet, so you’ll find more ships by searching the whole catalog.',
    ) +
      list(
        regions.map((r) =>
          item(
            areaLink(r),
            r[1],
            r[2].split('.')[0] + '.',
            num(counts.regions[r[1]] || counts.regions['French waters'] || 0) + ' entries',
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
  const args = parseQuery(u.searchParams)
  if (!args) return api ? json(req, { error: 'Check name, year, region or cursor.' }, 400) : missing(req)
  const { q, region, year, after } = args
  const empty = !q && !region && !year && !after
  const data = empty && !api ? null : await search(env, args)
  if (api) return json(req, data)
  const title = empty ? 'Search shipwrecks' : 'Search results'
  const lead = empty ? num(counts.total) + ' catalog entries. Some ships appear in several archives.' : null
  const regionsLink = more('/regions', 'Browse by region')
  const term = [q, year].filter(Boolean).join(' ')
  const headings = heading('Every Lost Ship', title, lead) + query(term, region)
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
      ? list(
          data.items
            .sort((a, b) => Number(features.has(b.slug)) - Number(features.has(a.slug)))
            .map(titleRow),
        ) + next(u.searchParams, data.after)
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
      '<h2>Featured losses</h2>' +
      list(picks.map(titleRow)) +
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
  const bits = [
    src.type,
    src.cause && 'Incident · ' + src.cause,
    src.flag && 'Flag · ' + (flagNames[src.flag] || src.flag),
    src.status && 'Register note · ' + src.status,
  ]
  return `<div class="citation"><div><span class="small">${esc(dateText(src.date) || 'Undated')}</span><strong>${esc(src.name)}</strong>${join(bits)}</div>
 <div>${ext(url, m.title)}<br><a class="quiet" href="/sources#${esc(src.id)}">${esc(m.license)} · Credits</a>
 ${slug ? '<br>' + more('/wrecks/' + slug, 'View separate entry') : ''}</div></div>`
}
function evidence(e, single = true) {
  const response = '/contribute?ship=' + encodeURIComponent(e.ship) + '&target=' + e.id
  const related = e.related ? '<p>' + more(hrefFor(e.related), 'Proposed connection') + '</p>' : ''
  return `<article class="finding" id="finding-${e.id}"><div class="small">${e.verdict === 'challenges' ? 'Challenge' : e.verdict === 'supports' ? 'Supporting clue' : 'Lead'} · ${esc(new Date(e.finished).toISOString().slice(0, 10))}</div>
 <h3>${single ? '' : '<a href="' + hrefFor(e.ship) + '">' + esc(e.name || cases.find((c) => c.id === e.ship)?.name || 'See record') + '</a> · '}${esc(fields[e.field])} · ${esc(e.val)}</h3>
 <p>${ext(e.record, e.archive)} mentions “${esc(e.val)}” and “${esc(e.anchor)}” together. ${esc(gaps[e.gap])}.</p>${related}
 <p class="quiet">Contributed by ${e.github ? '<a href="/#researcher/' + esc(e.github) + '">@' + esc(e.github) + '</a>' : esc(e.alias)} · <a href="/finding/${e.id}">Permalink</a>${e.predecessor ? ' · <a href="/finding/' + e.predecessor + '">Earlier clue</a>' : ''}</p>
 <div class="routes">${more(response, 'Add evidence')}${more(response + '&verdict=challenges', 'Challenge')}${more(response + '&mode=agent', 'Ask your agent')}</div></article>`
}
function contribute(ship, question, rows) {
  const link = '/contribute?ship=' + encodeURIComponent(ship)
  return `<section class="open-question" id="research"><div class="eyebrow">Open question</div><h2>${esc(question)}</h2>
 <div class="routes"><a class="cta" href="${link}&amp;mode=agent">Research with your AI ↗</a>${more(link, 'Add evidence')}</div>
 <div class="routes">${more(link + '&verdict=challenges', 'Suggest a correction')}${more(link + '&mode=link', 'Link two records')}</div></section>
 ${rows.length ? '<section><h2>Community research</h2><p>Each archive contains the quoted terms. A text match alone can’t establish an identity.</p>' + rows.map((e) => evidence(e)).join('') + '</section>' : ''}`
}
async function detailPage(req, env, slug, api) {
  const row = await record(env, slug)
  if (!row) return api ? json(req, { error: 'Unknown record' }, 404) : missing(req)
  const { name, year, kind, region } = row
  const d = JSON.parse(row.detail)
  const src = d.sources || []
  const matches = await Promise.all((d.possible || []).map((id) => record(env, id)))
  const others = matches.filter(Boolean).map((x) => ({ ...x, source: JSON.parse(x.detail).sources[0] }))
  if (api) return json(req, { slug, name, year, region, kind, ...d, url: origin + '/wrecks/' + slug })
  const research = await entries(env, keyFor(slug))
  const parent = area(region)
  const isFeature = features.has(slug)
  const title = isFeature
    ? name + ' shipwreck (' + year + ')'
    : d.comparison
      ? name + ' · ' + dateText(src[0].date) + ' · Compare the records'
      : label(row) + ' · Archive entry'
  const comparison = others.length > 0
  const fact = src[0] || {}
  const wiki = others.find((x) => x.source.id === 'wiki')?.source
  const comparisonLead =
    d.comparison && wiki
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
    d.summary ||
    comparisonLead ||
    (comparison
      ? [
          info(fact.id) + ' lists ' + fact.name + ' on ' + dateText(fact.date) + '.',
          others.map((x) => info(x.source.id)).join(' and ') +
            ' ' +
            (others.length === 1 ? 'has' : 'have') +
            ' an entry with a matching name and date. Did they record the same incident?',
        ].join(' ')
      : [
          info(fact.id) +
            ' lists ' +
            name +
            (fact.date ? ' in its records for ' + dateText(fact.date) : ' without a date') +
            '.',
          fact.cause ? 'The recorded incident is “' + fact.cause + '”.' : '',
          fact.id === 'wiki'
            ? 'Some ships survived the incident. Check the original report before assuming a total loss.'
            : '',
        ]
          .filter(Boolean)
          .join(' '))
  const timeline = d.timeline?.length
    ? `<section><h2>What happened</h2><dl class="timeline">${d.timeline.map(([when, text]) => '<div><dt>' + esc(when) + '</dt><dd>' + esc(text) + '</dd></div>').join('')}</dl></section>
 <section><h2>What the records tell us</h2><p>${esc(d.insight)}</p><div class="routes">${d.links.map(([title, url]) => ext(url, title)).join('')}</div></section>`
    : ''
  const original = src.map((x) => sourceRow(x)).join('')
  const ids = new Set([...src, ...others.map((x) => x.source)].map((x) => x.id))
  const notes =
    ids.has('ie') && ids.has('ukho')
      ? 'Ireland’s inventory draws on UK Hydrographic Office data. These accounts may share a source.'
      : comparison
        ? 'These are possible matches. The entries stay separate until their histories can be linked.'
        : ''
  const kindLabel = [region, kind, year || 'Undated'].filter(Boolean).join(' · ')
  const othersSection = others.length
    ? '<h3>Possible matches</h3>' + others.map((x) => sourceRow(x.source, x.slug)).join('')
    : ''
  const primary = parent ? [areaLink(parent), parent[1]] : ['/wrecks', 'Shipwrecks']
  const neighbor = allFeatures
    .filter((f) => regionName(f.region) === regionName(region) && f.slug !== slug)
    .sort((a, b) => Math.abs(year - a.year) - Math.abs(year - b.year))
    .slice(0, 3)
  const specific = wiki?.cause?.toLowerCase() || ''
  const target = /torpedo|submarine|mine/.test(specific)
    ? 'Can a wartime casualty return or convoy report tie ' +
      name +
      ' to this incident? Check the vessel’s flag and tonnage.'
    : /ground|strand|reef/.test(specific)
      ? 'Did ' +
        name +
        ' get back afloat? Look for a salvage notice or a later arrival under the same master.'
      : /collision/.test(specific)
        ? 'Which ship collided with ' + name + '? Compare the other crew’s account with the reported date.'
        : null
  const q =
    d.question ||
    target ||
    (comparison
      ? 'Can a contemporary account connect these records? Check the route, master or owner against the names and dates.'
      : year
        ? 'Can you find an independent account of what happened to ' + name + ' in ' + year + '?'
        : 'When was ' + name + ' lost? Look for a dated register entry or newspaper report.')
  const body = `<article class="story"><div class="crumbs"><a href="/wrecks">Shipwrecks</a>${parent ? ' / <a href="' + areaLink(parent) + '">' + esc(parent[1]) + '</a>' : ''} / ${isFeature ? 'Ship history' : d.comparison ? 'Record comparison' : 'Archive entry'}</div>
 ${heading(kindLabel, name, intro)}
 ${d.aliases?.length ? '<div class="quiet">Also listed as ' + d.aliases.map(esc).join(', ') + '</div>' : ''}
 <p class="routes"><a href="#records">View sources ↓</a><a href="#research">Help investigate ↓</a></p>
 ${timeline}
 <section id="records"><h2>Sources</h2>${original || d.links?.map(([t, url]) => ext(url, t)).join(' · ') || ''}
 ${othersSection}${notes ? '<p class="quiet">' + esc(notes) + '</p>' : ''}<p class="quiet">For historical research only. Please keep exact locations private.</p></section>
 ${contribute(keyFor(slug), q, research)}
 <section><h2>Keep looking</h2><div class="routes">${more('/wrecks?q=' + encodeURIComponent(row.search), 'Similar names')}${year ? more('/wrecks?year=' + year, 'Other entries for ' + year) : ''}</div>
 ${neighbor.length ? list(neighbor.map(titleRow)) : ''}</section></article>`
  return html(req, title, intro, body, { parent: primary, index: isFeature || !!d.comparison })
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
 <p class="routes">${more('/contribute?mode=source', 'Suggest a collection')}${more('/data/index.json', 'Download manifest')}${more('/data/README.txt', 'Data guide')}</p>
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
      '/investigations',
      '/sources',
      '/discoveries',
      ...regions.map(areaLink),
      ...allFeatures.map((x) => '/wrecks/' + x.slug),
      ...cases.map((c) => '/case/' + c.id),
      ...Array.from({ length: Math.ceil(size / 36) }, (_, n) => '/comparisons' + (n ? '/' + (n + 1) : '')),
    ]
  else if (comparison && Number(comparison[1]) <= pages)
    urls = (await block(env, 'sitemap|' + comparison[1])).map((s) => '/wrecks/' + s)
  else return missing(req)
  const [tag, root] = index ? ['sitemap', 'sitemapindex'] : ['url', 'urlset']
  return response(
    req,
    `<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((url) => '<' + tag + '><loc>' + origin + esc(url) + '</loc></' + tag + '>').join('\n')}</${root}>`,
    'application/xml',
    'public, max-age=600',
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
async function community(req, env, u) {
  if (u.pathname === '/investigations') {
    const title = 'Open investigations'
    const desc =
      'Pick a mystery and use your AI credits to check the evidence. Start with a fresh search or follow someone else’s lead.'
    return html(
      req,
      title,
      desc,
      heading('Research together', title, desc) +
        more('/#search', 'Get a research prompt') +
        '<h2>From the catalog</h2>' +
        list(allFeatures.map((f) => item('/wrecks/' + f.slug + '#research', f.name, f.question, f.year))) +
        '<h2>Named ships</h2>' +
        list(cases.filter((x) => !x.date).map((c) => item('/case/' + c.id, c.name, c.title, c.year))) +
        '<h2>Unnamed losses</h2>' +
        list(cases.filter((x) => x.date).map((c) => item('/case/' + c.id, c.name, c.region, c.date))),
      { staticPage: true },
    )
  }
  if (u.pathname === '/discoveries') {
    const rows = (
      await env.DB.prepare(bylines + ' ORDER BY n.finished DESC LIMIT 40')
        .bind()
        .all()
    ).results
    const title = 'Discoveries and clues'
    const desc = 'Trace a name back to the records. A promising match can point to the next question.'
    return html(
      req,
      title,
      desc,
      heading('Research notebook', title, desc) +
        '<div class="routes">' +
        more('/proposals', 'Proposed losses') +
        more('/comparisons', 'Compare archives') +
        more('/#leaderboard', 'Leaderboard') +
        '</div>' +
        '<h2>From our research</h2>' +
        list([
          item(
            '/case/loss-19831121',
            'Dai Lung',
            'A rescue photograph and a casualty table point to a name.',
            'Possible match',
          ),
          item(
            '/case/loss-19760712',
            'Sleipner',
            'The timber cargo fits. The dates still disagree.',
            'Possible match',
          ),
          item(
            '/wrecks/ss-justicia-1918',
            'SS Justicia',
            'The attack began one day and the ship sank the next.',
            'Two dates',
          ),
          item('/wrecks/hms-curacoa-1942', 'HMS Curacoa', 'Two entries, one collision.', 'Two sections'),
        ]) +
        '<h2>Community clues</h2>' +
        (rows.length
          ? rows.map((e) => evidence(e, false)).join('')
          : '<p>New leads appear here when we can match a passage to a public source.</p>') +
        '<p>' +
        more('/investigations', 'Investigate a ship') +
        '</p>',
    )
  }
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
      contribute(x.ship, 'Can an independent account confirm what happened?', await entries(env, x.ship)),
    { index: false },
  )
}
export async function catalog(req, env) {
  const u = new URL(req.url),
    path = u.pathname
  if (path === '/contribute')
    return html(req, 'Contribute', 'Add a ship, share a source or investigate a loss.', form(), {
      index: false,
      contribute: true,
    })
  if (path === '/sources') return sources(req)
  if (path === '/regions') return directory(req)
  if (path === '/sitemap.xml' || path.startsWith('/sitemaps/')) return sitemaps(req, env, path)
  if (path === '/api/sources') return json(req, downloads)
  if (['/discoveries', '/investigations', '/proposals'].includes(path) || path.startsWith('/proposals/'))
    return community(req, env, u)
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
