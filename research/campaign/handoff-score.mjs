// The opening agent's public citations are the only baseline in the paired
// test. A second agent cannot receive diversity credit for an unverified URL.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { strict as assert } from 'node:assert'
import { packet, tooSimilar, reproduction } from './lake-score.mjs'
import { loadBrief } from '../../worker/campaign-brief.js'
import { openIndex } from '../documents/local.js'
import { createHash } from 'node:crypto'
const hash = (s) => createHash('sha256').update(s).digest('hex')
const args = process.argv.slice(2)
const transfer = args.at(-1) === '--transfer'
if (transfer) args.pop()
const experiment = transfer ? 'transfer' : 'handover'
const path = 'research/campaign/' + (transfer ? 'transfer' : 'handoff') + '-results.json'
const file = (p) => JSON.parse(readFileSync(p))
const panel = transfer
  ? file('research/campaign/transfer.json').questions
  : file('research/campaign/lakes.json').reserve.slice(0, 20)
const expected = transfer ? 24 : 20
if (transfer) assert.deepEqual(panel, file('research/campaign/lakes.json').reserve.slice(20))
const journal = (f) =>
  readFileSync(f, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((e) => JSON.parse(e))
const arms = ['A', 'B', 'R']
const digest = /^[0-9a-f]{64}$/
const replay = async (dir, n) => {
  const lib = openIndex('index.sqlite')
  const runs = new RegExp('^' + experiment + '-[ABR]-[0-9]+$')
  const requests = journal(join(dir, 'requests.jsonl')).filter((e) => runs.test(e.run))
  const files = journal(join(dir, experiment + 's.jsonl'))
  const ids = new Set(requests.filter((e) => e.method === 'extract').map((e) => e.id))
  const docs = new Map()
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.res'))) {
    const doc = file(join(dir, f))
    if (ids.has(doc.extract_id)) docs.set(doc.extract_id, doc)
  }
  const entries = []
  for (const [i, key] of panel.slice(0, n).entries()) {
    const brief = await loadBrief(
      { env: { DOCUMENT_INDEX: lib.binding }, check: (ok, m) => assert.ok(ok, m) },
      key,
    )
    const entry = { key }
    let initial
    for (const arm of arms) {
      const id = experiment + '-' + arm + '-' + i
      const flow = files.filter((e) => e.run === id)
      const tasks = flow.filter((e) => e.stage === 'assigned')
      assert.equal(tasks.length, 1)
      const [ask] = tasks
      assert.equal(ask.key, key)
      if (transfer) assert.equal(ask.explained, arm === 'R' && !ask.blind)
      const done = flow.filter((e) => e.stage === 'done')
      const log = requests.filter((e) => e.run === id)
      const reader = packet(log, null, docs)
      const route = {
        blind: ask.blind,
        exclusions: ask.deny.length,
        lead: ask.lead,
        progress: ask.progress,
        before: ask.previous,
        purpose: ask.job,
        retries: flow.filter((e) => e.stage === 'checked' && e.errors).length,
      }
      if (!done.length) {
        entry[arm] = { ...reader.base, ...route, failed: true }
        continue
      }
      assert.equal(done.length, 1)
      const [final] = done
      const receipt = file(join(dir, id + '.receipt'))
      const note = receipt.response
      const { base, compact } = packet(log, receipt, docs)
      const joint = flow.find((e) => e.stage === 'joint')
      const assessment = flow.find((e) => e.stage === 'assessment')
      assert.ok(assessment && joint)
      assert.equal(final.outcome, note.status)
      assert.equal(joint.credit, Number(!!note.points))
      assert.equal(joint.sources.length, ask.previous + Number(!!receipt.body.url && !!note.visible))
      assert.ok(!note.counted || (!!note.visible && joint.changes === 1))
      assert.ok(!ask.lead || (!ask.blind && ask.progress && arm === 'R'))
      assert.equal(!!final.counted, !!note.counted)
      const piece = receipt.body.url
        ? assessment.citations.find((z) => z.source === hash(receipt.body.url))
        : null
      // Count only a public receipt linked to *this* submission. A duplicate
      // can coexist with the first person's citation, never reuse their credit.
      if (note.visible && receipt.body.url) {
        assert.ok(piece)
        assert.equal(!!piece.counted, !!note.counted)
      }
      const evidence = await reproduction(
        brief,
        receipt,
        flow,
        { citations: piece ? [piece] : [] },
        dir,
        transfer,
      )
      const armResult = (entry[arm] = {
        ...base,
        ...route,
        checked: evidence.exact,
        kind: evidence.kind,
        earned: note.points || 0,
        visible: note.visible,
        counted: note.counted,
        stages: Object.keys(evidence.claims).sort(),
        duplicate: joint.duplicate,
        credit: joint.credit,
        corroboration: joint.targets.some((a) => a[1] === 'corroborated'),
        revisionChanged: joint.changes,
        publicAfter: joint.sources.length,
        publicReadings: joint.sources.filter((x) => x.visible).length,
        revoked: !note.visible || final.afterWithdraw > final.revision,
        checks: flow.filter((x) => x.digest).length,
        provider: flow.filter((x) => x.tool === 'provider retrieval').length,
        replayed: true,
      })
      if (arm === 'A') {
        initial = compact
        continue
      }
      if (entry.A.document && base.document) {
        armResult.sharedText = tooSimilar(initial, compact)
      }
    }
    entries.push(entry)
  }
  lib.db.close()
  return entries
}

