// Exercise the real handlers with a disposable research DB and a read-only catalog.
// No production requests, donor records or credentials are needed.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fixture, request } from '../../tests/staging-fixture.js'
import { ships } from '../../worker/impact/questions.js'
import worker from '../../worker/index.js'
import { read } from './reader.mjs'
import blind from './blind.json' with { type: 'json' }

const env = fixture(true)
env.localHistory = (file) => JSON.parse(readFileSync('public' + file))
const db = env.DB.db
const counts = {
  issued: 0,
  list: 0,
  matched: 0,
  checks: 0,
  matchedChecks: 0,
  searches: 0,
  leads: 0,
  unresolved: 0,
  retries: 0,
  profiles: 0,
}
const original = Date.now
// Model slightly over 46 hours to stay inside the rolling 500 grant limit.
let tick = original() - 2 * 86400000

async function submit(action, body, key, status = 201) {
  const res = await worker.fetch(
    request('/api/donate/' + action, key ? { authorization: 'Bearer ' + key } : {}, body),
    env,
  )
  const value = await res.json()
  assert.equal(res.status, status, action + ' ' + (value.error || ''))
  return value
}

async function get(path) {
  const res = await worker.fetch(request(path), env)
  assert.equal(res.status, 200, path)
  return res
}

async function exercise(slug, kind, answer) {
  tick += 200000
  const target = 'impact/' + slug
  const { key, task } = await submit('start', { target, share: true })
  assert.equal(task.id, target + (kind === 'list' ? '' : '/' + kind))
  counts.issued++
  const report = answer || read(task)
  const result = await submit('file', report, key)
  assert.deepEqual(await submit('file', report, key, 200), result)
  counts.retries++
  const receipt = await (await get(new URL(result.receipt).pathname)).text()
  for (const secret of [key, result.claimCode, report.summary, report.locator, report.url].filter(Boolean))
    assert(!receipt.includes(secret), 'Receipt exposed private data')
  if (kind === 'search') {
    counts.searches++
    counts[report.outcome === 'lead' ? 'leads' : 'unresolved']++
    assert(!result.reading?.sharedAtFiling)
  } else {
    counts[kind === 'list' ? 'list' : 'checks']++
    if (result.reading?.sharedAtFiling) counts[kind === 'list' ? 'matched' : 'matchedChecks']++
    else console.log('No published match', slug, task.id)
  }
}

Date.now = () => tick
try {
  // Recreate the initial source registry. The captain's interview was found
  // in the search round, separately audited and only then added to the edition.
  const armenian = ships.get('armenian-1915-80925c8701b9')
  const interview = armenian.sources.check
  delete armenian.sources.check
  for (const slug of ships.keys()) await exercise(slug, 'list')
  const before = (await (await get('/api/impact')).json()).totals
  for (const { slug, ...answer } of blind.searches) await exercise(slug, 'search', answer)
  assert.deepEqual((await (await get('/api/impact')).json()).totals, before)
  const candidate = db
    .prepare('SELECT url FROM donation_runs WHERE task=?')
    .get('impact/' + armenian.slug + '/search')
  assert.equal(candidate.url, interview.url)
  armenian.sources.check = interview
  for (const { slug, ...answer } of blind.checks) await exercise(slug, 'check', answer)

  for (const slug of ships.keys()) {
    const detail = (await (await get('/api/impact?ship=' + slug)).json()).ships[0]
    const profile = await (await get('/api/wrecks/' + slug)).json()
    assert.deepEqual(profile.impact, detail)
    counts.profiles++
  }
  const impact = await (await get('/api/impact')).json()
  const withheld = db.prepare('SELECT COUNT(*) n FROM impact_readings WHERE matched=0 AND shared=1').get().n
  assert.equal(counts.issued, counts.retries)
  assert.equal(
    counts.issued,
    db.prepare('SELECT count(*) n FROM donation_runs WHERE submitted IS NOT NULL').get().n,
  )
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
  console.log({ counts, totals: impact.totals, withheld })
  for (const filter of ['supported', 'disputed', 'added', 'single', 'open', 'week']) {
    const first = await (await get('/api/impact?filter=' + filter)).json()
    assert.equal(first.ships.length, Math.min(20, impact.totals[filter]))
    if (filter === 'added')
      console.log(
        'New profile clues',
        first.ships.map((s) => s.name),
      )
  }
  assert.equal(counts.issued, 833)
  assert.equal(counts.matched, 804)
  assert.equal(counts.matchedChecks, 7)
  assert.equal(counts.searches, 21)
  assert.equal(counts.leads, 5)
  assert.equal(withheld, 1)
  assert.deepEqual(impact.totals, { supported: 7, single: 778, disputed: 19, open: 0, added: 5, week: 5 })
  // The preview contains only the local research rehearsal. Mark the DB so
  // the local website can distinguish trial observations from real donations.
  db.exec('CREATE TABLE impact_preview (trial INTEGER)')
  // Opt-in preview only. SQLite rejects a nonempty destination.
  if (process.argv.includes('--preview')) db.exec("VACUUM INTO '.staging/impact/preview.sqlite'")
} finally {
  Date.now = original
  db.close()
  env.CATALOG.db.close()
}
