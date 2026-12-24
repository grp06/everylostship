// Use the May 2024 Nova Scotia data as a dated secondary reference.
// Write only the identifiers and retrieval keys here. Scoring stays separate.
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'
const digest = (s) => createHash('sha256').update(s).digest('hex')
const seen = new Set(Object.values(JSON.parse(readFileSync('research/campaign/cohort.json', 'utf8'))).flat())
const db = new DatabaseSync('index.sqlite', { readOnly: true })
const rows = db
  .prepare(
    `SELECT o.key,s.date,s.name,o.collection,o.type,s.slug
 FROM opportunity o JOIN subject s ON o.subject=s.id
 WHERE o.priority='A' ORDER BY o.key`,
  )
  .all()
assert.equal(rows.length, 877)
const pick = (pool, seed, n) =>
  pool
    .filter((r) => !seen.has(r.key))
    .map((r) => [digest(seed + ':' + r.key), r.key])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, n)
    .map((pair) => pair[1])
const random = pick(rows, 'all-questions-v1', 12)
for (const id of random) seen.add(id)
const museum = pick(
  rows.filter((r) => r.collection === 'ns' && r.date.length === 10),
  'museum-v1',
  70,
)
assert.equal(new Set([...seen, ...museum]).size, 130)
const result = JSON.stringify({ random, museum }, null, 2) + '\n'
const frozen = new URL('fixed.json', import.meta.url)
if (process.argv.includes('--create')) writeFileSync(frozen, result, { flag: 'wx' })
else assert.equal(readFileSync(frozen, 'utf8'), result)
console.log('12 random priority briefs and 70 museum references', digest(result))
db.close()
