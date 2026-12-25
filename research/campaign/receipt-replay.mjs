// A private, offline integration replay of the two closed Great Lakes panels.
// Run from the project root. No agent process, actual key or network is used.
// The CLI emits aggregate results and case offsets only.
import { readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { request, seed, fixture } from '../../tests/staging-fixture.js'
import worker from '../../worker/index.js'
import { verifyCampaign } from '../../ops/campaign-audit.mjs'
import { openIndex } from '../../research/documents/local.js'

if (process.argv.length !== 3) throw Error('Supply one trusted, private replay folder')
const here = resolve(process.argv[2]) + sep
const keys = JSON.parse(readFileSync('research/campaign/lakes.json')).reserve
const calendar = openIndex('index.sqlite')
const hash = (s) => createHash('sha256').update(s).digest('hex')
const stats = {
  attempts: 0,
  sourceCalls: 0,
  withdrawals: 0,
  audits: 0,
  reports: 0,
  seed: 0,
  duplicate: 0,
  recovered: 0,
  failed: 0,
  earned: 0,
  records: {},
  readerStats: {},
  arm: {},
  errors: [],
  networkDenied: 0,
}
let demo, run, tape, original
globalThis.fetch = async (input, opts) => {
  const u = new URL(input),
    item = tape.shift()
  if (!(u.protocol === 'https:' && item && u.hostname === item.host)) {
    stats.networkDenied++
    throw Error('unrecorded upstream request')
  }
  assert.match(item.digest, /^[a-f0-9]{64}$/)
  const raw = readFileSync(here + item.digest + '.read')
  assert.equal(hash(raw), item.digest, 'body hash')
  if (u.hostname === 'api.parallel.ai') {
    assert.equal(u.pathname, '/v1/extract')
    assert.deepEqual(JSON.parse(opts.body).urls, [original])
  } else assert.equal(u.href, original, 'fixed name')
  stats.sourceCalls++
  return new Response(raw, {
    status: item.status,
    headers: {
      'content-type': u.hostname === 'api.parallel.ai' ? 'application/json' : 'text/html; charset=utf-8',
    },
  })
}
const totals = () => {
  const rep = verifyCampaign(demo.DB.db)
  stats.audits++
  return Object.fromEntries(
    Object.entries(rep).filter(
      ([k]) => !['assignments', 'reports', 'receipts', 'questions', 'fields', 'checks', 'held'].includes(k),
    ),
  )
}
async function call(path, h, b, code = 200) {
  const res = await worker.fetch(request('/api/' + path, h, b), demo)
  if (res.status !== code) throw Error('HTTP ' + path.split('?')[0] + ' ' + res.status)
  return res.json()
}
async function submit(arm, i, key, seeded, history) {
  run = (i < 20 ? 'handover' : 'transfer') + '-' + arm + '-' + (i < 20 ? i : i - 20)
  const packet = JSON.parse(readFileSync(here + run + '.receipt'))
  const body = Object.fromEntries(
    Object.entries(packet.body).filter(([name]) =>
      ['url', 'section', 'excerpt', 'qualification', 'outcome'].includes(name),
    ),
  )
  original = body.url
  const expected = packet.response
  tape = history.filter((x) => x.run === run && x.digest)
  const db = demo.DB.db
  const old = totals()
  const expectedQuestion = history.find((x) => x.run === run && x.stage === 'assigned')
  assert.equal(expectedQuestion.key, key)
  const auth = await seed(demo, run)
  const grant = await call(
    'campaign/start',
    auth,
    { key, share: true, blind: arm !== 'R', checkSources: true, minutes: 60, limit: 1 },
    201,
  )
  const agent = { authorization: 'Bearer ' + grant.key }
  const plan = await call('next', agent, {})
  assert.ok(plan.file)
  // The public route may still request a blind reading. Its current
  // assignment can differ when a retained heading is now recognized.
  if (arm !== 'R') assert.equal(plan.blind, true)
  if (plan.blind) assert.ok(!plan.progress)
  // The blind assignment deliberately withholds the catalog key.
  if (plan.blind) assert.equal(plan.id, undefined)
  else assert.equal(plan.id, key)
  const post = { ...body, ...plan.file.required }
  const record = await call('campaign/file', agent, post)
  assert.equal(tape.length, 0, 'response count')
  assert.equal(db.prepare('select brief from campaign_cases').get().brief, key)
  const retry = await call('campaign/file', agent, post)
  assert.ok(retry.replay && retry.id === record.id)
  const filled = totals()
  assert.ok((await call('next', agent, {})).done)
  const update = await call('campaign/brief?key=' + key)
  const live = update.citations.filter((x) => x.id === record.id)
  const earlier = !!(record.visible && record.confidence)
  assert.equal(live.length, +earlier, 'citation count')
  assert.ok(!JSON.stringify(update).includes(grant.key))
  const change =
    record.confidence === expected.confidence
      ? 'same'
      : (expected.confidence || 'none') + '-to-' + (record.confidence || 'none')
  if (!seeded) {
    stats.attempts++
    stats.records[change] = (stats.records[change] || 0) + 1
    const role = (stats.arm[arm] ??= { runs: 0, live: 0, typed: 0, counted: 0, awards: 0 })
    role.runs++
    role.live += +earlier
    role.typed += +!!record.confidence
    role.counted += +!!record.counted
    role.awards += filled.awards - old.awards
    if (change !== 'same') stats.recovered++
    const key = (record.method || 'other') + '-' + (record.confidence || 'none')
    stats.readerStats[key] = (stats.readerStats[key] || 0) + 1
    stats.duplicate++
  } else stats.seed++
  if (change !== 'same') {
    assert.deepEqual([record.method, change], ['thunderbay', 'none-to-reading'])
    const got = JSON.parse(
      db.prepare('select claims from campaign_receipts where note=?').get(record.id).claims,
    )
    assert.deepEqual(Object.keys(got), ['sanctuary.date'])
    assert.ok(got['sanctuary.date'])
    assert.equal(filled.backed, old.backed)
  }
  if (!seeded) stats.earned += filled.awards - old.awards
  assert.equal(filled.backed, 0)
  if (record.visible) {
    await call('campaign/share', auth, { id: record.id, share: false })
    const clean = totals()
    const hidden = await call('campaign/brief?key=' + key)
    assert.ok(!hidden.citations.some((x) => x.id === record.id))
    assert.deepEqual(clean, old, 'unpublish contribution totals')
    assert.equal(db.prepare('SELECT count(*) n FROM recognition_awards WHERE item=?').get(record.id).n, 0)
    await call('campaign/share', auth, { id: record.id, share: true })
    assert.deepEqual(totals(), filled, 'restore')
    const after = await call('campaign/brief?key=' + key)
    assert.equal(after.checked, update.checked)
    assert.equal(after.backed, update.backed)
    assert.deepEqual(after.fields, update.fields)
    stats.withdrawals++
  }
  stats.reports++
}
for (const k of ['handover', 'transfer']) {
  const history = readFileSync(here + k + 's.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x))
  const width = k === 'handover' ? 20 : 24
  for (let n = 0; n < width; n++) {
    const i = (k === 'handover' ? 0 : 20) + n
    const key = keys[i]
    for (const arm of ['A', 'B', 'R']) {
      demo = fixture()
      demo.DOCUMENT_INDEX = calendar.binding
      demo.PARALLEL_API_KEY = 'offline-replay-only'
      demo.PARALLEL_DAILY_LIMIT = '300'
      try {
        if (arm === 'R') await submit('A', i, key, true, history)
        await submit(arm, i, key, false, history)
      } catch (e) {
        const m = e.message.slice(0, 127)
        const code = /^HTTP [a-z/]+ [0-9]{3}$/.test(m)
          ? m
          : m.startsWith('Campaign replay failed')
            ? 'ledger mismatch'
            : 'receipt or replay mismatch'
        stats.errors.push([run, code, e.stack?.match(/receipt-replay.mjs:(\d+)/)?.[1]])
        if (stats.errors.length <= 4) console.log(stats.errors.at(-1))
        stats.failed++
      } finally {
        demo.DB.db.close()
        demo.CATALOG.db.close()
      }
    }
    if (stats.failed) break
    if (n % 8 === 7) console.log(k, n + 1, stats.reports, stats.errors.length)
  }
  if (stats.failed) break
}
calendar.db.close()
assert.equal(new Set(keys).size, 44)
console.log(JSON.stringify({ ...stats, errors: stats.errors.slice(0, 8) }))
if (
  stats.failed ||
  stats.networkDenied ||
  stats.recovered !== 8 ||
  stats.sourceCalls !== 152 ||
  stats.withdrawals !== 99 ||
  stats.audits !== 550 ||
  stats.earned !== 30 ||
  stats.attempts !== 132 ||
  stats.seed !== 44 ||
  stats.duplicate !== 132 ||
  stats.reports !== 176
)
  process.exitCode = 1
