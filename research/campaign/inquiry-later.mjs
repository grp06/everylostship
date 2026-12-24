// Use every dated question from later years, no filter on uncertainty, length or links.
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
const unprinted = rows.filter((q) => q.year >= 2018 && !before.has(q.key))
const held = [...new Set(unprinted.map((x) => x.key))].sort((a, b) =>
  hash('incident-v2/' + a).localeCompare(hash('incident-v2/' + b)),
)
assert.equal(held.length, 18)
const reportIDs = new Set(unprinted.map((x) => x.article))
const priorReports = rows.filter((x) => x.year < 2018 && reportIDs.has(x.article)).length
assert.equal(priorReports, 0)
const body = JSON.stringify({ newer: held }, null, 2) + '\n'
const file = new URL('inquiries-next.json', import.meta.url)
if (process.argv.includes('--check')) assert.equal(readFileSync(file, 'utf8'), body)
else writeFileSync(file, body, { flag: 'wx' })
console.log('newer', held.length, 'reports', reportIDs.size, hash(body))
db.close()
