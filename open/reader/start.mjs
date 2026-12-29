import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { fold, loadArchive, statuses } from './archive.mjs'
import { render } from './views.mjs'

const css = readFileSync(new URL('atlas.css', import.meta.url))
const art = readFileSync(new URL('ship.svg', import.meta.url))
const size = 20

function validate(ok, message) {
  if (!ok) throw Object.assign(new Error(message), { status: 400 })
}

function pageNumber(params) {
  const page = params.get('page') ?? '1'
  validate(/^[1-9]\d{0,5}$/.test(page), 'Page must be a positive integer up to 999999.')
  return Number(page)
}

function text(params) {
  const q = (params.get('q') || '').trim()
  validate(q.length <= 100, 'Search with up to 100 characters.')
  return q
}

function search(data, params) {
  const q = text(params), page = pageNumber(params)
  const year = params.get('year') || '', region = params.get('region') || '', source = params.get('source') || ''
  validate(!year || /^\d{4}$/.test(year), 'Enter a four-digit year.')
  validate(!region || data.regions.includes(region), 'Choose a region from the catalog.')
  validate(!source || data.collections.has(source), 'Choose a source from the catalog.')
  const terms = fold(q).split(' ')
  const items = [], offset = (page - 1) * size
  let total = 0
  const filtered = q || year || region || source
  for (const group of data.groups) {
    const match = filtered ? group.find((r) => (!year || r.year === year) && (!region || r.region === region) &&
      (!source || r.source === source) && (!q || terms.every((term) => term && r.search.includes(term)))) : group[0]
    if (!match || total++ < offset || items.length >= size) continue
    const { slug, name, year: dateYear, date, region: area, type, source: collection } = match
    const evidence = data.byShip.get(slug) || []
    const dates = evidence.filter(e => e.claim.field !== 'cause').length
    items.push({ slug, name, year: dateYear, date, region: area, type, source: collection,
      records: group.length, claims: evidence.length - dates, dates, discovery: data.answers.has(slug) })
  }
  return { filters: { q, year, region, source }, page, pageSize: size, total, items }
}

function lookup(data, path, params) {
  const [, route, id, ...rest] = path.split('/')
  if (rest.length) return
  if (!route && !id) return { edition: data.edition, snapshot: data.snapshot, records: data.rows,
    ships: data.groups.length, claims: data.claims.length, dates: data.dates.length, notes: data.notes.length,
    discoveries: data.discoveries.length, regions: data.regions, sources: [...data.collections.keys()],
    endpoints: ['/api/ships', '/api/evidence', '/api/notes', '/api/questions', '/api/sources'] }
  if (route === 'ships') {
    if (!id) return search(data, params)
    const rows = data.bySlug.get(id)
    if (!rows) return
    return { slug: id, records: rows.map(({ search, ...row }) => ({ ...row, collection: data.collections.get(row.source) })),
      evidence: data.byShip.get(id) || [], discovery: data.answers.get(id) || null }
  }
  if (route === 'evidence') {
    if (id) return data.byId.get(id)
    const page = pageNumber(params), status = params.get('status') || '', kind = params.get('kind') || ''
    validate(!status || statuses.includes(status), 'Choose a claim status.')
    validate(!kind || kind === 'cause' || kind === 'date', 'Choose an evidence type.')
    const rows = kind === 'date' ? data.dates : kind === 'cause' ? data.claims : data.claims.concat(data.dates)
    const claims = status ? rows.filter((c) => c.status === status) : rows
    return { filters: { status, kind }, page, pageSize: size, total: claims.length,
      items: claims.slice((page - 1) * size, page * size), discoveries: data.discoveries }
  }
  if (route === 'notes') {
    if (id) return data.noteIndex.get(id)
    const q = text(params)
    return { q, items: data.notes.filter((n) => !q ||
      fold([n.name, n.place, n.date, n.topic, n.finding, n.limit, n.question].join(' ')).includes(fold(q))) }
  }
  if (route === 'questions') return id ? data.answers.get(id) : { items: data.discoveries }
  if (route === 'sources' && !id) return { edition: data.edition, files: [...data.collections.values()], readme: data.readme }
}

export function reader(data) {
  return createServer((req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-DNS-Prefetch-Control', 'off')
    function send(status, type, body) {
      res.writeHead(status, { 'Content-Type': type + '; charset=utf-8' })
      res.end(req.method === 'HEAD' ? undefined : body)
    }
    const api = req.url === '/api' || req.url.startsWith('/api/') || req.url.startsWith('/api?')
    function error(status, message) {
      if (api) return send(status, 'application/json', JSON.stringify({ error: message }))
      send(status, 'text/html', render(data, '/error', { status, message }))
    }
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD')
        return error(405, 'This reader accepts GET and HEAD requests only.')
      }
      validate(req.url.startsWith('/') && !req.url.startsWith('//'), 'Invalid request path.')
      const { pathname, searchParams } = new URL('http://localhost' + req.url)
      if (pathname === '/atlas.css') return send(200, 'text/css', css)
      if (pathname === '/ship.svg') return send(200, 'image/svg+xml', art)
      const path = api ? pathname.slice(4) || '/' : pathname === '/' ? '/ships' : pathname
      const value = lookup(data, path, searchParams)
      if (!value) return error(404, 'This page is missing from the current edition.')
      if (api) return send(200, 'application/json', JSON.stringify(value))
      send(200, 'text/html', render(data, path, value))
    } catch (err) {
      if (err.status === 400) return error(400, err.message)
      console.error(err)
      error(500, 'Unable to read this page.')
    }
  })
}

async function main(args) {
  const root = args.length && args[0] !== '--port' ? args.shift() : undefined
  if ((root !== undefined && (!root || root.startsWith('-'))) ||
      (args.length && (args.length !== 2 || args[0] !== '--port' || !/^\d{1,5}$/.test(args[1]) || Number(args[1]) > 65535))) {
    throw new Error('Usage: node open/reader/start.mjs [path-to-snapshot-directory] [--port NUMBER]')
  }
  const data = await loadArchive(root)
  const server = reader(data)
  server.on('error', (err) => {
    console.error('Cannot start reader:', err.message)
    process.exitCode = 1
  })
  server.listen(Number(args[1] ?? 8787), '127.0.0.1', () => {
    console.log('Every Lost Ship | ' + data.rows + ' records | http://127.0.0.1:' + server.address().port)
  })
}

if (import.meta.main) main(process.argv.slice(2)).catch((err) => {
  console.error('Cannot start reader:', err.message)
  process.exitCode = 1
})
