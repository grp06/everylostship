import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../worker/index.js'
import { project } from '../worker/impact/ledger.js'
import { ships } from '../worker/impact/questions.js'
import { assigned, deckIds } from '../worker/donate/resolve.js'
import { reviewDonations } from '../worker/donate/review.js'
import { fixture, request, seed } from './staging-fixture.js'

const mirren = 'saint-mirren-1917-c21655170585'
const folia = 'folia-1917-9665eb00096c'
const control = { method: 'gunfire', day: '1917-05-26' }
const second = { method: 'gunfire' }
const privateText = 'The account lists 39 shells. This private sentence must never enter the public archive.'
const report = (task, reading) => ({
  outcome: 'lead',
  summary: privateText,
  url: task.source,
  locator: 'Private page reference',
  reading,
  share: true,
})
const idOf = (r) => r.receipt.split('/').at(-1)

function setup(t) {
  const env = fixture()
  const db = env.DB.db
  t.after(() => {
    db.close()
    env.CATALOG.db.close()
  })
  const call = (path, b, key) =>
    worker.fetch(request(path, key ? { authorization: 'Bearer ' + key } : {}, b), env)
  const json = async (path, b, key, status = b ? 201 : 200) => {
    const res = await call(path, b, key)
    const v = await res.json()
    assert.equal(res.status, status, path + ' ' + (v.error || ''))
    return v
  }
  const start = (slug = mirren) => json('/api/donate/start', { target: 'impact/' + slug, share: true })
  const file = (g, b, status) => json('/api/donate/file', b, g.key, status)
  const get = async (slug = mirren) => (await json('/api/impact?ship=' + slug)).ships[0]
  const receipt = async (r) => (await call(new URL(r.receipt).pathname)).text()
  const withdraw = (r, code = r.claimCode, status = 200) =>
    json('/api/impact/withdraw', { id: idOf(r), claimCode: code }, null, status)
  return { env, db, call, json, start, file, get, receipt, withdraw }
}

test('impact only counts explicit supported observations and updates earlier receipts', async (t) => {
  const { db, json, start, file, get, receipt, withdraw } = setup(t)
  db.exec(readFileSync('worker/impact/schema.sql', 'utf8'))
  assert.equal((await json('/api/impact')).totals.open, ships.size)
  const first = await start()
  assert(!JSON.stringify(first.task).includes(control.day))
  assert(!JSON.stringify(first.task).includes('39 shells'))
  const b = report(first.task, control)
  const r = await file(first, b)
  assert.deepEqual(await file(first, b, 200), r)
  assert.equal((await get()).status, 'single')
  assert.match(await receipt(r), /One source/)
  const next = await json('/api/donate/start', { target: 'impact', share: true })
  assert.equal(next.task.id, 'impact/' + mirren + '/check')
  assert(!JSON.stringify(next.task).includes(first.task.source))
  assert(!JSON.stringify(next.task).includes(control.day))
  assert(!JSON.stringify(next.task).includes('39 shells'))
  const q = await file(next, report(next.task, second))
  assert.equal((await get()).status, 'supported')
  const totals = (await json('/api/impact?filter=week')).totals
  assert.equal(totals.added, 1)
  assert.equal(totals.week, 1)
  const text = await receipt(r)
  assert.match(text, /Two independent accounts/)
  const result = JSON.stringify(await get()) + text + JSON.stringify(await json('/api/impact'))
  for (const secret of [r.claimCode, first.key, b.summary, b.locator, idOf(q)])
    assert(!result.includes(secret))
  await withdraw(q, r.claimCode, 403)
  db.exec('UPDATE donation_runs SET claim_until=0')
  await withdraw(q)
  await withdraw(q)
  assert.deepEqual(
    (await get()).history.map((x) => x.status),
    ['single', 'supported', 'single'],
  )
  assert.equal((await json('/api/impact')).totals.added, 0)
  assert.match(await receipt(q), /Reading removed/)
  assert(!JSON.stringify(await get()).includes(next.task.source))
  assert.equal((await start()).task.id, next.task.id)
})

