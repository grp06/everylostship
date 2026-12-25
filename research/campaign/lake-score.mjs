// Extract receipts stay in the operator's private trial folder. The checked-in
// record carries one-way keys, bounded flags and counts, never extracts, people,
// answers, page fragments or site data. A deployment has no access to the keys.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { readSanctuary, readFinalVoyage } from '../../worker/campaign-lakes.js'
import { providerBlocks, publisherBlocks } from '../../worker/campaign-context.js'
import { inspectReference, inspectPassage, seriesOf, directReading } from '../../worker/campaign-prose.js'
import { loadBrief } from '../../worker/campaign-brief.js'
import { foldMarkdown } from '../../worker/open-sources.js'
import { direct } from '../../worker/peer.js'
import { openIndex } from '../documents/local.js'
import { date } from '../../worker/claims.js'

const result = 'research/campaign/lake-results.json'
const data = (p) => JSON.parse(readFileSync(p))
const panel = data('research/campaign/lakes.json').compare
const hash = (s) => createHash('sha256').update(s).digest('hex')
const jsonl = (p) =>
  readFileSync(p, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((v) => JSON.parse(v))
const canonical = (s) =>
  String(s || '')
    .normalize('NFKD')
    .replace(/\p{Mark}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const phrase = (s, w) => !!w && (' ' + s + ' ').includes(' ' + w + ' ')
const bodyText = (s) =>
  String(s || '')
    .normalize('NFKC')
    .replace(/\[([^\]]*)\]\([^\s]+?\)/gu, '$1')
    .replaceAll('*', '')
    .replaceAll('_', '')
const publicField =
  /^(?:sanctuary|sinking|grounding|collision|capsizing|abandonment|fire|breakup|disappearance|attack|loss|recovery|vessel)\.(?:date|year|country|region|water|craft|type|name|flag|material|tonnage|registr\w+)$/
const fieldRoles = [
  'sinking',
  'grounding',
  'collision',
  'capsizing',
  'abandonment',
  'fire',
  'breakup',
  'disappearance',
  'attack',
  'loss',
  'recovery',
  'other',
]
const coastal = (host) =>
  ['noaa.gov', 'gov.uk', 'gov.ca', 'wisconsinshipwrecks.org', 'canada.ca'].find(
    (x) => host === x || host.endsWith('.' + x),
  ) ||
  /^(?:www\.|[a-z0-9-]+\.)?([a-z0-9-]{3,60}\.[a-z]{2,18})$/i.exec(host)?.[1] ||
  host
function receiptTag(s) {
  const u = new URL(s)
  return hash(
    [u.hostname.replace(/^www\./, ''), u.pathname.replace(/\/+$/, '').toLowerCase(), u.search].join(' '),
  )
}
function family(u) {
  return hash(coastal(seriesOf(u) || u.hostname.replace(/^www\./, '')))
}
function boundary(host) {
  if (host === 'thunderbay.noaa.gov') return 'sanctuary'
  if (host === 'www.wisconsinshipwrecks.org') return 'society'
  return 'other'
}
// Deliberately do not search headings, adjacent paragraphs, links or another
// ship's story for the missing date. Exact means a single normalized contiguous
// string in the visible extraction. It does not mean the event label is correct.
function eventDetails(brief, e, blocks) {
  const q = canonical(e.sourceWords)
  const fullDay = /^\d{4}-\d\d-\d\d$/.test(e.value || '')
  const printed = fullDay && date(q) === e.value
  const regionWord = !!e.incidentRegion && phrase(q, canonical(e.incidentRegion))
  const exact = !!q && q.length >= 12 && blocks.some((s) => phrase(canonical(s), q))
  const role =
    {
      capsize: 'capsizing',
      grounding: 'grounding',
      sinking: 'sinking',
      collision: 'collision',
      abandonment: 'abandonment',
      fire: 'fire',
      torpedoing: 'attack',
      loss: 'loss',
      breakup: 'breakup',
      unconfirmed: 'unconfirmed',
      unrelated: 'unrelated',
    }[e.event] || 'other'
  return {
    role,
    exact,
    subject: phrase(q, canonical(brief.vessel)),
    calendar: fullDay ? 'day' : /^\d{4}$/.test(e.value) ? 'year' : 'unknown',
    printed,
    broad: !!e.incidentRegion,
    catalog: fullDay ? (brief.catalogDate === e.value ? 'same' : 'different') : 'missing',
    hasDateWord: !!e.value && !!e.value.match?.(/^\d{4}/) && phrase(q, e.value.slice(0, 4)),
    regionWord,
    linked: exact && printed && phrase(q, canonical(brief.vessel)) && regionWord,
  }
}
export function packet(log, session, docs) {
  const search = log.filter((z) => z.method === 'search'),
    extract = log.filter((z) => z.method === 'extract')
  assert.ok(search.every((z) => z.mode === 'advanced'))
  const counters = {
    search: search.length,
    extract: extract.length,
    reuseSearch: search.filter((z) => z.cache).length,
    reuseExtract: extract.filter((z) => z.cache).length,
  }
  if (!session)
    return {
      base: {
        ...counters,
        state: 'no filing',
        extractWithResults: extract.some((x) => docs.get(x.id)?.results?.length > 0),
      },
      chunks: [],
    }
  const b = session.body
  const base = { ...counters, state: session.response.status }
  if (!b.url) {
    assert.equal(!!session.opened, false)
    return { base, chunks: [] }
  }
  const opened = extract.flatMap((x) => docs.get(x.id)?.results || []).filter((x) => x.url === b.url)
  const chunks = opened
    .flatMap((x) => [x.full_content, ...(x.excerpts || [])])
    .filter(Boolean)
    .map(bodyText)
  const compact = chunks.map(canonical).filter((x) => x.length >= 33)
  assert.ok(opened.length && session.opened)
  const u = new URL(b.url)
  Object.assign(base, {
    document: receiptTag(b.url),
    series: family(u),
    opened: true,
    kind: boundary(u.hostname),
  })
  return { base, chunks, compact }
}
export function tooSimilar(a, b) {
  if (!a.length || !b.length) return false
  // Diagnostic only. Matching a chunk from the two opened documents prevents
  // a work-independence claim. Its absence never proves independent origin.
  const tokens = (s) =>
    s.map((x) => x.split(' ')).flatMap((w) => w.slice(11).map((_, i) => w.slice(i, i + 12).join(' ')))
  const lower = new Set(tokens(a))
  return tokens(b).some((x) => lower.has(x))
}
export async function reproduction(brief, session, check, assessment, folder, contextual = false) {
  const answer = session.body
  const res = session.response
  if (answer.outcome) return { kind: 'search', exact: !res.counted, claims: {} }
  const url = answer.url
  const opened = check.filter((x) => x.digest)
  const expected = res.fields || {}
  // A separate agent citation cannot turn into an assigned receipt or a
  // new publisher. Save only a comparison to the receipt stored in the demo.
  for (const source of opened) {
    if (!(source.status === 200 && /^[a-f0-9]{64}$/.test(source.digest))) continue
    const bytes = readFileSync(join(folder, source.digest + '.read'))
    assert.equal(bytes.byteLength, source.size)
    assert.equal(hash(bytes), source.digest)
    let match
    if (answer.section === 'wrecked') {
      const label = readSanctuary(brief, url, new TextDecoder().decode(bytes))
      if (!label) continue
      match = { confidence: 'reading', claims: { 'sanctuary.date': label.printed } }
    } else if (res.method === 'wisconsin') {
      match = readFinalVoyage(brief, url, new TextDecoder().decode(bytes))
      if (match) match = { confidence: 'reference', claims: {} }
    } else {
      let lines
      if (source.tool === 'provider retrieval') {
        const result = JSON.parse(bytes)
        assert.equal(result.results.length, 1)
        const doc = result.results[0]
        if (doc.url !== url || (doc.final_url && doc.final_url !== url) || !doc.full_content) continue
        lines =
          contextual && answer.section !== 'reference'
            ? providerBlocks(doc.full_content)
            : foldMarkdown(doc.full_content)
      } else {
        if (source.host !== new URL(url).hostname) continue
        // Exercise the production direct path against the archived response,
        // preventing a network connection if the host or URL is wrong.
        const original = globalThis.fetch
        try {
          globalThis.fetch = async (input) => {
            assert.equal(String(input), url)
            return new Response(bytes, { headers: { 'content-type': 'text/html; charset=utf-8' } })
          }
          lines =
            contextual && answer.section !== 'reference'
              ? await direct(new URL(url), true, publisherBlocks, directReading)
              : await direct(new URL(url))
        } finally {
          globalThis.fetch = original
        }
      }
      match =
        answer.section === 'reference'
          ? inspectReference(brief, lines)
          : inspectPassage(brief, answer.excerpt, lines)
    }
    if (!match) continue
    if (contextual && (res.visible || res.counted)) {
      // A positive match is still a candidate in an ambiguous record or
      // when authorship, exactness or the reader's qualification preclude it.
      let confidence = match.confidence
      if (answer.excerpt) {
        const eligible =
          match.exact &&
          match.identified &&
          !brief.ambiguous &&
          !brief.uncertain &&
          !match.attributed &&
          !['reprint', 'namesake', 'other_event', 'uncertain'].includes(answer.qualification)
        if (match.confidence === 'reading' && !eligible) confidence = 'candidate'
      }
      assert.equal(confidence, res.confidence)
      if (res.counted && answer.excerpt) {
        assert.equal(answer.qualification, 'original')
        assert.ok(seriesOf(new URL(url)))
      }
    }
    const claims = res.confidence === 'reading' ? match.claims : {}
    if (res.counted) assert.deepEqual(claims, expected)
    if (res.counted || res.visible) {
      assert.equal(assessment.citations?.length, 1)
      assert.equal(assessment.citations[0].source, hash(url))
      assert.equal(!!assessment.citations[0].counted, !!res.counted)
    }
    return {
      exact: true,
      claims,
      kind:
        res.method === 'thunderbay'
          ? 'metadata'
          : res.confidence === 'reference'
            ? 'reference'
            : res.confidence === 'reading'
              ? 'event'
              : 'text',
    }
  }
  assert.ok(!res.counted)
  assert.ok(!res.visible)
  return { kind: 'unverified', exact: false, claims: {} }
}
async function replay(folder, subset = panel.length) {
  const lib = openIndex('index.sqlite')
  const log = jsonl(join(folder, 'requests.jsonl'))
  const operations = jsonl(join(folder, 'lake-voyages.jsonl'))
  const set = new Set(log.filter((x) => x.method === 'extract' && x.run.startsWith('lake-')).map((x) => x.id))
  const docs = new Map()
  for (const f of readdirSync(folder).filter((x) => x.endsWith('.res'))) {
    const z = data(join(folder, f))
    if (set.has(z.extract_id)) docs.set(z.extract_id, z)
  }
  const samples = []
  for (const [i, key] of panel.slice(0, subset).entries()) {
    const brief = await loadBrief(
      { env: { DOCUMENT_INDEX: lib.binding }, check: (x, m) => assert.ok(x, m) },
      key,
    )
    const tag = '-compare-' + i
    const ref = 'lake-reference' + tag,
      field = 'lake-field' + tag
    const receipt = (id) =>
      existsSync(join(folder, id + '.receipt')) ? data(join(folder, id + '.receipt')) : null
    const reader = receipt(ref),
      volunteer = receipt(field)
    const A = packet(
      log.filter((x) => x.run === ref),
      reader,
      docs,
    )
    const B = packet(
      log.filter((x) => x.run === field),
      volunteer,
      docs,
    )
    if (reader?.body?.events) A.base.events = reader.body.events.map((e) => eventDetails(brief, e, A.chunks))
    const flow = operations.filter((m) => m.run === field)
    const completed = flow.filter((m) => m.stage === 'done').at(-1)
    const assessment = flow.filter((m) => m.stage === 'assessment').at(-1)
    const entry = { key, R: A.base, F: B.base, errors: flow.filter((m) => m.stage === 'error').length }
    assert.equal(!!volunteer, !!completed)
    if (volunteer && completed) {
      const note = volunteer.response
      assert.equal(completed.outcome, note.status)
      assert.equal(!!note.counted, !!completed.counted)
      assert.ok(!completed.independent)
      const evidence = await reproduction(brief, volunteer, flow, assessment, folder)
      Object.assign(B.base, {
        submitted: volunteer.body.section
          ? volunteer.body.section
          : volunteer.body.outcome
            ? 'outcome'
            : 'passage',
        visible: !!note.visible,
        vote: !!note.counted,
        points: note.points || 0,
        kindChecked: evidence.kind,
        replayed: evidence.exact,
        withdrawn: completed.afterWithdraw > completed.revision || !note.visible,
        mismatch: !!(
          note.counted &&
          evidence.claims['sanctuary.date'] &&
          evidence.claims['sanctuary.date'] !== brief.catalogDate
        ),
        stages: Object.keys(evidence.claims).sort(),
        fetched: flow.filter((z) => z.digest).length,
        provider: flow.filter((z) => z.tool === 'provider retrieval').length,
      })
    }
    entry.link =
      A.base.document && B.base.document
        ? A.base.document === B.base.document
          ? 'one page'
          : A.base.series === B.base.series
            ? 'one publisher'
            : tooSimilar(A.compact, B.compact)
              ? 'overlap'
              : 'different outlets'
        : 'incomplete'
    samples.push(entry)
  }
  lib.db.close()
  return samples
}

function summarize(samples) {
  assert.equal(samples.length, 32)
  assert.deepEqual(
    samples.map((r) => r.key),
    panel,
  )
  assert.equal(new Set(panel).size, 32)
  const result = {}
  function count(k, n = 1) {
    result[k] = (result[k] || 0) + Number(n)
  }
  const tally = (name, f) => count(name, samples.filter(f).length)
  for (const r of samples) {
    for (const arm of ['R', 'F']) {
      const a = r[arm]
      assert.ok(a.search <= 2 && a.extract <= 2 && a.search >= 0 && a.extract >= 0)
      assert.ok(a.search >= a.reuseSearch && a.extract >= a.reuseExtract)
      count('advancedCalls', a.search - a.reuseSearch)
      count('extractCalls', a.extract - a.reuseExtract)
      count('extractHits', a.reuseExtract)
      count('searchHits', a.reuseSearch)
      count(arm + ' opened', !!a.opened)
      count(arm + ' sessions with search', a.search > 0)
      if (a.document) assert.ok(/^[a-f0-9]{64}$/.test(a.document) && /^[a-f0-9]{64}$/.test(a.series))
    }
    for (const x of r.R.events || []) {
      assert.ok(fieldRoles.includes(x.role) || ['unconfirmed', 'unrelated'].includes(x.role))
      assert.equal(x.linked, x.exact && x.subject && x.broad && x.printed && x.regionWord)
      count('reference labels')
      count('reference recovered', x.exact)
    }
    const v = r.F
    assert.ok(!v.vote || (v.visible && v.opened && v.replayed && v.stages.length))
    assert.ok(!v.points || v.vote)
    if (v.stages) for (const s of v.stages) assert.ok(publicField.test(s))
    if (v.kindChecked === 'metadata') assert.deepEqual(v.stages, ['sanctuary.date'])
    if (v.visible) assert.ok(v.withdrawn)
    if (!v.submitted) assert.equal(v.state, 'no filing')
    count('Case replay errors', r.errors)
    count('citation requests to provider', v.provider || 0)
    count('fetch checks', v.fetched || 0)
    count('same URL pair', r.link === 'one page')
    count('cross-publisher pair', ['overlap', 'different outlets'].includes(r.link))
    count('cross-publisher with overlap', r.link === 'overlap')
    count('both opened', r.link !== 'incomplete')
    assert.ok(['one page', 'one publisher', 'overlap', 'different outlets', 'incomplete'].includes(r.link))
  }
  tally('received', (r) => r.R.state === 'received')
  tally('reference exact day somewhere', (r) => r.R.events?.some((e) => e.exact && e.printed))
  tally('reference day and name with area supplied', (r) =>
    r.R.events?.some((e) => e.exact && e.printed && e.subject && e.broad),
  )
  tally('reference day, name and literal area in one span', (r) => r.R.events?.some((e) => e.linked))
  tally('filed and tested', (r) => !!r.F.submitted)
  tally('source checks with visible withdrawal', (r) => r.F.withdrawn && r.F.visible)
  tally('field extract without receipt', (r) => r.F.extractWithResults)
  tally('no receipt', (r) => r.F.state === 'no filing')
  tally('reference no receipt', (r) => r.R.state === 'no filing')
  tally('evidence attempted', (r) => r.F.document)
  tally('search only', (r) => r.F.submitted === 'outcome')
  tally('server matches', (r) => r.F.visible && r.F.document)
  tally('voting questions', (r) => r.F.vote)
  tally('metadata matched exactly', (r) => r.F.vote && r.F.kindChecked === 'metadata')
  tally('metadata versus catalog difference', (r) => r.F.mismatch)
  tally('candidate stage vote', (r) => r.F.kindChecked === 'event' && r.F.vote)
  tally(
    'eligible day',
    (r) =>
      r.F.vote &&
      r.F.stages?.some(
        (f) => f.endsWith('.date') && !['occurrence.date', 'sanctuary.date', 'recovery.date'].includes(f),
      ),
  )
  tally(
    'eligible area',
    (r) =>
      r.F.vote && r.F.stages?.some((f) => /\.(water|country|region)$/.test(f) && !f.startsWith('recovery.')),
  )
  tally(
    'joint',
    (r) =>
      r.F.vote &&
      r.F.stages?.some(
        (f) =>
          f.endsWith('.date') &&
          !['occurrence.date', 'sanctuary.date', 'recovery.date'].includes(f) &&
          r.F.stages.some((g) => g.split('.')[0] === f.split('.')[0] && /\.(water|country|region)$/.test(g)),
      ),
  )
  return result
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--replay') {
    const folder = process.argv[3]
    assert.ok(folder && folder.startsWith('/'))
    const record = await replay(folder, Number(process.argv[4] || 32))
    if (record.length === 32) {
      const summary = summarize(record)
      console.log(summary)
      if (process.argv.includes('--save'))
        writeFileSync(result, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' })
      else assert.deepEqual(record, data(result))
    } else console.log('partial', record.length)
  } else {
    assert.equal(process.argv.length, 2)
    console.log(summarize(data(result)))
  }
}
