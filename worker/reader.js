import { shipAnchor as key, storyId } from './donate/story.js'
import { collection, labels, themes } from '../research/investigations/collection.js'
import plates from '../research/investigations/plates.json' with { type: 'json' }
import register from '../research/investigations/document.json' with { type: 'json' }

const base = '/investigations/'
const origin = 'https://everylostship.com'
const shelfTitle = 'Illustrated shipwreck investigations'
const pathFor = (story) => base + story.id
export const readerPaths = [base, ...collection.map(pathFor)]
const count = collection.reduce((n, s) => n + s.ships.length, 0)
const num = (n) => String(n).padStart(2, '0')
const esc = (s) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const help = (s, i) => '/donate?target=' + storyId(s, i)
// Only editorial matches get a return link. A name alone is not a vessel identifier.
export const readingBySlug = new Map()
for (const story of collection) {
  for (const ship of story.ships) {
    if (ship.slug)
      readingBySlug.set(ship.slug, { path: pathFor(story) + '#' + key(ship), title: story.title })
  }
}
const art = (s) => base + 'plates/' + s.id + '.webp'
const preview = (s) => base + 'previews/' + s.id + '.webp'
const arrow =
  '<svg width="22" height="18" aria-hidden="true" viewBox="0 0 22 18"><path d="M1 9h19m-7-7 7 7-7 7" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>'
const field = (placeholder) =>
  `<label class="search"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 7 7"/></svg><input type="search" aria-label="${placeholder}" placeholder="${placeholder}"></label>`
const share =
  '<button class="share js" type="button"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8"><path d="M12 16V2m-5 5 5-5 5 5M4 11v10h16V11"/></svg><span aria-live="polite">Share</span></button>'
const brand =
  '<a class="brand" href="/"><img src="/mark.svg" width="36" height="36" alt="">Every Lost Ship</a>'

function shelf() {
  const first = collection[0]
  return `<section class="cover">
    <img src="/investigations/storm.webp" alt="" fetchpriority="high">
    <div class="wrap">
      <div class="eyebrow">Featured story &nbsp; / &nbsp; November 1890</div>
      <h1>One storm,<br><em>fourteen ships</em></h1>
      <p>Through the sleet, someone spotted a burning tar barrel. Five men came ashore alive. Was their ship called <i>Flora Ross</i> or <i>Flower of Ross</i>?</p>
      <a class="button" href="${pathFor(first)}">Read the story ${arrow}</a>
    </div>
    <span class="credit">Modern illustration</span>
  </section>
  <section class="wrap" id="collection">
    <div class="toolbar">
      <div><div class="eyebrow">${collection.length} stories &nbsp; / &nbsp; ${count} ships</div><h2>Stories from the archives</h2></div>
      <div class="filters js">${field('Search a ship, place or year')}</div>
    </div>
    <p class="scope">The ${count} ships include rescuers and ships that survived. Compare accounts, read the sources or help check an open question with your AI agent.</p>
    <div class="themes js" role="group" aria-label="Filter stories by theme">
      <button type="button" aria-pressed="true" data-theme="">All ${collection.length}</button>
      ${Object.entries(themes)
        .map(
          ([name, entries]) =>
            `<button type="button" aria-pressed="false" data-theme="${entries.map((e) => e.id).join(' ')}">${esc(name)}</button>`,
        )
        .join('')}
    </div>
    <p role="status" class="results" hidden></p>
    <div class="grid">${collection
      .map(
        (
          s,
          i,
        ) => `<article class="card" data-story="${s.id}" data-names="${esc([s.topic, s.answer.question, s.comparison.title, ...s.ships.map((v) => v.name + ' ' + v.area)].join('|'))}">
      <a class="entry" href="${pathFor(s)}">
        <div class="frame"><img src="${preview(s)}" alt="${esc(plates[s.id].alt)}" class="${s.id}" loading="lazy"><span>${num(i + 1)}</span></div>
        <div class="meta">${esc(s.region)} · ${s.ships.length} ships</div>
        <h3>${esc(s.title)} ${arrow}</h3>
        <p>${esc(s.intro)}</p>
        <div class="date">${esc(s.date)}</div>
      </a>
      <div class="matches">${s.ships.map((v) => `<a hidden href="${pathFor(s)}#${key(v)}">${esc(v.name)} ↗</a>`).join('')}</div>
    </article>`,
      )
      .join('')}</div>
  </section>`
}

