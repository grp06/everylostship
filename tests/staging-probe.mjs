// Bounded sequential probe. High concurrency belongs exclusively in ops/load.mjs.
import { target, guard, sql } from '../ops/target.mjs'
import { dir } from '../ops/cloud.mjs'
import { strict as assert } from 'node:assert'
import fs from 'node:fs'
import { performance } from 'node:perf_hooks'
import { setTimeout as wait } from 'node:timers/promises'
await guard()
const { STAGE_KEY } = JSON.parse(fs.readFileSync(dir + 'secrets.json'))
const totals = async () =>
  (
    await sql(
      'DB',
      "SELECT coalesce(sum(hits),0) requests,coalesce(sum(cached),0) hits, coalesce(sum(reads),0) reads, coalesce(sum(writes),0) writes FROM ops_metrics WHERE route='Atlas'",
    )
  )[0]
const samples = [],
  before = await totals()
for (let i = 0; i < 5; i++) {
  for (const path of ['world', 'coverage', 'places?q=Cocoa', '?place=cocoa-beach&radiusKm=25']) {
    const start = performance.now()
    const r = await fetch(
      'https://' + target.host + '/api/atlas' + (path.startsWith('?') ? '' : '/') + path,
      { headers: { 'x-stage-access': STAGE_KEY }, redirect: 'error', signal: AbortSignal.timeout(12000) },
    )
    assert.equal(r.status, 200)
    const body = await r.json()
    assert(body.pages || body.places?.length || body.totalRecords || body.cells?.length)
    samples.push(performance.now() - start)
  }
}
await wait(1700)
const after = await totals()
const delta = Object.fromEntries(Object.keys(before).map((k) => [k, after[k] - before[k]]))
samples.sort((a, b) => a - b)
const report = {
  requests: samples.length,
  medianMs: Math.round(samples[9]),
  p95Ms: Math.round(samples[18]),
  maxMs: Math.round(samples[19]),
  window: delta,
}
if (delta.requests === samples.length) {
  // Include one aggregate metrics row upsert per request for a rough marginal cost.
  report.estimatedUSDPerMillionRequests = +(
    0.3 +
    (0.001 * delta.reads) / delta.requests +
    delta.writes / delta.requests +
    1
  ).toFixed(3)
}
console.log(report)
fs.writeFileSync(dir + 'probe.json', JSON.stringify(report, null, 2))
