// Offline score against the two blind readings on each question. No
// document, model, credential, index or live website needed for normal use.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { incidentLabels } from '../../worker/campaign-prose.js'
import suggestions from '../../worker/campaign-areas.json' with { type: 'json' }
import lookup from '../../worker/campaign-news.json' with { type: 'json' }
import frozen from './unseen-areas.json' with { type: 'json' }
import draw from './waters.json' with { type: 'json' }
const terms = new Set([...incidentLabels().values()].map((x) => x[1]))
const episodes = new Set([
  'sank',
  'sunk',
  'foundered',
  'drove ashore',
  'went ashore',
  'ran ashore',
  'wrecked',
  'stranded',
  'capsized',
  'driven aground',
  'went aground',
  'ran aground',
  'grounded',
  'burnt',
  'other',
])
const test = Object.entries(frozen.unseen).map(([k, row]) => [row.digest, row.candidate])
const reserve = draw.reserve.map((k) => [lookup[k][6], suggestions[k]?.slice(1) || null])
const expected = new Set([...test, ...reserve].map(([digest]) => digest))
assert.equal(test.length, 400)
assert.equal(expected.size, 500)
const check = (x) => {
  assert.equal(x.length, 2)
  assert.ok(x[0] === null || episodes.has(x[0]))
  assert.ok(x[1] === null || terms.has(x[1]))
}
const canon = (s) =>
  ({
    'was driven ashore': 'drove ashore',
    'was driven aground': 'driven aground',
    'was wrecked': 'wrecked',
    'was stranded': 'stranded',
    'was sunk': 'sunk',
    'was grounded': 'grounded',
    'was capsized': 'capsized',
    'was burnt': 'burnt',
  })[s] || s
const json = (f) => JSON.parse(readFileSync(f))
const file = 'research/campaign/row-readings.json'
function replay(folder) {
  const receipts = Object.fromEntries([...expected].sort().map((x) => [x, []]))
  for (const panel of ['A', 'B']) {
    const seen = new Set()
    for (let i = 0; i < 50; i++) {
      const sheet = json(join(folder, `pageblind-${panel}-${i}.json`))
      assert.equal(sheet.length, 10)
      for (const [sig, event, area] of sheet) {
        assert.ok(!seen.has(sig) && expected.has(sig))
        const receipt = [event, area]
        check(receipt)
        receipts[sig].push(receipt)
        seen.add(sig)
      }
    }
    assert.deepEqual(seen, expected)
  }
  return receipts
}
function interval(h, n) {
  if (!n) return null
  const x = h / n,
    z = 1.959964,
    den = 1 + (z * z) / n,
    centre = x + (z * z) / (2 * n),
    m = z * Math.sqrt((x * (1 - x)) / n + (z * z) / (4 * n * n))
  return [Math.max(0, (centre - m) / den), Math.min(1, (centre + m) / den)].map(
    (y) => Math.round(y * 1e4) / 100,
  )
}
const sum = (z, fn) => z.filter(fn).length
function score(entries, data) {
  const cases = entries.map(([sig, answer]) => {
    const [first, second] = data[sig]
    assert.equal(data[sig].length, 2)
    check(first)
    check(second)
    const both = first[0] === second[0] && first[1] === second[1]
    if (!answer) return { both, skipped: true }
    const verb = canon(answer[0]),
      word = answer[4]
    assert.ok(episodes.has(verb) && terms.has(word))
    const disposition = [first, second].map(([v, a]) => [v === verb, a === word])
    const event = disposition.every(([v]) => v),
      area = disposition.every(([, a]) => a)
    return {
      both,
      skipped: false,
      stage: event,
      area,
      ok: event && area,
      oppose: both && !!first[1] && (!area || !event),
    }
  })
  const n = cases.length,
    v = sum(cases, (x) => !x.skipped),
    p = sum(cases, (x) => x.ok)
  return {
    n,
    readerAgreement: sum(cases, (x) => x.both),
    noHint: n - v,
    hints: v,
    coverage: (100 * v) / n,
    verbs: sum(cases, (x) => x.stage),
    word: sum(cases, (x) => x.area),
    both: p,
    contrary: sum(cases, (x) => x.oppose),
    unsupported: v - p,
    supportedCoverage: (100 * p) / n,
    precision: Math.round((10000 * p) / v) / 100,
    interval: interval(p, v),
  }
}
const [dir, flag, ...extra] = process.argv.slice(2)
assert.ok(!extra.length && (!flag || flag === '--write'))
const outcomes = dir ? replay(dir) : json(file)
assert.equal(Object.keys(outcomes).length, expected.size)
const buffer = JSON.stringify(outcomes) + '\n'
if (flag) writeFileSync(file, buffer)
else if (dir) assert.deepEqual(outcomes, json(file))
console.log(
  JSON.stringify({
    fingerprint: createHash('sha256').update(buffer).digest('hex'),
    held: score(reserve, outcomes),
    beyond: score(test, outcomes),
  }),
)