function cite(s, block) {
  return `<span class="refs">${block.refs
    .map((ref) => {
      const i = s.sources.findIndex((v) => v.id === ref)
      const label = esc(s.sources[i].title)
      return `<a href="#source-${ref}" title="${label}" aria-label="Source ${i + 1}, ${label}">${i + 1}</a>`
    })
    .join('')}</span>`
}

function chart(s) {
  return `<figure class="chart">
    <svg role="group" aria-label="Ships by region" viewBox="0 0 640 456">
      <image href="${base}maps/${s.id}.svg" width="640" height="456"/>
      <image href="/mark.svg" x="550" y="369" width="65" height="65" opacity=".8"/>
      ${Object.entries(labels[s.id])
        .map(([area, [x, y, x2, y2]]) => {
          const n = s.ships.filter((v) => v.area === area).length
          return `<a href="#ships" data-area="${esc(area)}"><title>Show ${n} ${n === 1 ? 'ship' : 'ships'} in ${esc(area)}</title>
        ${x2 ? `<path d="M${x} ${y}L${x2} ${y2}"/>` : ''}
        <g transform="translate(${x},${y})">
          <circle class="halo" r="28"/><circle r="21"/>
          <text y="7">${n}</text> <text class="place" y="50">${esc(area)}</text>
        </g></a>`
        })
        .join('')}
    </svg>
    <figcaption><span class="js">Select a region to see its ships. </span>Numbers group ships by region. Exact sites are omitted.</figcaption>
  </figure>`
}

function timeline(s) {
  return `<section class="wrap spread" id="timeline">
    <div class="events">
      <div class="eyebrow">01 &nbsp; / &nbsp; Timeline</div>
      <div class="steps js" role="group" aria-label="Timeline steps">${s.timeline
        .map(
          (event, i) =>
            `<button type="button" aria-controls="step-${i + 1}" title="${esc(event.when)}" aria-label="${num(i + 1)} · ${esc(event.when + ' · ' + event.title)}">${num(i + 1)}</button>`,
        )
        .join('')}</div>
      <div class="stage" aria-live="polite" aria-atomic="true">
      ${s.timeline
        .map(
          (event, i) => `<div class="moment" id="step-${i + 1}">
        <div class="meta">${esc(event.when)}</div>
        <h2>${esc(event.title)}</h2><p>${esc(event.text)} ${cite(s, event)}</p>
        <div class="involved">${event.ships
          .map((name) => {
            const v = s.ships.find((ship) => ship.name === name)
            return `<a data-place="${esc(v.area)}" href="#${key(v)}">${esc(name)} ↓</a>`
          })
          .join('')}</div>
      </div>`,
        )
        .join('')}
      </div>
      <div class="playback js">
        <button type="button" class="prev" aria-label="Previous event">${arrow}</button>
        <button type="button" class="next">Next event ${arrow}</button>
        <button type="button" class="play" aria-pressed="false">▶ Play</button>
      </div>
    </div>${chart(s)}
  </section>`
}

function transcript(doc) {
  return `<blockquote>${esc(doc.transcript)}</blockquote><small>${esc(doc.rights)}</small>`
}

function evidence(s) {
  const { title, left, right, conclusion } = s.comparison
  const doc =
    s.id === 'gale' ? register : s.sources.find((a) => a.image) || s.sources.find((a) => a.transcript)
  return `<section class="evidence" id="evidence">
    <div class="wrap">
      <div class="eyebrow">02 &nbsp; / &nbsp; Compare accounts</div>
      <h2>${esc(title)}</h2>
      <div class="pair">${[left, right].map((x) => `<div><h3>${esc(x.label)}</h3><p>${esc(x.text)} ${cite(s, x)}</p></div>`).join('')}</div>
      <p class="verdict">${esc(conclusion)}</p>
    </div>
  </section>
  ${
    doc
      ? `<aside class="document wrap">
    <div>
      <div class="eyebrow">From the original</div>
      ${doc.image ? `<a class="scan" href="${base}documents/${doc.image}" target="_blank" rel="noreferrer"><img loading="lazy" src="${base}documents/${doc.image}" alt="${esc(doc.alt)}">Enlarge document ↗</a>` : ''}
      ${doc.image ? '' : transcript(doc)}
    </div>
    <div>
      <h3>${esc(doc.title)}</h3>
      <div class="byline">${esc(doc.publisher)}</div>
      ${doc.image ? transcript(doc) : ''}
      <p>${esc(doc.note)}</p>
      ${doc.locator ? `<p class="byline">${esc(doc.locator)}</p>` : ''}
      <a class="out" href="${esc(doc.url)}" target="_blank" rel="noreferrer">Open original ↗</a>
    </div>
  </aside>`
      : ''
  }`
}