test('private or mismatched evidence never changes a ship, even on replay or retain', async (t) => {
  const { env, db, start, receipt, file, get, json } = setup(t)
  for (const body of [
    { target: 'impact' },
    { target: 'impact/' + mirren, share: false },
    { share: true },
    { target: 'impact/' + mirren + '/check', share: true },
  ])
    assert((await worker.fetch(request('/api/donate/start', {}, body), env)).status >= 400)
  const grant = await start()
  const b = report(grant.task, control)
  for (const reading of [
    { ...control, day: '1917-02-29' },
    { method: 'toString', day: control.day },
    null,
    { ...control, score: 1 },
  ])
    await file(grant, { ...b, reading }, 400)
  const r = await file(grant, { ...b, share: false, tokens: 900 })
  assert.deepEqual(r.reading, { matched: true, sharedAtFiling: false })
  await file(grant, b, 409)
  await file(grant, { ...b, share: false, tokens: 901 }, 409)
  const { reading, share, ...plain } = b
  await file(grant, plain, 409)
  assert.equal(
    (
      await reviewDonations(
        request('/api/ops/donations', {}, { id: idOf(r), decision: 'retain' }),
        env,
        'operator',
      )
    ).status,
    200,
  )
  const other = await start()
  const wrong = await file(other, { ...b, url: b.url + '?ref=other' })
  assert(!wrong.reading.matched)
  assert(!JSON.stringify(await get()).includes('gunfire'))
  assert.equal((await get()).history.length, 0)
  assert(!(await receipt(wrong)).includes('id="withdraw"'))
  const privateGrant = await json('/api/donate/start', {})
  await file(privateGrant, b, 400)
  db.exec('UPDATE donation_runs SET expires=0')
  await file(other, { ...b, url: b.url + '?ref=other' }, 410)
})

test('a challenge with a mismatched anchor stays private and dismissal reopens the source', async (t) => {
  const { env, start, file, get } = setup(t)
  const g = await start()
  const a = await file(g, report(g.task, control))
  const next = await start()
  const b = await file(next, {
    ...report(next.task, second),
    summary: 'No specific information was included in the note.',
  })
  assert.equal(b.reading.matched, false)
  assert.equal((await get()).status, 'single')
  await reviewDonations(
    request('/api/ops/donations', {}, { id: idOf(a), decision: 'dismiss' }),
    env,
    'operator',
  )
  const result = await get()
  assert.equal(result.status, 'open')
  assert.equal(result.history.at(-1).change, 'removed')
  assert.equal((await start()).task.id, g.task.id)
})

test('no anonymous lead self-publishes outside the edition, no list or derivative as new research', async (t) => {
  const { start, file, get, json } = setup(t)
  const setupBlindFollowup = () => json('/api/donate/start', { target: 'impact', share: true })
  const g = await start(folia)
  await file(g, report(g.task, { method: 'torpedo', day: '1917-03-11' }))
  const s = await start(folia)
  assert(s.task.search && !s.task.reading.canShare)
  assert(!s.task.source)
  const candidate = { ...report(g.task, { method: 'torpedo' }), share: false }
  for (const url of [g.task.source, 'https://www.histomar.net/documents/UBase.pdf', 'https://localhost/path'])
    await file(s, { ...candidate, url }, 400)
  const result = await file(s, {
    ...candidate,
    url: 'https://history.state.gov/historicaldocuments/frus1916Supp/d415',
  })
  assert(!result.reading.sharedAtFiling)
  assert.equal((await get(folia)).sources.length, 1)
  const recheck = await setupBlindFollowup()
  assert.deepEqual(recheck.task, s.task)
  await file(recheck, { outcome: 'unresolved', summary: 'An independent search did not find an account.' })
  assert.notEqual((await setupBlindFollowup()).task.slug, folia)
})

test('dates and causes can conflict separately, no duplicate lineage, stale source or returning week credit', async (t) => {
  const { start, file, get } = setup(t)
  for (const [slug, day, method] of [
    ['dulwich-1917-05e277115263', '1917-06-10', 'mine'],
    ['lady-salisbury-1915-83d0d6f47a43', '1915-06-09', 'torpedo'],
  ]) {
    const grant = await start(slug)
    await file(grant, report(grant.task, { method, day }))
    assert.equal((await get(slug)).status, 'disputed')
  }
  const ship = structuredClone(ships.get(mirren))
  const now = Date.now(),
    filed = now - 8 * 86400000
  const row = (source, seq) => ({
    source,
    seq,
    method: 'gunfire',
    day: source === 'list' ? control.day : null,
    version: ship.sources[source].version,
    filed,
    hidden: null,
  })
  const list = row('list', 1),
    check = row('check', 2)
  assert.equal(project(ship, [list, { ...check, version: 'stale' }]).status, 'single')
  assert.equal(project(ship, [list, { ...check, method: 'mine' }]).status, 'disputed')
  const revived = project(ship, [
    list,
    { ...check, hidden: now - 2000, reason: 'withdrawn' },
    { ...check, seq: 3, filed: now - 1 },
  ])
  assert(revived.added && !revived.week)
  ship.sources.check.family = ship.sources.list.family
  assert.equal(project(ship, [list, check]).status, 'single')
})

