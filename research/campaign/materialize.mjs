// Compile the reading hints from *fixed* predictions. Use data already
// checked by pages.mjs and check-returns.mjs. Fail closed on drift. Never
// supply a missing cell from transcription checks or the catalog itself.
import { strict as assert } from 'node:assert'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { sets } from './returns-sample.mjs'
import checks from './scan-checks.json' with { type: 'json' }
import { incidentLabels } from '../../worker/campaign-prose.js'

const fingerprints = {
  pilot: 'a6b747dd7cdab0bfc8d9a2fa92d4d94f376b934a51ea25cec6de864c3619af32',
  development: 'c8d86094c861bccdca6f85731656511a7e096b5eeae582dfcfec47ca51a7198e',
  hold: '7f0adf556be7b8788f0318105ed971755af52f54788bb06ba23010bcbeb49d93',
}
const dir = process.argv[2]
assert(dir, 'usage: node research/campaign/materialize.mjs PATH_TO_PRIVATE_OUTPUT')
const found = new Map()
const areas = new Set([...incidentLabels().values()].map((x) => x.join(':')))
const totals = {}
const add = (k) => (totals[k] = (totals[k] || 0) + 1)
let samples = 0
for (const [set, expected] of Object.entries(fingerprints)) {
  const input = readFileSync(join(dir, 'predictions-' + set + '.json'))
  assert.equal(
    createHash('sha256').update(input).digest('hex'),
    expected,
    set + ' predictions have changed. Use a separate trial for a new reader.',
  )
  const known = new Map(sets[set].map((x) => [x.key, x]))
  for (const x of JSON.parse(input)) {
    const { key, name, year, number, edition, line, section, day, tons, area, damaged } = x
    const current = known.get(key)
    assert(
      current &&
        current.name === name &&
        current.year === year &&
        current.number === number &&
        current.edition === edition,
    )
    assert(!found.has(key) && Number.isInteger(line) && line > 0 && line < 1690)
    if (section) assert(['Wrecked', 'Foundered', 'Burnt', 'Collision'].includes(section))
    if (area) assert(areas.has(area.join(':')))
    if (set === 'hold') {
      assert.deepEqual([name, section, day, tons, area?.[1] || null], checks[key])
      samples++
    }
    const monthDay = day && !damaged ? day : null
    add('rows')
    if (monthDay) add('day')
    if (monthDay && section) add('printed')
    if (tons) add('gross')
    if (section) add('heading')
    if (area) add('broad')
    if (!monthDay && !tons && !section && !area) add('rowOnly')
    const height = JSON.parse(readFileSync(join(dir, 'pages', current.page + '.json'))).height
    assert(height > line && height <= 1690)
    found.set(key, [
      edition,
      year,
      number,
      name,
      Math.round((1000 * line) / height),
      section,
      monthDay,
      tons,
      area,
    ])
  }
}
assert.equal(samples, Object.keys(checks).length)
assert.equal(found.size, 444)
const rows = [...found.keys()]
  .sort()
  .map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(found.get(k)))
const encoded = '{\n' + rows.join(',\n') + '\n}\n'
const file = new URL('../../worker/campaign-returns.json', import.meta.url)
if (process.argv[3] === '--check') assert.equal(encoded, readFileSync(file, 'utf8'))
else writeFileSync(file, encoded)
console.log(totals, createHash('sha256').update(encoded).digest('hex'))
