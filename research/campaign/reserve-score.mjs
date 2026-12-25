// Redistribute counts and hashes only. Include the negative readings.
// --build needs the private receipt packet, licensed local scans and pinned catalog.
import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync, writeFileSync, realpathSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { inspectPassage, seriesOf } from '../../worker/campaign-prose.js'
import { loadBrief } from '../../worker/campaign-brief.js'
import { openIndex } from '../documents/local.js'

const report = new URL('reserve-checks.json', import.meta.url)
const sha = (s) => createHash('sha256').update(s).digest('hex')
const rowsHash = 'baada900b8c0850a66a8c2b1e0b7b4f9daea2c272de16a96cac84e4b692d8544'
const blindHash = 'b3ecf642c8bb51e33fbbd0ca28d7d97f4650f14afdfda7c44aa16a9728a98b1f'
const read = (f) => JSON.parse(readFileSync(f))
const stable = (a) => JSON.stringify(a, null, 2) + '\n'
const same = (s) =>
  String(s || '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
const match = (s) =>
  String(s || '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const safe = (s) =>
  String(s || '')
    .normalize('NFKC')
    .replace(/\[([^\]]*)\]\([^\s]+?\)/gu, '$1')
    .replaceAll('*', '')
    .replaceAll('_', '')
const recorded = '4aec61f31a62e5fba108aa51912e92c25b8dbb15eab2055ccc5cf59e6affa4ef'
const included = new Set(['Foundered', 'Burnt', 'Collision'])
const related = { Foundered: ['foundering', 'sinking'], Burnt: ['burning', 'fire'], Collision: ['collision'] }

function comparePhoto(photo, prediction) {
  const name = !!same(photo.vessel) && same(photo.vessel) === same(prediction.name)
  const section = photo.section === prediction.section
  const md = [photo.month, photo.day].map((n) => String(n).padStart(2, '0')).join('-')
  const calendar = Number.isInteger(photo.month) && Number.isInteger(photo.day) && md === prediction.day
  const plain = photo.plain === true
  const explicit = calendar && plain
  return { name, section, calendar, plain, explicit, complete: name && section && explicit }
}

function simpleDay(x) {
  if (typeof x !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(x)) return null
  const d = new Date(x + 'T00:00:00Z')
  if (!Number.isFinite(+d) || d.toISOString().slice(0, 10) !== x) return null
  return x
}
function checkPassage(brief, row, blocks, e) {
  const raw = String(e.sourceWords || ''),
    needle = match(raw)
  const found = !!needle && blocks.some((p) => (' ' + match(p) + ' ').includes(' ' + needle + ' '))
  const exact =
    raw.length >= 30 && raw.length <= 550 && blocks.length ? inspectPassage(brief, raw, blocks) : undefined
  const eligible = exact?.confidence === 'reading'
  const printed = row.year + '-' + row.day
  const confirmed = eligible ? exact.claims[exact.event + '.date'] || null : null
  const selected = simpleDay(e.date)
  assert(!eligible || found)
  return {
    suggestion: e.event,
    value: selected,
    valid: !!selected,
    proposedStage: related[row.section].includes(e.event),
    sameDay: selected === printed,
    matched: found,
    assigned: !!exact,
    event: eligible ? exact.event : null,
    typedDay: confirmed,
    aligned: confirmed === printed && related[row.section].includes(exact?.event),
  }
}
async function replay(dir) {
  const base = realpathSync(dir)
  assert(relative(realpathSync('.'), base).startsWith('..' + sep))
  const path = (...keys) => join(base, ...keys)
  const local = (...keys) => read(path(...keys))
  const db = openIndex('index.sqlite')
  try {
    const study = path('year-study')
    const raw = readFileSync(join(study, 'undisclosed.json'))
    assert.equal(sha(raw), rowsHash)
    const selected = JSON.parse(raw).filter((r) => r.day && included.has(r.section) && !r.damaged)
    const masked = readFileSync(join(study, 'verify-masked.json'))
    assert.equal(sha(masked), blindHash)
    assert.deepEqual(
      JSON.parse(masked),
      selected.map(({ name, year, key }) => ({ name, year, key })),
    )
    const cuts = local('year-study', 'cuts.json')
    assert.equal(cuts.length, selected.length)
    const log = readFileSync(path('requests.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    const docs = new Map()
    const current = log.filter((x) => x.run.startsWith('cross-date-1-') && x.method === 'extract')
    const wanted = new Set(current.map((r) => r.id))
    for (const file of readdirSync(base).filter((k) => k.endsWith('.res'))) {
      const e = local(file)
      if (wanted.has(e.extract_id)) {
        assert(!docs.has(e.extract_id))
        docs.set(e.extract_id, e.results)
      }
    }
    assert.equal(wanted.size, docs.size)
    const results = [],
      readKeys = new Set()
    for (const [i, row] of selected.entries()) {
      const { key, year, section, day, number } = row
      const check = local('year-study', 'judgments', i + '.key')
      const box = local('year-study', 'vision', year + '-' + number + '.json')
      const header = Math.max(
        ...box.items
          .filter((p) => p.x > 737 && p.x < 955 && p.y < row.row - 12 && same(p.word) === 'date')
          .map((p) => p.y),
      )
      assert(Number.isInteger(header))
      assert.deepEqual(cuts[i], [i, year, number, row.row, row.identity, row.column, header])
      const mask = sha(readFileSync(path('year-study', 'slips', i + '.png')))
      assert.equal(check.source, mask)
      assert(!readKeys.has(mask))
      readKeys.add(mask)
      const scan = comparePhoto(check, row)
      const run = 'cross-date-1-' + i
      const record = local(run + '.receipt')
      const api = log.filter((t) => t.run === run)
      const web = api.filter((r) => r.method === 'search'),
        open = api.filter((r) => r.method === 'extract')
      assert(web.length > 0 && web.length <= 3 && open.length <= 2 && api.length === web.length + open.length)
      assert(web.every((x) => x.mode === 'advanced'))
      assert(api.every((t) => t.cache === true || t.status === 200))
      const brief = await loadBrief(
        { env: { DOCUMENT_INDEX: db.binding }, check: (ok, msg) => assert.ok(ok, msg) },
        key,
      )
      assert.equal(brief.vessel, row.name)
      assert.equal(brief.year, year)
      const r = {
        key,
        year,
        section,
        page: number,
        printed: day,
        scan,
        mask,
        search: web.length,
        extract: open.length,
        cache: api.filter((z) => z.cache).length,
        attempt: record.response.status,
      }
      results.push(r)
      if (r.attempt === 'abstain') {
        assert(!record.body.url && !record.opened)
        assert(['none', 'unclear'].includes(record.body.outcome))
        r.reason = record.body.outcome
        continue
      }
      assert.equal(r.attempt, 'candidate')
      const { url, kind, events } = record.body
      const link = new URL(url)
      const matching = open.flatMap((x) => docs.get(x.id)).filter((x) => x.url === url)
      assert.equal(record.opened, !!matching.length)
      const source = matching
        .flatMap((x) => [x.full_content, ...(x.excerpts || [])])
        .filter(Boolean)
        .map(safe)
      const blocks = source.flatMap((s) => s.split(/\r?\n+/g)).filter((t) => t.trim())
      const readings = events.map((event) => checkPassage(brief, row, blocks, event))
      Object.assign(r, {
        kind,
        opened: !!matching.length,
        publisher: !!seriesOf(link),
        family: sha(link.hostname.replace(/^www\./, '')),
        account: sha(url),
        blocks: sha(JSON.stringify(blocks)),
        readings,
      })
    }
    return results
  } finally {
    db.db.close()
  }
}

function summarize(samples) {
  assert.equal(samples.length, 76)
  assert.equal(new Set(samples.map((a) => a.key)).size, 76)
  assert.equal(new Set(samples.map((a) => a.mask)).size, 76)
  for (const item of samples) {
    assert(included.has(item.section))
    assert.equal(simpleDay(item.year + '-' + item.printed), item.year + '-' + item.printed)
    assert(Object.values(item.scan).every((v) => typeof v === 'boolean'))
    assert.equal(item.scan.complete, item.scan.name && item.scan.section && item.scan.explicit)
    assert.equal(item.scan.explicit, item.scan.calendar && item.scan.plain)
    assert.ok(['abstain', 'candidate'].includes(item.attempt))
    assert(item.extract >= 0 && item.extract <= 2 && item.search >= 1 && item.search <= 3)
    if (item.attempt === 'candidate') {
      assert(item.readings.length >= 1 && item.readings.length <= 2 && item.opened && item.extract >= 1)
      for (const p of item.readings) {
        assert.equal(p.proposedStage, related[item.section].includes(p.suggestion))
        assert.equal(p.sameDay, p.value === item.year + '-' + item.printed)
        assert.equal(
          p.aligned,
          p.typedDay === item.year + '-' + item.printed && related[item.section].includes(p.event),
        )
        assert(!p.event || (p.matched && p.assigned))
        assert.equal(p.valid, !!simpleDay(p.value))
        assert(!p.typedDay || p.event)
      }
    } else assert(!item.readings)
  }
  const count = (f) => samples.filter(f).length
  const either = (f) => count((a) => a.readings?.some((r) => f(r, a)))
  const sum = (k) => samples.reduce((n, x) => n + x[k], 0)
  const fingerprint = sha(stable(samples))
  assert.equal(fingerprint, recorded, 'Reserve results differ from the frozen readings')
  const total = {
    n: samples.length,
    physicalPages: new Set(samples.map((x) => x.year + '-' + x.page)).size,
    volumes: new Set(samples.map((r) => r.year)).size,
    sensors: Object.fromEntries(
      ['name', 'section', 'calendar', 'plain', 'explicit', 'complete'].map((k) => [
        k,
        count((x) => x.scan[k]),
      ]),
    ),
    web: {
      advanced: sum('search'),
      extract: sum('extract'),
      reuse: sum('cache'),
      none: count((x) => x.reason === 'none'),
      unclear: count((x) => x.reason === 'unclear'),
      visited: count((x) => x.opened),
      publishers: new Set(samples.flatMap((x) => (x.opened ? [x.family] : []))).size,
      works: new Set(samples.filter((x) => x.opened).map((x) => x.account)).size,
      exact: either((p) => p.matched),
      exactProposedPair: either((p) => p.matched && p.sameDay && p.proposedStage),
      recovered: either((p) => p.matched && p.assigned),
      eligibleProposedPair: either((p, r) => p.matched && p.proposedStage && p.sameDay && r.publisher),
      typed: either((p) => p.event),
      admitted: either((p, x) => p.event && x.publisher),
      exactTypedPair: either((p) => p.aligned),
    },
    fingerprint,
  }
  return total
}
const [, , mode, folder] = process.argv
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let samples
  if (mode === '--build') {
    assert(folder)
    samples = await replay(folder)
    summarize(samples)
    writeFileSync(report, stable(samples), { flag: 'wx' })
  } else {
    samples = read(report)
    if (folder) assert.deepEqual(await replay(folder), samples)
  }
  console.log(JSON.stringify(summarize(samples), null, 2))
}
export { comparePhoto, checkPassage, summarize }
