// Open client receipts and server receipts separately. An approved yearbook
// reference is a pointer with no fields, publisher agreement or points.
import { assignment } from './annual-draw.mjs'
import { yearbookDomain, yearbookLead } from '../../worker/campaign-yearbook.js'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { strict as assert } from 'node:assert'
import { date } from '../../worker/claims.js'
import { packet, reproduction } from './lake-score.mjs'
import { createHash } from 'node:crypto'
const hash = (s) => createHash('sha256').update(s).digest('hex')
const path = 'research/campaign/annual-results.json'
const file = (p) => JSON.parse(readFileSync(p))
const draw = 'research/campaign/pacific.json'
assert.equal(hash(readFileSync(draw)), 'b4438cd540e74c5c99b3921c92372167766ab257a9ea507de7567879cbe1898b')
const journal = (f) =>
  readFileSync(f, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((e) => JSON.parse(e))
// Measure the words the researcher could read. A task can succeed at
// discovery without finding both a day and role in the same sentence.
const clean = (s) =>
  String(s || '')
    .normalize('NFKD')
    .replace(/\p{Mark}+/gu, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const printed = (s, t) => !!t && (' ' + s + ' ').includes(' ' + t + ' ')
function rating(brief, e, blocks) {
  const text = clean(e.sourceWords)
  const exact = text.length >= 12 && blocks.some((s) => printed(clean(s), text))
  const name = printed(text, clean(brief.vessel))
  const calendar = /^\d\d\d\d-\d\d-\d\d$/.test(e.value || '')
    ? 'day'
    : /^\d{4}$/.test(e.value || '')
      ? 'year'
      : 'none'
  const full = calendar === 'day' && date(text) === e.value
  const area = !!e.incidentRegion && printed(text, clean(e.incidentRegion))
  assert.match(
    e.event,
    /^(?:sinking|grounding|collision|capsize|abandonment|fire|breakup|explosion|torpedoing|stranding|loss|unconfirmed|unrelated)$/,
  )
  return {
    stage: e.event,
    exact,
    name,
    calendar,
    full,
    area,
    calendarAgrees: calendar === 'day' ? e.value === brief.catalogDate : null,
  }
}

const arms = ['D', 'P']
const prefix = 'locator-future-'
const home = 'locator-ref-future-'
const one = (rows, stage) => {
  let all = rows.filter((x) => x.stage === stage)
  assert.equal(all.length, 1)
  return all[0]
}
const cleanSource = (body) =>
  String(body || '')
    .replace(/[\d.°]+\s*[°′'’][\s\S]{0,75}|[\w_.+-]+@[\w.-]+|(?:https?:\/\/|els_[ap]_)[^\s]+/gi, '[…]')
    .slice(0, 3000)
async function replay(folder, n) {
  assert.equal(
    hash(readFileSync('worker/campaign-yearbook.js')),
    'dd2ea72c37627e3f42631e0733cbd6ffa9defad78440bb959bb14eb075c33b04',
  )
  const cases = await assignment()
  const rounds = journal(join(folder, 'locator-actors.jsonl')).filter((z) =>
    /^locator-future-[PD]-\d+$/.test(z.run),
  )
  const refs = journal(join(folder, 'locator-ref.log')).filter((y) => y.g.startsWith(home) && y.status)
  const log = journal(join(folder, 'requests.jsonl')).filter((z) =>
    /^locator-(?:ref-future|future-[PD])-\d+$/.test(z.run),
  )
  assert.equal(refs.length, cases.length)
  const sealed = Math.max(...refs.map((y) => Date.parse(y.at)))
  assert.ok(rounds.every((r) => r.at > sealed))
  assert.ok(log.every((z) => z.cache || z.status === 200))
  const ids = new Set(log.map((x) => x.id)),
    docs = new Map()
  for (const f of readdirSync(folder).filter((e) => e.endsWith('.res'))) {
    const q = file(join(folder, f)),
      id = q.extract_id || q.search_id
    if (ids.has(id)) docs.set(id, q)
  }
  const open = (run, session) => {
    const flow = log.filter((e) => e.run === run)
    assert.ok(flow.length && flow.every((q) => docs.has(q.id)))
    const { base, chunks } = packet(flow, session, docs)
    assert(base.search <= 2 && base.extract <= 2)
    return { base, chunks, flow }
  }
  const records = []
  for (const [i, trial] of cases.slice(0, n).entries()) {
    const { b, order, key } = trial
    const ref = home + i
    assert.equal(refs.filter((z) => z.g === ref).length, 1)
    assert.match(refs.find((z) => z.g === ref).status, /^(unable|received)$/)
    const authority = file(join(folder, ref + '.receipt'))
    const reference = open(ref, authority)
    const row = {
      case: trial.hash,
      reference: {
        ...reference.base,
        events: (authority.body.events || []).map((e) => rating(b, e, reference.chunks)),
      },
    }
    let end = 0
    for (const arm of order) {
      const run = prefix + arm + '-' + i,
        route = b.yearbookHint.url
      const stages = rounds.filter((z) => z.run === run),
        start = one(stages, 'assigned'),
        lead = one(stages, 'index')
      assert.equal(start.key, key)
      assert(!start.blind && !start.previous && !start.checked && !start.lead && start.progress)
      assert(start.at >= end)
      end = stages.at(-1).at
      assert.ok(lead.warning && lead.given === (arm === 'D') && lead.pointer === hash(route))
      const done = stages.filter((e) => e.stage === 'done')
      assert(done.length <= 1)
      const path = join(folder, run + '.receipt'),
        receipt = existsSync(path) ? file(path) : null
      const { base, flow } = open(run, receipt)
      assert(flow.every((t) => t.at >= start.at))
      const urls = flow.filter((x) => x.method === 'extract').flatMap((x) => docs.get(x.id).results || [])
      const index = urls.filter((y) => y.url === route)
      const events = journal(join(folder, run + '.events'))
      const page = urls.filter((y) => yearbookDomain(new URL(y.url)))
      // These checks describe what the volunteer could have seen in an open action.
      // Hits from ranked snippets and reader comments cannot validate an entry.
      const has = (p) =>
        String(p || '')
          .toLowerCase()
          .includes(b.vessel.toLowerCase())
      const observation = (row[arm] = {
        ...base,
        inventory: stages.some((y) => y.stage === 'inventory' && y.visible),
        leadGiven: lead.given,
        attempted: events.some((y) => y.openedURL === route),
        publisher: page.length > 0,
        matchedURL: index.length > 0,
        occurrence: index.some((y) => has(y.full_content)),
        window: index.some(
          (y) =>
            has(cleanSource(y.full_content)) ||
            y.excerpts?.slice(0, 4).some((z) => has(cleanSource(z).slice(0, 1050))),
        ),
        readable: index.some(
          (y) => (!y.final_url || y.final_url === y.url) && !!yearbookLead(b, y.url, y.full_content),
        ),
        otherMention: page.some((y) => y.url !== route && has(y.full_content)),
        yearMentioned: page.some(
          (y) => y.url !== route && y.url.includes('commercial-fishing-losses-of-' + b.year),
        ),
        errors: stages.filter((x) => x.stage === 'checked' && x.errors).length,
        failed: !done.length,
      })
      if (!done.length) {
        assert(stages.some((x) => x.stage === 'error'))
        continue
      }
      assert(base.search > 0)
      assert(!stages.some((x) => x.stage === 'error'))
      const check = one(stages, 'done'),
        progress = one(stages, 'joint'),
        assessment = one(stages, 'assessment')
      const note = receipt.response,
        answer = receipt.body
      const submitted = !!answer.url,
        pointer = answer.url === route
      const publicLink = !!note.visible && submitted && !!note.confidence
      assert.equal(!!check.counted, !!note.counted)
      assert.equal(!!check.visible, !!note.visible)
      assert.equal(check.outcome, note.status)
      assert.equal(check.points, note.points)
      assert.equal(assessment.citations.length, Number(publicLink))
      assert.equal(progress.sources.length, Number(publicLink))
      assert.equal(assessment.active, progress.credit)
      assert.equal(check.revision, progress.changes + start.revision)
      assert(!check.independent && !check.unresolved)
      if (note.visible) assert(check.afterWithdraw > check.revision)
      if (publicLink) {
        assert.equal(assessment.citations[0].source, hash(answer.url))
        assert(!note.counted && !check.checked && !progress.credit && !note.points)
        assert.deepEqual(assessment.fields, [])
      }
      const reads = stages.filter((s) => s.digest),
        provider = reads.filter((x) => x.tool === 'provider retrieval')
      for (const opened of reads) {
        const content = readFileSync(join(folder, opened.digest + '.read'))
        assert.equal(content.byteLength, opened.size)
        assert.equal(hash(content), opened.digest)
      }
      let kind
      if (pointer) {
        assert.equal(answer.section, 'reference')
        assert(!note.counted && !note.points && !assessment.active && !progress.credit && !check.checked)
        assert.deepEqual(assessment.fields, [])
        assert.deepEqual(Object.keys(note.fields || {}), [])
        assert.equal(progress.sources.filter((s) => s.visible).length, 0)
        const reopened = provider.some((x) => {
          if (x.status !== 200) return false
          const p = file(join(folder, x.digest + '.read'))
          if (p.results?.length !== 1) return false
          const hit = p.results[0]
          return (
            hit.url === route &&
            (!hit.final_url || hit.final_url === route) &&
            Array.isArray(hit.excerpts) &&
            !!yearbookLead(b, route, hit.full_content)
          )
        })
        assert.equal(reopened, publicLink)
        if (publicLink) {
          assert.equal(note.confidence, 'reference')
          assert.equal(note.method, 'alaska-annual')
          kind = 'annual link'
        } else kind = 'rejected link'
      } else {
        const check = await reproduction(b, receipt, stages, assessment, folder)
        if (publicLink) assert.ok(check.exact)
        kind = check.kind
      }
      if (submitted && yearbookDomain(new URL(answer.url))) assert(pointer)
      Object.assign(observation, {
        kind,
        submitted,
        pointer,
        publicLink,
        typed: !!(note.counted && Object.keys(note.fields || {}).length),
        points: note.points,
        credit: progress.credit,
        checks: reads.length,
        provider: provider.length,
        visible: note.visible,
        withdrawal: check.afterWithdraw > check.revision,
        revision: progress.changes,
      })
    }
    records.push(row)
  }
  return records
}

const zip = (xs, k) => xs.reduce((s, x) => s + Number(x[k] || 0), 0)
const flags = [
  'attempted',
  'publisher',
  'matchedURL',
  'occurrence',
  'window',
  'readable',
  'otherMention',
  'yearMentioned',
  'inventory',
  'submitted',
  'pointer',
  'publicLink',
  'typed',
  'points',
  'credit',
  'checks',
  'provider',
  'failed',
  'errors',
  'visible',
  'withdrawal',
]
function exactSign(plus, minus) {
  let n = plus + minus
  if (!n) return 1
  let prob = 2 ** -n,
    total = prob
  for (let k = 1; k <= Math.min(plus, minus); k++) {
    prob *= (n - k + 1) / k
    total += prob
  }
  return Math.min(1, 2 * total)
}
const interval = (k, n) => {
  const p = k / n,
    x = 1.95996398454,
    x2 = x * x,
    base = 1 + x2 / n,
    delta = x * Math.sqrt((p * (1 - p)) / n + x2 / (4 * n * n))
  return [-1, 1]
    .map((s) => Math.max(0, Math.min(1, (p + x2 / (2 * n) + s * delta) / base)).toFixed(5))
    .map(Number)
}
function summary(records) {
  const report = { total: records.length }
  const all = new Set()
  for (const t of ['reference', ...arms]) {
    const l = records.map((r) => r[t])
    const counts = {}
    for (let v of l) {
      assert(v.search > 0 && v.search <= 2 && v.extract <= 2)
      assert(v.reuseSearch <= v.search && v.reuseExtract <= v.extract)
      const from = v.state
      assert.match(from, /^[a-z_]+$/)
      counts[from] = (counts[from] || 0) + 1
      if (v.document) {
        assert.match(v.document, /^[a-f0-9]{64}$/)
        assert(v.opened)
        if (t !== 'reference') assert(v.submitted)
        all.add(v.document)
      }
      if (t === 'reference') continue
      assert.equal(v.leadGiven, t === 'D')
      if (v.failed) {
        assert(!v.publicLink)
        continue
      }
      if (v.visible) assert(v.withdrawal && v.revision > 0)
      if (v.pointer) {
        assert(v.matchedURL && v.submitted && !v.typed && !v.points && !v.credit)
        assert.equal(v.publicLink, v.kind === 'annual link')
      }
      if (v.typed) assert(v.publicLink && v.checks > 0)
      if (v.publicLink)
        assert(
          v.submitted &&
            v.visible &&
            v.opened &&
            v.checks &&
            v.withdrawal &&
            !v.typed &&
            !v.points &&
            !v.credit,
        )
    }
    const totals = Object.fromEntries(
      ['search', 'extract', 'reuseSearch', 'reuseExtract', ...(t === 'reference' ? ['opened'] : flags)].map(
        (k) => [k, zip(l, k)],
      ),
    )
    if (t === 'reference') {
      const e = l.flatMap((x) => x.events)
      totals.reproduced = e.filter((e) => e.exact && e.name && e.full).length
    } else {
      totals.urls = new Set(l.map((x) => x.document).filter(Boolean)).size
      totals.coverage95 = interval(totals.publicLink, l.length)
    }
    report[t] = { ...totals, counts }
  }
  report.pages = all.size
  for (const k of ['publicLink', 'typed', 'matchedURL', 'publisher', 'submitted', 'pointer', 'visible']) {
    const yes = records.filter((x) => x.D[k] && x.P[k]).length
    const plus = records.filter((x) => x.D[k] && !x.P[k]).length
    const minus = records.filter((x) => !x.D[k] && x.P[k]).length
    report[k] = {
      both: yes,
      D: plus,
      P: minus,
      neither: records.length - yes - plus - minus,
      p: exactSign(plus, minus),
    }
  }
  const both = records.filter((q) => q.D.document && q.P.document)
  report.shared = {
    both: both.length,
    page: both.filter((x) => x.D.document === x.P.document).length,
    publisher: both.filter((x) => x.D.series === x.P.series).length,
  }
  return report
}
const params = process.argv.slice(2),
  write = params.includes('--save')
let [mode, dir, n] = params.filter((arg) => arg !== '--save')
assert(!write || mode === '--replay')
assert(mode === undefined || mode === '--preview' || mode === '--replay')
assert(mode === '--preview' || !n)
if (n) assert(Number.isInteger(Number(n)) && Number(n) > 0 && Number(n) <= 32)
const cases = await assignment()
const sealed = hash(cases.map((x) => x.hash).join('\n'))
const input = mode === '--replay' || mode === '--preview'
if (input) assert.ok(isAbsolute(dir))
const records = input ? await replay(dir, n ? Number(n) : cases.length) : file(path).records
if (mode !== '--preview')
  assert.deepEqual(
    records.map((x) => x.case),
    cases.map((t) => t.hash),
  )
const measurements = summary(records)
const artifact = { sealed, measurements, records }
if (mode === '--replay' && write) {
  assert.equal(records.length, 32)
  writeFileSync(path, JSON.stringify(artifact, null, 2) + '\n')
} else if (mode !== '--preview') assert.deepEqual(artifact, file(path))
console.log(JSON.stringify(measurements))
