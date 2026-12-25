import { readFileSync as read } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { frameKeys, compassCell, together, hash } from './baseline-read.mjs'
import { compareColumns } from './context-score.mjs'
import { readTable, agree } from './returns.mjs'
import { incidentLabels } from '../../worker/campaign-prose.js'
import { DatabaseSync } from 'node:sqlite'

const folder = process.argv[2]
const get = (...parts) => JSON.parse(read(join(folder, ...parts)))
const lines = (...parts) => get('line-study', ...parts)
const past = get('context-test', 'pending.json')
const demo = lines('demo-nominations.json')
assert.equal(hash(JSON.stringify(demo)), '5c91f06f3b5f301037a767e3d899a5787a8713f8a05e4b44858a98a01ebfecf3')
for (const [group, noms, begin, checksum] of [
  ['past', past, 0, 'ef9eedb6cacfa8f0505c006b10366229792bead68e2081f6178200edc2046ebc'],
  ['demo', demo, 100, 'cb421a1dcbc09ed8332568b5e9617811fef9c3a1fa39f2ef5403adaedbc7116e'],
]) {
  const records = noms.map((q, i) => {
    const a = lines('answers', i + begin + '.key')
    assert.equal(a.source, hash(read(join(folder, 'line-study', 'slips', i + begin + '.png'))))
    return [hash(q.subject), a.source, compareColumns(q, a)]
  })
  assert.equal(hash(JSON.stringify(records)), checksum)
  console.log(group, records.filter((r) => r[2].complete).length, records.length)
}
const db = new DatabaseSync('index.sqlite', { readOnly: true })
const counts = {}
const add = (k) => (counts[k] = (counts[k] || 0) + 1)
const labels = incidentLabels()
for (const p of frameKeys(db, folder).keys) {
  const pages = ['pages', 'vision'].map((k) => get('year-study', k, p.year + '-' + p.number + '.json'))
  const [u, v] = pages.map((picture) => readTable(picture, p.name, labels))
  add(agree(u, v).status)
  const [x, y] = pages.map((picture, i) => compassCell(picture, [u, v][i]))
  add('openings ' + Number(!!x) + Number(!!y))
  if (together(x, y, u, v)) add('matched')
}
db.close()
assert.deepEqual(counts, {
  alignment: 350,
  offset: 50,
  format: 3,
  repeated: 2,
  locator: 2,
  'openings 00': 398,
  'openings 10': 2,
  'openings 01': 5,
  'openings 11': 2,
})
assert.equal(counts.matched ?? 0, 0)
assert.equal(lines('sealed-nominations.json').length, 0)
console.log(counts)
