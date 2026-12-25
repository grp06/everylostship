import { realpathSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, relative, isAbsolute, sep } from 'node:path'
import { incidentLabels } from '../../worker/campaign-prose.js'
import { readTable, agree } from './returns.mjs'
import { cell, reconcile } from './circumstances.mjs'
import assert from 'node:assert/strict'

const sha = (m) => createHash('sha256').update(m).digest('hex')
const load = (f) => JSON.parse(read(f))
const [folder, mode] = process.argv.slice(2)
assert(
  folder &&
    isAbsolute(folder) &&
    relative(realpathSync('.'), realpathSync(join(folder, 'context-test'))).startsWith('..' + sep),
)

const run = mode === 'build'
const pinned = load('worker/campaign-returns.json')
const masked = load('research/campaign/reserve-checks.json')
const terms = incidentLabels()
const excludes = new Set(masked.map((r) => r.key))
const eligible = { cohort: [], later: [] }
const jobs = []

for (const group of ['pilot', 'development', 'hold', 'reserve']) {
  const initial = group !== 'reserve',
    prefix = join(folder, initial ? '' : 'year-study')
  const records = load(join(prefix, initial ? 'predictions-' + group + '.json' : 'undisclosed.json'))
  assert.equal(records.length, { pilot: 110, development: 112, hold: 222, reserve: 738 }[group])
  for (const r of records) {
    const subject = r.key
    if (!initial && excludes.has(r.key)) continue
    assert(!initial || !excludes.has(r.key))
    const [a, b] = ['pages', 'vision'].map((scan) =>
      load(join(prefix, scan, r.year + '-' + r.number + '.json')),
    )
    const [u, v] = [a, b].map((layout) => readTable(layout, r.name, terms))
    const result = agree(u, v)
    assert.equal(result.status, 'locator')
    assert.equal(result.row, r.line ?? r.row)
    const broad = reconcile(cell(a, u), cell(b, v))
    const already = r.area
    if (!broad) continue
    if (already) {
      assert.deepEqual(already, broad.slice(1))
      continue
    }
    assert(r.year < 1914 || (r.year > 1918 && r.year < 1939) || r.year >= 1946)
    assert(!/^(?:u ?s ?s|hms|hmcss?|hmas|hmt|rms|sms|ijn|usns)\b/i.test(r.name))
    const block = initial ? 'cohort' : 'later'
    if (initial) {
      const current = pinned[subject]
      assert.deepEqual(current.slice(0, 4), [r.edition, r.year, r.number, r.name])
      assert.equal(current[8], null)
    }
    eligible[block].push([subject, broad])
    const heading = Math.max(
      ...b.items
        .filter(
          (w) =>
            Math.abs(w.x - v.column) <= 8 &&
            Math.abs(w.y - v.row) > 12 &&
            w.y < v.row &&
            w.word.toLowerCase().replace(/[^a-z]/g, '') === 'date',
        )
        .map((x) => x.y),
    )
    assert(Number.isInteger(heading))
    jobs.push({
      subject,
      year: r.year,
      page: r.number,
      row: v.row,
      left: v.nameStart,
      column: v.column,
      title: heading,
      expected: broad,
      block,
      position: r.line ?? r.row,
      identity: r.name,
    })
  }
}
for (const [id, pool] of Object.entries(eligible)) console.log(id, pool.length, sha(JSON.stringify(pool)))
assert.equal(jobs.length, 19)
assert.equal(excludes.size, 76)
const order = jobs.sort((a, b) =>
  sha('page-context-1/' + a.subject) < sha('page-context-1/' + b.subject) ? -1 : 1,
)
const cuts = order.map(({ year, page, row, left, column, title }, i) => [
  i,
  year,
  page,
  row,
  left,
  column,
  title,
])
console.log(
  'areas',
  order.length,
  new Set(order.map((o) => o.year + ':' + o.page)).size,
  sha(JSON.stringify(cuts)),
)
assert.equal(sha(JSON.stringify(cuts)), 'f1fc2deefee9ae2e6f87c0fac66d4949cd9e5a1cb1c60c24d0866d6513063728')
const fingerprints = {
  cohort: 'f8a8c5620cd19a3af24a958b2b750bc564e7ec92deb6a056f3225c16063bf586',
  later: '8ae8c067552237e64d713c419896c353e5d5e782f4e643c6c3582b6712f408a1',
}
for (const [id, rows] of Object.entries(eligible)) assert.equal(sha(JSON.stringify(rows)), fingerprints[id])
if (run) {
  write(join(folder, 'context-test', 'cells.json'), JSON.stringify(cuts), { flag: 'wx', mode: 0o600 })
  write(join(folder, 'context-test', 'pending.json'), JSON.stringify(order), { flag: 'wx', mode: 0o600 })
}