function ships(s) {
  const areas = Object.keys(labels[s.id])
  return `<section class="wrap register" id="ships">
    <div class="toolbar"><div><div class="eyebrow">03 &nbsp; / &nbsp; Ship register</div>
      <h2>${s.ships.length} ships, ${s.ships.length} questions</h2></div>
      <div class="filters js">
       ${areas.length > 1 ? `<select aria-label="Region"><option value="">All regions</option>${areas.map((a) => `<option>${esc(a)}</option>`).join('')}</select>` : ''}
       ${field('Find a ship')}
      </div>
    </div>
    <p class="results" role="status" hidden></p>
    ${s.ships
      .map(
        (v, i) => `<details id="${key(v)}" data-region="${esc(v.area)}"${i === 0 ? ' open' : ''}>
      <summary><span class="folio">${num(i + 1)}</span><strong>${esc(v.name)}</strong>
        <span class="hook">${esc(v.role)}</span><span class="locality">${esc(v.area)}</span></summary>
      <div class="bio"><p>${esc(v.story)} ${cite(s, v)}</p>
        <h3>${esc(v.question)}</h3>
        <div class="actions">
          <a class="button" href="${help(s, i)}">Help check this with AI ${arrow}</a>
          ${v.slug ? `<a href="/wrecks/${v.slug}">Ship record</a>` : ''}
          <button class="brief js" type="button" aria-live="polite">Copy sources</button>
          <a href="/library?q=${encodeURIComponent(v.name)}">Search documents ↗</a>
          <a href="#${key(v)}" aria-label="Permalink to ${esc(v.name)}">Permalink</a>
        </div>
      </div>
    </details>`,
      )
      .join('')}
  </section>`
}

function sources(s) {
  const plate = plates[s.id]
  return `<section class="wrap sources" id="sources">
    <div class="eyebrow">04 &nbsp; / &nbsp; Reading room</div><h2>Sources &amp; notes</h2>
    <p class="caution">Sources may draw on the same witness or reprint the same report. Check how the accounts are connected before treating them as independent evidence.</p>
    <ol>${s.sources
      .map(
        (r, i) => `<li id="source-${r.id}" tabindex="-1">
      <span class="folio">${num(i + 1)}</span>
      <div><a class="source" href="${esc(r.url)}" rel="noreferrer" target="_blank">${esc(r.title)} ↗</a>
        <div class="byline">${esc(r.publisher)}</div></div>
      <div>${esc(r.note)}${r.transcript ? `<blockquote>${esc(r.transcript)}</blockquote><small>${esc(r.rights)}</small>` : ''}</div>
    </li>`,
      )
      .join('')}</ol>
    <div id="plate"><h3>Image &amp; chart</h3>
      <a href="${esc(plate.url)}" rel="noreferrer" target="_blank">${esc(plate.title)} ↗</a>
      <p>${esc(plate.creator)}. ${esc(plate.rights)} ${plate.license ? `<a href="${esc(plate.license)}" rel="license">License</a> ` : ''}${esc(plate.caption)}</p>
      <p>Charts show modern regional outlines simplified from <a href="https://www.soest.hawaii.edu/pwessel/gshhg/">GSHHG</a> 2.3.6 via <a href="https://pypi.org/project/basemap-data-hires/2.0.0/">Basemap</a> under <a href="/atlas/COPYING.LESSER">LGPL 3.0 or later</a>. Shorelines can change over time.</p>
    </div>
  </section>`
}

