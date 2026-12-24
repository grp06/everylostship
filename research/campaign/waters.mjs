// Select from untouched list questions. No description, incident date,
// publisher, reference answer, flag or candidate area participates.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const json = (p) => JSON.parse(readFileSync(p))
const keys = Object.keys(json('worker/campaign-news.json'))
const exclude = new Set()
for (const file of [
  'cohort',
  'fixed',
  'inquiries',
  'inquiries-next',
  'press',
  'paired-registers',
  'scan-checks',
  'museum-readings',
  'inquiry-followup',
  'inquiry-readings',
]) {
  const prior = json('research/campaign/' + file + '.json')
  if (Array.isArray(prior)) continue
  for (const [k, v] of Object.entries(prior)) {
    exclude.add(k)
    if (Array.isArray(v)) for (const x of v) exclude.add(String(x))
  }
}
const order = (k) =>
  createHash('sha256')
    .update('incident-water/1/' + k)
    .digest('hex')
const open = keys.filter((k) => !exclude.has(k)).sort((a, b) => (order(a) < order(b) ? -1 : 1))
assert.equal(open.length, 358)
const chosen = { waters: open.slice(0, 100), reserve: open.slice(100, 200) }
const path = 'research/campaign/waters.json'
if (process.argv[2] === '--check') assert.deepEqual(chosen, json(path))
else writeFileSync(path, JSON.stringify(chosen, null, 2) + '\n')
