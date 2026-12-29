// Build a queue of individual rows, not guesses at ship identities or loss dates.
// Inputs are private, paired OCR frames from the hash-checked annual returns.
// The catalog date and predicted answers never enter the volunteer assignments.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { readTable, agree } from '../campaign/returns.mjs'
import library from '../../public/data/library.json' with { type: 'json' }
import hints from '../../worker/campaign-returns.json' with { type: 'json' }

const folder = process.argv[2]
assert(folder, 'node research/volunteer/returns.mjs PRIVATE_CAMPAIGN_FOLDER [--check]')
const db = new DatabaseSync('index.sqlite', { readOnly: true })
const candidates = db
  .prepare(
    `
 WITH pages AS (
   SELECT DISTINCT c.edition,c.number FROM citation c JOIN opportunity o ON o.subject=c.subject
   WHERE o.priority='A' AND c.basis='ocr_candidate'
 )
 SELECT s.name,s.year,s.slug,s.date,c.number,c.edition,d.original
 FROM pages p JOIN citation c ON p.edition=c.edition AND p.number=c.number
 JOIN subject s ON s.id=c.subject JOIN edition e ON e.id=c.edition
 JOIN document d ON d.id=e.document
 WHERE c.basis='ocr_candidate' AND d.collection='returns' AND s.kind='catalog'
 ORDER BY s.year,c.number,s.slug
`,
  )
  .all()
db.close()
const pages = new Set()
let frames
// These six pages switch to a War Losses list without dates below the
// original table. See scan-audit.md for the first excluded row on each.
const warLists = new Map([
  ['1916-20', 810],
  ['1918-9', 350],
  ['1918-51', 911],
  ['1941-15', 507],
  ['1942-58', 850],
  ['1946-8', 787],
])
const placed = []
for (const { name, year, slug, date, number, edition, original } of candidates) {
  const page = year + '-' + number
  if (!pages.has(page)) {
    const volume = library.returns.find((v) => v.year === year)
    assert(volume && original === volume.pdf && number > 0 && number <= volume.pages, page)
    frames = ['pages', 'vision'].map((dir) => JSON.parse(readFileSync(join(folder, dir, page + '.json'))))
    pages.add(page)
  }
  const [a, b] = frames.map((f) => readTable(f, name))
  const found = agree(a, b)
  if (found.status !== 'locator') continue
  const row = Math.round((1000 * found.row) / frames[0].height)
  const prior = hints['gap-' + slug]
  if (prior) assert.deepEqual(prior.slice(0, 5), [edition, year, number, name, row])
  if (row >= (warLists.get(page) ?? 1000)) continue
  assert(/^\d{4}(-\d{2}(-\d{2})?)?$/.test(date) && +date.slice(0, 4) === year)
  // Last field stays server-side until this reader submits a reading.
  placed.push([slug, name, year, number, row, date])
}
assert.equal(pages.size, 473)
// Suppress competing matches to the same band. One task per vessel row,
// including rows where the machines couldn't agree on the printed day.
const kept = placed.filter(
  (r, i, rows) =>
    !rows.some((s, j) => i !== j && r[2] === s[2] && r[3] === s[3] && Math.abs(r[4] - s[4]) < 7),
)
const data = '[\n' + kept.map((r) => '  ' + JSON.stringify(r)).join(',\n') + '\n]\n'
const output = new URL('../../worker/volunteer/returns.json', import.meta.url)
if (process.argv.includes('--check')) assert.equal(readFileSync(output, 'utf8'), data)
else writeFileSync(output, data)
console.log({
  candidates: candidates.length,
  pages: pages.size,
  placed: placed.length,
  kept: kept.length,
  priority: kept.filter((r) => hints['gap-' + r[0]]).length,
  distinctPages: new Set(kept.map((r) => r[2] + '-' + r[3])).size,
})
