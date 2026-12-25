// Reserve all previously untested pages in the annual tables. Ship, date
// and cause from secondary accounts are not inputs to the page reader.
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write, realpathSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { namesakes } from '../../worker/campaign-names.js'
import { incidentLabels } from '../../worker/campaign-prose.js'
import { readTable, agree } from './returns.mjs'
import { sets } from './returns-sample.mjs'

const db = new DatabaseSync('index.sqlite', { readOnly: true })
const index = { all: (s, ...args) => db.prepare(s).all(...args) }
const selected = new Set(
  Object.values(sets)
    .flat()
    .map((x) => x.page),
)
assert.equal(selected.size, 473)
const hash = (s) => createHash('sha256').update(s).digest('hex')
const prior = new Set(
  ['cohort', 'fixed', 'waters'].flatMap((a) =>
    Object.values(JSON.parse(read(new URL(a + '.json', import.meta.url)))).flat(),
  ),
)
const working = process.argv[2]
const rows = db
  .prepare(
    "SELECT coalesce(o.key,'record-'||s.slug) AS key,s.slug,s.name,s.year,c.number,c.edition,d.original " +
      'FROM subject s JOIN citation c ON c.subject=s.id JOIN edition e ON e.id=c.edition ' +
      'JOIN document d ON d.id=e.document LEFT JOIN opportunity o ON o.subject=s.id ' +
      "WHERE c.basis='ocr_candidate' ORDER BY 1",
  )
  .all()
assert.equal(rows.length, 11508)
const pool = rows.filter((r) => !selected.has(r.year + '-' + r.number))
assert.equal(pool.length, 8886)
assert.equal(new Set(pool.map((r) => r.year + '-' + r.number)).size, 1542)
assert.equal(new Set(pool.map((r) => r.key)).size, pool.length)
const interest = pool.filter((r) => !prior.has(r.key))
function label(p) {
  return 'volumes-future-v1/' + p.key
}
interest.sort((u, v) => (hash(label(u)) < hash(label(v)) ? -1 : 1))
const early = interest.filter((r) => r.year < 1914 || (r.year > 1918 && r.year < 1939))
const retained = interest.filter((r) => r.year >= 1946)
const extra = [...early, ...retained]
// Report all outcomes in the selected frame. Civilian strict event test
// rows use an indexed shipwreck table subject, not another casualty PDF.
const eligible = db.prepare(
  'SELECT s.cause FROM subject s JOIN citation c ON c.subject=s.id JOIN edition e ON e.id=c.edition ' +
    "JOIN document d ON e.document=d.id WHERE d.collection='wiki' AND c.basis='list' AND s.slug=?",
)
const causes = ['foundered', 'wrecked/aground', 'collision', 'fire/explosion']
const candidates = extra.filter((r) => causes.includes(eligible.get(r.slug)?.cause))
console.log('civilian event screen', candidates.length)
assert.equal(candidates.length, 1856)

for (const group of [pool, interest, extra, candidates]) {
  const pages = new Set(group.map((x) => x.year + '-' + x.number))
  console.log(group.length, pages.size, hash(JSON.stringify(group.map((r) => r.key))))
}

if (working) {
  const dir = realpathSync(working)
  assert(relative(realpathSync('.'), dir).startsWith('..' + sep))
  const anchors = incidentLabels()
  const disposition = db.prepare('SELECT status FROM subject WHERE slug=?')
  const cache = new Map(),
    tally = {}
  const files = []
  for (const { key, slug, name, year, number, edition, original } of candidates) {
    const ref = year + '-' + number
    assert.equal(original, 'https://archive.org/download/HECCR1890/' + year + '.pdf')
    if (!cache.has(ref)) {
      const readers = ['pages', 'vision'].map((kind) => JSON.parse(read(join(dir, kind, ref + '.json'))))
      cache.set(ref, readers)
    }
    const [a, b] = cache.get(ref).map((v) => readTable(v, name, anchors))
    const r = agree(a, b)
    const { status } = disposition.get(slug)
    const { incomplete, results } = await namesakes(index, { slug, vessel: name, year })
    const uncertain =
      incomplete ||
      results.some((x) => x.year === year) ||
      /[?]|(?:^| )(?:unknown|unnamed|unidentified|unidentified ship|wreck|record|wreckage|unconfirmed|uncertain|undetermined|unidentified vessel)(?: |$)/i.test(
        name,
      ) ||
      /uncertain|unknown|unclear|doubtful|unconfirmed/i.test(status || '')
    const reason = uncertain ? 'unresolved catalog identity' : r.status
    tally[reason] = (tally[reason] || 0) + 1
    if (reason !== 'locator') continue
    const { row, section, day, area, tons, damaged } = r
    files.push({
      key,
      year,
      name,
      number,
      edition,
      row,
      section,
      day,
      area,
      tons,
      damaged,
      identity: b.nameStart,
      column: b.column,
    })
  }
  const sorted = JSON.stringify(files)
  write(join(dir, 'undisclosed.json'), sorted, { mode: 0o600, flag: 'wx' })
  console.log(JSON.stringify(tally), hash(sorted))
}
db.close()
