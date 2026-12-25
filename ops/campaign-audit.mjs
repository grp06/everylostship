// Run only on a trusted, consistent research backup. Rebuild votes, typed
// claims, assignments and rewards without the campaign projections or their
// triggers. The audit never chooses historical answers or prints row values.
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { statSync } from 'node:fs'

const dateFields = new Set(
  'grounding sinking collision capsizing loss abandonment fire attack disappearance'
    .split(' ')
    .map((stage) => stage + '.date'),
)
const tuple = (...parts) => JSON.stringify(parts)
const hash = (value) => createHash('sha256').update(value).digest('hex')
const fingerprint = (value) => /^[a-f0-9]{64}$/.test(value)
const columns = (x, names) => names.split(' ').map((k) => x[k])
function same(a, b) {
  return a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
}
function by(arr, k) {
  const out = new Map()
  for (const x of arr) {
    const key = x[k]
    if (!out.has(key)) out.set(key, [])
    out.get(key).push(x)
  }
  return out
}

// Use the append-only history rather than the cached verdict. A failed
// reopen is not an acquittal. Include hidden copies reached via another
// reader transport, never all excerpts of one article.
function comparisons(items, history) {
  const groups = new Map()
  for (const r of items) {
    r.proofKey = tuple(
      r.question,
      r.document,
      r.citation,
      r.version,
      r.quote,
      r.claims,
      r.event,
      r.confidence,
      ['direct', 'parallel'].includes(r.method) ? 'article' : r.method,
    )
    groups.set(r.note, r.proofKey)
  }
  const checks = new Map()
  for (const c of history) {
    const k = groups.get(c.item)
    if (!k) continue
    const prev = checks.get(k)
    checks.set(k, {
      latest: c.seq,
      observed: c.observed,
      outcome: c.result,
      paused: c.result === 'same' ? null : c.proof ? c.result : (prev?.paused ?? null),
      compared: c.proof ? c.observed : (prev?.compared ?? null),
    })
  }
  return checks
}

// Sequence belongs to the original publication, never to a join order,
// a republication, the immutable note time, or a later retrieval.
function project(rows, focus) {
  const work = [],
    votes = [],
    exact = [],
    byItem = new Map(),
    values = new Map(),
    incidents = new Map(),
    pairs = new Map()
  const people = new Set(),
    families = new Set(),
    documents = new Set(),
    quotes = new Set(),
    bodies = new Set(),
    copies = new Set()
  let test,
    disputed = false
  for (const r of rows) {
    if (!r.allowed) continue
    const printed = JSON.parse(r.claims)
    const overlap = JSON.parse(r.overlap)
    const accept =
      r.confidence === 'reading' &&
      r.series != null &&
      !people.has(r.person) &&
      !families.has(r.series) &&
      !documents.has(r.document) &&
      !quotes.has(r.quote) &&
      !bodies.has(r.content) &&
      !overlap.some((x) => copies.has(x))
    const fields = Object.entries(printed)
    if (accept) {
      const prior = fields.filter(([key]) => values.has(key))
      if (!test && prior.some(([key]) => !key.endsWith('.year') && !key.startsWith('vessel.'))) {
        const rule = prior.some(([key, v]) => [...values.get(key)].some((x) => x !== v))
          ? 'challenge'
          : 'corroboration'
        test = { ...r, rule }
      }
      people.add(r.person)
      families.add(r.series)
      documents.add(r.document)
      quotes.add(r.quote)
      bodies.add(r.content)
      for (const x of overlap) copies.add(x)
      work.push(r)
      votes.push([r.question, r.note, r.person, r.series, r.document, r.quote, r.seq])
    }
    const item = { ...r, fields, accept }
    byItem.set(r.note, item)
    for (const [field, value] of fields) {
      exact.push([r.question, r.note, field, value, r.person, +accept, r.seq])
      if (!accept) continue
      let choices = values.get(field)
      if (!choices) {
        choices = new Set()
        values.set(field, choices)
      }
      choices.add(value)
      disputed ||= choices.size > 1
      if (!dateFields.has(field)) continue
      const key = tuple(field, value)
      incidents.set(key, 1 + (incidents.get(key) || 0))
      const stage = field.slice(0, -5)
      for (const attr of ['region', 'country', 'water']) {
        const key = stage + '.' + attr
        if (!Object.hasOwn(printed, key)) continue
        const pair = tuple(key, value, printed[key])
        pairs.set(pair, 1 + (pairs.get(pair) || 0))
      }
    }
  }
  const enough = (m) => [...m.values()].some((n) => n >= 2)
  const ready =
    focus === 'location' ? enough(pairs) : ['date', 'interpretation'].includes(focus) && enough(incidents)
  const awards = [],
    credit = new Map()
  for (const [slot, r, rule] of [
    ['first', work[0], 'finding'],
    ['test', test, test?.rule],
  ]) {
    if (!r) continue
    credit.set(r.note, rule)
    awards.push(['campaign:' + r.question + ':' + slot, r.note, r.note, r.person, rule, 5, 3])
  }
  const feed = rows.map((r) => {
    const current = byItem.get(r.note)
    const conflict = current?.accept && current.fields.some(([k]) => values.get(k).size > 1)
    return [
      r.note,
      r.person,
      r.question,
      r.citation,
      r.source,
      credit.has(r.note) ? 5 : 0,
      credit.get(r.note) ?? null,
      conflict ? 'disputed' : 'published',
      1,
      +!!current?.accept,
    ]
  })
  return {
    votes,
    exact,
    awards,
    feed,
    backed: +(!disputed && ready),
    disputed: +disputed,
    checked: work.length,
  }
}

