// Compare public atlas calls against a clean source tree with the same
// editions and chart-navigation code. Copy local.mjs into its research/coastal
// directory before measuring. No network, browser, chart draw or remote D1.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { withAtlas } from './local.mjs'

assert.ok(process.argv[2] && (process.argv.length === 3 || (process.argv.length === 4 && process.argv[3] === '--tail')), 'Pass the clean checkout path.')
const original = await import(pathToFileURL(resolve(process.argv[2], 'research/coastal/local.mjs')))
const load = (key) => JSON.parse(readFileSync('research/coastal/' + key + '.json'))
const { samples } = load('comparison')
const tail = process.argv.includes('--tail')
const groups = tail ? ['fresh', 'empty', 'small'] : Object.keys(samples)
const circles = groups.flatMap((key) =>
  load(key).map(({ lat, lon, radiusKm }, i) => ({
    url: '/api/atlas?' + new URLSearchParams({ lat, lon, radiusKm }),
    reports: samples[key]?.rows[i].reports,
  })),
)
const times = []
await original.withAtlas(async (base) => {
  await withAtlas(async (current) => {
    // Warm both sides, alternate which one runs first, then compare each pair.
    for (let round = 0; round <= 4; round++) {
      for (const [i, { url, reports }] of circles.entries()) {
        const row = { reports }
        const order = (round + i) % 2 ? [base, current] : [current, base]
        for (const call of order) {
          const start = performance.now()
          const area = await call(url)
          const elapsed = performance.now() - start
          row.reports ??= area.totalRecords
          assert.equal(area.totalRecords, row.reports, url)
          assert.equal(Boolean(area.discovery.coastal), tail || call === current, url)
          const bytes = Buffer.byteLength(JSON.stringify(area))
          if (call === current) Object.assign(row, { elapsed, bytes })
          else Object.assign(row, { prior: elapsed, priorBytes: bytes })
        }
        if (round) times.push({ ...row, delta: row.elapsed - row.prior, added: row.bytes - row.priorBytes })
      }
    }
  })
})
for (const [group, rows] of Object.entries({
  all: times,
  empty: times.filter((r) => !r.reports),
  populated: times.filter((r) => r.reports),
})) {
  const values = (key) => {
    const sorted = rows.map((r) => r[key]).sort((a, b) => a - b)
    return [0.5, 0.95, 0.99].map((q) => Math.round(sorted[Math.floor(sorted.length * q)] * 100) / 100)
  }
  console.log(group, rows.length, 'paired calls, p50/p95/p99', {
    baselineMs: values('prior'),
    discoveryMs: values('elapsed'),
    pairedDifferenceMs: values('delta'),
    additionalJsonBytes: values('added'),
  })
}
