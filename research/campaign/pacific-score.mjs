// Replay the first Pacific trial only. No filing here produced a vote. An unmatched submission never
// qualifies as a published citation or a checked piece of supporting evidence.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { strict as assert } from 'node:assert'
import { date } from '../../worker/claims.js'
import { packet, tooSimilar, reproduction } from './lake-score.mjs'
import { loadBrief } from '../../worker/campaign-brief.js'
import { openIndex } from '../documents/local.js'
import { createHash } from 'node:crypto'
const hash = (s) => createHash('sha256').update(s).digest('hex')
const path = 'research/campaign/pacific-results.json'
const file = (p) => JSON.parse(readFileSync(p))
const draw = 'research/campaign/pacific.json'
assert.equal(hash(readFileSync(draw)), 'b4438cd540e74c5c99b3921c92372167766ab257a9ea507de7567879cbe1898b')
const panel = file(draw).trial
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
  const requests = journal(join(dir, 'requests.jsonl')).filter((e) =>
    /^(?:passage-trial-[ABR]|pacific-reference-trial)-\d+$/.test(e.run),
  )
  const files = journal(join(dir, 'pacific-actors.jsonl'))
  const references = journal(join(dir, 'pacific-reference.log')).filter((e) =>
    /^pacific-reference-trial-\d+$/.test(e.g),
  )
  const firstPass = references.filter((y) => y.status)
  assert.equal(firstPass.length, 36)
  assert.equal(new Set(firstPass.map((o) => o.g)).size, 36)
  const sealed = Math.max(...firstPass.map((s) => Date.parse(s.at)))
  assert.ok(files.filter((s) => s.run.startsWith('passage-trial-')).every((y) => y.at > sealed))
  for (const call of requests) assert(call.cache || call.status === 200)
  assert.equal(
    requests.filter((z) => z.method === 'search' && z.mode === 'advanced' && z.status === 200).length,
    279,
  )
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
    const entry = { case: hash('pacific-check/1/' + key) }
    const ref = 'pacific-reference-trial-' + i
    const authority = file(join(dir, ref + '.receipt'))
    const reference = packet(
      requests.filter((x) => x.run === ref),
      authority,
      docs,
    )
    entry.reference = {
      ...reference.base,
      events: (authority.body.events || []).map((e) => rating(brief, e, reference.chunks)),
    }
    const seed = files.filter((e) => e.run === 'passage-trial-seed-' + i)
    assert.equal(seed.filter((z) => z.stage === 'assigned').length, 1)
    assert.equal(seed.filter((z) => z.stage === 'checked' && !z.errors).length, 1)
    entry.copied = false
    const t = references.filter((y) => y.g === ref && y.status)
    assert.equal(t.length, 1)
    assert.equal(t[0].status, authority.response.status)
    assert.equal(authority.response.status, authority.opened ? 'received' : 'unable')
    let initial
    for (const arm of arms) {
      const id = 'passage-trial-' + arm + '-' + i
      const flow = files.filter((e) => e.run === id)
      assert(!flow.some((x) => x.stage === 'error'))
      const tasks = flow.filter((e) => e.stage === 'assigned')
      assert.equal(tasks.length, 1)
      const [ask] = tasks
      assert.equal(ask.key, key)
      assert.equal(ask.previous, 0)
      assert(!ask.lead)
      assert.deepEqual(ask.deny, [])
      assert.equal(ask.progress, arm === 'R')
      if (arm === 'R') {
        assert(ask.at >= seed.at(-1).at)
        entry.copied = true
      }
      const done = flow.filter((e) => e.stage === 'done')
      const log = requests.filter((e) => e.run === id)
      const reader = packet(log, null, docs)
      assert(log.some((q) => q.method === 'search' && q.mode === 'advanced'))
      assert(log.every((c) => c.at >= ask.at))
      const route = {
        blind: ask.blind,
        exclusions: ask.deny.length,
        // As actually sent by this field client, not the whole packet. It
        // forwarded a page hint, not the annual in the instruction list.
        annualSent: false,
        lead: ask.lead,
        progress: ask.progress,
        before: ask.previous,
        purpose: ask.job,
        inventory: flow.some((y) => y.stage === 'inventory' && y.visible),
        lane: ask.route,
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
      assert.equal(final.revision, ask.revision + joint.changes)
      assert.equal(assessment.active, 0)
      assert.deepEqual(assessment.fields, [])
      assert(!assessment.citations.length)
      assert.equal(!!receipt.body.url, note.status === 'unmatched')
      if (receipt.body.url) assert.equal(receipt.body.section, 'reference')
      assert.equal(!!note.visible, !receipt.body.url)
      assert.equal(final.points, note.points)
      assert(!note.visible || assessment.active >= joint.credit)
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
      const evidence = await reproduction(brief, receipt, flow, { citations: piece ? [piece] : [] }, dir)
      const armResult = (entry[arm] = {
        ...base,
        ...route,
        outcome: note.status,
        filings: flow.filter((x) => x.stage === 'checked' && !x.errors).length,
        verifiedRetrievals: flow.filter((x) => x.digest && x.status === 200).length,
        referenceOverlap: !!(
          base.document &&
          reference.base.document &&
          tooSimilar(reference.compact, compact)
        ),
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
const count = (list, test) => list.reduce((n, x) => n + Number(Boolean(test(x))), 0)
const quantities = (trials) => {
  const totals = {}
  for (const x of trials) {
    for (const k of [
      'search',
      'extract',
      'reuseSearch',
      'reuseExtract',
      'checks',
      'provider',
      'credit',
      'earned',
      'retries',
      'exclusions',
    ])
      if (k in x) totals[k] = (totals[k] || 0) + x[k]
    for (const k of [
      'lead',
      'progress',
      'inventory',
      'visible',
      'opened',
      'counted',
      'corroboration',
      'checked',
      'duplicate',
      'revoked',
      'replayed',
      'referenceOverlap',
    ])
      if (k in x) totals[k] = (totals[k] || 0) + Number(!!x[k])
    if (x.outcome) totals[x.outcome] = (totals[x.outcome] || 0) + 1
  }
  return { n: trials.length, ...totals }
}
function report(rows) {
  assert.equal(rows.length, 36)
  assert.deepEqual(
    rows.map((t) => t.case),
    panel.map((k) => hash('pacific-check/1/' + k)),
  )
  assert.equal(new Set(panel).size, 36)
  const results = {}
  for (const arm of [...arms, 'reference']) {
    const series = rows.map((r) => r[arm])
    for (const row of series) {
      assert.ok(
        row.search > 0 &&
          row.search <= 2 &&
          row.search >= row.reuseSearch &&
          row.extract >= row.reuseExtract &&
          row.extract <= 2,
      )
      assert(!row.document || (row.opened && digest.test(row.document) && digest.test(row.series)))
      if (arm === 'reference') {
        assert.deepEqual(!!row.opened, !!row.events.length)
        continue
      }
      assert.equal(!!row.blind, arm !== 'R')
      assert.ok(!row.inventory || arm === 'R')
      assert.equal(row.annualSent, false)
      assert.equal(row.progress, arm === 'R')
      assert.equal(row.exclusions, 0)
      assert.equal(row.before, 0)
      assert(!row.lead)
      assert.equal(row.visible, ['no_record', 'cannot_quote', 'unclear'].includes(row.outcome))
      assert.ok(!row.counted || (row.visible && row.opened && row.checked && row.stages.length))
      assert.ok(!row.visible || (row.checked && row.revoked))
      assert.ok(row.replayed && row.filings === 1 && !row.failed)
      assert.ok(!row.credit || (row.counted && row.earned > 0))
      // This first edition has no votes, disputed or otherwise. If that ever
      // changes do not silently reuse the zero-denominator analysis below.
      assert.deepEqual(row.stages, [])
      assert(!row.visible || row.checked)
      assert(!row.visible || row.kind === 'search')
      assert.equal(!!row.opened, !row.visible)
      assert.equal(row.verifiedRetrievals, row.checks)
      assert.equal(row.filings, 1)
      assert(['no_record', 'cannot_quote', 'unclear', 'unmatched'].includes(row.outcome))
      assert.equal(row.kind, row.visible ? 'search' : row.checked ? 'text' : 'unverified')
      assert(!row.counted && !row.credit && !row.earned && !row.publicAfter)
      assert.equal(row.revisionChanged, Number(row.visible))
    }
    results[arm] = quantities(series)
  }
  const testReference = rows.flatMap((x) => x.reference.events)
  const hasJointEvent = (x) => x.name && x.full && x.exact
  const uniqueBy = (kind, key) =>
    new Set(rows.flatMap((x) => kind.map((arm) => x[arm][key])).filter(Boolean)).size
  results.referenceDetails = {
    labels: testReference.length,
    fullDay: count(testReference, (t) => t.calendar === 'day'),
    text: count(testReference, (t) => t.exact),
    subject: count(testReference, (t) => t.name),
    dayPrinted: count(testReference, (t) => t.full),
    calendarMatchesCatalog: count(testReference, (t) => t.calendarAgrees),
    linked: count(testReference, hasJointEvent),
    withPrintedArea: count(testReference, (x) => hasJointEvent(x) && x.area),
  }
  for (const arm of ['B', 'R']) {
    const pair = (test) => count(rows, (x) => test(x.A, x[arm]))
    results['afterA' + arm] = {
      copiedA: arm === 'R' ? count(rows, (x) => x.copied) : 0,
      samePage: pair((a, b) => a.document && b.document === a.document),
      differentPublisher: pair((a, b) => a.series && b.series && a.series !== b.series),
      textMatches: pair((a, b) => a.document && b.document && b.sharedText),
      newPublisher: pair((a, b) => b.series && b.series !== a.series),
      exactJointFields: pair((a, b) => a.counted && b.counted && b.corroboration),
    }
  }
  const all = rows.flatMap((x) => arms.map((a) => x[a]))
  results.campaign = {
    ...quantities(all),
    shipsWithCitations: count(rows, (x) => arms.some((a) => !!x[a].document)),
    checksOK: all.reduce((a, x) => a + x.verifiedRetrievals, 0),
    distinctPages: uniqueBy(arms, 'document'),
    publisherGroups: uniqueBy(arms, 'series'),
    sameDocumentAsResearcher: count(
      rows,
      (x) => x.reference.opened && arms.some((a) => x.reference.document === x[a].document),
    ),
    notReproduced: count(all, (x) => x.opened && !x.checked),
    referencesOverGenericReaderOnly: count(all, (x) => x.opened && x.checked && !x.visible),
    sourcesWithoutCitation: count(all, (x) => x.opened && !x.visible),
    recordsWithMatchedReference: count(rows, (x) => arms.some((a) => x[a].opened && x[a].checked)),
    publishedCitations: count(all, (x) => x.visible && x.opened),
    jointEventArea: 0,
    independentSupport: 0,
    eventPrecision: null,
  }
  results.inventory = quantities(rows.filter((x) => x.R.inventory).map((x) => x.R))
  return results
}
const [mode, folder, batch] = process.argv.slice(2).filter((x) => x !== '--save')
if (mode === '--replay') {
  assert.ok(folder && isAbsolute(folder))
  const samples = await replay(folder, Number(batch || 36))
  if (samples.length === 36) {
    console.log(report(samples))
    if (process.argv.includes('--save'))
      writeFileSync(path, JSON.stringify(samples, null, 2) + '\n', { flag: 'wx' })
    else assert.deepEqual(samples, file(path))
  } else console.log('partial', samples.length)
} else {
  assert.equal(process.argv.length, 2)
  console.dir(report(file(path)), { depth: 4 })
}