const reportsSQL = `
 SELECT a.question,a.task,a.lane,t.question original,t.run,k.person,t.finished,t.outcome result,t.report_hash,
 z.note,z.completed,z.payload,z.outcome,n.task owner,n.state,n.kind,n.payload_hash,
 n.citation,n.passage,n.retry,n.event stage,n.craft,n.dedup,n.created,s.id source,s.record,g.fingerprint,
 r.question assigned,r.confidence,r.method,r.version,r.document,r.quote,r.content,r.event,
 r.series,r.claims,r.overlap,b.task attempt,b.route,b.outcome coverage,b.at,b.question scope,b.note linked,
 v.seq listed,v.person author,v.question page,p.seq,
 i.id seen,e.seq live,e.kind displayed,e.verdict,u.id verified,x.seq published
 FROM campaign_assignments a
 JOIN coast_tasks t ON t.id=a.task JOIN runs k ON k.id=t.run
 LEFT JOIN campaign_reports z ON z.task=a.task
 LEFT JOIN coast_notes n ON n.id=z.note
 LEFT JOIN coast_passages g ON g.id=n.passage LEFT JOIN coast_sources s ON s.id=g.source
 LEFT JOIN campaign_receipts r ON r.note=z.note
 LEFT JOIN campaign_attempts b ON b.task=a.task LEFT JOIN coast_publications x ON x.note=z.note
 LEFT JOIN coast_visible v ON v.id=z.note
 LEFT JOIN recognition_publications p ON p.item=z.note
 LEFT JOIN recognition_entries i ON i.id=z.note
 LEFT JOIN recognition_assessed e ON e.id=z.note
 LEFT JOIN verified_people u ON u.id=k.person
 ORDER BY a.question,p.seq,z.note`

// In a consistent snapshot a completed report, a checked article, a
// bounded search outcome and an unmatched private draft are disjoint.
function sound(r) {
  if (r.original !== r.question) return false
  if (r.completed === null)
    return r.report_hash == null && (r.finished === null ? r.result == null : r.result === 'expired')
  if (
    !r.note ||
    r.retry !== 'campaign' ||
    r.task !== r.owner ||
    r.payload !== r.payload_hash ||
    r.report_hash !== r.payload ||
    r.finished !== r.completed ||
    r.created !== r.completed ||
    !fingerprint(r.payload)
  )
    return false
  if (r.confidence) {
    if (
      !r.citation?.startsWith('https://') ||
      r.record !== r.citation ||
      r.source !== hash(r.citation) ||
      r.passage !== hash(tuple(r.source, '', r.fingerprint)) ||
      r.assigned !== r.question ||
      r.attempt ||
      r.confidence !== r.outcome ||
      r.kind !== 'fact' ||
      r.state !== 'matched' ||
      r.result !== 'found' ||
      ![r.quote, r.content, r.document, r.fingerprint].every(fingerprint) ||
      !r.version ||
      !r.method
    )
      return false
    const fields = JSON.parse(r.claims)
    return (
      fields !== null &&
      !Array.isArray(fields) &&
      typeof fields === 'object' &&
      (r.confidence !== 'reading' || Object.keys(fields).length > 0) &&
      Array.isArray(JSON.parse(r.overlap)) &&
      Object.values(fields).every((v) => typeof v === 'string' && !!v)
    )
  }
  if (r.kind !== 'attempt' || r.passage) return false
  if (!r.attempt)
    return r.state === 'private lead' && r.result === 'partial' && r.outcome === 'unmatched' && !r.published
  return (
    r.state === 'coverage' &&
    r.scope === r.question &&
    r.route === r.lane &&
    r.task === r.attempt &&
    r.note === r.linked &&
    r.at === r.completed &&
    r.coverage === r.outcome &&
    r.result === r.outcome
  )
}

