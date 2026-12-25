// Replay with a private folder of research sessions. Publish codes and
// document hashes only, never names, sites, quotations or prompts.
import { assignment } from './overlap-draw.mjs'
import { packet } from './lake-score.mjs'
import { date } from '../../worker/claims.js'
import { foldMarkdown } from '../../worker/open-sources.js'
import { inspectReference } from '../../worker/campaign-prose.js'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync as read, writeFileSync, readdirSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'

const sha = (x) => createHash('sha256').update(x).digest('hex')
const file = (f) => JSON.parse(read(f))
const stable = (x) => JSON.stringify(x, null, 2) + '\n'
const path = 'research/campaign/overlap-checks.json'
const log = (f) =>
  read(f, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((x) => JSON.parse(x))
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

const arms = ['H', 'P']
const prefix = 'bearing-future-'
const home = 'bearing-ref-future-'
const one = (rows, stage) => {
  let all = rows.filter((x) => x.stage === stage)
  assert.equal(all.length, 1)
  return all[0]
}

function diagnostic(doc, brief, typed) {
  const blocks = foldMarkdown(doc)
  const lead = !!inspectReference(brief, blocks)
  assert.equal(typed === 'reference', lead)
  const named = (s) => printed(clean(s), clean(brief.vessel))
  const dates = (s) => printed(clean(s), String(brief.year))
  const combined = blocks.find((s) => named(s) && dates(s))
  if (lead) return 'lead'
  if (!dates(doc)) return 'year absent'
  if (!combined) return 'excluded block'
  if (combined.length > 1200) return 'oversize'
  assert.equal(clean(combined).split(clean(brief.vessel)).length, 3)
  return 'multiple mentions'
}
async function collect(directory) {
  assert.ok(isAbsolute(directory))
  const questions = await assignment()
  const fetch = (f) => file(join(directory, f))
  const ledger = log(join(directory, 'bearing-actors.jsonl')),
    records = []
  const all = log(join(directory, 'requests.jsonl')).filter((x) => x.run?.startsWith('bearing-'))
  const docs = new Map(),
    ids = new Set(all.map((x) => x.id))
  for (const f of readdirSync(directory).filter((f) => f.endsWith('.res'))) {
    const packet = fetch(f),
      d = packet.search_id || packet.extract_id
    if (ids.has(d)) docs.set(d, packet)
  }
  assert.equal(ids.size, docs.size)
  const accounting = (run, session) => {
    const calls = all.filter((x) => x.run === run)
    assert.ok(calls.length && calls.every((y) => y.cache || y.status === 200))
    const { base, chunks } = packet(calls, session, docs)
    assert.ok(base.search >= 1 && base.search <= 2 && base.extract <= 2 && !base.reuseSearch)
    return {
      base: {
        search: base.search,
        extract: base.extract,
        reuse: base.reuseExtract,
        ...(session?.body.url ? { document: sha(session.body.url) } : {}),
      },
      chunks,
    }
  }
  for (const [i, { b, key, order }] of questions.entries()) {
    const ref = home + i
    const authority = fetch(ref + '.receipt')
    const { base, chunks } = accounting(ref, authority)
    const readings = (authority.body.events || []).map((e) => rating(b, e, chunks))
    assert.equal(!!readings.length, !!base.document)
    const row = { id: sha(key), R: { ...base, readings } }
    for (const arm of order) {
      const run = prefix + arm + '-' + i
      const events = ledger.filter((v) => v.run === run)
      const request = one(events, 'assigned'),
        index = one(events, 'index'),
        checked = one(events, 'checked'),
        journal = one(events, 'joint'),
        assessment = one(events, 'assessment'),
        end = one(events, 'done')
      assert.equal(request.key, key)
      assert.equal(request.blind, arm === 'P')
      assert.equal(index.given, arm === 'H')
      assert(!request.lead && !request.previous && !request.checked && !request.revision)
      const session = fetch(run + '.receipt')
      const trace = accounting(run, session)
      const posted = session.response
      assert.equal(checked.status, end.outcome)
      assert.equal(posted.status, end.outcome)
      assert.equal(posted.visible, end.visible)
      assert.equal(posted.counted, end.counted)
      assert.equal(posted.points, 0)
      assert.equal(end.afterWithdraw, 2 * end.revision)
      assert.equal(end.revision, Number(end.visible))
      assert(!end.counted && !end.checked && !end.points && !end.independent && !end.unresolved)
      assert.deepEqual(assessment.fields, [])
      assert(!journal.credit && !assessment.active)
      const x = (row[arm] = {
        ...trace.base,
        outcome: end.outcome,
        visible: end.visible,
        revision: end.revision,
        withdrawn: end.afterWithdraw,
      })
      const opened = events.filter((e) => e.digest)
      assert.equal(opened.length, Number(!!x.document))
      if (x.document) {
        assert.equal(session.body.section, 'reference')
        assert.equal(session.opened, true)
        const proof = opened[0],
          source = read(join(directory, proof.digest + '.read'))
        assert.equal(source.length, proof.size)
        assert.equal(sha(source), proof.digest)
        assert.equal(proof.status, 200)
        const item = JSON.parse(source).results[0]
        assert.ok(item?.url === session.body.url && (!item.final_url || item.url === item.final_url))
        x.reason = diagnostic(item.full_content, b, end.outcome)
      }
      assert.equal(assessment.citations.length, Number(end.outcome === 'reference'))
      if (assessment.citations.length) {
        assert.equal(assessment.citations[0].source, x.document)
        assert.equal(end.confidence, 'reference')
      } else assert.equal(end.confidence, null)
    }
    records.push(row)
  }
  return records
}
function report(data) {
  assert.equal(data.length, 32)
  assert.equal(new Set(data.map((r) => r.id)).size, 32)
  for (const row of data) {
    assert.match(row.id, /^[a-f0-9]{64}$/)
    for (const arm of ['R', ...arms]) {
      const r = row[arm]
      assert(
        [1, 2].includes(r.search) &&
          [0, 1, 2].includes(r.extract) &&
          Number.isInteger(r.reuse) &&
          r.reuse >= 0 &&
          r.reuse <= r.extract,
      )
      if (r.document) assert.match(r.document, /^[a-f0-9]{64}$/)
      if (arm === 'R') {
        assert.equal(!!r.document, r.readings.length > 0)
        continue
      }
      assert.equal(!!r.reason, !!r.document)
      assert.equal(r.reason === 'lead', r.outcome === 'reference')
      assert.equal(r.visible, r.outcome !== 'unmatched')
      assert.equal(r.revision, +r.visible)
      assert.equal(r.withdrawn, r.revision * 2)
    }
  }
  const n = (fn) => data.filter(fn).length
  const rates = {}
  for (const arm of ['R', ...arms]) {
    const set = data.map((row) => row[arm])
    const total = (fn) => set.reduce((s, x) => s + fn(x), 0)
    rates[arm] = {
      advanced: total((x) => x.search),
      reads: total((x) => x.extract - x.reuse),
      cached: total((x) => x.reuse),
      tried: total((x) => +(x.extract > 0)),
      proposed: total((x) => +!!x.document),
      ...(arm === 'R'
        ? {
            openedText: total((x) => +x.readings.some((e) => e.exact)),
            joint: total((x) => +x.readings.some((e) => e.exact && e.name && e.full && e.area)),
          }
        : {
            visible: total((x) => +x.visible),
            links: total((x) => +(x.outcome === 'reference')),
            declined: total((x) => +!x.document),
            rejections: total((x) => +(x.outcome === 'unmatched')),
          }),
    }
  }
  const same = (a, b) => n((s) => s[a].document && s[a].document === s[b].document)
  const success = (x) => x.outcome === 'reference'
  const wins = n((s) => success(s.H) && !success(s.P)),
    losses = n((s) => success(s.P) && !success(s.H))
  let term = 1,
    total = 1
  for (let k = 1; k <= Math.min(wins, losses); k++) {
    term *= (wins + losses + 1 - k) / k
    total += term
  }
  return {
    rates,
    links: {
      wins,
      losses,
      ties: 32 - wins - losses,
      pValue: Math.min(1, (2 * total) / 2 ** (wins + losses)),
    },
    same: { PH: same('P', 'H'), RH: same('R', 'H'), RP: same('R', 'P') },
    application: {
      tested: 64,
      visible: n((x) => x.H.visible) + n((x) => x.P.visible),
      private: 64 - n((x) => x.H.visible) - n((x) => x.P.visible),
    },
  }
}
if (import.meta.main) {
  const flag = process.argv[2]
  if (flag === '--build' || flag === '--replay') {
    const list = await collect(process.argv[3]),
      result = stable(list)
    if (flag === '--build') {
      assert.equal(sha(result), 'da3951818aeee77073b6b9985ddc63b97466a0ce8a132fed615e7e15325e3fd9')
      writeFileSync(path, result, { flag: 'wx' })
    } else assert.equal(result, read(path, 'utf8'))
  }
  const encoded = read(path)
  assert.equal(sha(encoded), 'da3951818aeee77073b6b9985ddc63b97466a0ce8a132fed615e7e15325e3fd9')
  const data = JSON.parse(encoded)
  assert.deepEqual(
    data.map((x) => x.id),
    (await assignment()).map((q) => sha(q.key)),
  )
  console.log('summary', JSON.stringify(report(data)))
  console.log(sha(stable(data)))
}
export { report }
