// Public replay includes typed outcomes, public attribution and fingerprints.
// Never publish provider bodies, private excerpts, assignments, user handles or credentials.
// Pass an optional local field journal directory to rebuild the measurements and verify the hashes.
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import assert from 'node:assert/strict'
import { openIndex } from '../documents/local.js'
import { loadBrief } from '../../worker/campaign-brief.js'
import { inquiryFor, readInquiry } from '../../worker/campaign-inquiry.js'
const sha = (s) => createHash('sha256').update(s).digest('hex')
const stable = (x) => JSON.stringify(x, null, 2) + '\n'
const [path, flag, ...rest] = process.argv.slice(2).filter((x) => x !== '--later')
assert.equal(rest.length, 0)
const later = process.argv.includes('--later')
const id = later ? 'newer' : 'observed'
const digest = later
  ? '97c967aaebdb845d7e793a9400ccc0e3a4079ec3e23cc10adec3e2be76d5d346'
  : 'f796ee655674ec945634644873679e066f4c7cdbc23d806fcf0e7437ae0893e5'
const file = new URL(later ? 'inquiry-followup.json' : 'inquiry-readings.json', import.meta.url)
const raw = readFileSync(new URL(later ? 'inquiries-next.json' : 'inquiries.json', import.meta.url))
assert.equal(sha(raw), digest)
const cohort = JSON.parse(raw)[id]
const ok = (x, m) => assert.ok(x, m)
const many = (l, fn) => l.filter(fn).length
const dateISO = /^\d{4}-\d{2}-\d{2}$/
const statuses = ['reading', 'index', 'unmatched']
const when = (d) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', dateStyle: 'long' }).format(new Date(d + 'T00:00:00Z'))
const urlFor = (x) => new URL(x).hostname
const owner = 'www.gov.uk'
const delta = (one, calls) =>
  calls.filter((x) => x.run === one && x.status === 200 && x.method === 'search' && x.mode === 'advanced')
    .length
