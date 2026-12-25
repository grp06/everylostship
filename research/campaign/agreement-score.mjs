// Use only aggregate counts and anonymous information for each pinned assignment.
// The private folder contains opened pages, volunteer bodies and provider logs.
import { strict as assert } from 'node:assert'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, isAbsolute } from 'node:path'
import { fold } from '../../worker/open-sources.js'
import { packet, tooSimilar } from './lake-score.mjs'

const load = (name) => JSON.parse(readFileSync(name, 'utf8'))
const parse = (name) =>
  readFileSync(name, 'utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
const { questions } = load('research/campaign/agreement.json')
const path = 'research/campaign/agreement-scores.json'
const fingerprint = (s) => createHash('sha256').update(s).digest('hex')
const count = (a, f) => a.filter(f).length
function one(a, filter) {
  const subset = a.filter(filter)
  assert.equal(subset.length, 1)
  return subset[0]
}
const runID = /^agreement-[ABR]-\d+$/
const row = (file, stage) => one(file, (x) => x.stage === stage)
const matched = (r) => ['passage', 'reading'].includes(r.status)

function render(folder, edition) {
  assert(isAbsolute(folder))
  const file = (f) => join(folder, f)
  const journal = parse(file('agreements.jsonl')).filter((e) => runID.test(e.run))
  const logs = parse(file('requests.jsonl')).filter((e) => runID.test(e.run))
  const masks = parse(file('provenance-masked.jsonl'))
  const ids = new Set(logs.filter((e) => e.method === 'extract').map((e) => e.id))
  const docs = new Map()
  for (const name of readdirSync(folder).filter((n) => n.endsWith('.res'))) {
    const record = load(file(name))
    if (ids.has(record.extract_id)) docs.set(record.extract_id, record)
  }
  assert.match(edition, /^[a-z][a-z0-9-]+$/)
  const replay = parse(file('audit-' + edition + '.jsonl'))
  const units = new Set(),
    pairs = new Set(),
    rows = []
  let publishers = []
  for (const [i, key] of questions.entries()) {
    const q = { reports: {}, comparisons: {} },
      ready = {}
    for (const arm of ['A', 'B', 'R']) {
      const id = 'agreement-' + arm + '-' + i
      const flow = journal.filter((e) => e.run === id),
        ask = row(flow, 'assigned')
      assert.equal(ask.key, key)
      if (arm !== 'R') assert(ask.blind && !ask.deny.length && !ask.progress)
      if (arm === 'R') assert.equal(ask.previous, Number(!!q.reports.A.confidence))
      const calls = logs.filter((e) => e.run === id)
      const request = load(file(id + '.receipt'))
      const { base, compact } = packet(calls, request, docs)
      if (request.body.url) {
        const u = new URL(request.body.url)
        assert(u.protocol === 'https:' && !u.search && !u.hash && !u.username && !u.password)
      }
      assert(calls.every((x) => x.cache || x.status === 200))
      assert.equal(base.reuseSearch, 0)
      assert.ok(base.search >= 1 && base.search <= 3 && base.extract <= 2)
      const issued = row(flow, 'done'),
        result = request.response
      assert.equal(issued.outcome, result.status)
      assert.equal(!!issued.counted, !!result.counted)
      const ledger = row(flow, 'joint')
      assert.equal(ledger.credit, Number(!!result.points))
      assert(!result.visible || issued.afterWithdraw > issued.revision)
      assert(!result.counted || result.visible)
      for (const upstream of flow.filter((x) => x.digest)) {
        assert.match(upstream.digest, /^[a-f0-9]{64}$/)
        const bytes = readFileSync(file(upstream.digest + '.read'))
        assert.equal(bytes.length, upstream.size)
        assert.equal(fingerprint(bytes), upstream.digest)
      }
      const stamp = request.body.excerpt
        ? fingerprint(request.body.url + '|' + fold(request.body.excerpt)).slice(0, 16)
        : null
      let label
      if (matched(result)) {
        assert(request.opened && stamp)
        units.add(stamp)
        label = one(masks, (m) => m.stamp === stamp).out
      }
      ready[arm] = { stamp, compact, fields: issued.fields }
      const entry = (q.reports[arm] = {
        ...base,
        blind: !!ask.blind,
        historyOmitted: arm !== 'R',
        fullProgress: !!ask.progress,
        informed: !!(ask.progress || ask.deny?.length),
        exclude: ask.deny.length,
        retries: flow.filter((e) => e.stage === 'checked' && e.errors).length,
        prior: ask.previous,
        confidence: result.confidence,
        status: result.status,
        method: result.method,
        visible: !!result.visible,
        counted: !!result.counted,
        fields: Object.keys(issued.fields || {}).sort(),
        credit: ledger.credit,
        provider: count(flow, (x) => x.tool === 'provider retrieval'),
        article: count(flow, (x) => x.tool === 'article'),
        fetchErrors: count(flow, (x) => x.tool === 'fetch error'),
        withdrawal: !result.visible || issued.afterWithdraw > issued.revision,
        ...(label
          ? {
              doc: stamp,
              role: label.origin,
              dated: !!(label.sameVessel && label.affirmed && label.day),
              area: !!label.hasExplicitBroadArea,
            }
          : {}),
      })
      {
        const compared = replay.filter((x) => x.run === id + '-' + (arm === 'A' ? 'B' : arm))
        const latest = row(compared, 'done')
        assert(!latest.visible || latest.afterWithdraw > latest.revision)
        const typed = row(compared, 'assessment')
        assert(!latest.visible || typed.shared)
        assert(!latest.counted || latest.visible)
        entry.recheck = {
          status: latest.outcome,
          method: latest.method,
          visible: !!latest.visible,
          counted: !!latest.counted,
          credit: row(compared, 'joint').credit,
          canCheck: !!typed.canCheck,
        }
      }
      if (arm === 'A') continue
      const a = q.reports.A
      const v = {
        sameURL: !!entry.document && a.document === entry.document,
        sameSeries: !!entry.series && entry.series === a.series,
        wording: tooSimilar(ready.A.compact || [], compact || []),
      }
      const partner = ready.A.stamp
      if (partner && stamp && matched(a) && matched(entry) && partner !== stamp) {
        const p = partner + stamp
        pairs.add(p)
        const m = one(masks, (x) => x.stamp === p).out
        Object.assign(v, {
          sameStage: m.samePrintedEvent,
          sameDay: m.sharedDay,
          sameWater: m.sharedBroadWater,
          origin: m.origin,
          evidence: m.sourceEvidence,
        })
      }
      const done = row(
        replay.filter((x) => x.run === id + '-' + arm),
        'done',
      )
      const states = row(
        replay.filter((x) => x.run === id + '-' + arm),
        'joint',
      ).targets
      const supported = states.filter(([_, s]) => s === 'corroborated').map(([k]) => k)
      const strong = !!(
        a.counted &&
        entry.counted &&
        Object.keys(issued.fields || {}).some((field) => {
          const [stage, attr] = field.split('.')
          return (
            ['region', 'water', 'country'].includes(attr) &&
            issued.fields[field] === ready.A.fields[field] &&
            issued.fields[stage + '.date'] &&
            issued.fields[stage + '.date'] === ready.A.fields[stage + '.date']
          )
        })
      )
      v.joint = strong
      if (strong) {
        assert.equal(v.sameURL, false)
        assert.equal(v.sameSeries, false)
        assert.equal(v.wording, false)
        assert.equal(v.sameDay, true)
        assert.equal(v.sameWater, true)
        assert.equal(v.sameStage, true)
        assert(!v.evidence || v.evidence === 'unclear')
        if (arm === 'R') assert.equal(issued.independent, true)
        assert(!!a.counted && !!entry.counted)
        assert.equal(a.credit, 1)
        assert.equal(entry.credit, 1)
      }
      Object.assign(v, { jointReplay: done.independent, agreedFields: supported })
      q.comparisons[arm] = v
    }
    rows.push(q)
  }
  publishers = replay.filter((x) => x.stage === 'publisher').flatMap((x) => x.checks.map((c) => c.result))
  assert.equal(units.size + pairs.size, masks.length)
  return { rows, publishers }
}
function score({ rows, publishers }) {
  assert.equal(rows.length, questions.length)
  const records = rows.flatMap((q) => Object.values(q.reports))
  const totals = {}
  for (const item of records) {
    assert(item.withdrawal)
    assert.equal(item.search >= 1 && item.search <= 3, true)
    assert.equal(item.reuseSearch, 0)
    assert.equal(item.counted, Boolean(item.credit))
    assert.ok(!item.counted || item.status === 'reading')
    assert.ok(!item.counted || (item.opened && item.fields.length > 0 && item.visible))
    assert.ok(!item.counted || item.recheck?.counted)
    for (const k of [
      'search',
      'extract',
      'reuseExtract',
      'provider',
      'article',
      'fetchErrors',
      'retries',
      'informed',
      'fullProgress',
      'opened',
      'counted',
      'credit',
    ])
      totals[k] = (totals[k] || 0) + Number(item[k] || 0)
  }
  const comparisons = rows.flatMap((q) => Object.values(q.comparisons))
  const first = rows.slice(0, 2),
    fresh = rows.slice(2)
  const control = (q) => Object.values(q.comparisons).some((x) => x.joint)
  const pairs = Object.values(
    Object.fromEntries(
      rows.flatMap((q) =>
        Object.entries(q.comparisons)
          .filter(([, c]) => c.origin)
          .map(([k, v]) => [q.reports.A.doc + '|' + q.reports[k].doc, v]),
      ),
    ),
  )
  const byStatus = (items) =>
    Object.fromEntries(
      [...new Set(items.map((x) => x.status))].sort().map((k) => [k, count(items, (s) => s.status === k)]),
    )
  const results = {
    filings: records.length,
    totals,
    original: byStatus(records),
    replay: byStatus(records.map((x) => x.recheck)),
    uniqueReceipts: new Set(records.filter((r) => r.doc).map((r) => r.doc)).size,
    uniqueCompares: pairs.length,
    originClear: count(pairs, (p) => p.evidence !== 'unclear'),
    sameDay: count(pairs, (p) => p.sameDay),
    sameDayAndWater: count(pairs, (p) => p.sameDay && p.sameWater && p.sameStage),
    jointQuestions: count(rows, control),
    newQuestions: count(fresh, control),
    newCounted: count(
      fresh.flatMap((q) => Object.values(q.reports)),
      (x) => x.counted,
    ),
    reproduced: count(records, (x) => x.counted && x.recheck.counted),
    publisherChecks: publishers,
  }
  for (const side of ['B', 'R']) {
    const x = rows.map((q) => q.comparisons[side])
    results[side] = {
      paired: count(x, (a) => a.joint),
      replay: count(x, (a) => a.jointReplay),
      shared: count(x, (a) => a.sameURL),
      nextPairs: count(fresh, (q) => q.comparisons[side].joint),
      controls: count(first, (q) => q.comparisons[side].joint),
      reuses: count(x, (a) => a.wording),
    }
  }
  return results
}
const [dir, edition = 'replay-context', flag] = process.argv.slice(2)
const archive = dir ? render(dir, edition) : load(path)
const summary = score(archive)
if (flag === '--save') writeFileSync(path, JSON.stringify(archive, null, 2) + '\n')
else if (dir) assert.deepEqual(archive, load(path))
assert.equal(summary.filings, 42)
assert.equal(summary.uniqueReceipts, 22)
assert.equal(summary.uniqueCompares, 9)
assert.equal(summary.totals.counted, 3)
assert.equal(summary.originClear, 0)
assert.equal(summary.jointQuestions, 1)
assert.equal(summary.newCounted, 0)
assert.equal(summary.newQuestions, 0)
assert.equal(summary.totals.informed, 14)
assert.equal(summary.totals.fullProgress, 4)
assert.equal(summary.totals.provider, 34)
assert.equal(
  archive.rows.flatMap((q) => Object.values(q.reports)).filter((r) => r.counted && r.recheck.canCheck).length,
  3,
)
assert.equal(summary.totals.credit, 3)
for (const t of ['B', 'R']) {
  assert.equal(summary[t].paired, 1)
  assert.equal(summary[t].controls, 1)
  assert.equal(summary[t].replay, 1)
}
console.log(JSON.stringify(summary))
