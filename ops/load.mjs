// No sockets. Each visitor has a distinct signed-in session and a real local SQLite database behind the Worker.
import { fixture, request, seed } from '../tests/staging-fixture.js'
import { area } from '../tests/coast-flow.js'
import app from '../worker/release.js'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { writeFileSync, mkdirSync } from 'node:fs'
const count = Number(process.argv[2] || 250)
assert(Number.isInteger(count) && count >= 10 && count <= 1000)
const paths = [
  '/api/atlas/world',
  '/api/atlas/coverage',
  '/api/atlas/places?q=Cocoa',
  '/api/atlas?place=cocoa-beach&radiusKm=25',
  '/api/welcome/recent',
]
const baseline = new Map()
async function run(optimized) {
  const e = fixture(true),
    latencies = [],
    errors = []
  if (!optimized) {
    e.RELEASE = ''
    e.WORLD_TOTALS = ''
  }
  const visitors = await Promise.all(Array.from({ length: count }, (_, i) => seed(e, i)))
  const visit = async (path, h, body, expected = 200) => {
    const t = performance.now()
    const response = await app.fetch(request(path, h, body), e)
    const text = await response.text()
    latencies.push(performance.now() - t)
    if (response.status !== expected) errors.push({ path, status: response.status })
    if (!body) {
      if (!baseline.has(path)) baseline.set(path, text)
      assert.equal(text === baseline.get(path), true, 'Catalog changed for ' + path)
    }
    return JSON.parse(text)
  }
  // Check the cold path independently before a synchronized warm arrival.
  for (const path of paths) await visit(path, visitors[0])
  latencies.length = 0
  e.DB.db.exec('DELETE FROM ops_metrics')
  const t = performance.now()
  await Promise.all(
    visitors.map(async (h, i) => {
      for (const path of paths) await visit(path, h)
      if (i % 5 === 0) await visit('/api/coast/start', h, area, 201)
    }),
  )
  const duration = performance.now() - t
  assert.deepEqual(errors, [])
  const db = e.DB.db
  const data = db.prepare('SELECT sum(hits) requests,sum(cached) hits FROM ops_metrics').get()
  assert.equal(data.requests, latencies.length)
  assert.equal(data.hits, optimized ? count * 2 : 0)
  const runs = db.prepare('SELECT count(*) n FROM runs').get().n
  assert.equal(runs, Math.ceil(count / 5))
  latencies.sort((a, b) => a - b)
  const result = {
    visitors: count,
    ...data,
    runs,
    errors: errors.length,
    durationMs: Math.round(duration),
    requestsPerSecond: Math.round((1000 * latencies.length) / duration),
    p50Ms: Math.ceil(latencies[Math.ceil(latencies.length * 0.5) - 1]),
    p95Ms: Math.ceil(latencies[Math.ceil(latencies.length * 0.95) - 1]),
  }
  db.close()
  e.CATALOG.db.close()
  return result
}
const report = { baseline: await run(false), optimized: await run(true) }
console.log(report)
mkdirSync('.staging', { recursive: true })
writeFileSync('.staging/load.json', JSON.stringify(report, null, 2))
