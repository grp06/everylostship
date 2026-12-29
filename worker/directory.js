import { indexedPage, pagesByName, withPageLinks } from './document-index.js'
import library from '../public/data/library.json' with { type: 'json' }
import { archivePolicy, collections, lookupArchive, validLookup } from './archive.js'
import { readingLinks } from './source-links.js'

const esc = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const link = (url, title) => `<a rel="noreferrer" href="${esc(url)}">${esc(title)}</a>`
const group = (label, rows, open = false) =>
  rows.length
    ? `<details${open ? ' open' : ''}><summary>${esc(label)} · ${rows.length.toLocaleString('en-US')}</summary>${rows.join('')}</details>`
    : ''
const links = (url, label, { scan, text, csv } = readingLinks(url)) =>
  [
    scan && link(scan, 'Page image'),
    link(url, label),
    text && link(text, 'Volume text'),
    csv && link(csv, 'CSV'),
  ]
    .filter(Boolean)
    .join(' · ')

export function directoryBody({
  q = '',
  indexed = false,
  example,
  pages = [],
  matches,
  error,
  portable = false,
} = {}) {
  const term = q.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  const includes = (value) =>
    String(value).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').includes(term)
  const result = matches?.hits.map(
    (h) =>
      `<p><strong>${esc(h.collection)}</strong> · ${esc(h.locator)}<br>${links(h.url, h.source === 'returns' ? 'PDF' : 'Original record', h)}
    ${h.sharedPage ? ' · ' + link(h.sharedPage.library, 'Linked records (' + h.sharedPage.linkedShips + ')') : ''}
    ${h.source === 'register' || h.match === 'directory' || h.match === 'index' ? '<br><small>' + esc(h.match) + '</small>' : ''}</p>`,
  )
  const more = Object.entries(matches?.totals || {}).flatMap(([source, total]) => {
    const next = matches.offset + matches.hits.filter((h) => h.source === source).length
    if (next >= total || next > 5000) return []
    return [
      link(
        '/library?' + new URLSearchParams({ q, source, offset: next }),
        collections[source] + ' · ' + total + ' results →',
      ),
    ]
  })
  const reports = library.reports.filter((r) => includes(r.title + ' ' + r.date))
  const studies = Object.entries(library.studies).filter(
    ([topic, urls]) => includes(topic) || urls.some(includes),
  )
  const books = library.registers.filter((r) => includes(r.title) || r.years.some(includes))
  const volumes = library.returns.filter((r) => includes(r.year))
  const showPages = portable || volumes.length === 1
  const url = (path) => (portable ? '.' + path : path)
  return `<article class="library">
    <div class="eyebrow">Every Lost Ship · Open sources</div>
    <h1>Research library</h1>
    ${q ? '' : '<p class="lede">Read original ship registers, casualty reports and research references. Download the catalog or browse by year.</p>'}
    ${
      portable
        ? '<div class="routes"><a href="./data/library.json">Source list (JSON)</a><a href="./data/README.txt">Credits and reuse</a></div><p>Expand a collection and use Find to locate a name or year. Data files are included in the download. Publisher links need internet access.</p>'
        : `<form class="lookup" action="/library" role="search"><input aria-label="Name or year" name="q" maxlength="70" placeholder="Ship name or year" required value="${esc(q)}"><button>Search</button></form>
    <p class="quiet">${q ? 'A name match can refer to another ship. Compare the date, tonnage and destination.' : indexed ? 'Search indexed ship names, reports, studies or an edition year. Try the name without SS or HMS.' : example ? 'Try an exact ship name such as Sebago, or search by year. This edition includes selected historical page matches.' : 'Search study references, report titles and edition years. The full vessel index is offline.'}</p>
    <div class="routes">${link('/folio', 'Document reader')} ${link('/transcribe', 'Transcribe a page')} ${q ? link('/library', 'All collections') : [link('/data/library.json', 'Download the source list (JSON)'), link('/sources', 'Catalog downloads'), link('/community.html', 'Community research'), link('/volunteer/#review', 'Review a disputed reading')].join(' ')}</div>`
    }
    ${example ? '<p>Try ' + link(example.library, 'page 14 of Lloyd’s 1906 casualty return') + ' to explore ' + example.linkedShips + ' linked records and compare dates.</p>' : ''}
    ${error ? '<p role="alert">The vessel index did not respond. You can still browse the collections below.</p>' : ''}
    ${q ? `<h2>Results for “${esc(q)}”</h2>` : ''}
    ${result?.join('') || ''}
    ${pages
      .slice(0, 10)
      .map(
        (p) =>
          '<p><strong>' +
          esc(p.title) +
          '</strong> · ' +
          link(
            p.library,
            (p.system === 'pdf' ? 'PDF page ' : 'Register leaf ') +
              p.number +
              ' · Linked records (' +
              p.linkedShips +
              ')',
          ) +
          '<br>' +
          links(p.url, 'Original') +
          '</p>',
      )
      .join('')}
    ${pages.length > 10 ? '<p>Showing the first ten page matches. ' + link('/api/opportunities?vessel=' + encodeURIComponent(q), 'Browse research briefs (JSON)') + '</p>' : ''}
    ${more.length ? '<div class="routes">' + more.join('') + '</div>' : ''}
    ${
      q &&
      !result?.length &&
      !pages.length &&
      !(reports.length + studies.length + books.length + volumes.length)
        ? `<p>No matches in this selection. ${link('/wrecks?q=' + encodeURIComponent(q), 'Search the catalog')} or try another spelling.</p>`
        : ''
    }
    ${group(
      'Research references',
      studies.map(
        ([topic, urls]) =>
          `<p><strong>${esc(topic)}</strong><br>${urls.map((u, i) => links(u, i + 1 + '. ' + new URL(u).hostname)).join('<br>')}</p>`,
      ),
      !!q,
    )}
    ${group(
      'UK marine accident reports',
      reports.map((r) => `<p>${esc(r.date)} · ${link(r.url, r.title)}</p>`),
      !!q,
    )}
    ${group(
      'Lloyd’s casualty returns',
      volumes.map((v) =>
        !showPages
          ? `<p>${link('/library?q=' + v.year + '#pages-' + v.year, v.year + ' · ' + v.pages + ' pages')} · ${link(v.pdf, 'PDF')} · ${link(v.text, 'Volume text')}</p>`
          : `<details${portable ? '' : ' open'} id="pages-${v.year}"><summary>${v.year} · ${v.pages} pages</summary><p>${link(v.pdf, 'PDF')} · ${link(v.text, 'Volume text')}</p>
      <p>${esc(library.leaf)} OCR can miss names or mix columns.</p>
      <p>${Array.from({ length: v.pages }, (_, i) => link(v.scan.replace('{leaf}', i), i + 1)).join(' · ')}</p></details>`,
      ),
      !!q,
    )}
    ${group(
      'Lloyd’s Register of Shipping',
      books.map(
        (r) =>
          `<p>${link(r.url, r.title)}<br>${r.files.map((f, i) => link(f.url, i ? 'Page offsets' : 'Text')).join(' · ')} · ${r.license ? link(r.license, 'Reuse terms') : 'Check item rights'}</p>`,
      ),
      !!q,
    )}
    ${
      q
        ? ''
        : group(
            'Catalog datasets',
            library.catalog.map(
              (c) =>
                `<p><strong>${esc(c.name)}</strong> · ${c.rows.toLocaleString('en-US')} entries<br>${link(url(c.url), 'CSV.gz')} · ${link(c.source, 'Publisher')} · ${link(c.licenseUrl, c.license)}<br>${esc(c.attribution)}</p>`,
            ),
          )
    }
    <h2>More collections</h2>
    ${library.collections.map((c) => '<p>' + link(c.url, c.title) + '</p>').join('')}
    <p>${link(url(library.geography[0]), 'Atlas data')} · ${link(url(library.geography[1]), 'World map sources')}</p>
    <p class="quiet">Lloyd’s volumes courtesy of ${esc(library.publisher)}. Use the publisher’s terms for each source. Links can change, require access or describe a ship unrelated to a loss.</p>
  </article>`
}