function story(s) {
  const i = collection.indexOf(s)
  const next = collection[(i + 1) % collection.length]
  const plate = plates[s.id]
  return `<article>
    <div class="lead wrap">
      <div class="intro">
        <div class="eyebrow"><a href="${base}">Stories</a> &nbsp; / &nbsp; ${num(i + 1)} of ${collection.length}</div>
        <h1>${esc(s.title)}</h1><p>${esc(s.intro)}</p>
        <div class="date">${esc(s.date)} · ${esc(s.region)}</div>
        <div class="help">
          <a href="${help(s, 0)}">Help research ${esc(s.ships[0].name)} ${arrow}</a>
          <small>Use your AI agent for up to 15 minutes. No sign-in.</small>
        </div>
      </div>
      <figure>
        <a href="${art(s)}" aria-label="Enlarge illustration"><img src="${art(s)}" class="${s.id}" alt="${esc(plate.alt)}" fetchpriority="high"></a>
        <figcaption>${esc(plate.caption)} <a href="#plate">Credit</a></figcaption>
      </figure>
    </div>
    <nav class="chapters" aria-label="In this story">
      <div class="wrap"><a href="#timeline">Timeline</a><a href="#evidence">Evidence</a><a href="#ships">Ships <span>${s.ships.length}</span></a><a href="#sources">Sources <span>${s.sources.length}</span></a>${share}</div>
    </nav>
    <section class="wrap answer" id="answer">
      <h2>${esc(s.answer.question)}</h2>
      <p>${esc(s.answer.text)} ${cite(s, s.answer)}</p>
    </section>
    ${timeline(s)}${evidence(s)}${ships(s)}${sources(s)}
  </article>
  <dialog aria-labelledby="reference-heading"><form method="dialog"><h2 id="reference-heading">Source</h2><button aria-label="Close" autofocus>×</button></form><div class="reading"></div><a class="all-notes" href="#sources">All sources ↓</a></dialog>
  <a class="continue" href="${pathFor(next)}"><div class="wrap">
    <img loading="lazy" src="${preview(next)}" alt=""><div><div class="eyebrow">Next story</div><h2>${esc(next.title)} ${arrow}</h2></div>
  </div></a>`
}

function metadata(s, url, title, description, image) {
  const publisher = { '@type': 'Organization', name: 'Every Lost Ship', url: origin + '/' }
  const trail = [
    ['Every Lost Ship', '/'],
    ['Stories', base],
  ]
  if (s) trail.push([s.title, pathFor(s)])
  const page = { name: title, description, url, image, publisher, inLanguage: 'en' }
  const content = s
    ? {
        '@type': 'Article',
        headline: s.title,
        mainEntityOfPage: url,
        isPartOf: { '@type': 'CollectionPage', name: shelfTitle, url: origin + base },
        citation: s.sources.map((r) => ({ '@type': 'CreativeWork', name: r.title, url: r.url })),
      }
    : {
        '@type': 'CollectionPage',
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: collection.length,
          itemListElement: collection.map((entry, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: entry.title,
            url: origin + pathFor(entry),
          })),
        },
      }
  const breadcrumbs = {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(([name, path], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: origin + path,
    })),
  }
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [{ ...page, ...content }, breadcrumbs],
  }).replaceAll('<', '\\u003c')
}

export function reader(path) {
  const s = collection.find((x) => pathFor(x) === path)
  const url = origin + path
  const image = origin + (s ? art(s) : base + 'storm.webp')
  const title = s ? s.topic : shelfTitle
  const description = s
    ? s.answer.text
    : `Trace ${count} ships, including rescue vessels, through ${collection.length} illustrated investigations. Compare original records from the Spanish Armada to the Arctic convoys.`
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Every Lost Ship</title>
<meta name="description" content="${esc(description)}"><link rel="canonical" href="${url}">
<meta name="robots" content="max-image-preview:large">
<meta property="og:type" content="${s ? 'article' : 'website'}"><meta property="og:site_name" content="Every Lost Ship">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${image}"><meta property="og:url" content="${url}">
<meta property="og:image:alt" content="${s ? esc(plates[s.id].alt) : 'Modern illustration of a ship in a storm'}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${metadata(s, url, title, description, image)}</script>
<link rel="icon" href="/mark.svg"><link rel="stylesheet" href="/investigations/reader.css">
<script type="module" src="/investigations/reader.js"></script>
</head><body id="top">
<header><div class="wrap">${brand}<nav aria-label="Main">
<a href="/atlas.html">Map</a><a href="${base}" aria-current="${s ? 'location' : 'page'}">Stories</a>
<a href="/community.html">Findings</a><a href="/donate">Help with research</a>
</nav></div></header>
<main>${s ? story(s) : shelf()}</main>
<footer class="wrap">${brand}<a href="/atlas.html#logbook">My logbook</a><a href="/wrecks">Ship catalog</a><a href="/library">Library</a><a href="#top">Back to top ↑</a></footer>
</body></html>`
}