function report(rows) {
  assert.equal(rows.length, expected)
  assert.deepEqual(
    rows.map((r) => r.key),
    panel,
  )
  assert.equal(new Set(panel).size, expected)
  const out = {}
  for (const arm of arms) {
    const values = rows.map((r) => r[arm])
    const sum = (fn) => values.reduce((n, v, i) => n + Number(fn(v, rows[i].A) || 0), 0)
    const results = {}
    for (const row of values) {
      assert.ok(
        row.search >= row.reuseSearch &&
          row.extract >= row.reuseExtract &&
          row.search <= 2 &&
          row.extract <= 2,
      )
      assert.ok(!row.document || (row.opened && digest.test(row.document) && digest.test(row.series)))
      if (transfer) {
        assert.ok(row.search - row.reuseSearch >= 1)
        assert.ok(!row.failed && row.replayed)
        assert.equal(
          !!row.document,
          ['reference', 'passage', 'reading', 'candidate', 'unmatched'].includes(row.state),
        )
        assert.equal(
          row.checked && !!row.document,
          ['text', 'reference', 'metadata', 'event'].includes(row.kind),
        )
        if (row.kind === 'reference') assert.ok(!row.stages.length && !row.earned && !row.credit)
        if (row.kind === 'metadata') assert.equal(row.state, 'reading')
        if (arm === 'R') assert.equal(row.blind, !row.progress)
        if (row.kind === 'unverified') assert.ok(!row.visible && !row.counted && !row.stages.length)
        if (row.duplicate) assert.ok(!row.earned && !row.counted)
        if (!row.document) assert.ok(!row.counted && !row.stages.length)
        if (row.document && row.visible) assert.ok(row.revoked && row.opened && row.checked)
        if (row.state === 'candidate') assert.ok(!row.counted && !row.earned && !row.credit)
      }
      if (row.failed) continue
      assert.ok(!row.counted || (row.visible && row.opened && row.checked && row.stages.length))
      assert.ok(!row.visible || (row.checked && row.revoked))
      assert.ok(!row.credit || (row.counted && row.earned > 0))
      assert.ok(!row.earned || (row.counted && row.credit === 1))
      if (row.kind === 'metadata') assert.deepEqual(row.stages, ['sanctuary.date'])
      assert.ok(['text', 'event', 'metadata', 'reference', 'search', 'unverified'].includes(row.kind))
      assert.equal(row.replayed, true)
      if (arm !== 'R') assert.ok(row.blind && !row.exclusions && !row.progress && !row.lead && !row.before)
      results[row.state] = (results[row.state] || 0) + 1
    }
    out[arm] = {
      sessions: values.length,
      noReport: sum((v) => v.failed),
      outcomes: results,
      advanced: sum((v) => v.search - v.reuseSearch),
      reuseSearch: sum((v) => v.reuseSearch),
      extract: sum((v) => v.extract - v.reuseExtract),
      reuseExtract: sum((v) => v.reuseExtract),
      provider: sum((v) => v.provider),
      checks: sum((v) => v.checks),
      openedAndFiled: sum((v) => (v.document ? 1 : 0)),
      retrieved: sum((v) => (v.checked && v.document ? 1 : 0)),
      publicCitations: sum((v) => (v.document && v.visible ? 1 : 0)),
      counted: sum((v) => v.counted),
      points: sum((v) => v.earned),
      agreement: sum((v) => v.corroboration),
      withdrawals: sum((v) => v.visible && v.revoked),
      retries: sum((v) => v.retries),
      areaWithDate: sum(
        (v) =>
          v.counted &&
          v.stages.some(
            (s) =>
              s.endsWith('.date') &&
              !/^(sanctuary|occurrence|recovery)\./.test(s) &&
              v.stages.some(
                (g) => g.split('.')[0] === s.split('.')[0] && /\.(country|water|region)$/.test(g),
              ),
          ),
      ),
    }
  }
  const opportunity = (a) => !!a?.visible && !!a?.document
  const different = (a, b) => !!(a.document && b.document && a.series && b.series && a.series !== b.series)
  const newPassage = (a, b) =>
    !!(opportunity(a) && different(a, b) && b.visible && b.checked && ['event', 'text'].includes(b.kind))
  const trials = rows.filter((r) => opportunity(r.A))
  const count = (set, p) => set.filter(p).length
  const result = {
    eligible: trials.length,
    urls: rows.filter((x) => x.A.document).length,
    initialVisible: count(rows, (r) => r.A.visible),
    reopen: count(rows, (r) => r.R.lead),
    exclusions: count(rows, (r) => r.R.exclusions),
    informed: count(rows, (r) => r.R.progress),
  }
  for (const arm of ['B', 'R']) {
    result[arm] = {
      sameURL: count(rows, (r) => r.A.document && r.A.document === r[arm].document),
      otherPublisher: count(rows, (r) => different(r.A, r[arm])),
      sameURLoverPublished: count(trials, (r) => r.A.document === r[arm].document),
      otherPublisherOverPublished: count(trials, (r) => different(r.A, r[arm])),
      matchedPassage: count(rows, (r) => newPassage(r.A, r[arm])),
      overlappingPassage: count(rows, (r) => newPassage(r.A, r[arm]) && r[arm].sharedText),
      upgraded: count(
        trials,
        (r) =>
          r.A.kind === 'reference' &&
          r.A.document === r[arm].document &&
          r[arm].visible &&
          r[arm].kind === 'event',
      ),
      distinctPage: count(
        trials,
        (r) => r.A.document !== r[arm].document && r[arm].visible && r[arm].document,
      ),
      reusedPassage: count(
        trials,
        (r) => r.A.document === r[arm].document && r[arm].checked && ['text', 'event'].includes(r[arm].kind),
      ),
      newReceipt: count(rows, (r) => !opportunity(r.A) && r[arm].document && r[arm].visible),
    }
  }
  const paired = rows.map(({ A, B, R }) => Number(newPassage(A, R)) - Number(newPassage(A, B)))
  result.wins = paired.filter((v) => v > 0).length
  result.losses = paired.filter((v) => v < 0).length
  result.ties = paired.filter((v) => !v).length
  const union = trials.filter((x) => x.R.before > 0 && x.R.progress === false)
  result.withheld = union.length
  result.denied = union.filter((x) => x.R.exclusions > 0).length
  const retained = (arm) => trials.filter((x) => x[arm].document && x[arm].visible)
  for (const arm of ['R', 'B']) {
    result[arm].missingFiling = count(trials, (x) => !x[arm].document)
    result[arm].privateFiling = count(trials, (x) => x[arm].document && !x[arm].visible)
    result[arm].publicFiling = retained(arm).length
    result[arm].directDuplicates = count(trials, (x) => x.A.document === x[arm].document && x[arm].visible)
    result[arm].promotedLink = count(
      trials,
      (x) =>
        x.A.kind === 'reference' &&
        x.A.document === x[arm].document &&
        x[arm].visible &&
        ['text', 'event'].includes(x[arm].kind),
    )
    assert.equal(
      result[arm].publicFiling + result[arm].missingFiling + result[arm].privateFiling,
      trials.length,
    )
  }
  if (transfer) {
    const newPage = (a, b) => !!(different(a, b) && a.document !== b.document)
    const adds = (a, b) =>
      Boolean(
        opportunity(a) &&
        b.visible &&
        b.checked &&
        (newPage(a, b) ||
          (a.kind === 'reference' && b.document === a.document && ['event', 'text'].includes(b.kind))),
      )
    const gains = rows.map(({ A, B, R }) => Number(adds(A, R)) - Number(adds(A, B)))
    const kept = (x) => x.visible && x.checked && x.document
    result.useful = {
      B: count(rows, (x) => adds(x.A, x.B)),
      R: count(rows, (x) => adds(x.A, x.R)),
      wins: gains.filter((x) => x > 0).length,
      losses: gains.filter((x) => x < 0).length,
      ties: gains.filter((x) => !x).length,
      firstB: count(rows, (x) => !opportunity(x.A) && kept(x.B)),
      firstR: count(rows, (x) => !opportunity(x.A) && kept(x.R)),
    }
    assert.equal(result.useful.wins - result.useful.losses, result.useful.R - result.useful.B)
    assert.equal(result.useful.wins + result.useful.losses + result.useful.ties, expected)
    assert.equal(
      result.useful.B,
      count(trials, (x) => adds(x.A, x.B)),
    )
    assert.equal(
      result.useful.R,
      count(trials, (x) => adds(x.A, x.R)),
    )
    assert.ok(result.useful.B <= trials.length && result.useful.R <= trials.length)
  }
  return { sessions: out, paired: result }
}

const [mode, folder, batch] = args
if (mode === '--replay') {
  assert.ok(folder && isAbsolute(folder))
  const samples = await replay(folder, Number(batch || expected))
  if (samples.length === expected) {
    console.log(report(samples))
    if (process.argv.includes('--save'))
      writeFileSync(path, JSON.stringify(samples, null, 2) + '\n', { flag: 'wx' })
    else assert.deepEqual(samples, file(path))
  } else console.log('partial', samples.length)
} else {
  assert.equal(args.length, 0)
  console.dir(report(file(path)), { depth: 4 })
}