async function pageReader(req, env, id, html, json) {
  if (!/^pg-[a-f0-9]{24}$/.test(id)) return json(req, { error: 'Invalid page ID.' }, 400)
  if (!env.DOCUMENT_INDEX) return json(req, { error: 'Document index unavailable.' }, 503)
  const result = await indexedPage(env, id)
  if (!result) return json(req, { error: 'Page not indexed.' }, 404)
  const { title, page, rows, more } = result
  const label = (page.system === 'pdf' ? 'PDF page ' : 'Register leaf ') + page.number
  const volume = page.url.match(/^https:\/\/archive\.org\/download\/HECCR1890\/(\d{4})\.pdf#page=\d+$/)
  const read = volume ? link('/donate?target=folio/' + volume[1] + '/' + page.number, 'Read this page with an agent') : ''
  const questions = rows.filter((r) => r.question)
  const record = (r) => link('/wrecks/' + encodeURIComponent(r.slug), r.name + (r.year ? ' · ' + r.year : ''))
  const others = rows.filter((r) => !r.question)
  return html(
    req,
    title + ' · ' + label,
    'Read the source and compare linked catalog records.',
    `<div class="eyebrow">${link('/library', 'Research library')} · ${esc(label)}</div>
    <h1>${esc(title)}</h1>
    <div class="routes">${links(page.url, page.system === 'pdf' ? 'Original PDF' : 'Register')} ${read}</div>
    <p>Check each name against the original. A match can refer to a different vessel. These questions come from a catalog snapshot and may already have answers.</p>
    ${
      questions.length
        ? '<h2>Questions to investigate</h2>' +
          questions
            .map(
              (r) =>
                `<p><strong>${record(r)}</strong><br>${esc(r.question)} ${link('/api/opportunities/' + encodeURIComponent(r.key), 'Research brief (JSON)')}</p>`,
            )
            .join('')
        : ''
    }
    ${others.length ? '<h2>' + (questions.length ? 'Other linked records' : 'Linked records') + '</h2><p>' + others.map(record).join('<br>') + '</p>' : ''}
    ${rows.length ? '' : '<p>No linked catalog records in this edition.</p>'}
    ${more ? '<p>Showing the first 64 results. See the complete list below.</p>' : ''}
    <div class="routes">${link(page.ships, 'All linked records (JSON)')} ${link(page.metadata, 'Source and credits (JSON)')}</div>`,
    { index: false },
  )
}

export async function libraryPage(req, env, digest, html, json) {
  const params = new URL(req.url).searchParams
  if (params.has('pageId')) return pageReader(req, env, params.get('pageId'), html, json)
  const q = (params.get('q') || '').trim()
  const source = params.get('source') || undefined
  const offset = Number(params.get('offset') || 0)
  const indexed = !!archivePolicy(env).archive
  if (q.length > 70 || ((source || params.has('offset')) && !validLookup(q, undefined, source, offset)))
    return json(req, { error: 'Check the name, collection and offset.' }, 400)
  let matches, error, example, pages
  if (!q && env.DOCUMENT_INDEX) {
    const [hit] = await withPageLinks(env, [
      { source: 'returns', url: 'https://archive.org/download/HECCR1890/1906.pdf#page=14' },
    ])
    example = hit.sharedPage
  }
  if (!indexed && env.DOCUMENT_INDEX && !source && validLookup(q, undefined, source, offset)) {
    try {
      pages = await pagesByName(env, q)
    } catch {
      error = true
    }
  }
  if (indexed && validLookup(q, undefined, source, offset)) {
    try {
      const lookup = await lookupArchive(env, digest, q, undefined, source, offset)
      matches = { ...lookup.matches, hits: await withPageLinks(env, lookup.matches.hits), offset }
    } catch {
      error = true
    }
  }
  return html(
    req,
    'Research library',
    'Original scans, casualty returns, ship registers and public datasets.',
    directoryBody({ q, indexed, error, example, pages, matches }),
    { index: !q },
  )
}
