// Replay the two trial arms from private research receipts and the exact extracts
// that were available to each reader. Or verify and summarize the redacted record offline.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inspectPassage, seriesOf } from '../../worker/campaign-prose.js'
import { loadBrief } from '../../worker/campaign-brief.js'
import { openIndex } from '../documents/local.js'

const json = (f) => JSON.parse(readFileSync(f))
const path = 'research/campaign/water-results.json'
const stable = (x) => JSON.stringify(x, null, 2) + '\n'
const keys = json('research/campaign/waters.json').waters
const sha = (s) => createHash('sha256').update(s).digest('hex')
const fold = (s) =>
  String(s || '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const phrase = (t, w) => !!w && (' ' + t + ' ').includes(' ' + w + ' ')
const safe = (s) =>
  String(s || '')
    .normalize('NFKC')
    .replace(/\[([^\]]*)\]\([^\s]+?\)/gu, '$1')
    .replaceAll('*', '')
    .replaceAll('_', '')

function describe(brief, event, blocks, eligible) {
  const raw = String(event.sourceWords || ''),
    compact = fold(raw)
  const result = raw.length >= 30 && raw.length <= 550 && blocks.length && inspectPassage(brief, raw, blocks)
  const value = String(event.value || '')
  return {
    broad: !!event.incidentRegion,
    exact: blocks.some((t) => phrase(fold(t), compact)),
    subject: phrase(compact, fold(brief.vessel)),
    year: phrase(compact, String(brief.year)),
    inLimit: raw.length >= 30 && raw.length <= 550,
    publisher: eligible,
    timing: !value
      ? 'unknown'
      : value === brief.catalogDate
        ? 'same'
        : value.slice(0, 4) !== String(brief.year)
          ? 'outside'
          : /^\d{4}-\d\d-\d\d$/.test(value)
            ? 'different'
            : 'partial',
    recovered: !!result,
    typed: result?.confidence === 'reading',
    fields: Object.keys(result?.confidence === 'reading' ? result.claims : {}).sort(),
  }
}
async function replay(folder) {
  const lib = openIndex('index.sqlite')
  const trace = readFileSync(join(folder, 'requests.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x))
  const images = new Map()
  for (const f of readdirSync(folder).filter((f) => f.endsWith('.res'))) {
    const raw = json(join(folder, f))
    if (raw.extract_id) images.set(raw.extract_id, raw)
  }
  const samples = []
  for (const [i, key] of keys.entries()) {
    const brief = await loadBrief(
      { env: { DOCUMENT_INDEX: lib.binding }, check: (x, m) => assert.ok(x, m) },
      key,
    )
    const entry = { key }
    for (const code of ['A', 'B']) {
      const run = `water-${code}-waters-${i}`
      const session = json(join(folder, run + '.receipt'))
      const requests = trace.filter((r) => r.run === run)
      assert.ok(
        requests.every((x) => x.method === 'extract' || (x.method === 'search' && x.mode === 'advanced')),
      )
      const search = requests.filter((x) => x.method === 'search')
      const extract = requests.filter((x) => x.method === 'extract')
      const receipt = {
        search: search.length,
        extract: extract.length,
        cached: extract.filter((x) => x.cache).length,
        searchReuse: search.filter((x) => x.cache).length,
        state: session.response.status,
      }
      entry[code] = receipt
      if (receipt.state === 'unable') {
        assert.ok(!session.body.url)
        continue
      }
      const { url, confidence, events } = session.body
      assert.equal(receipt.state, 'received')
      const resolved = new URL(url)
      const documents = extract.flatMap((r) => images.get(r.id)?.results || []).filter((x) => x.url === url)
      const blocks = documents
        .flatMap((x) => [x.full_content, ...(x.excerpts || [])])
        .filter(Boolean)
        .map(safe)
      assert.equal(!!documents.length, session.opened)
      Object.assign(receipt, {
        opened: session.opened,
        confidence,
        // Hash only data needed to identify repeats. Never redistribute extracts or raw logs.
        document: sha(url),
        content: sha(JSON.stringify(blocks)),
        readings: events.map((e) => describe(brief, e, blocks, !!seriesOf(resolved))),
      })
    }
    samples.push(entry)
  }
  lib.db.close()
  return samples
}

function score(data) {
  assert.equal(new Set(keys).size, 100)
  assert.deepEqual(
    data.map((x) => x.key),
    keys,
  )
  const measures = {
    found: (r) => r.state === 'received',
    opened: (r) => r.opened,
    quotation: (r) => r.opened && r.readings?.[0]?.exact,
    inside: (r) =>
      r.readings?.[0]?.subject && r.readings[0].year && r.readings[0].exact && r.readings[0].inLimit,
    passage: (r) => r.readings?.[0]?.recovered,
    source: (r) => r.readings?.[0]?.publisher,
    typed: (r) => r.readings?.[0]?.typed,
    anyTyped: (r) => r.readings?.some((x) => x.typed),
  }
  const results = {}
  for (const round of ['A', 'B']) {
    const jobs = data.map((x) => x[round])
    const totals = {}
    for (const job of jobs) {
      assert.ok(['unable', 'received'].includes(job.state))
      if (job.state === 'received') {
        assert.ok(/^[a-f0-9]{64}$/.test(job.document) && /^[a-f0-9]{64}$/.test(job.content))
        assert.ok(Array.isArray(job.readings) && job.readings.length >= 1 && job.readings.length <= 6)
        for (const event of job.readings) {
          assert.ok(!event.typed || event.recovered)
          assert.ok(event.typed || !event.fields.length)
        }
      } else assert.ok(!job.readings && !job.document)
      for (const k of ['search', 'extract', 'searchReuse', 'cached']) {
        assert.ok(Number.isInteger(job[k]) && job[k] >= 0 && job[k] <= 2)
        totals[k] = (totals[k] || 0) + job[k]
      }
      assert.ok(job.cached <= job.extract && job.searchReuse <= job.search)
    }
    const events = jobs.flatMap((x) => x.readings || [])
    const first = jobs.flatMap((x) => x.readings?.slice(0, 1) || [])
    const subset = (items) =>
      Object.fromEntries(
        ['exact', 'broad', 'subject', 'year', 'inLimit', 'publisher', 'recovered', 'typed'].map((k) => [
          k,
          items.filter((x) => x[k]).length,
        ]),
      )
    results[round] = {
      total: jobs.length,
      ...totals,
      confident: jobs.filter((x) => x.confidence === 'high').length,
      events: events.length,
      passages: subset(events),
      first: subset(first),
      days: Object.fromEntries(
        ['same', 'different', 'partial', 'outside', 'unknown'].map((t) => [
          t,
          first.filter((x) => x.timing === t).length,
        ]),
      ),
    }
  }
  const pairs = {}
  for (const [name, fn] of Object.entries(measures)) {
    const both = data.filter((x) => fn(x.A) && fn(x.B)).length
    const gained = data.filter((x) => !fn(x.A) && fn(x.B)).length
    const lost = data.filter((x) => fn(x.A) && !fn(x.B)).length
    const differences = gained + lost
    let n = 1,
      p = 1
    // Exact two-sided paired sign test over discordant questions. Descriptive only.
    for (let k = 1; k <= Math.min(gained, lost); k++) {
      n *= (differences + 1 - k) / k
      p += n
    }
    pairs[name] = {
      A: both + lost,
      B: both + gained,
      both,
      gained,
      lost,
      neither: 100 - both - lost - gained,
      pairedP: Math.min(1, Number((p * 2 ** (1 - differences)).toFixed(4))),
    }
  }
  return {
    results,
    pairs,
    sameDocument: data.filter((x) => x.A.document && x.A.document === x.B.document).length,
  }
}
const [local, action, ...extra] = process.argv.slice(2)
assert.equal(extra.length, 0)
assert.ok(!action || action === '--write')
const measures = local ? await replay(local) : json(path)
const output = score(measures)
if (action) writeFileSync(path, stable(measures))
else if (local) assert.equal(sha(stable(measures)), sha(stable(json(path))))
console.log(JSON.stringify(output))