function testRow(i, r) {
  assert.equal(r.key, cohort[i])
  if (later && r.reason === 'reported search outcome')
    assert.ok(['wrong_ship', 'unclear', 'no_result'].includes(r.filed))
  if (later && r.reason) {
    assert.ok(!r.source && !r.proof && !r.credit && r.searches.every((n) => n > 0))
    assert.deepEqual(r.fields, {})
    assert.notEqual(r.filed, 'reading')
    assert.ok(r.ref.startsWith('https://'))
    return
  }
  assert.match(r.url, /^https:\/\/www\.gov\.uk\/maib-reports\/[a-z0-9-]+$/)
  assert.match(r.ref, /^https:\/\/[a-z0-9.-]+\/[\w.%/-]+$/)
  for (const value of [r.summarySha, r.contentSha]) assert.match(value, /^[a-f0-9]{64}$/)
  for (const sig of r.filed === 'unmatched' ? [] : [r.source, r.proof]) assert.match(sig, /^[a-f0-9]{64}$/)
  assert.match(r.listed, dateISO)
  assert.ok(statuses.includes(r.filed))
  assert.ok(
    r.events.length > 0 &&
      r.events.every((x) => x.length === 2 && (x[1] == null || /^\d{4}(?:-\d\d-\d\d)?$/.test(x[1]))),
  )
  const occurrence = r.fields['occurrence.date']
  assert.equal(!!occurrence, r.filed === 'reading')
  if (occurrence) assert.equal(occurrence, r.listed)
  if (!occurrence) assert.deepEqual(r.fields, {})
  assert.equal(r.credit, occurrence ? 5 : 0)
  assert.ok(r.searches[0] > 0 && r.searches[1] > 0)
}
async function build(dir) {
  assert.ok(
    relative(realpathSync('.'), realpathSync(dir)).startsWith('..'),
    'Use a private journal outside the checkout',
  )
  const read = (file) => readFileSync(resolve(dir, file))
  const data = (file) => JSON.parse(read(file))
  const lines = (name) =>
    String(read(name + '.jsonl'))
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s))
  const logs = lines('voyages'),
    calls = lines('requests')
  const index = openIndex('index.sqlite')
  const ctx = { env: { DOCUMENT_INDEX: index.binding }, check: ok }
  const out = []
  try {
    for (const [i, key] of cohort.entries()) {
      const run = (later ? 'field-Z-newer-' : 'field-J-observed-') + i,
        ref = (later ? 'reference-T-newer-' : 'reference-R-observed-') + i
      const step = (stage) => logs.find((x) => x.run === run && (x.stage === stage || x.tool === stage))
      const a = step('assigned'),
        d = step('done'),
        received = step('assessment')
      assert.equal(a.key, key)
      assert.ok(a.blind && a.revision === 0 && !d.independent)
      if (
        later &&
        (!inquiryFor(await loadBrief(ctx, key)) || d.outcome === 'unmatched' || !step('article'))
      ) {
        const refRun = data(ref + '.receipt'),
          claim = data(run + '.receipt')
        const response = claim.response
        assert.ok(!response.counted && !response.points && !response.fields)
        assert.ok(refRun.opened && refRun.body.events?.length)
        assert.equal(d.outcome, response.status)
        const skip = {
          key,
          reason: claim.body.outcome
            ? 'reported search outcome'
            : !inquiryFor(await loadBrief(ctx, key))
              ? 'multiple reports'
              : !step('article')
                ? 'no article'
                : 'source unmatched',
          ref: refRun.body.url,
          events: refRun.body.events.map((x) => [x.event, x.value ?? null]),
          searches: [delta(ref, calls), delta(run, calls)],
          filed: response.status,
          fields: {},
          credit: 0,
        }
        if (claim.body.outcome) {
          assert.equal(response.status, claim.body.outcome)
          assert.equal(d.afterWithdraw, 2)
          assert.equal(d.visible, true)
          assert.equal(received.citations.length, 0)
          assert.equal(received.active, 0)
        }
        assert.ok(skip.searches.every((n) => n > 0))
        out.push(skip)
        continue
      }
      const source = step('article')
      assert.equal(source.status, 200)
      const bytes = read(source.digest + '.read')
      assert.equal(sha(bytes), source.digest)
      const doc = JSON.parse(bytes)
      assert.deepEqual(doc, data('direct-' + id + '-' + i + '.json'))
      const refRun = data(ref + '.receipt'),
        claim = data(run + '.receipt')
      assert.ok(refRun.opened && claim.opened)
      const reported = refRun.body
      const official = data('official-' + id + '-' + i + '.page')
      assert.equal(official.sha256, sha(official.text))
      assert.equal(official.key, key)
      const b = await loadBrief(ctx, key)
      const hint = inquiryFor(b)
      assert.equal(claim.body.url, hint.url)
      assert.equal('https://www.gov.uk' + doc.base_path, hint.url)
      assert.equal(official.url, hint.url)
      const response = claim.response
      assert.deepEqual(received.reading, response.fields || {})
      assert.deepEqual(d.fields || {}, response.fields || {})
      assert.equal(d.outcome, response.status)
      assert.equal(d.afterWithdraw, d.visible ? 2 : 0)
      assert.equal(received.citations.length, d.visible ? 1 : 0)
      const printed = official.text.match(/Date of occurrence:\s*(\d{1,2} [A-Za-z]+ (?:19|20)\d\d)\b/)?.[1]
      assert.ok(printed)
      const listed = doc.details.metadata.date_of_occurrence
      assert.equal(when(listed), printed)
      const summary = doc.details.body
        .split(/<h[23] id="summary">Summary<\/h[23]>/i)[1]
        ?.trim()
        .split('</p>')[0]
      const subject = new RegExp(
        '(?:^|[^a-z0-9])' +
          b.vessel
            .replace(/[^A-Za-z0-9 ]+/g, ' ')
            .trim()
            .split(/\s+/)
            .join('[^a-z0-9]+') +
          '(?:$|[^a-z0-9])',
        'i',
      )
      const onPage = !!(
        summary &&
        summary
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .includes(printed)
      )
      const inTitle = subject.test(doc.title)
      const heading = official.text.split(/(?:^|\n)#{2,3} Summary\s*\n/i)[1]
      const reproduced = heading?.includes(printed) && subject.test(official.text)
      if (response.status === 'reading')
        assert.ok(inTitle && onPage && reproduced, key + ' missing text or title')
      const fields = response.fields || {}
      const vote = received.citations[0]
      if (vote) {
        assert.equal(vote.series, 'www.gov.uk')
        assert.equal(vote.counted, d.counted)
        assert.equal(vote.source, sha(hint.url))
      }
      const outRow = {
        key,
        url: hint.url,
        summarySha: official.sha256,
        contentSha: source.digest,
        listed,
        dayInFirstParagraph: onPage,
        vesselInTitle: inTitle,
        ref: reported.url,
        events: reported.events.map((x) => [x.event, x.value ?? null]),
        searches: [delta(ref, calls), delta(run, calls)],
        filed: d.outcome,
        fields,
        credit: d.points,
        ...(vote ? { source: vote.source, proof: vote.quote } : {}),
      }
      testRow(i, outRow)
      out.push(outRow)
      // Frozen outcomes are always the file. A later implementation can be
      // tested on the same documents only as a clearly separate replay.
      if (flag === '--compare') {
        const reading = readInquiry(b, hint, doc)?.fields || {}
        if (JSON.stringify(fields) !== JSON.stringify(reading))
          console.log('changed on replay', i, JSON.stringify(reading))
      } else assert.deepEqual(readInquiry(b, hint, doc)?.fields || {}, fields)
    }
  } finally {
    index.db.close()
  }

  return out
}
if (!later)
  assert.equal(sha(readFileSync(file)), '41645e780368eca0fe972e8e90a5974cb9b1311113a8d76fd5d4db500772ae07')
