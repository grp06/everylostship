import { folioAssets } from '../ops/folio-assets.mjs'
import { gunzipSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { chartBuilder } from '../ops/charts.mjs'
import { grid } from '../public/atlas/coast.js'
import { atlasHeaders } from '../worker/atlas-headers.js'
import { openIndex } from '../research/documents/local.js'
import worker from '../worker/index.js'

export function database(filename = ':memory:') {
  const db = new DatabaseSync(filename)
  db.exec(readFileSync('worker/schema.sql', 'utf8'))
  db.exec(readFileSync('worker/coast.sql', 'utf8'))
  db.exec(readFileSync('worker/research.sql', 'utf8'))
  db.exec(readFileSync('worker/accounts.sql', 'utf8'))
  db.exec(readFileSync('worker/discovery.sql', 'utf8'))
  db.exec(readFileSync('worker/welcome.sql', 'utf8'))
  db.exec(readFileSync('worker/archive.sql', 'utf8'))
  db.exec(readFileSync('worker/recognition.sql', 'utf8'))
  db.exec(readFileSync('worker/peer.sql', 'utf8'))
  db.exec(readFileSync('worker/campaign.sql', 'utf8'))
  db.exec(readFileSync('worker/campaign-feed.sql', 'utf8'))
  db.exec(readFileSync('worker/campaign-intake.sql', 'utf8'))
  db.exec(readFileSync('worker/campaign-references.sql', 'utf8'))
  db.exec(readFileSync('worker/campaign-joint.sql', 'utf8'))
  db.exec(readFileSync('worker/campaign-checks.sql', 'utf8'))
  db.exec(readFileSync('worker/campaign-roots.sql', 'utf8'))
  db.exec(readFileSync('worker/campaign-lookup.sql', 'utf8'))
  db.exec(readFileSync('worker/expeditions.sql', 'utf8'))
  db.exec(readFileSync('worker/evidence-review.sql', 'utf8'))
  db.exec(readFileSync('worker/donate/schema.sql', 'utf8'))
  if (!db.prepare("SELECT 1 FROM pragma_table_info('donation_runs') WHERE name='keep_report'").get())
    db.exec(readFileSync('worker/donate/retention.sql', 'utf8'))
  db.exec(readFileSync('worker/impact/schema.sql', 'utf8'))
  db.exec(readFileSync('worker/open.sql', 'utf8'))
  db.exec(readFileSync('worker/donate/publication.sql', 'utf8'))
  db.exec(readFileSync('worker/open-dates.sql', 'utf8'))
  db.exec(readFileSync('worker/transcription.sql', 'utf8'))
  db.exec(readFileSync('worker/volunteer/schema.sql', 'utf8'))
  return {
    db,
    fixtureAuth: 'legacy-test',
    prepare(sql) {
      const st = db.prepare(sql)
      return {
        bind(...a) {
          return {
            first: () => st.get(...a),
            run: () => st.columns().length ? { results: st.all(...a), meta: { changes: 0 } } : { meta: st.run(...a) },
            all: () => ({ results: st.all(...a) }),
          }
        },
      }
    },
    batch(qs) {
      db.exec('BEGIN')
      try {
        const results = qs.map((q) => q.run())
        db.exec('COMMIT')
        return results
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Optional file-backed research DB. Never point this at the catalog.
  const DB = database(process.env.RESEARCH_FILE),
    CATALOG = database()
  const impactPreview = !!DB.db.prepare("SELECT 1 FROM sqlite_master WHERE name='impact_preview'").get()
  const file = process.env.CATALOG_FILE || (existsSync('edition.sqlite') && 'edition.sqlite')
  const documents = process.env.DOCUMENT_INDEX_FILE || (existsSync('index.sqlite') && 'index.sqlite')
  const DOCUMENT_INDEX = documents ? openIndex(documents).binding : undefined
  const PACKED = !!file
  if (PACKED) CATALOG.db.prepare('ATTACH DATABASE ? AS catalog').run(file)
  else CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  const map = process.env.ATLAS_FILE || (existsSync('Atlas.sqlite') && 'Atlas.sqlite')
  if (map) CATALOG.db.prepare('ATTACH DATABASE ? AS mapping').run(map)
  const world = process.env.WORLD_FILE || (existsSync('World.sqlite') && 'World.sqlite')
  if (world) CATALOG.db.prepare('ATTACH DATABASE ? AS world').run(world)
  let buildChart
  createServer(async (req, res) => {
    const port = Number(process.env.PORT) || 4173
    if (!['localhost:' + port, '127.0.0.1:' + port].includes(req.headers.host)) {
      res.writeHead(403)
      res.end()
      return
    }
    const url = new URL(req.url, 'http://' + req.headers.host)
    if (url.host !== req.headers.host || url.protocol !== 'http:') {
      res.writeHead(400)
      res.end()
      return
    }
    if (['/donate', '/donate/'].includes(url.pathname)) url.pathname = '/donate/index.html'
    if (['/volunteer', '/volunteer/'].includes(url.pathname)) url.pathname = '/volunteer/index.html'
    if (/^\/campaign\/ship\/[a-z0-9][a-z0-9-]{0,124}$/.test(url.pathname)) url.pathname = '/campaign.html'
    if (url.pathname === '/campaign') url.pathname = '/campaign.html'
    if (url.pathname === '/agents') url.pathname = '/agents.html'
    if (['/transcribe', '/transcribe/'].includes(url.pathname)) url.pathname = '/transcribe.html'
    if (['/folio', '/folio/'].includes(url.pathname)) url.pathname = '/folio.html'
    if (['/open', '/open/'].includes(url.pathname)) url.pathname = '/open.html'
    if (url.pathname === '/atlas') url.pathname = '/atlas.html'
    for (const [name, value] of Object.entries(atlasHeaders(url.pathname))) res.setHeader(name, value)
    if (
      !url.pathname.includes('.') ||
      url.pathname === '/index.html' ||
      url.pathname.endsWith('.xml') ||
      url.pathname === '/findings.atom' ||
      url.pathname.startsWith('/reports/') ||
      url.pathname.startsWith('/api/')
    ) {
      const chunks = []
      for await (const part of req) chunks.push(part)
      const a = await worker.fetch(
        new Request(url, {
          method: req.method,
          headers: req.headers,
          body: chunks.length ? Buffer.concat(chunks) : undefined,
        }),
        {
          DB,
          ASSETS: ['/', '/index', '/index.html'].includes(url.pathname)
            ? {
                fetch: async () =>
                  new Response(await readFile('public/index.html'), {
                    headers: { 'Content-Type': 'text/html; charset=utf-8' },
                  }),
              }
            : undefined,
          CATALOG,
          DOCUMENT_INDEX,
          PACKED,
          WORLD_INDEX: !!world,
          impactPreview,
          localInstructions: path => readFile('public' + path, 'utf8'),
          localHistory: async (file) => {
            if (!/^\/histories\/data\/[a-f0-9]{2}\.json$/.test(file)) throw Error('Invalid history file')
            return JSON.parse(await readFile('public' + file, 'utf8'))
          },
          localGuide: process.env.GUIDE_DIR
            ? async (name) => {
                if (!/^(sources|[a-f0-9]{2})$/.test(name)) throw Error('Invalid guide file')
                return JSON.parse(gunzipSync(await readFile(process.env.GUIDE_DIR + '/' + name)))
              }
            : undefined,
          PARALLEL_API_KEY: process.env.PARALLEL_API_KEY,
          PARALLEL_DAILY_LIMIT: process.env.PARALLEL_DAILY_LIMIT,
          AUTH_MODE: 'google',
          GOOGLE_CLIENT_ID:
            process.env.GOOGLE_CLIENT_ID ||
            readFileSync('wrangler.toml', 'utf8').match(/GOOGLE_CLIENT_ID = "([^"]+)"/)?.[1],
        },
      )
      const headers = Object.fromEntries(a.headers)
      if (a.headers.has('set-cookie')) headers['set-cookie'] = a.headers.getSetCookie()
      res.writeHead(a.status, headers)
      res.end(Buffer.from(await a.arrayBuffer()))
      return
    }
    const path = url.pathname
    try {
      if (!/^\/[a-z0-9_/.-]+$/i.test(path) || path.includes('..')) throw Error()
      const chart = path.match(/^\/atlas\/charts\/(\d+)\.gz$/)
      if (chart && Number(chart[1]) < grid * grid) {
        buildChart ??= chartBuilder()
        res.writeHead(200, { 'Content-Type': 'application/gzip', 'Cache-Control': 'private, max-age=3600' })
        res.end(buildChart(Number(chart[1])))
        return
      }
      if (path.startsWith('/atlas/') && /\.(webp|gz|ttf|js|css)$/.test(path)) {
        const meta = await stat('public' + path)
        const tag = `W/"${meta.size}-${meta.mtimeMs}"`
        res.setHeader('ETag', tag)
        res.setHeader('Cache-Control', /\.(webp|gz|ttf)$/.test(path) ? 'private, max-age=3600' : 'no-cache')
        if (req.headers['if-none-match'] === tag) {
          res.writeHead(304)
          res.end()
          return
        }
      }
      const tool = path.startsWith('/folio/tools/') && path.slice(13)
      const file = await readFile(tool && Object.hasOwn(folioAssets, tool)
        ? 'node_modules/' + folioAssets[tool] : 'public' + path)
      if (path.startsWith('/folio')) res.setHeader('Content-Security-Policy',
        "default-src 'self'; object-src 'none'; base-uri 'none'" +
        (path === '/folio/tools/worker.js' ? "; script-src 'self' 'wasm-unsafe-eval'" : ''))
      const mime = {
        html: 'text/html',
        css: 'text/css',
        png: 'image/png',
        jpg: 'image/jpeg',
        gz: 'application/gzip',
        json: 'application/json',
        svg: 'image/svg+xml',
        webp: 'image/webp',
        woff2: 'font/woff2',
        ttf: 'font/ttf',
        md: 'text/markdown; charset=utf-8',
        js: 'text/javascript',
      }
      res.setHeader('Content-Type', mime[path.split('.').pop()] || 'text/plain')
      res.end(file)
    } catch {
      res.writeHead(404)
      res.end()
    }
  }).listen(Number(process.env.PORT) || 4173, '127.0.0.1', () =>
    console.log('http://localhost:' + (process.env.PORT || 4173)),
  )
}
