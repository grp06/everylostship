// Time complete JSON requests over loopback, including serialization and parsing.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const child = spawn(
  process.execPath,
  [fileURLToPath(new URL('./local.js', import.meta.url)), process.argv[2]],
  { env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'] },
)
const closed = once(child, 'exit')
try {
  const base = await Promise.race([
    once(child.stdout, 'data').then(([chunk]) => new URL(chunk.toString().trim())),
    closed.then(() => {
      throw new Error('Local server failed to start')
    }),
  ])
  const queries = [
    'documents/return-1906?page=14',
    'documents/return-1906/ships?page=14&limit=24',
    'opportunities?priority=A&limit=12',
    'opportunities?document=catalog-sa',
    'opportunities?collection=wiki&vessel=Arendal',
    'opportunities?area=England&role=incident',
    'opportunities?priority=A&shared=true',
    'opportunities/random',
    'opportunities/random?priority=A',
    'opportunities/random?collection=wiki',
    'opportunities/random?document=catalog-wiki',
  ]
  const times = queries.map(() => [])
  for (let i = 0; i < 21; i++) {
    for (const [j, q] of queries.entries()) {
      const start = performance.now()
      const response = await fetch(new URL('/api/' + q, base))
      const body = await response.json()
      assert.equal(response.status, 200, q)
      assert(
        body.pages?.length || body.ships?.length || body.opportunities?.length || body.opportunity?.id,
        q,
      )
      if (i) times[j].push(performance.now() - start)
    }
  }
  console.log('Loopback milliseconds across 20 warm requests per query')
  for (const [j, q] of queries.entries()) {
    const values = times[j].sort((a, b) => a - b)
    console.log(q, 'p50', values[9].toFixed(2), 'p95', values[18].toFixed(2))
  }
} finally {
  child.kill()
  await closed
}
