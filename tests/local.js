import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import worker from '../worker/index.js'

export function database() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('worker/schema.sql', 'utf8'))
  return {
    db,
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
    batch: (qs) => qs.map((q) => q.run()),
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const DB = database(),
    CATALOG = database()
  const PACKED = !!process.env.CATALOG_FILE
  if (PACKED) CATALOG.db.prepare('ATTACH DATABASE ? AS catalog').run(process.env.CATALOG_FILE)
  else CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1:4173')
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
        { DB, CATALOG, PACKED },
      )
      res.writeHead(a.status, Object.fromEntries(a.headers))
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
        js: 'text/javascript',
      }
      res.setHeader('Content-Type', mime[path.split('.').pop()] || 'text/plain')
      res.end(file)
    } catch {
      res.writeHead(404)
      res.end()
    }
  }).listen(Number(process.env.PORT) || 4173, '127.0.0.1', () =>
    console.log('http://127.0.0.1:' + (process.env.PORT || 4173)),
  )
}
