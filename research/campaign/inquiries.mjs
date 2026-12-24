// Seal an institutionally indexed cohort before additional prose work.
// Ignore text, printed dates and incident categories. Select on exposed
// catalog identifiers and reference multiplicity alone.
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { strict as assert } from 'node:assert'
import { readFileSync, writeFileSync } from 'node:fs'
const db = new DatabaseSync('index.sqlite', { readOnly: true })
const before = new Set(
  ['cohort', 'fixed'].flatMap((k) =>
    Object.values(JSON.parse(readFileSync(new URL(k + '.json', import.meta.url)))).flat(),
  ),
)
const hash = (s) => createHash('sha256').update(s).digest('hex')
const rows = db
  .prepare(
    `SELECT s.id,s.slug,s.status,s.name,s.year,c.edition, d.id article,
 coalesce(o.key,'record-'||s.slug) key
 FROM citation c JOIN subject s ON s.id=c.subject JOIN edition e ON e.id=c.edition JOIN document d ON d.id=e.document
 LEFT JOIN opportunity o ON o.subject=c.subject
 WHERE c.basis='report_candidate' AND s.kind='catalog' ORDER BY s.slug`,
  )
  .all()
assert.equal(rows.length, 122)
const names = rows.filter(
  (q) =>
    !q.status &&
    q.year <= 2017 &&
    rows.filter((x) => x.article === q.article || x.id === q.id).length === 1 &&
    /^[\p{L}\p{N}_.'’ -]{3,70}$/u.test(q.name) &&
    !before.has(q.key),
)
const keys = names
  .map((x) => x.key)
  .sort((a, b) => (hash('observer-v1/' + a) < hash('observer-v1/' + b) ? -1 : 1))
assert.equal(new Set(keys).size, keys.length)
const sets = { reports: keys.slice(0, 10), observed: keys.slice(10) }
const body = JSON.stringify(sets, null, 2) + '\n'
const file = new URL('inquiries.json', import.meta.url)
if (process.argv.includes('--check')) assert.equal(readFileSync(file, 'utf8'), body)
else writeFileSync(file, body)
console.log(
  'linked',
  rows.length,
  'development',
  sets.reports.length,
  'comparison',
  sets.observed.length,
  hash(body),
)
db.close()