// A snapshot is taken after each atomic batch. Read it in one transaction
// even if the caller is a test exercising a live in-memory database.
export function auditCampaign(db) {
  if (db.isTransaction) throw Error('Use a committed research snapshot')
  db.exec('BEGIN')
  try {
    const rows = (s) => db.prepare(s).all()
    const size = (t) => db.prepare('SELECT count(*) n FROM ' + t).get().n
    const broken = {}
    const problem = (name, n = 1) => {
      if (n) broken[name] = (broken[name] || 0) + n
    }

    for (const table of ['recognition_refresh', 'recognition_dirty'])
      problem('unfinished reconciliation', size(table))
    const reports = rows(reportsSQL)
    const filed = reports.filter((r) => r.completed !== null)
    const citations = filed.filter((r) => r.confidence)
    const seenNotes = new Set()
    for (const r of reports) {
      if (!sound(r)) problem('filing trace')
      if (r.note && seenNotes.has(r.note)) problem('duplicate filing')
      if (r.note) seenNotes.add(r.note)
    }
    for (const [name, actual, wanted] of [
      ['tasks', 'campaign_assignments', reports.length],
      ['reports', 'campaign_reports', filed.length],
      ['citations', 'campaign_receipts', citations.length],
      ['coverage', 'campaign_attempts', filed.filter((r) => r.attempt).length],
      ['notebook', 'coast_notes n join campaign_assignments a on n.task=a.task', filed.length],
    ])
      problem('unlinked ' + name, Math.abs(size(actual) - wanted))

    const rules = rows('select seq,item,result,observed,proof from campaign_rechecks order by seq')
    const observed = comparisons(citations, rules)
    const expectedChecks = [],
      expectedPublic = []
    // First public copy in publication order. The activation date for
    // voting is different from the historical publication sequence.
    const duplicate = new Set(),
      attempts = [],
      cases = by(filed, 'question')
    const choices = []
    for (const r of filed) {
      if (r.published != null && !['matched', 'coverage'].includes(r.state)) problem('private publication')
      r.bucket = r.confidence ? tuple(r.passage, r.stage, r.craft) : r.dedup
    }
    for (const r of filed.filter((r) => r.published !== null).sort((a, b) => a.published - b.published)) {
      const key = tuple(r.question, r.bucket)
      if (duplicate.has(key)) continue
      duplicate.add(key)
      choices.push(r.note)
    }
    const lead = new Set(choices)
    for (const r of filed) {
      r.current = lead.has(r.note)
      if (
        r.current !== (r.listed != null) ||
        (r.current && (r.listed !== r.published || r.author !== r.person || r.page !== r.question))
      )
        problem('publication order')
      if (r.current && r.attempt && r.verified !== null)
        attempts.push([r.question, r.route, r.outcome, r.at, r.note])
      if (
        (r.seen !== null) !== !!(r.current && r.confidence) ||
        (r.seen !== null && (r.seq === null || r.live !== r.seq || r.displayed !== 'fact'))
      )
        problem('public notebook')
      if (!r.confidence) continue
      const check = observed.get(r.proofKey)
      if (check)
        expectedChecks.push([
          r.note,
          check.latest,
          check.observed,
          check.outcome,
          check.paused,
          check.compared,
        ])
      if (!r.current) continue
      const eligibility = ['supersede', 'decline'].includes(r.verdict)
        ? 'excluded'
        : check?.paused
          ? 'source changed'
          : r.verified === null
            ? 'unverified'
            : 'eligible'
      r.allowed = eligibility === 'eligible'
      expectedPublic.push([
        r.note,
        r.question,
        r.person,
        r.seq,
        r.citation,
        r.source,
        r.task,
        r.document,
        r.quote,
        r.content,
        r.claims,
        eligibility,
        check?.paused ?? null,
      ])
    }
    function compare(name, matrix, select, labels, keyLength = 1) {
      const id = (a) => tuple(...a.slice(0, keyLength))
      const data = new Map(matrix.map((v) => [id(v), v]))
      problem(name, matrix.length - data.size)
      const values = rows('SELECT ' + labels.split(' ').join(',') + ' FROM ' + select)
      for (const v of values) {
        const record = columns(v, labels),
          k = id(record)
        if (!data.has(k) || !same(data.get(k), record)) problem(name)
        data.delete(k)
      }
      problem(name, data.size)
    }
    compare(
      'publisher checks',
      expectedChecks,
      'campaign_checks',
      'item latest observed outcome paused compared',
    )
    compare(
      'citation visibility',
      expectedPublic,
      'campaign_public',
      'note question person seq citation source task document quote content claims eligibility paused',
    )
    compare('coverage visibility', attempts, 'campaign_activity', 'question route outcome at note', 5)
    const expectedWork = [],
      expectedFields = [],
      expectedAwards = [],
      expectedFeed = [],
      expectedProgress = []
    const ready = new Set()
    const progressQuestions = new Set(rows('SELECT question FROM campaign_progress').map((r) => r.question))
    const topics = rows('SELECT question,focus FROM campaign_cases')
    for (const c of topics) {
      const all = cases.get(c.question) || []
      const live = all.filter((r) => r.current && r.confidence)
      const searched = all.filter((r) => r.current && r.attempt).length
      const out = project(live, c.focus)
      expectedWork.push(...out.votes)
      expectedFields.push(...out.exact)
      expectedAwards.push(...out.awards)
      expectedFeed.push(...out.feed)
      if (live.length || searched || progressQuestions.has(c.question))
        expectedProgress.push([c.question, live.length, searched, out.checked, out.disputed, out.backed])
      if (out.backed) ready.add(c.question)
    }
    compare(
      'source independence',
      expectedWork,
      'campaign_support',
      'question item person family document fingerprint seq',
      2,
    )
    compare('fields', expectedFields, 'campaign_fields', 'question item field value person counted seq', 3)
    compare(
      'assignments',
      expectedProgress,
      'campaign_progress',
      'question citations attempts checked disputed backed',
    )
    compare(
      'activity and credit',
      expectedFeed,
      `contribution_feed WHERE question IN (SELECT question FROM campaign_cases)`,
      'id person question citation source points rules status matched counted',
    )
    compare(
      'awards',
      expectedAwards,
      "recognition_awards WHERE slot GLOB 'campaign:*'",
      'slot item via person rule points version',
    )
    // The immutable event balance must equal the award table **and** our
    // replay. Old private or paused contributions must net to zero.
    const balanceLabels = 'person item via rule version balance'
    const expectedBalances = expectedAwards.map(([, item, via, person, rule, points, version]) => [
      person,
      item,
      via,
      rule,
      version,
      points,
    ])
    compare(
      'point balance',
      expectedBalances,
      `(SELECT person,item,via,rule,version,sum(delta) balance FROM recognition_ledger
        WHERE rule IN ('finding','corroboration','challenge') AND version=3
        OR item IN (SELECT note FROM campaign_receipts)
        GROUP BY person,item,via,rule,version HAVING sum(delta)<>0)`,
      balanceLabels,
      5,
    )
    const totals = {
      questions: topics.length,
      assignments: reports.length,
      reports: filed.length,
      receipts: citations.length,
      published: expectedPublic.length,
      held: expectedChecks.filter((c) => c[4]).length,
      voters: expectedWork.length,
      fields: expectedFields.length,
      countedFields: expectedFields.filter((c) => c[5]).length,
      disputed: expectedProgress.filter((c) => c[4]).length,
      backed: ready.size,
      awards: expectedAwards.length,
      checks: rules.length,
    }
    return { ok: !Object.keys(broken).length, totals, broken }
  } finally {
    db.exec('ROLLBACK')
  }
}

export function verifyCampaign(db) {
  const report = auditCampaign(db)
  if (!report.ok) throw new Error('Campaign replay failed ' + JSON.stringify(report.broken))
  return report.totals
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const path = process.argv[2]
    if (process.argv.length !== 3 || !statSync(path).isFile()) throw new Error()
    const db = new DatabaseSync(path, { readOnly: true, allowExtension: false })
    try {
      const result = auditCampaign(db)
      console.log(JSON.stringify(result))
      if (!result.ok) process.exitCode = 1
    } finally {
      db.close()
    }
  } catch {
    console.error('Audit incomplete. Supply one trusted research snapshot at migration 17 or later.')
    process.exitCode = 2
  }
}