const rows = path ? await build(path) : JSON.parse(readFileSync(file))
if (later) assert.equal(sha(stable(rows)), '3345ba69f98c4b9172c596d50dc874c22c83990c688de0c0f9607051c9417af3')
if (path) assert.equal(stable(rows), readFileSync(file, 'utf8'))
assert.equal(rows.length, cohort.length)
assert.equal(new Set(rows.filter((r) => r.url).map((x) => x.url)).size, rows.filter((r) => r.url).length)
for (const [i, r] of rows.entries()) testRow(i, r)
assert.equal(new Set(rows.map((x) => x.key)).size, cohort.length)
for (const r of rows) {
  if (r.filed === 'reading') assert.ok(r.dayInFirstParagraph && r.vesselInTitle)
  if (r.source) assert.equal(sha(r.url), r.source)
  for (const [property, v] of Object.entries(r.fields)) {
    if (property === 'occurrence.date') continue
    assert.ok(property.endsWith('.date') || property.endsWith('.year'))
    const k = property.split('.')[0]
    assert.equal(property.endsWith('.year') ? r.fields[k + '.date']?.slice(0, 4) : r.listed, v)
  }
}
const read = rows.filter((x) => x.fields['occurrence.date'])
const comparable = (x) => x.events.some(([_, day]) => day === x.listed)
const days = rows.flatMap((r) =>
  Object.entries(r.fields)
    .filter(([k]) => k.endsWith('.date') && k !== 'occurrence.date')
    .map(([k, v]) => [k, v, r]),
)
const hits = many(days, ([k, v, r]) =>
  r.events.some(
    ([event, day]) => (k === event + '.date' || (event === 'capsize' && k === 'capsizing.date')) && day === v,
  ),
)
function interval(k, n) {
  if (n === 0) return null
  const z = 1.95996398454,
    p = k / n
  return +(
    (p + (z * z) / (2 * n) - z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) /
    (1 + (z * z) / n)
  ).toFixed(4)
}
const totals = {
  questions: rows.length,
  ...(later
    ? {
        skips: rows.filter((r) => r.reason).map((r) => r.reason),
        searchesOnly: many(rows, (r) => r.reason === 'reported search outcome'),
      }
    : {}),
  advancedSearches: rows.flatMap((x) => x.searches).reduce((s, x) => s + x, 0),
  outcomes: Object.fromEntries(statuses.map((s) => [s, many(rows, (x) => x.filed === s)])),
  visible: many(rows, (x) => !!x.proof),
  occurrenceDates: read.length,
  printedDayAgreement: many(
    read,
    (x) => x.vesselInTitle && x.dayInFirstParagraph && x.fields['occurrence.date'] === x.listed,
  ),
  referenceDays: many(read, comparable),
  firstReferenceDays: many(read, (x) => x.events[0][1] === x.listed),
  identicalURL: many(read, (x) => x.ref === x.url),
  multipleReferenceStages: many(read, (x) => x.events.length > 1),
  exactStageDayPairs: days.length,
  stageAgreement: hits,
  occurrenceLower95: interval(many(read, comparable), read.length),
  stagesLower95: interval(hits, days.length),
  noSupportDespiteMatchingDay: many(rows, (x) => x.filed !== 'reading' && comparable(x)),
  otherReferenceDays: many(rows, (x) => !comparable(x)),
  additionalPublisher: many(
    rows,
    (x) => !['assets.publishing.service.gov.uk', owner].includes(urlFor(x.ref)),
  ),
}

console.log(totals)
