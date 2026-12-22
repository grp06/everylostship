import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { documentIndex } from '../../worker/document-index.js'

export function openIndex(path) {
  const db = new DatabaseSync(path, { readOnly: true })
  const env = {
    DOCUMENT_INDEX: {
      prepare(sql) {
        const stmt = db.prepare(sql)
        function binding(...vars) {
          return {
            bind: binding,
            first: () => stmt.get(...vars) || null,
            all: () => ({ results: stmt.all(...vars) }),
          }
        }
        return binding()
      },
    },
  }
  return { db, binding: env.DOCUMENT_INDEX, fetch: (request) => documentIndex(request, env) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const index = openIndex(process.argv[2])
  const server = createServer(async (req, res) => {
    try {
      const response = await index.fetch(new Request('http://localhost' + req.url, { method: req.method }))
      if (!response) return res.writeHead(404).end()
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(Buffer.from(await response.arrayBuffer()))
    } catch {
      res.writeHead(400).end()
    }
  })
  server.listen(Number(process.env.PORT || 4391), '127.0.0.1', () =>
    console.log('http://127.0.0.1:' + server.address().port + '/api/documents/manifest'),
  )
}
