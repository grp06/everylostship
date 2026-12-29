import { statuses } from './archive.mjs'

const escape = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const h = (s) => String(s).replace(/[&<>"']/g, (ch) => escape[ch])
const number = (n) => n.toLocaleString('en-US')
const link = (url, text) => `<a href="${h(url)}">${h(text)} ↗</a>`
const shipLink = (slug, text) => `<a href="/ships/${slug}">${h(text)}</a>`
const label = (text) => `<span class="label">${h(text)}</span>`
const map = (items, fn) => items.map(fn).join('')
const sections = { ships: 'Catalog', evidence: 'Evidence', notes: 'Field notes', questions: 'Questions', sources: 'Sources' }

function query(filters) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value)
  return params.size ? '?' + h(params.toString()) : ''
}

function select(name, title, all, options, value) {
  return `<label>${title}<select name="${name}"><option value="">${all}</option>
    ${map(options, ([id, text]) => `<option value="${h(id)}"${id === value ? ' selected' : ''}>${h(text)}</option>`)}
    </select></label>`
}

function pager({ page, pageSize, total, filters }) {
  const last = Math.max(1, Math.ceil(total / pageSize))
  if (last === 1 && page === 1) return ''
  const go = (n, text) => `<a href="${query({ ...filters, page: n })}">${text}</a>`
  return `<nav class="pager" aria-label="Pages">
    ${page > 1 ? go(Math.min(last, page - 1), '← Previous') : '<span></span>'}
    <span>${number(page)} / ${number(last)}</span>
    ${page < last ? go(page + 1, 'Next →') : '<span></span>'}</nav>`
}

function catalog(data, result) {
  const { q, year, region, source } = result.filters
  const active = q || year || region || source
  return `<div class="hero"><div>${label('Maritime atlas  /  ' + data.edition)}
    <h1>Ship register</h1><p>${number(data.rows)} records from ${data.collections.size} collections. Compare accounts of the same loss.</p></div>
    <img src="/ship.svg" width="360" height="160" alt=""></div>
    <form class="filters" role="search" action="/ships">
      <label>Ship name<input type="search" name="q" maxlength="100" placeholder="Try Titanic" value="${h(q)}"></label>
      <label>Year<input name="year" inputmode="numeric" pattern="[0-9]{4}" placeholder="Any" value="${h(year)}"></label>
      ${select('region', 'Region', 'All waters', data.regions.map((s) => [s, s]), region)}
      ${select('source', 'Collection', 'All collections', [...data.collections].map(([id, f]) => [id, f.name]), source)}
      <button>Search</button>
    </form>
    <div class="bar"><h2>${number(result.total)} ${result.total === 1 ? 'entry' : 'entries'}</h2>
      ${active ? '<a href="/ships">Clear filters</a>' : '<small>Most source records first</small>'}</div>
    <div class="register">
      <div class="row label" aria-hidden="true"><span>Vessel</span><span>Year</span><span>Region</span><span>Records</span><span></span></div>
      ${map(result.items, (r) => `<a class="row" href="/ships/${r.slug}">
        <strong>${h(r.name)}${r.discovery || r.claims || r.dates ? '<small> · Evidence</small>' : ''}</strong>
        <span>${h(r.year || 'Undated')}</span><span>${h(r.region || 'Unspecified')}</span>
        <span>${r.records}<span class="mobile"> ${r.records === 1 ? 'record' : 'records'}</span></span><span aria-hidden="true">→</span></a>`)}
    </div>
    ${result.items.length ? '' : '<p>No entries here. Try a shorter name or <a href="/ships">browse all ships</a>.</p>'}
    ${pager(result)}`
}

function citation(s) {
  return `<li>${link(s.url, s.title)}<small>${h(s.locator)}</small></li>`
}

function source(file) {
  return `<p class="credit">${link(file.source, file.name)} · ${h(file.edition)}<br>
    ${h(file.attribution)} ${link(file.licenseUrl, file.license)}</p>`
}

