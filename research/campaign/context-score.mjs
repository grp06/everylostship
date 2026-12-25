// Compare a masked transcription to the printed word. Never replace a
// missing label with a country inferred from another cell.
import { normalize } from '../../worker/evidence.js'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
const fingerprint = (input) => createHash('sha256').update(input).digest('hex')
const read = (p) => JSON.parse(readFileSync(p))
const file = 'research/campaign/context-checks.json'
const normalized = (s) => (typeof s === 'string' ? normalize(s).replaceAll(' ', '') : '')
export function compareColumns(print, answer) {
  const title = /^circumstances and (?:place|place of casualty)$/.test(normalize(answer.heading || ''))
  const name = !!normalized(answer.vessel) && normalized(print.identity) === normalized(answer.vessel)
  const relation = normalize(answer.relation || '') === print.expected[0]
  const broad = normalize(answer.wording || '') === normalize(print.expected[2])
  const clear = answer.plain === true && answer.same === true
  return {
    title,
    name,
    relation,
    broad,
    aligned: answer.same === true,
    plain: answer.plain === true,
    complete: name && title && clear && relation && broad,
  }
}
function replay(folder) {
  const dir = join(folder, 'context-test')
  const predictions = read(join(dir, 'pending.json'))
  const cuts = read(join(dir, 'cells.json'))
  assert.equal(
    fingerprint(JSON.stringify(cuts)),
    'f1fc2deefee9ae2e6f87c0fac66d4949cd9e5a1cb1c60c24d0866d6513063728',
  )

  const out = []
  for (const [i, o] of predictions.entries()) {
    const packet = readFileSync(join(dir, 'slips', i + '.png'))
    const blind = read(join(dir, 'answers', i + '.key'))
    assert.equal(blind.source, fingerprint(packet))
    assert.deepEqual(cuts[i], [i, o.year, o.page, o.row, o.left, o.column, o.title])

    out.push({
      order: i,
      unit: fingerprint(o.subject),
      group: o.block,
      source: blind.source,
      score: compareColumns(o, blind),
    })
  }
  assert.equal(out.length, 19)
  return out
}
export function check(data) {
  assert.equal(data.length, 19)
  for (const field of ['unit', 'source']) {
    for (const c of data) assert.match(c[field], /^[a-f0-9]{64}$/)
    assert.equal(new Set(data.map((v) => v[field])).size, data.length)
  }
  const tally = {}
  for (const [group, total] of [
    ['cohort', 9],
    ['later', 10],
  ]) {
    const cases = data.filter((x) => x.group === group)
    assert.equal(cases.length, total)
    const numbers = {}
    for (const field of ['name', 'title', 'aligned', 'plain', 'relation', 'broad', 'complete'])
      numbers[field] = cases.filter((x) => x.score[field] === true).length
    tally[group] = numbers
  }
  return tally
}
if (import.meta.main) {
  const [flag, folder] = process.argv.slice(2)
  if (flag === '--replay' || flag === '--build') {
    const redacted = JSON.stringify(replay(folder), null, 2) + '\n'
    if (flag === '--build') writeFileSync(file, redacted, { flag: 'wx' })
    else assert.equal(readFileSync(file, 'utf8'), redacted)
  }
  const current = fingerprint(readFileSync(file))
  assert.equal(current, 'f9853f1b918894d56fb4225a1c374b51b3179d989876fd8e9518b1964fc38c78')
  console.log(JSON.stringify(check(read(file))), current)
}
