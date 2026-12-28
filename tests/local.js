import { DatabaseSync } from 'node:sqlite'
import { readFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { atlasHeaders } from '../worker/atlas-headers.js'
import worker from '../worker/index.js'

export function database(filename = ':memory:') {
  const db = new DatabaseSync(filename)
  db.exec(readFileSync('worker/schema.sql', 'utf8'))
  db.exec(readFileSync('worker/coast.sql', 'utf8'))
  db.exec(readFileSync('worker/research.sql', 'utf8'))
  db.exec(readFileSync('worker/accounts.sql', 'utf8'))
  db.exec(readFileSync('worker/discovery.sql', 'utf8'))
  db.exec(readFileSync('worker/sponsor.sql','utf8'))
  return {
    db,
    fixtureAuth: 'legacy-test',
    prepare(sql) {
      const st = db.prepare(sql)
      return {
        bind(...a) {
          return {
            first: () => st.get(...a),
            run: () => ({ meta: st.run(...a) }),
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
  const file = process.env.CATALOG_FILE || (existsSync('edition.sqlite') && 'edition.sqlite')
  const PACKED = !!file
  if (PACKED) CATALOG.db.prepare('ATTACH DATABASE ? AS catalog').run(file)
  else CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  const map = process.env.ATLAS_FILE || (existsSync('Atlas.sqlite') && 'Atlas.sqlite')
  if (map) CATALOG.db.prepare('ATTACH DATABASE ? AS mapping').run(map)
  const world = process.env.WORLD_FILE || (existsSync('World.sqlite') && 'World.sqlite')
  if (world) CATALOG.db.prepare('ATTACH DATABASE ? AS world').run(world)
  createServer(async (req, res) => {
    const port=Number(process.env.PORT)||4173
    if(!['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host)){
      res.writeHead(403);res.end();return
    }
    const url = new URL(req.url, 'http://' + req.headers.host)
    if (url.host !== req.headers.host || url.protocol!=='http:') { res.writeHead(400);res.end();return }
    if (url.pathname === '/atlas') url.pathname='/atlas.html'
    for(const [name,value] of Object.entries(atlasHeaders(url.pathname))) res.setHeader(name,value)
    if (
      url.pathname !== '/' &&
      (!url.pathname.includes('.') ||
        url.pathname.endsWith('.xml') ||
        url.pathname === '/findings.atom' ||
        url.pathname.startsWith('/reports/') ||
        url.pathname.startsWith('/api/'))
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
          CATALOG,
          PACKED,
          WORLD_INDEX: !!world,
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
    const path = url.pathname === '/' ? '/index.html' : url.pathname
    try {
      if (!/^\/[a-z0-9_/.-]+$/i.test(path) || path.includes('..')) throw Error()
      const file = readFileSync('public' + path)
      const mime = {
        html: 'text/html',
        css: 'text/css',
        png: 'image/png',
        gz: 'application/gzip',
        json: 'application/json',
        svg: 'image/svg+xml',
        webp: 'image/webp',
        woff2: 'font/woff2',
        ttf: 'font/ttf',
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