function ship(value) {
  const { records, discovery, evidence, slug } = value
  const name = records[0].name
  const causes = evidence.filter(e => e.claim.field === 'cause')
  const dates = evidence.filter(e => e.claim.field !== 'cause')
  return `${label('Catalog  /  ' + (records[0].year || 'Undated'))}<h1>${h(name)}</h1>
    <a href="/ships${query({ q: name })}">Find similar names</a>
    ${discovery ? `<aside>${label('Research question')}<h2><a href="/questions/${slug}">${h(discovery.question)}</a></h2>
      <p>${h(discovery.answer)}</p></aside>` : ''}
    ${causes.length ? `<h2>Cause of loss</h2>${map(causes, (e) => claimRow(e.claim, name))}` : ''}
    ${dates.length ? `<h2>Event dates</h2>${map(dates, (e) => claimRow(e.claim, name))}` : ''}
    <h2>Source records (${records.length})</h2>
    <p>A shared entry can group different reports. Check dates and names before identifying a vessel. Status describes the source record.</p>
    ${map(records, (r) => `<article><h3>${h(r.name)}</h3>
      <dl>${map([['Date', r.date || r.year || 'Undated'], ['Region', r.region], ['Type', r.type], ['Flag', r.flag],
        ['Reported cause', r.cause], ['Record status', r.status]], ([key, val]) =>
          val ? `<div><dt>${key}</dt><dd>${h(val)}</dd></div>` : '')}</dl>
      ${r.list_url ? link(r.list_url, 'Original list') : ''}
      ${source(r.collection)}</article>`)}`
}

function subject(field) {
  return field === 'cause' ? 'Cause of loss' : field[0].toUpperCase() + field.slice(1, -5) + ' date'
}

function claimRow(c, name) {
  return `<a class="choice" href="/evidence/${c.id}">${label(c.status)}
    <strong>${h(name)} · ${h(c.value)}<small>${h(subject(c.field))}</small></strong><span>→</span></a>`
}

function evidence(data, result) {
  const { status, kind } = result.filters
  return `${label('Research')}<h1>Evidence</h1>
    <p>Compare published findings with the documents behind them. External scans and websites need a connection.</p>
    ${discoveries(result.discoveries)}
    <h2>Open claims (${result.total})</h2>
    ${data.byId.size ? `<form class="inline">
      ${select('kind', 'Type', 'All types', [['cause', 'Cause of loss'], ['date', 'Event dates']], kind)}
      ${select('status', 'Status', 'All statuses', statuses.map((s) => [s, s]), status)}
      <button>Filter</button></form>
      ${map(result.items, (c) => claimRow(c, data.bySlug.get(c.slug)[0].name))}
      ${pager(result)}` : `<p>${data.snapshot ? 'This snapshot contains no open claims.' :
        'Open claims are available only when you load a snapshot that includes them.'}</p>`}`
}

function claimCitation(s) {
  if (s.key) return `<li>${link(s.url, s.key === 'list' ? 'British loss list' : 'Comparison account')}
    <small>${h(s.locator || 'No locator supplied')} · Source family ${h(s.family)}</small></li>`
  const site = new URL(s.url)
  const title = site.pathname === '/' ? 'Publisher homepage' : 'Source article'
  return `<li>${link(s.url, title + ' · ' + site.hostname)}<small>Source family ${h(s.family)}</small></li>`
}

function claim(data, { claim: c, citations }) {
  const name = data.bySlug.get(c.slug)[0].name
  const explanation = {
    checked: 'A reading has been checked against a source. Independent confirmation is still needed.',
    corroborated: 'The archived readings report agreement across source families.',
    disputed: 'The evidence leaves a conflict unresolved. Treat this reading as a proposal.',
  }
  return `${label(subject(c.field) + '  /  ' + c.status)}<h1>${h(name)}</h1>
    <p>${shipLink(c.slug, 'View catalog records')}</p>
    <aside><h2>${h(c.value)}</h2><p>${explanation[c.status]}</p></aside>
    <h2>Sources</h2><ol>${map(citations, claimCitation)}</ol>
    <small>Claim ID <code>${c.id}</code></small>`
}

function notes({ items, q }) {
  return `${label('Research')}<h1>Field notes</h1>
    <form class="inline" role="search"><label>Ship, place or subject<input type="search" name="q" maxlength="100" value="${h(q)}"></label>
    <button>Search</button></form>
    ${items.length ? map(items, (n) => `<a class="choice" href="/notes/${n.slug}">
      ${label(n.topic)}<div><strong>${h(n.name)}</strong><small>${h(n.place)} · ${h(n.date)}</small></div><span>→</span></a>`)
      : '<p>No matching notes. <a href="/notes">Read all field notes</a>.</p>'}`
}

