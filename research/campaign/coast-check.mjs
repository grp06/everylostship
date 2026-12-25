// Run in the repository root against a private session archive. Keep
// country labels, vessel identifiers, exact places and source text private.
import { readFileSync as bytes, existsSync } from 'node:fs'
import { join } from 'node:path'
import { normalize, visibleText } from '../../worker/evidence.js'
import { readInquiry, inquiryFor } from '../../worker/campaign-inquiry.js'
import { openIndex } from '../documents/local.js'
import { loadBrief } from '../../worker/campaign-brief.js'
import { assignment } from './summary-draw.mjs'
import assert from 'node:assert/strict'
const db = openIndex('index.sqlite')
const ctx = { env: { DOCUMENT_INDEX: db.binding }, check: (v) => assert(v) }
const { cases, packet } = assignment()
if (!process.argv[2]) throw Error('Expected a private archive directory')
const panels = {
  ...JSON.parse(bytes('research/campaign/inquiries.json')),
  ...JSON.parse(bytes('research/campaign/inquiries-next.json')),
  ...packet,
}
const file = (key) => join(process.argv[2], key)
const groups = {}
const receivers = []
const samePublisher = (url) => {
  try {
    return new URL(url).hostname.endsWith('.gov.uk')
  } catch {
    return false
  }
}
for (const [cohort, keys] of Object.entries(panels)) {
  const total = (groups[cohort] = {
    n: keys.length,
    pinned: 0,
    occurrences: 0,
    stages: 0,
    regions: 0,
    joint: 0,
    reprinted: 0,
  })
  const linked = !Object.hasOwn(packet, cohort)
  for (const [i, key] of keys.entries()) {
    const r = cases.get(key)
    const ref = r && {
      title: r.title,
      url: r.original,
      edition: r.edition,
      basis: 'report_candidate',
      collection: 'maib',
    }
    const b = linked
      ? await loadBrief(ctx, key)
      : { existing: [ref], editions: [ref.edition], vessel: r.vessel, year: r.year }
    const link = inquiryFor(b)
    if (!link) continue
    total.pinned++
    const fresh = file(
      linked ? 'direct-' + cohort + '-' + i + '.json' : 'reading-' + cohort + '-' + i + '.manuscript',
    )
    if (!existsSync(fresh)) continue
    const doc = JSON.parse(bytes(fresh))
    const m = readInquiry(b, link, doc)
    if (!m?.fields['occurrence.date']) continue
    total.occurrences++
    if (!m.incident) continue
    total.stages++
    const a = Object.keys(m.fields).filter((k) => /\.(?:region|country|water)$/.test(k))
    if (!a.length) continue
    total.regions++
    if (a.length !== 1 || !m.fields[m.incident + '.date'] || a[0].split('.')[0] !== m.incident) continue
    total.joint++
    const route = linked ? 'reference-' + (cohort === 'newer' ? 'T' : 'R') : 'statement-public'
    const search = file(route + '-' + cohort + '-' + i + '.receipt')
    if (existsSync(search)) {
      const receipt = JSON.parse(bytes(search))
      const found = receipt.body?.events?.find(
        (x) => (x.event || x.stage) === m.incident && (x.day || x.value) === m.day,
      )
      const excerpt = normalize(found?.words || found?.sourceWords || '')
      receivers.push({
        government: samePublisher(receipt.body?.url),
        filed: !!found,
        printed: excerpt.includes(m.name) && /\b(?:grounded|grounding|ran aground)\b/.test(excerpt),
        sameLabel: normalize(found?.area || found?.incidentRegion || '') === normalize(m.fields[a[0]]),
        countryInQuote: excerpt.includes(normalize(m.fields[a[0]])),
      })
    }
    const second = file(
      linked ? 'official-' + cohort + '-' + i + '.page' : 'print-' + cohort + '-' + i + '.render',
    )
    if (!existsSync(second)) continue
    const text = normalize(linked ? JSON.parse(bytes(second)).text : visibleText(bytes(second, 'utf8')))
    const first = normalize(m.summary.split(/(?<=[.?!]) (?=[A-Z0-9])/u)[0])
    const print = text.match(/date of occurrence (\d{1,2} [a-z]+ (?:19|20)\d\d)\b/)
    const day = print && new Date(print[1] + ' 00:00 UTC')
    if (
      m.incident === 'grounding' &&
      m.fields[a[0]] &&
      first.includes(normalize(m.fields[a[0]])) &&
      typeof doc.description === 'string' &&
      text.includes(normalize(doc.description)) &&
      (' ' + first + ' ').includes(' ' + m.name + ' ') &&
      text.includes(first) &&
      day &&
      Number.isFinite(+day) &&
      day.toISOString().slice(0, 10) === m.fields['grounding.date']
    )
      total.reprinted++
  }
}
db.db.close()
console.log(groups)
console.log(
  'Same-publication checks on previous searches',
  Object.fromEntries(
    ['government', 'filed', 'printed', 'sameLabel', 'countryInQuote'].map((k) => [
      k,
      receivers.filter((t) => t[k]).length,
    ]),
  ),
)
assert.deepEqual(
  Object.values(groups).map((r) => Object.values(r)),
  [
    [10, 10, 6, 3, 1, 1, 1],
    [59, 59, 37, 7, 0, 0, 0],
    [18, 16, 6, 1, 1, 1, 1],
    [12, 12, 4, 4, 1, 1, 1],
    [85, 85, 42, 5, 2, 2, 2],
  ],
)
assert.equal(receivers.length, 5)
assert.ok(receivers.every((t) => t.filed && t.government && t.printed))
