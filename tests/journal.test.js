import test from 'node:test'
import assert from 'node:assert/strict'
import { database } from './local.js'
import worker from '../worker/index.js'
import { client, owner, area, initial, recovery, link, documents } from './coast-flow.js'
import { request, post, cargo } from './research-flow.js'

function setup(t) {
  const DB = database(),
    db = DB.db
  const sources = new Map(documents)
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert(sources.has(url))
    return new Response(sources.get(url))
  })
  t.after(() => {
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    db.close()
  })
  const call = client((url, init) => worker.fetch(new Request(url, init), { DB }))
  const join = async () => (await call('/api/join', null, {}, 201)).key
  const log = (key, body = {}, status) => call('/api/logbook', key, body, status)
  return { db, call, log, join, sources }
}
test('Owner history and progress reflect actual assignments, never hand out a grant or a private passage', async (t) => {
  const { call, join, log } = setup(t)
  const key = await join(),
    stranger = await join()
  await log(null, {}, 401)
  assert.deepEqual((await log(key)).trips, [])
  assert.deepEqual(Object.keys(await log(key, { view: 'profile' })).sort(), ['alias', 'sourceChecks'])
  for (const params of [
    { run: 'x', view: 'pulse' },
    { view: 'trip' },
    { offset: -1 },
    { offset: 1.5 },
    { search: 'x'.repeat(81) },
    { search: null },
    { view: 'forgotten' },
    { person: key },
  ]) {
    await log(key, params, 400)
  }
  const scope = { lat: 28.32, lon: -80.56, radiusKm: 25 }
  const session = await call('/api/coast/start', key, { ...area, minutes: 30, scope }, 201)
  const run = session.id
  const pulse = async () => (await log(key, { view: 'pulse', run })).trip
  const detail = () => log(key, { view: 'trip', run })
  assert.equal((await pulse()).status, 'waiting')
  assert.deepEqual((await pulse()).scope, scope)
  await log(session.key, { view: 'trip', run }, 403)
  for (const view of ['pulse', 'trip']) await log(stranger, { view, run }, 404)
  const { assignment } = await call('/api/next', session.key, {})
  assert.equal((await pulse()).status, 'assigned')
  const receipt = await call('/api/notes', session.key, { assignment, ...initial })
  assert.equal((await pulse()).saved, 1)
  assert.equal((await pulse()).finished, 0)
  await call('/api/report', session.key, { assignment, outcome: 'found', gap: 'independent' })
  assert.equal((await pulse()).status, 'between')
  const result = await detail()
  assert.equal(result.entries[0].reading.excerpt, initial.excerpt)
  assert.equal(result.entries[0].id, receipt.id)
  assert.equal(result.entries[0].posted, false)
  assert.equal(result.entries[0].shareable, true)
  assert.equal(result.handle, null)
  assert.match(result.entries[0].next, /removal/)
  assert.ok(result.timeline[0].finished)
  const list = await log(key, { search: 'WINTER finch' })
  assert.equal(list.trips[0].id, run)
  assert.deepEqual((await log(stranger, { search: 'Winter Finch' })).trips, [])
  assert.deepEqual((await log(key, { search: '%' })).trips, [])
  for (const response of [result, list, await pulse()]) {
    const s = JSON.stringify(response)
    assert.doesNotMatch(s, /els_[ap]_|retry|payload_hash|private_json|token|secret/)
    assert(!s.includes(assignment))
    if (response !== result) assert(!s.includes(initial.excerpt))
  }
  await call('/api/stop', key, { id: run })
  assert.equal((await pulse()).status, 'stopped')
  assert.equal((await detail()).entries.length, 1)
})
test('Follow-ups require explicit public references by another owner and disappear on withdrawal by either party', async (t) => {
  const { call, log, join } = setup(t)
  const a = await owner(call, { share: true })
  const start = await a.save(initial)
  await a.close()
  const b = await owner(call, { share: true, mode: 'extend' })
  const end = await b.save(recovery)
  const feed = async () => (await log(a.key, { view: 'activity' })).activity
  const trip = () => log(a.key, { view: 'trip', run: a.session.id })
  assert.deepEqual(await feed(), [])
  const edge = await b.save(link(start.id, end.id))
  await b.close()
  const activity = await feed()
  assert.equal(activity.length, 1)
  const [first] = activity
  assert.equal(first.original, start.id)
  assert.equal(first.id, edge.id)
  assert.equal(first.event, 'recovery')
  assert.equal(first.event_date, '2012-10-16')
  assert.equal(first.name, 'Winter Finch')
  assert.equal(first.citation, recovery.url)
  assert.equal(first.handle, (await log(b.key, { view: 'trip', run: b.session.id })).handle)
  assert.doesNotMatch(
    JSON.stringify(activity),
    /els_[pa]_|reasoning|ran aground|Crews refloated|caveat|draft/,
  )
  assert.deepEqual((await trip()).replies.rows, activity)
  assert.deepEqual((await log(b.key, { view: 'activity' })).activity, [])
  assert.deepEqual((await log(await join(), { view: 'activity', run: a.session.id })).activity, [])
  await b.share(edge.id, false)
  assert.deepEqual(await feed(), [])
  await b.share(edge.id)
  assert.deepEqual(await feed(), activity)
  await a.share(start.id, false)
  assert.deepEqual(await feed(), [])
  assert.deepEqual((await trip()).replies.rows, [])
  assert.equal((await trip()).handle, null)
  const hidden = (await log(b.key, { view: 'trip', run: b.session.id })).entries.find((n) => n.id === edge.id)
  assert(hidden.shared && !hidden.posted)
  await a.share(start.id)
  assert.deepEqual(await feed(), activity)
})
test('A request answered with a claim is one follow-up even if both contributions belong to the same expedition', async (t) => {
  const { call, log, sources } = setup(t)
  const a = await owner(call, { share: true })
  const { id } = await a.save(initial)
  const ask = await post(call, a, request(id))
  await a.close()
  const b = await owner(call, { share: true })
  assert.equal(b.brief.dispatch.id, ask.id)
  const note = cargo(id)
  sources.set(note.url, note.excerpt)
  const answer = await post(call, b, note)
  await b.close()
  const { activity } = await log(a.key, { view: 'activity' })
  assert.equal(activity.length, 1)
  assert.equal(activity[0].kind, 'answer')
  assert.equal(activity[0].original, ask.id)
  assert.equal(activity[0].value, 'timber')
  assert.equal(activity[0].id, answer.id)
  assert(!JSON.stringify(activity).includes(note.excerpt))
  await b.share(answer.id, false)
  assert.deepEqual((await log(a.key, { view: 'activity' })).activity, [])
})
test('Pagination covers older sessions with identical timestamps and distinguishes expired access', async (t) => {
  const { db, join, log } = setup(t)
  const key = await join()
  const insert = db.prepare(
    "INSERT INTO runs(id,token,person,area,ship,started,expires,allowance) SELECT ?,?,id,'old town','',1,2,1 FROM people",
  )
  for (let i = 1; i <= 41; i++) insert.run(i.toString(16).padStart(32, '0'), 'synthetic-' + i)
  const seen = new Set()
  let offset = 0
  do {
    const { trips, next } = await log(key, { offset })
    assert(trips.length <= 20)
    for (const trip of trips) {
      assert.equal(trip.status, 'expired')
      assert.equal(trip.scope, null)
      seen.add(trip.id)
    }
    offset = next
  } while (offset !== null)
  assert.equal(seen.size, 41)
})