function note(n) {
  return `${label('Field notes  /  ' + n.topic)}<h1>${h(n.name)}</h1>
    <small>${h(n.place)} · ${h(n.date)}</small><p>${h(n.finding)}</p><p>${h(n.limit)}</p>
    <aside>${label('Open question')}<h2>${h(n.question)}</h2></aside>
    <h2>Sources</h2><ol>${map(n.sources, citation)}</ol>
    <a href="/ships${query({ q: n.name })}">Search the catalog for this name</a>`
}

function discoveries(items) {
  return map(items, (d) => `<a class="choice" href="/questions/${d.slug}">
    ${label(d.name + ' / ' + d.year)}<strong>${h(d.question)}</strong><span>→</span></a>`)
}

function questions(data) {
  return `${label('Research')}<h1>Questions</h1>
    <p>Read the findings, inspect the sources and follow the questions researchers left open.</p>
    ${discoveries(data.discoveries)}
    <h2>From the field notes</h2>${map(data.notes, (n) => `<a class="choice" href="/notes/${n.slug}">
      ${label(n.name)}<strong>${h(n.question)}</strong><span>→</span></a>`)}`
}

function discovery(d) {
  return `${label('Published finding')}<h1>${h(d.question)}</h1>
    ${shipLink(d.slug, d.name + ' · ' + d.year)}<p>${h(d.answer)}</p><small>${h(d.credit)}</small>
    ${d.disputed?.length ? `<p>Disputed catalog fields · ${h(d.disputed.join(', '))}</p>` : ''}
    <h2>Evidence</h2>${map(d.evidence, (s) => `<article><h3>${h(s.title)}</h3><p>${h(s.text)}</p>
      ${link(s.url, s.locator)}</article>`)}
    <h2>Open questions</h2>${map(d.followups, (f) => `<article id="${f.id}"><h3>${h(f.question)}</h3>
      <p>${h(f.method)}</p>${link(f.source, 'Starting source')}</article>`)}`
}

function sources(value) {
  return `${label('Catalog  /  ' + value.edition)}<h1>Sources &amp; rights</h1>
    <p>Each collection has its own terms. Retain the credits and notices. The software license covers code only.
    Editorial writing and linked material retain their respective rights.</p>
    ${map(value.files, (f) => `<article><h3>${h(f.name)}</h3>
      <p>${number(f.rows)} records · ${h(f.notes)}</p>${source(f)}</article>`)}
    <details><summary>Original catalog guide</summary><pre>${h(value.readme)}</pre></details>`
}

export function render(data, path, value) {
  const [, section, id] = path.split('/')
  let body, title = sections[section]
  switch (section) {
    case 'ships': body = id ? ship(value) : catalog(data, value); break
    case 'notes': body = id ? note(value) : notes(value); break
    case 'evidence': body = id ? claim(data, value) : evidence(data, value); break
    case 'questions': body = id ? discovery(value) : questions(data); break
    case 'sources': body = sources(value); break
    default:
      title = 'Page unavailable'
      body = `<h1>${value.status}</h1><p>${h(value.message)}</p><a href="/">Return to the catalog</a>`
  }
  if (id) title = value.name || value.records?.[0].name || data.bySlug.get(value.claim.slug)[0].name
  const params = value.filters ? { ...value.filters, page: value.page } : { q: value.q }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>${h(title)} | Every Lost Ship</title>
    <link rel="stylesheet" href="/atlas.css"></head><body>
    <header><a class="brand" href="/"><svg aria-hidden="true" viewBox="0 0 44 44" width="36" height="36">
      <circle cx="22" cy="22" r="16" fill="none" stroke="currentColor"/>
      <path fill="currentColor" d="M22 0l4 18 18 4-18 4-4 18-4-18L0 22l18-4z"/>
      <path fill="#af482b" d="M22 0v22l-4-4zM22 44V22l4 4z"/></svg>Every Lost Ship</a>
      <nav aria-label="Main">${map(Object.entries(sections), ([key, name]) =>
        `<a href="/${key}"${key === section ? ' aria-current="page"' : ''}>${name}</a>`)}</nav></header>
    <main class="${section === 'ships' && !id ? 'wide' : 'reading'}">
      ${id ? `<a class="back" href="/${section}">← ${sections[section]}</a>` : ''}${body}</main>
    <footer><span>${data.snapshot ? 'Snapshot' : 'Public catalog'} · ${h(data.edition)} · Historical research only. Never use for navigation.</span>
      <a href="/sources">Credits &amp; rights</a>${section !== 'error' ? `<a href="/api${h(path)}${query(params)}">JSON</a>` : ''}</footer>
    </body></html>`
}
