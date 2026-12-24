// This trial never looks at conventional dates or incident labels until
// after locator and cell extraction. Do not use catalog dates as OCR hints.
import { strict as assert } from 'node:assert'
import { readFileSync, writeFileSync, realpathSync, chmodSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { sets } from './returns-sample.mjs'
import { readTable, agree } from './returns.mjs'
import { incidentLabels } from '../../worker/campaign-prose.js'
import { namesakes } from '../../worker/campaign-names.js'

const [privateDir, group] = process.argv.slice(2)
assert(
  privateDir && Object.hasOwn(sets, group),
  'usage: node research/campaign/check-returns.mjs PRIVATE_OUTPUT development|pilot|hold',
)
const folder = realpathSync(privateDir)
assert(
  relative(realpathSync('.'), folder).startsWith('..' + sep),
  'Use a private working folder outside Git.',
)
const input = (f, p) => JSON.parse(readFileSync(join(folder, f, p + '.json')))
const db = new DatabaseSync('index.sqlite', { readOnly: true })
const anchors = incidentLabels()
const find = db.prepare(
  'SELECT s.slug,s.status FROM subject s JOIN opportunity o ON o.subject=s.id WHERE o.key=?',
)
const index = { all: (s, ...xs) => db.prepare(s).all(...xs) }
const result = []
const tally = {}
const add = (k) => (tally[k] = (tally[k] || 0) + 1)
for (const row of sets[group]) {
  const { key, page, name, edition, number, year } = row
  const { slug, status } = find.get(key)
  const { results, incomplete } = await namesakes(index, { slug, vessel: name, year })
  const ambiguous =
    incomplete ||
    results.some((x) => x.year === year) ||
    /[?]|(?:^| )(?:unknown|unnamed|unidentified|unidentified ship|wreck|record|wreckage|unconfirmed|uncertain|undetermined|unidentified vessel)(?: |$)/i.test(
      name,
    ) ||
    /uncertain|unknown|unclear|doubtful|unconfirmed/i.test(status || '')
  const a = readTable(input('pages', page), name, anchors)
  const b = readTable(input('vision', page), name, anchors)
  const reading = agree(a, b)
  add('total')
  if (ambiguous) add('uncertain')
  if (reading.status !== 'locator') {
    add(reading.status)
    continue
  }
  add('located')
  if (ambiguous) continue
  add('usable')
  if (reading.day) add('day')
  if (reading.damaged) add('damaged')
  if (reading.section) add('section')
  if (reading.tons) add('tons')
  if (reading.area) add('area')
  if (reading.section && reading.day) add('complete')
  const { row: line, day, area, section, tons, damaged } = reading
  result.push({
    key,
    year,
    name,
    number,
    edition,
    line,
    section,
    day,
    area,
    tons,
    damaged,
    identity: b.nameStart,
    column: b.column,
  })
}
db.close()
result.sort((a, b) => a.year - b.year || a.number - b.number || a.line - b.line)
const pinned = JSON.stringify(result)
const digest = createHash('sha256').update(pinned).digest('hex')
const path = join(folder, 'predictions-' + group + '.json')
writeFileSync(path, pinned, { mode: 0o600 })
chmodSync(path, 0o600)
console.log(group, JSON.stringify(tally), digest)
