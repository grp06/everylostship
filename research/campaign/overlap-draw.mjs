import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { openIndex } from '../documents/local.js'
import { loadBrief } from '../../worker/campaign-brief.js'
const json = (n) => JSON.parse(readFileSync(new URL(n + '.json', import.meta.url)))
const hash = (s) =>
  createHash('sha256')
    .update('civil-returns/1/' + s)
    .digest('hex')
export async function assignment() {
  const held = [
    'cohort',
    'fixed',
    'press',
    'issue-sample',
    'paired-registers',
    'inquiries',
    'waters',
    'inquiry-followup',
    'inquiry-readings',
    'pacific',
    'summary-sample',
    'inquiries-next',
    'unseen-areas',
  ]
  const used = JSON.stringify(held.map(json))
  const regions = json('../../worker/campaign-areas')
  const scan = json('../../worker/campaign-returns')
  const cases = Object.keys(regions)
    .filter((k) => scan[k] && !used.includes(k))
    .sort((a, b) => hash(a).localeCompare(hash(b)))
  const db = openIndex('index.sqlite')
  const rows = []
  try {
    for (const key of cases) {
      const b = await loadBrief({ env: { DOCUMENT_INDEX: db.binding }, check: (ok) => assert.ok(ok) }, key)
      if (
        !b.listHint?.searchArea ||
        !b.archiveHint ||
        b.ambiguous ||
        b.uncertain ||
        b.year < 1890 ||
        b.year >= 1930 ||
        b.vessel.length < 4
      )
        continue
      if (/^(?:hms|us[snc]|hmt|sms|rms|hmcs|hmas|hmhs|usns|ijn|h\.m\.)\b/i.test(b.vessel)) continue
      const i = rows.length
      rows.push({ key, b, order: i % 2 ? ['P', 'H'] : ['H', 'P'] })
    }
  } finally {
    db.db.close()
  }
  const group = rows.slice(0, 32)
  const seal = hash(group.map((r) => r.key).join('\n'))
  assert.equal(group.length, 32)
  assert.equal(new Set(group.map((x) => x.b.vessel.toLowerCase())).size, 32)
  assert.equal(seal, '392af7a2186df6837648f9238345e212b6fd1039b4fad90ec2de9dce1effcfc9')
  return group
}
if (import.meta.main) console.log('locked pairs', (await assignment()).length)
