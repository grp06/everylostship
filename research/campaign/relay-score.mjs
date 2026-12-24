// Descriptive replay of the pilot. No provider IDs, source content or locations.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
const data = (file) => JSON.parse(readFileSync(new URL(file + '.json', import.meta.url)))
const rows = data('relay-pilot')
const deck = data('waters').waters
assert.equal(rows.length, 7)
assert.equal(new Set(rows.map((r) => r.index)).size, rows.length)
const result = { handoffs: 0, readers: 0, liveSearches: 0, readActions: 0, retainedOnReplay: 0 }
for (const r of rows) {
  assert.ok(deck[r.index] && /^[a-f0-9]{64}$/.test(r.link))
  result.handoffs += +r.handoff
  result.retainedOnReplay += +r.frozen
}
for (const mode of ['open', 'blind']) {
  const counts = {}
  for (const row of rows) {
    const e = row[mode]
    if (e.source) {
      assert.ok(e.retrieved)
      assert.match(e.source, /^[a-f0-9]{64}$/)
    }
    assert.equal(e.points, 0)
    assert.equal(e.supported, false)
    assert.ok(Number.isInteger(e.searches) && Number.isInteger(e.reads))
    counts[e.outcome] = (counts[e.outcome] || 0) + 1
    result.readers++
    result.liveSearches += e.searches
    result.readActions += e.reads
  }
  result[mode] = counts
}
result.sameSource = rows.filter((r) => r.open.source && r.open.source === r.blind.source).length
console.log(JSON.stringify(result, null, 2))