test('private assignments skip the scan backlog, legacy receipts and selectors stay valid', async (t) => {
  const { call } = setup(t)
  const ids = JSON.parse(deckIds)
  assert.equal(ships.size, 804)
  assert.equal(ids.length, ships.size + 9)
  assert(ids.every((id) => assigned(id) && !assigned(id).question.includes('Lloyd’s')))
  assert(assigned('andania-1918-7d9dc7b8ee18').question.includes('Lloyd’s'))
  for (const path of [
    '/impact',
    '/impact?filter=week&page=1',
    '/api/impact?filter=all&page=1',
    '/impact?filter=open&page=2',
  ])
    assert.equal((await call(path)).status, 200)
  for (const path of [
    '/impact?filter=unknown',
    '/api/impact?ship=no',
    '/impact?page=-1',
    '/api/impact?page=1&page=2',
  ])
    assert((await call(path)).status >= 400)
})

test('an impact handoff is single use, stays out of manual review and updates saved receipts', async (t) => {
  const { env, db, call, json, start, file, withdraw } = setup(t)
  env.localInstructions = (path) => readFileSync('public' + path, 'utf8')
  const target = 'impact/' + mirren
  const ticket = '1234'.repeat(8)
  const guide = await call('/research/' + target + '?t=' + ticket)
  assert.equal(guide.status, 200)
  const text = await guide.text()
  assert.match(text, /expressly authorized/)
  const body = JSON.parse(text.match(/^    (\{.*\})$/m)[1])
  assert.deepEqual(body, { target, share: true, ticket })
  assert.equal((await call('/research/impact/missing')).status, 404)
  assert.equal((await json('/api/donate/progress', { ticket }, null, 200)).state, 'waiting')
  const a = await json('/api/donate/start', body)
  for (const reuse of [body, { ticket }, { target: 'impact', ticket, share: true }])
    await json('/api/donate/start', reuse, null, 409)
  assert.equal((await json('/api/donate/progress', { ticket }, null, 200)).state, 'active')
  const first = await file(a, report(a.task, control))
  const done = await json('/api/donate/progress', { ticket }, null, 200)
  assert.deepEqual(done, { state: 'filed', outcome: 'lead', receipt: first.receipt })
  const actor = await seed(env, 1)
  const auth = async (action, body) => {
    const res = await worker.fetch(request('/api/donate/' + action, actor, body), env)
    assert.equal(res.status, 200)
    return res.json()
  }
  const mine = async () => (await auth('mine', {})).receipts[0]
  await auth('claim', { id: idOf(first), claimCode: first.claimCode })
  assert.match((await mine()).impact, /One source/)
  const b = await start()
  const check = await file(b, report(b.task, second))
  const saved = await mine()
  assert.equal(saved.impact, 'Added a cause of loss')
  for (const secret of [idOf(check), privateText, first.claimCode, check.claimCode, a.key, b.key, ticket])
    assert(!JSON.stringify(saved).includes(secret))
  const queue = await reviewDonations(request('/api/ops/donations'), env, 'operator')
  assert.deepEqual((await queue.json()).items, [])
  assert.equal(db.prepare(readFileSync('worker/donate/report.sql', 'utf8')).get().pending, 0)
  await withdraw(check)
  assert.match((await mine()).impact, /One source/)
  await withdraw(first)
  assert.equal((await mine()).impact, 'Reading removed')
})

test('a revised entry drops stale evidence and can be assigned again', async (t) => {
  const { db, start, file, get, receipt } = setup(t)
  const first = await start()
  const old = await file(first, report(first.task, control))
  db.prepare("UPDATE impact_readings SET version='past-edition' WHERE receipt=?").run(idOf(old))
  assert.equal((await get()).status, 'open')
  assert.match(await receipt(old), /Reading removed/)
  const repeat = await start()
  assert.equal(repeat.task.id, first.task.id)
  await file(repeat, report(repeat.task, control))
  assert.equal((await get()).status, 'single')
  assert.equal((await get()).sources.length, 1)
})