test('Ship sessions are searchable by assigned vessel in the owner logbook only', async (t) => {
  const { environment, quote, first } = await import('./campaign-kit.js')
  const { begin, owner, call } = await environment(t)
  const alice = await owner('journal-reader')
  const stranger = await owner('journal-outsider')
  const a = await begin(alice, { share: false })
  const search = { view: 'history', search: 'Mexico' }
  const detail = { view: 'trip', run: a.session.id }
  assert.equal((await call('logbook', alice, detail)).trip.name, 'Ship research')
  const plan = await a.next()
  const result = await a.submit(plan, quote())
  const history = await call('logbook', alice, search)
  assert.equal(history.trips.length, 1)
  const [trip] = history.trips
  assert.equal(trip.grid, false)
  assert.match(trip.ship, /^w:mexico-/)
  assert.match(trip.name, /mexico · 1914/i)
  assert(!JSON.stringify(history).includes(first))
  assert.deepEqual((await call('logbook', stranger, search)).trips, [])
  await call('logbook', stranger, detail, 404)
  const finding = async () => (await call('logbook', alice, detail)).entries[0]
  assert.equal((await finding()).posted, false)
  assert.equal((await finding()).reading.excerpt, first)
  for (const share of [true, false]) {
    await call('campaign/share', alice, { id: result.id, share })
    assert.equal((await finding()).posted, share)
  }
})
